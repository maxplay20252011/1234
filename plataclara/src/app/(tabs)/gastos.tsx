import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { listCategories, listTxns } from '@/core/db/repos';
import { addMonthsToKey, formatShortDate, monthEnd, monthKey, monthLabel, monthStart, parseISO, todayISO } from '@/core/dates';
import { amountInBase, type Category, type Txn } from '@/core/types';
import { Button, Card, Chip, ChipRow, Empty, Field, Icon, Loading, Row, Screen, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

export default function Gastos() {
  const { db, palette, fmt, baseCurrency } = useApp();
  const router = useRouter();
  const [month, setMonth] = useState(monthKey(todayISO()));
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string | null | undefined>(undefined);

  const { data, loading } = useLoad(async () => {
    const [categories, txns] = await Promise.all([listCategories(db), listTxns(db, { from: monthStart(month), to: monthEnd(month), search: search.trim() || undefined, categoryId: catFilter })]);
    return { categories, txns };
  }, [month, search, catFilter]);

  const cats = useMemo(() => new Map((data?.categories ?? []).map((c) => [c.id, c])), [data]);
  const totals = useMemo(() => {
    let spent = 0;
    let income = 0;
    for (const t of data?.txns ?? []) {
      const v = amountInBase(t, baseCurrency);
      if (v === null) continue;
      if (t.kind === 'gasto') spent += v;
      else if (t.kind === 'ingreso') income += v;
    }
    return { spent, income };
  }, [data, baseCurrency]);

  const groups = useMemo(() => {
    const m = new Map<string, Txn[]>();
    for (const t of data?.txns ?? []) m.set(t.occurredOn, [...(m.get(t.occurredOn) ?? []), t]);
    return [...m.entries()];
  }, [data]);

  const isCurrent = month === monthKey(todayISO());

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityLabel="Mes anterior" onPress={() => setMonth(addMonthsToKey(month, -1))} hitSlop={12}><Icon name="chevron-back" size={26} /></Pressable>
        <T variant="h2">{monthLabel(month)}</T>
        <Pressable accessibilityLabel="Mes siguiente" disabled={isCurrent} onPress={() => setMonth(addMonthsToKey(month, 1))} hitSlop={12}><Icon name="chevron-forward" size={26} color={isCurrent ? palette.border : palette.text} /></Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: SPACE.md }}>
        <Card style={{ flex: 1 }}><T variant="small">Gastaste</T><T variant="title">{fmt(totals.spent)}</T></Card>
        <Card style={{ flex: 1 }}><T variant="small">Cobraste</T><T variant="title" color={palette.accent}>{fmt(totals.income)}</T></Card>
      </View>

      <View style={{ flexDirection: 'row', gap: SPACE.md }}>
        <View style={{ flex: 1 }}><Button title="Agregar" icon="add" onPress={() => router.push('/gasto')} /></View>
        <View style={{ flex: 1 }}><Button title="Importar" icon="document-text-outline" variant="secondary" onPress={() => router.push('/importar')} /></View>
      </View>
      <ChipRow>
        <Chip label="Presupuestos" icon="speedometer-outline" onPress={() => router.push('/presupuestos')} />
        <Chip label="Categorías" icon="pricetags-outline" onPress={() => router.push('/categorias')} />
        <Chip label="Cuentas y tarjetas" icon="card-outline" onPress={() => router.push('/cuentas')} />
      </ChipRow>

      <Field label="Buscar" value={search} onChangeText={setSearch} placeholder="Comercio o nota" returnKeyType="search" />
      <ChipRow>
        <Chip label="Todas" selected={catFilter === undefined} onPress={() => setCatFilter(undefined)} />
        <Chip label="Sin categoría" selected={catFilter === null} onPress={() => setCatFilter(null)} />
        {(data?.categories ?? []).filter((c) => c.kind === 'gasto').map((c: Category) => (
          <Chip key={c.id} label={c.name} selected={catFilter === c.id} onPress={() => setCatFilter(c.id)} />
        ))}
      </ChipRow>

      {loading && !data ? <Loading /> : null}
      {data && data.txns.length === 0 ? <Empty icon="receipt-outline" title="Sin movimientos" text="No hay nada cargado para este mes con estos filtros." /> : null}

      {groups.map(([date, list]) => (
        <View key={date} style={{ gap: SPACE.xs }}>
          <T variant="small" style={{ fontWeight: '700' }}>{formatShortDate(date)} · {parseISO(date).d}</T>
          <Card style={{ paddingVertical: SPACE.sm }}>
            {list.map((t) => {
              const c = t.categoryId ? cats.get(t.categoryId) : undefined;
              const sign = t.kind === 'ingreso' ? '+' : t.kind === 'gasto' ? '−' : '';
              return (
                <Row
                  key={t.id}
                  icon={t.kind === 'transf_interna' ? 'swap-horizontal-outline' : c?.icon ?? 'help-circle-outline'}
                  title={t.merchant || c?.name || 'Sin descripción'}
                  subtitle={t.kind === 'transf_interna' ? 'Transferencia interna (no cuenta como gasto)' : c?.name ?? 'Sin categoría'}
                  onPress={() => router.push({ pathname: '/gasto', params: { id: t.id } })}
                  right={<T style={{ fontWeight: '700', color: t.kind === 'ingreso' ? palette.accent : palette.text }}>{sign} {fmt(t.amountMinor, t.currency)}</T>}
                />
              );
            })}
          </Card>
        </View>
      ))}
    </Screen>
  );
}
