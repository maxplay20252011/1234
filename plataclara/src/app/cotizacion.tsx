import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { saveFxManual } from '@/core/db/repos';
import { parseAmount } from '@/core/money';
import type { FxKind } from '@/core/types';
import { Banner, Button, Card, Chip, ChipRow, Field, Loading, Screen, SectionTitle, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

const KINDS: Array<{ value: FxKind; label: string }> = [
  { value: 'oficial', label: 'Oficial' },
  { value: 'mep', label: 'MEP' },
  { value: 'blue', label: 'Blue (informal)' },
];

export default function Cotizacion() {
  const { db, fx } = useApp();
  const { data, reload } = useLoad(async () => ({
    oficial: await fx.getQuote('oficial'),
    mep: await fx.getQuote('mep'),
    blue: await fx.getQuote('blue'),
  }));
  const [kind, setKind] = useState<FxKind>('oficial');
  const [buy, setBuy] = useState('');
  const [sell, setSell] = useState('');

  if (!data) return <Screen><Loading /></Screen>;

  async function save() {
    const b = parseAmount(buy);
    const s = parseAmount(sell);
    if (!b || !s || b <= 0 || s <= 0) return Alert.alert('Cotización inválida', 'Escribí la compra y la venta en pesos por dólar.');
    if (b > s) return Alert.alert('Revisá los valores', 'La punta compradora no puede ser mayor que la vendedora.');
    await saveFxManual(db, kind, (b / 100).toFixed(2), (s / 100).toFixed(2));
    setBuy(''); setSell('');
    reload();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Cotización del dólar' }} />
      <Banner tone="warn" icon="alert-circle-outline">Por ahora la cotización es de carga manual: la app no consulta ninguna fuente por internet. Copiala de tu banco o de una fuente oficial; mostramos siempre la fecha en que la cargaste.</Banner>
      {KINDS.map((k) => {
        const q = data[k.value];
        return (
          <Card key={k.value}>
            <T variant="h2">{k.label}</T>
            {q ? <T>Compra {q.buy} · Venta {q.sell}</T> : <T variant="small">Sin dato cargado.</T>}
            {q ? <T variant="small">Cargado el {q.asOf.slice(0, 10)} ({q.source}).</T> : null}
          </Card>
        );
      })}
      <SectionTitle>Cargar una cotización</SectionTitle>
      <Card>
        <ChipRow>{KINDS.map((k) => <Chip key={k.value} label={k.label} selected={kind === k.value} onPress={() => setKind(k.value)} />)}</ChipRow>
        <View style={{ gap: SPACE.md }}>
          <Field label="Compra ($ por dólar)" value={buy} onChangeText={setBuy} keyboardType="decimal-pad" />
          <Field label="Venta ($ por dólar)" value={sell} onChangeText={setSell} keyboardType="decimal-pad" />
        </View>
        <Button title="Guardar cotización" onPress={save} />
      </Card>
      <T variant="small">Los gastos en dólares que cargues después guardan la cotización de ese momento, para que tus números históricos no cambien.</T>
    </Screen>
  );
}
