import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { listCategories, listTxns, setSetting } from '@/core/db/repos';
import { monthEnd, monthKey, monthLabel, monthStart, addMonthsToKey, todayISO } from '@/core/dates';
import { minorToInput, parseAmount } from '@/core/money';
import { detectHormiga, detectSubscriptionIssues, roundUpTotal, weeklyChallenge } from '@/modules/ahorro/domain/ideas';
import { Badge, Banner, Button, Card, Chip, ChipRow, Field, Loading, Row, Screen, SectionTitle, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

export default function Ideas() {
  const { db, settings, refresh, fmt, baseCurrency, palette } = useApp();
  const today = todayISO();
  const month = monthKey(today);
  const ref = Number(today.slice(8, 10)) >= 10 ? month : addMonthsToKey(month, -1);
  const [threshold, setThreshold] = useState(minorToInput(Number(settings.hormiga_threshold_minor)));
  const [step, setStep] = useState<number>(Number(settings.roundup_step_minor));

  const { data, reload } = useLoad(async () => {
    const [categories, txns] = await Promise.all([listCategories(db), listTxns(db, { from: monthStart(ref), to: monthEnd(ref) })]);
    const since = settings.roundup_since || today;
    const piggyTxns = settings.roundup_enabled === '1' ? await listTxns(db, { from: since, to: today }) : [];
    return { categories, txns, piggyTxns, since };
  }, [settings.roundup_enabled, settings.roundup_since, settings.hormiga_threshold_minor]);

  if (!data) return <Screen><Loading /></Screen>;

  const catName = (id: string | null) => data.categories.find((c) => c.id === id)?.name ?? 'Sin categoría';
  const subs = detectSubscriptionIssues(data.txns, ref, baseCurrency);
  const hormiga = detectHormiga(data.txns, ref, Number(settings.hormiga_threshold_minor), { reductionPct: Number(settings.hormiga_reduction_pct), base: baseCurrency });
  const { challenge } = weeklyChallenge(today);
  const piggy = settings.roundup_enabled === '1' ? roundUpTotal(data.piggyTxns.filter((t) => t.kind === 'gasto'), { from: data.since, to: today, stepMinor: Number(settings.roundup_step_minor), base: baseCurrency }) : null;

  async function saveThreshold() {
    const minor = parseAmount(threshold);
    if (!minor || minor <= 0) return Alert.alert('Monto inválido', 'Escribí un monto mayor a cero.');
    await setSetting(db, 'hormiga_threshold_minor', String(minor));
    await refresh();
    reload();
  }

  async function toggleRoundUp() {
    if (settings.roundup_enabled === '1') {
      await setSetting(db, 'roundup_enabled', '0');
    } else {
      await setSetting(db, 'roundup_step_minor', String(step));
      await setSetting(db, 'roundup_since', today);
      await setSetting(db, 'roundup_enabled', '1');
    }
    await refresh();
    reload();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Ideas para ahorrar' }} />
      <T variant="small">Basado en tus gastos de {monthLabel(ref)}.</T>

      <SectionTitle>Suscripciones</SectionTitle>
      {subs.length === 0 ? <Card><T variant="small">No detectamos suscripciones repetidas ni cobros dobles. Si importás más movimientos, lo volvemos a revisar.</T></Card> : null}
      {subs.map((s) => (
        <Card key={s.key}>
          <T variant="h2">{s.type === 'doble_cobro' ? `Posible cobro doble: ${s.label}` : `Tenés varias de ${s.label}`}</T>
          <T variant="small">{s.merchants.join(' · ')}</T>
          <T>Podrías recuperar o ahorrar {fmt(s.impactMinor)} por mes.</T>
          <T variant="small" color={palette.muted}>{s.type === 'doble_cobro' ? 'Revisá tu resumen: puede ser un error del comercio o un plan duplicado.' : 'Fijate si realmente usás todas; quizás alcanza con una.'}</T>
        </Card>
      ))}

      <SectionTitle>Gastos hormiga</SectionTitle>
      <Card>
        <T variant="small">Son los gastos chicos y repetidos (cafés, kiosco, apps). Consideramos «chico» todo lo que sea menor a {fmt(Number(settings.hormiga_threshold_minor))}.</T>
        {hormiga.findings.length === 0 ? <T variant="small">No hay categorías con 5 o más gastos chicos este mes.</T> : (
          <>
            <T>{hormiga.count} gastos chicos sumaron {fmt(hormiga.totalMinor)}.</T>
            {hormiga.findings.map((f) => <Row key={f.categoryId ?? 'none'} title={catName(f.categoryId)} subtitle={`${f.count} gastos`} right={<T style={{ fontWeight: '700' }}>{fmt(f.totalMinor)}</T>} />)}
            <T variant="small">Si recortaras {hormiga.reductionPct}% de estos gastos ahorrarías unos {fmt(hormiga.findings.reduce((a, f) => a + f.impactMinor, 0))} por mes. Es un escenario, no una promesa.</T>
          </>
        )}
        <Field label="Cambiar el tope de «gasto chico»" value={threshold} onChangeText={setThreshold} keyboardType="decimal-pad" />
        <Button title="Guardar tope" variant="secondary" onPress={saveThreshold} />
      </Card>

      <SectionTitle>Reto de la semana</SectionTitle>
      <Card>
        <T variant="h2">{challenge.title}</T>
        <T>{challenge.detail}</T>
      </Card>

      <SectionTitle>Alcancía virtual</SectionTitle>
      <Card>
        <T variant="small">Cada gasto se redondea para arriba y la diferencia se suma a una alcancía imaginaria. No mueve plata real: es un recordatorio de cuánto podrías apartar.</T>
        {piggy ? (
          <>
            <T variant="title" color={palette.accent}>{fmt(piggy.totalMinor)}</T>
            <T variant="small">En {piggy.count} gastos desde que la activaste. Transferí ese monto a tu cuenta de ahorro cuando quieras.</T>
          </>
        ) : (
          <>
            <T variant="small" style={{ fontWeight: '700' }}>Redondear a múltiplos de</T>
            <ChipRow>{[100_00, 500_00, 1000_00].map((s) => <Chip key={s} label={fmt(s)} selected={step === s} onPress={() => setStep(s)} />)}</ChipRow>
          </>
        )}
        <Button title={piggy ? 'Desactivar alcancía' : 'Activar alcancía'} variant={piggy ? 'ghost' : 'primary'} onPress={toggleRoundUp} />
      </Card>
      <View style={{ height: SPACE.md }} />
      <Banner icon="information-circle-outline">Todo se calcula en tu teléfono con los movimientos que cargaste.</Banner>
    </Screen>
  );
}
