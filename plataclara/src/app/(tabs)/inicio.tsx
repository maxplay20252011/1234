import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { listBudgets, listCategories, listRecurring, listTxns, deadlineStates } from '@/core/db/repos';
import { addMonthsToKey, formatLongDate, monthEnd, monthKey, monthLabel, monthStart, todayISO } from '@/core/dates';
import { Banner, Button, Card, Loading, ProgressBar, Row, Screen, SectionTitle, T, Badge } from '@/components/ui';
import { computeHero, type Hero } from '@/modules/inicio/domain/monthSummary';
import { computeSavings, type SavingsSnapshot } from '@/modules/ahorro/service';
import { budgetOverview, spendByCategory } from '@/modules/gastos/domain/budget';
import { generateDeadlines, type Deadline } from '@/modules/impuestos/domain/vencimientos';
import { addDays } from '@/core/dates';
import { SPACE } from '@/core/theme';
import type { Category } from '@/core/types';

interface Data {
  hero: Hero;
  snap: SavingsSnapshot;
  categories: Category[];
  budgetLines: ReturnType<typeof budgetOverview>;
  next: Deadline | null;
  hasAnyTxn: boolean;
}

const HERO_COPY: Record<Hero['state'], string> = {
  positivo: 'según tus ingresos y tu ritmo de gasto',
  justo: 'estás llegando justo a fin de mes',
  negativo: 'a este ritmo te pasás de tus ingresos',
  sin_ingreso: 'contanos cuánto cobrás para calcularlo',
};

