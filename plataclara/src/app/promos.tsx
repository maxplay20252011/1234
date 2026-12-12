import React from 'react';
import { Linking, View } from 'react-native';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { listCategories, listPaymentMethods, listTxns } from '@/core/db/repos';
import { formatShortDate, monthEnd, monthKey, monthStart, todayISO, addMonthsToKey } from '@/core/dates';
import { catalogHealth, HEALTH_LABEL } from '@/core/data/catalog';
import { methodMatches, promoActiveOn } from '@/modules/ahorro/domain/promos';
import { Badge, Banner, Button, Card, Disclaimer, Loading, Screen, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

export default function Promos() {
  const { db, catalogs, fmt, palette } = useApp();
  const today = todayISO();
  const { data } = useLoad(async () => {
    const [methods, categories] = await Promise.all([listPaymentMethods(db), listCategories(db)]);
    return { methods, categories };
  });
  if (!data) return <Screen><Loading /></Screen>;

  const meta = catalogs.promos.meta;
  const health = catalogHealth(meta, today);
  const catName = (key: string) => data.categories.find((c) => c.key === key)?.name ?? key;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Promos y descuentos' }} />
      <Banner tone={health === 'verificado' ? 'good' : 'warn'} icon="information-circle-outline">
        Catálogo versión {meta.dataVersion} · {HEALTH_LABEL[health]}. Fuente: {meta.source.name}. {meta.note ?? ''} Confirmá siempre las condiciones con el emisor.
      </Banner>
      {catalogs.promos.items.map((p) => {
        const mine = data.methods.some((m) => methodMatches(p, m));
        const active = promoActiveOn(p, today);
        return (
          <Card key={p.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.sm }}>
              <T variant="h2" style={{ flex: 1 }}>{p.title}</T>
              <T style={{ fontWeight: '800' }} color={palette.accent}>{p.percent}%</T>
            </View>
            <T variant="small">{p.issuer} · {p.kind === 'reintegro' ? 'Reintegro' : 'Descuento'} · {p.method.kind === 'tarjeta' ? 'Tarjeta' : 'Billetera'}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm }}>
              <Badge label={mine ? 'Tenés el medio de pago' : 'No lo tenés cargado'} tone={mine ? 'good' : 'neutral'} />
              <Badge label={active ? 'Vigente' : 'Fuera de vigencia'} tone={active ? 'good' : 'bad'} />
            </View>
            <T variant="small">
              {p.capMinor ? `Tope: ${fmt(p.capMinor)} por ${p.capPeriod === 'operacion' ? 'operación' : p.capPeriod === 'dia' ? 'día' : p.capPeriod}. ` : 'Sin tope informado. '}
              {p.minSpendMinor ? `Compra mínima: ${fmt(p.minSpendMinor)}. ` : ''}
              {p.daysOfWeek ? `Días: ${p.daysOfWeek.map((d) => DOW[d]).join(', ')}. ` : 'Todos los días. '}
              {p.categoryKeys.length ? `Rubros: ${p.categoryKeys.map(catName).join(', ')}.` : ''}
            </T>
            <T variant="small">Vigencia: {formatShortDate(p.validFrom)} al {formatShortDate(p.validTo)}</T>
            {p.conditions ? <T variant="small" color={palette.muted}>{p.conditions}</T> : null}
            <T variant="small" color={palette.muted}>Fuente: {p.source.name}{p.source.url ? ` · ${p.source.url}` : ''}</T>
            {p.source.url ? <Button title="Ver fuente" variant="ghost" icon="open-outline" onPress={() => Linking.openURL(p.source.url!)} /> : null}
          </Card>
        );
      })}
      <Disclaimer>Las promos cambian seguido y pueden tener condiciones que acá no figuran. PlataClara no está afiliada a ningún banco ni billetera.</Disclaimer>
    </Screen>
  );
}
