import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { todayISO } from '@/core/dates';
import { catalogHealth, HEALTH_LABEL } from '@/core/data/catalog';
import { latestInflation } from '@/core/data/inflation';
import { parseAmount } from '@/core/money';
import { simulate, type SimOption } from '@/modules/ahorro/domain/simulator';
import { Badge, Banner, Card, Chip, ChipRow, Disclaimer, Field, Loading, Screen, SectionTitle, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

const num = (s: string): number | null => {
  const n = Number(s.replace(',', '.').trim());
  return s.trim() !== '' && Number.isFinite(n) ? n : null;
};

export default function Simulador() {
  const { catalogs, fx, profile, fmt, palette } = useApp();
  const today = todayISO();
  const ipc = latestInflation(catalogs.inflation.items);
  const { data: quote } = useLoad(async () => fx.getQuote(profile?.fxReference ?? 'oficial'), [profile?.fxReference]);

  const [capital, setCapital] = useState('1000000');
  const [days, setDays] = useState('30');
  const [inflation, setInflation] = useState(ipc ? String(ipc.momPct) : '');
  const [dollarChange, setDollarChange] = useState('0');
  const [picked, setPicked] = useState<Set<string>>(new Set(catalogs.rates.items.slice(0, 2).map((r) => r.id).concat('dolar')));

  const ratesHealth = catalogHealth(catalogs.rates.meta, today);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const out = useMemo(() => {
    const capitalMinor = parseAmount(capital);
    const d = num(days);
    const infl = num(inflation);
    if (!capitalMinor || capitalMinor <= 0 || !d || !Number.isInteger(d) || d <= 0) return { error: 'Completá un capital y una cantidad de días válidos.' as const };
    if (infl === null) return { error: 'Falta la inflación mensual que querés suponer. Sin ese dato no mostramos el resultado, porque un rendimiento sin inflación engaña.' as const };
    const options: SimOption[] = [];
    for (const r of catalogs.rates.items) if (picked.has(r.id)) options.push({ id: r.id, label: `${r.name} (${r.issuer})`, kind: 'tasa', tnaPct: r.tnaPct, compounding: r.compounding });
    if (picked.has('dolar')) {
      if (quote?.buy && quote.sell) options.push({ id: 'dolar', label: `Dólar ${quote.kind}`, kind: 'dolar', dollar: { buyRate: quote.buy, sellRate: quote.sell, changePct: num(dollarChange) ?? 0 } });
    }
    if (!options.length) return { error: 'Elegí al menos una opción para comparar.' as const };
    try {
      return { capitalMinor, days: d, result: simulate({ capitalMinor, days: d, inflationMonthlyPct: infl, options }) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }, [capital, days, inflation, dollarChange, picked, quote, catalogs.rates.items]);

  if (quote === undefined) return <Screen><Loading /></Screen>;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Simulador' }} />
      <Banner tone="warn" icon="alert-circle-outline">
        Tasas versión {catalogs.rates.meta.dataVersion} · {HEALTH_LABEL[ratesHealth]}. Son datos de referencia: confirmá la tasa real con tu banco o broker.
      </Banner>

      <Card>
        <Field label="Capital en pesos" value={capital} onChangeText={setCapital} keyboardType="decimal-pad" />
        <Field label="Plazo en días" value={days} onChangeText={setDays} keyboardType="number-pad" />
        <Field
          label="Inflación mensual que suponés (%)"
          value={inflation}
          onChangeText={setInflation}
          keyboardType="decimal-pad"
          hint={ipc ? `Último IPC cargado (${ipc.month}): ${ipc.momPct}%. Podés cambiarlo.` : 'No tenemos datos de IPC cargados: escribí tu propio supuesto. No inventamos la inflación.'}
        />
      </Card>

      <SectionTitle>Qué comparar</SectionTitle>
      <ChipRow>
        {catalogs.rates.items.map((r) => <Chip key={r.id} label={`${r.name} ${r.tnaPct}%`} selected={picked.has(r.id)} onPress={() => toggle(r.id)} />)}
        <Chip label="Dólar" icon="logo-usd" selected={picked.has('dolar')} onPress={() => toggle('dolar')} />
      </ChipRow>

      {picked.has('dolar') ? (
        quote?.buy && quote.sell ? (
          <Card>
            <T variant="small">Dólar {quote.kind}: compra {quote.buy} / venta {quote.sell} · carga manual del {quote.asOf.slice(0, 10)}. Comprás a la punta vendedora y vendés a la compradora.</T>
            <Field label="Variación del dólar en el período (%) — escenario" value={dollarChange} onChangeText={setDollarChange} keyboardType="decimal-pad" hint="No sabemos cuánto va a variar. Probá escenarios: 0%, +10%, −5%…" />
          </Card>
        ) : (
          <Banner tone="warn" icon="alert-circle-outline">No hay cotización del dólar cargada. Cargala en Más → Cotización para incluirlo.</Banner>
        )
      ) : null}

      <SectionTitle>Resultado</SectionTitle>
      {'error' in out ? (
        <Banner tone="info" icon="information-circle-outline">{out.error}</Banner>
      ) : (
        <>
          <T variant="small">Con una inflación supuesta de {out.result.inflationPeriodPct}% en {out.days} días.</T>
          {out.result.results.map((r) => (
            <Card key={r.id}>
              <T variant="h2">{r.label}</T>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <View><T variant="small">Terminás con</T><T style={{ fontWeight: '700' }}>{fmt(r.finalMinor)}</T></View>
                <View style={{ alignItems: 'flex-end' }}><T variant="small">En pesos de hoy</T><T style={{ fontWeight: '700' }} color={r.beatsInflation ? palette.accent : palette.danger}>{fmt(r.realFinalMinor)}</T></View>
              </View>
              <T variant="small">Ganancia nominal: {fmt(r.gainMinor)} ({r.gainPct}%){r.tea !== undefined ? ` · TEA equivalente ${r.tea}%` : ''}</T>
              <Badge label={r.beatsInflation ? `Le gana a la inflación: ${r.realGainPct}% real` : `Pierde contra la inflación: ${r.realGainPct}% real`} tone={r.beatsInflation ? 'good' : 'bad'} />
            </Card>
          ))}
        </>
      )}
      <View style={{ height: SPACE.sm }} />
      <Disclaimer>Información educativa. No es asesoramiento financiero. Consultá con un asesor registrado en CNV. Es una proyección con supuestos tuyos: los rendimientos pasados no garantizan resultados futuros.</Disclaimer>
    </Screen>
  );
}