export default function Inicio() {
  const { db, palette, fmt, profile, catalogs, baseCurrency } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const { data, loading, error } = useLoad<Data>(async () => {
    const today = todayISO();
    const month = monthKey(today);
    const [categories, txns, recurring, budgets, states] = await Promise.all([
      listCategories(db),
      listTxns(db, { from: monthStart(addMonthsToKey(month, -1)), to: monthEnd(month) }),
      listRecurring(db),
      listBudgets(db),
      deadlineStates(db),
    ]);
    const hero = computeHero({ today, txns, categories, monthlyIncomeMinor: profile?.monthlyIncomeMinor ?? null, recurring, base: baseCurrency });
    const snap = await computeSavings(db, { today, catalogs, categories, format: (m) => fmt(m) });
    const budgetLines = budgetOverview(budgets, spendByCategory(txns, month, baseCurrency)).filter((b) => b.state !== 'ok').slice(0, 2);
    let next: Deadline | null = null;
    if (profile) {
      const holidays = new Set(catalogs.feriados.items.map((h) => h.date));
      const { deadlines } = generateDeadlines(catalogs.vencimientos.items, { from: today, to: addDays(today, 60), profile: profile.kind, cuitDigit: profile.cuitLastDigit, holidays });
      next = deadlines.find((d) => !states.has(d.id)) ?? null;
    }
    return { hero, snap, categories, budgetLines, next, hasAnyTxn: txns.length > 0 };
  }, [profile?.monthlyIncomeMinor, profile?.kind, profile?.cuitLastDigit]);

  if (loading && !data) return <Screen><Loading /></Screen>;
  if (error || !data) return <Screen><Banner tone="bad">No pudimos cargar el panel. {error}</Banner></Screen>;

  const { hero, snap, budgetLines, next, categories } = data;
  const color = hero.state === 'positivo' ? palette.accent : hero.state === 'justo' ? palette.warn : hero.state === 'negativo' ? palette.danger : palette.text;
  const month = monthKey(todayISO());
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Categoría';

  return (
    <Screen>
      <View style={{ paddingTop: SPACE.xl }}>
        <T variant="small">{monthLabel(month)}</T>
      </View>

      <Card style={{ gap: SPACE.sm, paddingVertical: SPACE.xl }}>
        <T variant="h2">Cuánto podés ahorrar este mes</T>
        {hero.amountMinor === null ? (
          <>
            <T variant="hero" color={palette.muted}>—</T>
            <T>{HERO_COPY.sin_ingreso}</T>
            <Button title="Cargar mi ingreso" onPress={() => router.push('/perfil')} />
          </>
        ) : (
          <>
            <T variant="hero" color={color} style={{ marginVertical: SPACE.xs }}>{fmt(Math.max(0, hero.amountMinor))}</T>
            <T>
              {hero.state === 'negativo' ? `A este ritmo te pasás por ${fmt(-hero.amountMinor)}.` : HERO_COPY[hero.state].replace(/^./, (c) => c.toUpperCase()) + '.'}
            </T>
            {snap.guideImpactMinor > 0 ? (
              <Banner tone="good" icon="sparkles-outline">
                Si aplicás tus acciones de ahorro, podrías sumar unos {fmt(snap.guideImpactMinor)} más por mes.
              </Banner>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE.sm }}>
              <Badge label={`Estimación · confianza ${hero.confidence}`} tone={hero.confidence === 'alta' ? 'good' : hero.confidence === 'media' ? 'warn' : 'neutral'} />
              <Button title={open ? 'Ocultar cuentas' : 'Ver cómo se calcula'} variant="ghost" onPress={() => setOpen(!open)} />
            </View>
            {open ? (
              <View style={{ gap: 6 }}>
                <Line label="Ingreso del mes" value={fmt(hero.breakdown.incomeMinor)} />
                <Line label="− Gastos fijos" value={fmt(hero.breakdown.fixedMinor)} />
                <Line label={`− Gastos variables (llevás ${fmt(hero.breakdown.variableSoFarMinor)}, proyectado al cierre)`} value={fmt(hero.breakdown.variableProjectedMinor)} />
                <T variant="small">Día {hero.breakdown.daysElapsed} de {hero.breakdown.daysInMonth}. Es una proyección: cuantos más gastos cargues, más precisa.</T>
              </View>
            ) : null}
            {hero.skippedNoFx > 0 ? <Banner tone="warn" icon="alert-circle-outline">Hay {hero.skippedNoFx} gasto(s) en dólares sin cotización: no están sumados. Cargá la cotización en Más.</Banner> : null}
          </>
        )}
      </Card>

      {!data.hasAnyTxn ? (
        <Card>
          <T variant="h2">Empecemos por tus gastos</T>
          <T variant="small">Cargá uno a mano o importá el resumen de tu banco (CSV).</T>
          <Button title="Cargar un gasto" onPress={() => router.push('/gasto')} icon="add" />
          <Button title="Importar resumen" variant="secondary" onPress={() => router.push('/importar')} icon="document-text-outline" />
        </Card>
      ) : null}

      <SectionTitle action={<Button title="Ver todo" variant="ghost" onPress={() => router.push('/(tabs)/ahorro')} />}>Tus acciones del mes</SectionTitle>
      {snap.guide.length === 0 ? (
        <Card>
          <T variant="small">
            {!snap.hasData ? 'Cargá gastos para que armemos tu guía de ahorro.' : !snap.hasMethods ? 'Contanos qué tarjetas y billeteras tenés y buscamos promos para tus gastos reales.' : 'Por ahora no encontramos acciones con impacto. A medida que cargues más datos, aparecen.'}
          </T>
          {snap.hasData && !snap.hasMethods ? <Button title="Agregar mis tarjetas" variant="secondary" onPress={() => router.push('/cuentas')} /> : null}
        </Card>
      ) : (
        snap.guide.map((a, i) => (
          <Card key={a.key} onPress={() => router.push('/(tabs)/ahorro')}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.md }}>
              <T style={{ flex: 1, fontWeight: '700' }}>{i + 1}. {a.title}</T>
              <T style={{ color: palette.accent, fontWeight: '800' }}>{fmt(a.monthlyImpactMinor)}</T>
            </View>
            <T variant="small" numberOfLines={3}>{a.detail}</T>
          </Card>
        ))
      )}

      {budgetLines.length > 0 ? (
        <>
          <SectionTitle action={<Button title="Presupuestos" variant="ghost" onPress={() => router.push('/presupuestos')} />}>Ojo con estos presupuestos</SectionTitle>
          <Card>
            {budgetLines.map((b) => (
              <View key={b.categoryId} style={{ gap: 6, marginBottom: SPACE.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T style={{ fontWeight: '600' }}>{catName(b.categoryId)}</T>
                  <T color={b.state === 'pasado' ? palette.danger : palette.warn} style={{ fontWeight: '700' }}>{b.state === 'pasado' ? `Te pasaste ${fmt(b.overMinor)}` : `${Math.round(b.pct)}% usado`}</T>
                </View>
                <ProgressBar pct={b.pct} tone={b.state === 'pasado' ? 'bad' : 'warn'} />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {next ? (
        <>
          <SectionTitle>Próximo vencimiento</SectionTitle>
          <Card onPress={() => router.push('/(tabs)/vencimientos')}>
            <Row icon="calendar-outline" title={next.name} subtitle={formatLongDate(next.dueDate)} />
            {catalogs.vencimientos.meta.status !== 'verified' ? <T variant="small">Fecha sin verificar: confirmala en ARCA.</T> : null}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.md }}>
      <T variant="small" style={{ flex: 1 }}>{label}</T>
      <T variant="small" style={{ fontWeight: '700' }}>{value}</T>
    </View>
  );
}
