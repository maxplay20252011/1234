import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { listCategories, setActionState } from '@/core/db/repos';
import { monthKey, monthLabel, todayISO } from '@/core/dates';
import { catalogHealth, HEALTH_LABEL, type CatalogHealth } from '@/core/data/catalog';
import { computeSavings } from '@/modules/ahorro/service';
import { Badge, Banner, Button, Card, Empty, Loading, Row, Screen, SectionTitle, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

const TONE: Record<CatalogHealth, 'good' | 'warn' | 'bad' | 'neutral'> = { verificado: 'good', sin_verificar: 'warn', vencido: 'bad', ejemplo: 'warn' };
const CONF: Record<string, string> = { alta: 'Confianza alta', media: 'Confianza media', baja: 'Estimación aproximada' };

export default function Ahorro() {
  const { db, catalogs, fmt, palette } = useApp();
  const router = useRouter();
  const today = todayISO();
  const period = monthKey(today);
  const { data, reload, loading } = useLoad(async () => {
    const categories = await listCategories(db);
    return computeSavings(db, { today, catalogs, categories, format: (m) => fmt(m) });
  });

  if (loading && !data) return <Screen><Loading /></Screen>;
  if (!data) return <Screen><Banner tone="bad">No pudimos calcular tu guía de ahorro.</Banner></Screen>;

  const promoHealth = catalogHealth(catalogs.promos.meta, today);
  const mark = async (key: string, status: 'hecha' | 'descartada') => {
    await setActionState(db, key, period, status);
    reload();
  };

  return (
    <Screen>
      <View style={{ gap: SPACE.xs }}>
        <T variant="title">Ahorro</T>
        <T variant="small">Calculado con tus gastos de {monthLabel(data.refMonth)}{data.partial ? ' (el mes todavía no terminó)' : ''}.</T>
      </View>

      {promoHealth !== 'verificado' ? (
        <Banner tone="warn" icon="alert-circle-outline">
          Las promos cargadas son «{HEALTH_LABEL[promoHealth].toLowerCase()}». Los montos son orientativos: confirmá cada beneficio en la app o web del banco o billetera antes de contar con él.
        </Banner>
      ) : null}

      <SectionTitle>Tu guía de este mes</SectionTitle>
      {data.guide.length === 0 ? (
        <Empty
          icon="leaf-outline"
          title="Todavía no hay acciones para recomendarte"
          text={!data.hasData ? 'Cargá o importá tus gastos para que podamos buscar oportunidades reales.' : !data.hasMethods ? 'Declará tus tarjetas y billeteras para cruzarlas con las promos.' : 'Con los datos actuales no encontramos nada que valga la pena. No inventamos acciones.'}
          action={!data.hasData ? <Button title="Importar movimientos" onPress={() => router.push('/importar')} /> : !data.hasMethods ? <Button title="Cargar mis tarjetas" onPress={() => router.push('/cuentas')} /> : undefined}
        />
      ) : (
        <>
          {data.guide.map((a, i) => (
            <Card key={a.key}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: SPACE.md }}>
                <View style={{ flex: 1, gap: SPACE.xs }}>
                  <T variant="small" color={palette.muted}>Acción {i + 1}</T>
                  <T variant="h2">{a.title}</T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T style={{ fontWeight: '800' }} color={palette.accent}>{fmt(a.monthlyImpactMinor)}</T>
                  <T variant="small">por mes</T>
                </View>
              </View>
              <T variant="small">{a.detail}</T>
              <Badge label={CONF[a.confidence]} tone={a.confidence === 'alta' ? 'good' : a.confidence === 'media' ? 'neutral' : 'warn'} />
              <View style={{ flexDirection: 'row', gap: SPACE.sm }}>
                <View style={{ flex: 1 }}><Button title="Ya lo hice" variant="secondary" onPress={() => mark(a.key, 'hecha')} /></View>
                <View style={{ flex: 1 }}><Button title="No me sirve" variant="ghost" onPress={() => mark(a.key, 'descartada')} /></View>
              </View>
            </Card>
          ))}
          <T variant="small">Impacto total estimado: {fmt(data.guideImpactMinor)} por mes. Es una proyección con tus gastos pasados, no una garantía.</T>
        </>
      )}

      <SectionTitle>Explorá</SectionTitle>
      <Card>
        <Row icon="pricetags-outline" title="Promos y descuentos" subtitle="Qué te conviene según cómo pagás" right={<Badge label={HEALTH_LABEL[promoHealth]} tone={TONE[promoHealth]} />} onPress={() => router.push('/promos')} />
        <Row icon="bulb-outline" title="Ideas para ahorrar" subtitle="Suscripciones, gastos hormiga, reto semanal y alcancía" onPress={() => router.push('/ideas')} />
        <Row icon="swap-horizontal-outline" title="Comparador de tarifas" subtitle="Celular, internet y más" onPress={() => router.push('/tarifas')} />
        <Row icon="trending-up-outline" title="Simulador" subtitle="Plazo fijo, dólar o FCI, siempre contra la inflación" onPress={() => router.push('/simulador')} />
      </Card>
    </Screen>
  );
}
