import React, { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { addRule, deleteTxn, getTxn, insertTxn, listAccounts, listCategories, listPaymentMethods, listRules, updateTxn } from '@/core/db/repos';
import { addDays, formatShortDate, todayISO } from '@/core/dates';
import { normalizeText } from '@/core/ids';
import { minorToInput, parseAmount, type Currency } from '@/core/money';
import type { TxnKind } from '@/core/types';
import { categorize } from '@/modules/gastos/domain/categorizer';
import { parseDate } from '@/modules/gastos/domain/csv';
import { Banner, Button, Chip, ChipRow, Field, Loading, Screen, Segmented, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

export default function GastoForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { db, fx, profile, baseCurrency } = useApp();
  const router = useRouter();

  const { data } = useLoad(async () => {
    const [categories, accounts, methods, rules, existing] = await Promise.all([listCategories(db), listAccounts(db), listPaymentMethods(db), listRules(db), id ? getTxn(db, id) : Promise.resolve(null)]);
    const quote = await fx.getQuote(profile?.fxReference ?? 'oficial');
    return { categories, accounts, methods, rules, existing, quote };
  }, [id]);

  const [kind, setKind] = useState<TxnKind>('gasto');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>('ARS');
  const [fxRate, setFxRate] = useState('');
  const [date, setDate] = useState(formatShortDate(todayISO()));
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [methodId, setMethodId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!data || loaded) return;
    const e = data.existing;
    if (e) {
      setKind(e.kind);
      setAmount(minorToInput(e.amountMinor));
      setCurrency(e.currency);
      setFxRate(e.fxRate ?? '');
      setDate(formatShortDate(e.occurredOn));
      setMerchant(e.merchant);
      setNote(e.note);
      setCategoryId(e.categoryId);
      setAccountId(e.accountId);
      setMethodId(e.paymentMethodId);
      setCategoryTouched(true);
    } else {
      setAccountId(data.accounts[0]?.id ?? null);
    }
    setLoaded(true);
  }, [data, loaded]);

  // Sugerencia de categoría mientras escribe el comercio (si no la tocó a mano).
  useEffect(() => {
    if (!data || categoryTouched || kind !== 'gasto') return;
    const r = categorize(merchant, data.rules);
    setCategoryId(r.categoryId);
  }, [merchant, data, categoryTouched, kind]);

  // Cotización sugerida (editable) cuando es en dólares.
  useEffect(() => {
    if (currency === 'USD' && !fxRate && data?.quote?.sell) setFxRate(data.quote.sell);
  }, [currency, data, fxRate]);

  const amountMinor = parseAmount(amount);
  const isoDate = parseDate(date);
  const fxMinor = currency === 'USD' ? parseAmount(fxRate) : null;
  const fxNormalized = fxMinor ? (fxMinor / 100).toFixed(2) : null;
  const valid = !!amountMinor && amountMinor > 0 && !!isoDate && (currency === 'ARS' || !!fxNormalized);

  const cats = useMemo(() => (data?.categories ?? []).filter((c) => (kind === 'ingreso' ? c.kind === 'ingreso' : c.kind === 'gasto')), [data, kind]);

  if (!data) return <Screen><Loading /></Screen>;

  async function save() {
    if (!valid || !amountMinor || !isoDate || !data) return;
    const payload = {
      accountId, occurredOn: isoDate, amountMinor, currency, fxRate: currency === 'USD' ? fxNormalized : null,
      categoryId: kind === 'transf_interna' ? null : categoryId, merchant: merchant.trim(), note: note.trim(), kind,
      paymentMethodId: kind === 'gasto' ? methodId : null,
    };
    if (id && data.existing) {
      await updateTxn(db, id, payload);
      const changed = data.existing.categoryId !== categoryId && categoryId && merchant.trim();
      if (changed) {
        Alert.alert('¿Recordar esta categoría?', `La próxima vez que aparezca "${merchant.trim()}", la ponemos en esta categoría.`, [
          { text: 'No, gracias', style: 'cancel', onPress: () => router.back() },
          { text: 'Sí, recordar', onPress: async () => { await addRule(db, normalizeText(merchant), categoryId!); router.back(); } },
        ]);
        return;
      }
    } else {
      await insertTxn(db, { ...payload, source: 'manual', importBatchId: null, dedupeHash: null });
    }
    router.back();
  }

  function remove() {
    Alert.alert('¿Borrar este movimiento?', 'No se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Borrar', style: 'destructive', onPress: async () => { await deleteTxn(db, id!); router.back(); } },
    ]);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: id ? 'Editar movimiento' : 'Nuevo movimiento' }} />
      <Segmented value={kind} onChange={(k) => { setKind(k); setCategoryTouched(false); setCategoryId(null); }} options={[{ value: 'gasto', label: 'Gasto' }, { value: 'ingreso', label: 'Ingreso' }, { value: 'transf_interna', label: 'Transferencia' }]} />
      {kind === 'transf_interna' ? <Banner icon="information-circle-outline">Las transferencias entre tus cuentas o el pago del resumen de la tarjeta no cuentan como gasto, así no se duplican.</Banner> : null}

      <Field label="Monto" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" autoFocus={!id} />
      <Segmented value={currency} onChange={setCurrency} options={[{ value: 'ARS', label: 'Pesos' }, { value: 'USD', label: 'Dólares' }]} />
      {currency === 'USD' ? (
        <Field
          label="Cotización usada (pesos por dólar)"
          value={fxRate}
          onChangeText={setFxRate}
          keyboardType="decimal-pad"
          hint={data.quote ? `Última cargada: ${data.quote.sell} (${data.quote.source}, ${data.quote.asOf.slice(0, 10)})` : `Sin cotización cargada: escribila vos. Moneda base: ${baseCurrency}.`}
        />
      ) : null}

      <Field label="Fecha (día/mes/año)" value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" hint={isoDate ? undefined : 'Fecha no válida'} />
      <ChipRow>
        <Chip label="Hoy" onPress={() => setDate(formatShortDate(todayISO()))} />
        <Chip label="Ayer" onPress={() => setDate(formatShortDate(addDays(todayISO(), -1)))} />
      </ChipRow>

      <Field label={kind === 'ingreso' ? 'Origen' : 'Comercio o descripción'} value={merchant} onChangeText={setMerchant} placeholder={kind === 'ingreso' ? 'Ej: Sueldo' : 'Ej: Coto'} />

      {kind !== 'transf_interna' ? (
        <View style={{ gap: SPACE.sm }}>
          <T variant="small" style={{ fontWeight: '700' }}>Categoría</T>
          <ChipRow>
            {cats.map((c) => (
              <Chip key={c.id} label={c.name} icon={c.icon} selected={categoryId === c.id} onPress={() => { setCategoryId(categoryId === c.id ? null : c.id); setCategoryTouched(true); }} />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {kind === 'gasto' && data.methods.length > 0 ? (
        <View style={{ gap: SPACE.sm }}>
          <T variant="small" style={{ fontWeight: '700' }}>¿Con qué pagaste? (sirve para encontrar promos)</T>
          <ChipRow>
            <Chip label="Efectivo / otro" selected={methodId === null} onPress={() => setMethodId(null)} />
            {data.methods.map((m) => (
              <Chip key={m.id} label={`${m.issuer}${m.brand ? ` ${m.brand}` : ''}`} selected={methodId === m.id} onPress={() => setMethodId(m.id)} />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {data.accounts.length > 1 ? (
        <View style={{ gap: SPACE.sm }}>
          <T variant="small" style={{ fontWeight: '700' }}>Cuenta</T>
          <ChipRow>{data.accounts.map((a) => <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />)}</ChipRow>
        </View>
      ) : null}

      <Field label="Nota (opcional)" value={note} onChangeText={setNote} />

      <Button title="Guardar" onPress={save} disabled={!valid} />
      {id ? <Button title="Borrar" variant="danger" onPress={remove} /> : null}
    </Screen>
  );
}
