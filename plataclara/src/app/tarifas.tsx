import React, { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { deleteCurrentTariff, listCurrentTariffs, upsertCurrentTariff } from '@/core/db/repos';
import { parseAmount } from '@/core/money';
import { todayISO, formatShortDate } from '@/core/dates';
import { catalogHealth, HEALTH_LABEL, type Tariff } from '@/core/data/catalog';
import { compareTariffs } from '@/modules/ahorro/domain/tarifas';
import { Badge, Banner, Button, Card, Chip, ChipRow, Disclaimer, Field, Loading, Row, Screen, SectionTitle, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

const CATS: Array<{ value: Tariff['category']; label: string }> = [
  { value: 'celular', label: 'Celular' },
  { value: 'internet', label: 'Internet' },
  { value: 'luz_gas', label: 'Luz y gas' },
  { value: 'streaming', label: 'Streaming' },
  { value: 'seguro_auto', label: 'Seguro de auto' },
  { value: 'otro', label: 'Otro' },
];
const labelOf = (v: string) => CATS.find((c) => c.value === v)?.label ?? v;

export default function Tarifas() {
  const { db, catalogs, fmt, palette } = useApp();
  const { data, reload } = useLoad(() => listCurrentTariffs(db));
  const [category, setCategory] = useState<Tariff['category']>('celular');
  const [provider, setProvider] = useState('');
  const [plan, setPlan] = useState('');
  const [amount, setAmount] = useState('');

  if (!data) return <Screen><Loading /></Screen>;
  const meta = catalogs.tarifas.meta;
  const health = catalogHealth(meta, todayISO());

  async function add() {
    const minor = parseAmount(amount);
    if (!minor || minor <= 0 || !provider.trim()) return Alert.alert('Faltan datos', 'Completá la empresa y cuánto pagás por mes.');
    await upsertCurrentTariff(db, { category, provider: provider.trim(), plan: plan.trim(), monthlyMinor: minor });
    setProvider(''); setPlan(''); setAmount('');
    reload();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Comparador de tarifas' }} />
      <Banner tone="warn" icon="alert-circle-outline">
        Catálogo versión {meta.dataVersion} · {HEALTH_LABEL[health]}. Solo comparamos precio de lista: no evaluamos cobertura, velocidad ni condiciones. No contratamos nada por vos.
      </Banner>

      <SectionTitle>Lo que pagás hoy</SectionTitle>
      {data.length === 0 ? <T variant="small">Cargá un servicio para ver si hay opciones más baratas en el catálogo.</T> : null}
      {data.map((t) => {
        const options = compareTariffs(t.monthlyMinor, catalogs.tarifas.items.filter((o) => o.category === t.category));
        return (
          <Card key={t.id}>
            <Row icon="receipt-outline" title={`${labelOf(t.category)} · ${t.provider}`} subtitle={t.plan || undefined} right={<T style={{ fontWeight: '700' }}>{fmt(t.monthlyMinor)}</T>} />
            {options.length === 0 ? <T variant="small">No tenemos opciones cargadas para esta categoría.</T> : options.map((o) => (
              <View key={o.tariff.id} style={{ gap: SPACE.xs, paddingVertical: SPACE.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.sm }}>
                  <T style={{ flex: 1, fontWeight: '600' }}>{o.tariff.provider} · {o.tariff.plan}</T>
                  <T style={{ fontWeight: '700' }}>{fmt(o.tariff.monthlyMinor)}</T>
                </View>
                <T variant="small" color={o.monthlySavingMinor > 0 ? palette.accent : palette.muted}>
                  {o.monthlySavingMinor > 0 ? `Ahorrarías ${fmt(o.monthlySavingMinor)} por mes (${fmt(o.annualSavingMinor)} al año)` : o.monthlySavingMinor === 0 ? 'Mismo precio' : `Pagarías ${fmt(-o.monthlySavingMinor)} más por mes`}
                </T>
                <T variant="small" color={palette.muted}>{o.tariff.conditions} · Dato al {formatShortDate(o.tariff.asOf)}</T>
                {o.tariff.sourceUrl ? <Button title="Ver fuente" variant="ghost" icon="open-outline" onPress={() => Linking.openURL(o.tariff.sourceUrl!)} /> : null}
              </View>
            ))}
            <Button title="Quitar" variant="ghost" onPress={async () => { await deleteCurrentTariff(db, t.id); reload(); }} />
          </Card>
        );
      })}

      <SectionTitle>Agregar un servicio</SectionTitle>
      <Card>
        <ChipRow>{CATS.map((c) => <Chip key={c.value} label={c.label} selected={category === c.value} onPress={() => setCategory(c.value)} />)}</ChipRow>
        <Field label="Empresa" value={provider} onChangeText={setProvider} placeholder="Ej: Proveedor actual" />
        <Field label="Plan (opcional)" value={plan} onChangeText={setPlan} />
        <Field label="Lo que pagás por mes" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
        <Button title="Agregar" onPress={add} />
      </Card>
      <Disclaimer>Los precios de los servicios cambian todo el tiempo. Confirmá el valor y las condiciones en el sitio de la empresa antes de decidir.</Disclaimer>
    </Screen>
  );
}
