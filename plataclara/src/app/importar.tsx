import React, { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { createImportBatch, existingHashes, insertTxns, listAccounts, listRules } from '@/core/db/repos';
import type { Currency } from '@/core/money';
import { buildImport, decodeBytes, detectMapping, parseCsv, suggestSignMode, type ColumnMapping, type SignMode } from '@/modules/gastos/domain/csv';
import { Banner, Button, Card, Chip, ChipRow, Loading, Row, Screen, Segmented, T } from '@/components/ui';
import { formatShortDate } from '@/core/dates';
import { SPACE } from '@/core/theme';

export default function Importar() {
  const { db, fx, palette, fmt, profile } = useApp();
  const router = useRouter();
  const { data } = useLoad(async () => ({ accounts: await listAccounts(db), rules: await listRules(db), hashes: await existingHashes(db), quote: await fx.getQuote(profile?.fxReference ?? 'oficial') }));
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [needsManual, setNeedsManual] = useState(false);
  const [signMode, setSignMode] = useState<SignMode>('negativo_es_gasto');
  const [currency, setCurrency] = useState<Currency>('ARS');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function pick() {
    setMessage(null);
    const res = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel', 'application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], copyToCacheDirectory: true });
    if (res.canceled) return;
    const asset = res.assets[0];
    const lower = asset.name.toLowerCase();
    if (lower.endsWith('.pdf') || asset.mimeType === 'application/pdf') {
      setMessage('Todavía no leemos PDF: cada banco los arma distinto y preferimos no inventar datos. Descargá el resumen en CSV desde el home banking e importalo acá.');
      return;
    }
    if (lower.endsWith('.xlsx')) {
      setMessage('Los archivos Excel (.xlsx) todavía no se pueden importar. Guardalo como CSV desde Excel o descargá el CSV del banco.');
      return;
    }
    try {
      const bytes = await new File(asset.uri).bytes();
      const text = decodeBytes(bytes);
      const parsed = parseCsv(text);
      const m = detectMapping(parsed);
      setFileName(asset.name);
      setRows(parsed);
      setAccountId((a) => a ?? data?.accounts[0]?.id ?? null);
      if (m) {
        setMapping(m);
        setNeedsManual(false);
        setSignMode(suggestSignMode(parsed, m));
      } else {
        setMapping(null);
        setNeedsManual(true);
        setMessage('No reconocimos las columnas solas. Elegí cuáles son.');
      }
    } catch (e) {
      setMessage(`No pudimos leer el archivo: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const preview = useMemo(() => {
    if (!rows || !mapping || !data || !accountId) return null;
    return buildImport(rows, mapping, { signMode, defaultCurrency: currency, accountId, existingHashes: data.hashes, userRules: data.rules });
  }, [rows, mapping, data, accountId, signMode, currency]);

  const stats = useMemo(() => {
    const p = preview ?? [];
    const nuevos = p.filter((r) => r.status === 'nuevo');
    return { total: p.length, nuevos: nuevos.length, dup: p.filter((r) => r.status === 'duplicado').length, err: p.filter((r) => r.status === 'error').length, sinCat: nuevos.filter((r) => r.kind === 'gasto' && !r.categoryId).length };
  }, [preview]);

  async function confirm() {
    if (!preview || !accountId) return;
    setBusy(true);
    try {
      const fresh = preview.filter((r) => r.status === 'nuevo' && r.occurredOn);
      const batchId = await createImportBatch(db, { filename: fileName ?? 'importación', accountId, total: preview.length, imported: fresh.length, duplicates: stats.dup });
      const usdRate = data?.quote?.sell ?? null;
      const inserted = await insertTxns(
        db,
        fresh.map((r) => ({
          accountId, occurredOn: r.occurredOn!, amountMinor: r.amountMinor, currency: r.currency, fxRate: r.currency === 'USD' ? usdRate : null,
          categoryId: r.categoryId, merchant: r.description, note: '', kind: r.kind, source: 'csv' as const, importBatchId: batchId, paymentMethodId: null, dedupeHash: r.dedupeHash,
        })),
      );
      Alert.alert('Listo', `Importamos ${inserted} movimientos.${stats.dup ? ` Salteamos ${stats.dup} repetidos.` : ''}`, [{ text: 'Ver gastos', onPress: () => router.replace('/(tabs)/gastos') }]);
    } catch (e) {
      Alert.alert('No pudimos importar', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <Screen><Loading /></Screen>;
  const headers = rows?.[mapping?.headerRow ?? 0] ?? rows?.[0] ?? [];
  const manual = needsManual && rows ? (
    <ManualMapping headers={rows[0]} onDone={(m) => { setMapping(m); setNeedsManual(false); setSignMode(suggestSignMode(rows, m)); }} />
  ) : null;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Importar resumen' }} />
      <Banner icon="shield-checkmark-outline">El archivo se lee en tu teléfono y no se sube a ningún lado.</Banner>
      <Button title={fileName ? 'Elegir otro archivo' : 'Elegir archivo CSV'} icon="document-attach-outline" onPress={pick} />
      {message ? <Banner tone="warn" icon="alert-circle-outline">{message}</Banner> : null}
      {manual}

      {preview && mapping ? (
        <>
          <Card>
            <T variant="h2">{fileName}</T>
            <T variant="small">Columnas: fecha «{headers[mapping.date]}», detalle «{headers[mapping.description]}»{mapping.amount !== null ? `, monto «${headers[mapping.amount]}»` : ''}{mapping.debit !== null ? `, débito «${headers[mapping.debit]}»` : ''}{mapping.credit !== null ? `, crédito «${headers[mapping.credit]}»` : ''}.</T>
          </Card>

          {mapping.amount !== null && mapping.debit === null ? (
            <View style={{ gap: SPACE.sm }}>
              <T variant="small" style={{ fontWeight: '700' }}>¿Cómo vienen los consumos?</T>
              <Segmented value={signMode} onChange={setSignMode} options={[{ value: 'negativo_es_gasto', label: 'Gastos en negativo' }, { value: 'positivo_es_gasto', label: 'Gastos en positivo' }]} />
              <T variant="small">Los resúmenes de tarjeta suelen traer los consumos en positivo. Fijate que el resultado de abajo tenga sentido.</T>
            </View>
          ) : null}

          <View style={{ gap: SPACE.sm }}>
            <T variant="small" style={{ fontWeight: '700' }}>Cuenta de destino</T>
            <ChipRow>{data.accounts.map((a) => <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />)}</ChipRow>
            <T variant="small" style={{ fontWeight: '700' }}>Moneda si el archivo no la indica</T>
            <Segmented value={currency} onChange={setCurrency} options={[{ value: 'ARS', label: 'Pesos' }, { value: 'USD', label: 'Dólares' }]} />
          </View>

          <Card>
            <T variant="h2">Vista previa</T>
            <T>{stats.nuevos} nuevos · {stats.dup} repetidos · {stats.err} con error</T>
            {stats.sinCat > 0 ? <T variant="small">{stats.sinCat} gastos quedan sin categoría: los podés ordenar después.</T> : null}
            {stats.dup > 0 ? <T variant="small">Los repetidos ya estaban cargados y no se vuelven a sumar.</T> : null}
            {preview.slice(0, 25).map((r) => (
              <Row
                key={r.rowNumber}
                title={r.description || '(sin descripción)'}
                subtitle={r.status === 'error' ? r.error : `${r.occurredOn ? formatShortDate(r.occurredOn) : ''} · ${r.kind === 'transf_interna' ? 'transferencia interna' : r.kind}${r.status === 'duplicado' ? ' · repetido' : ''}`}
                right={r.status === 'error' ? <T color={palette.danger}>Error</T> : <T style={{ fontWeight: '700', opacity: r.status === 'duplicado' ? 0.4 : 1 }}>{r.kind === 'ingreso' ? '+' : '−'} {fmt(r.amountMinor, r.currency)}</T>}
              />
            ))}
            {preview.length > 25 ? <T variant="small">…y {preview.length - 25} más.</T> : null}
          </Card>
          <Button title={`Importar ${stats.nuevos} movimientos`} onPress={confirm} loading={busy} disabled={stats.nuevos === 0} />
        </>
      ) : null}
    </Screen>
  );
}

function ManualMapping({ headers, onDone }: { headers: string[]; onDone: (m: ColumnMapping) => void }) {
  const [date, setDate] = useState<number | null>(null);
  const [desc, setDesc] = useState<number | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const pickRow = (label: string, value: number | null, set: (n: number) => void) => (
    <View style={{ gap: SPACE.sm }}>
      <T variant="small" style={{ fontWeight: '700' }}>{label}</T>
      <ChipRow>{headers.map((h, i) => <Chip key={`${label}-${i}`} label={h || `Columna ${i + 1}`} selected={value === i} onPress={() => set(i)} />)}</ChipRow>
    </View>
  );
  return (
    <Card>
      {pickRow('Columna de la fecha', date, setDate)}
      {pickRow('Columna del detalle', desc, setDesc)}
      {pickRow('Columna del monto', amount, setAmount)}
      <Button title="Usar estas columnas" disabled={date === null || desc === null || amount === null} onPress={() => onDone({ headerRow: 0, date: date!, description: desc!, amount: amount!, debit: null, credit: null, currency: null })} />
    </Card>
  );
}
