import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { deleteBudget, listBudgets, listCategories, listTxns, upsertBudget } from '@/core/db/repos';
import { minorToInput, parseAmount } from '@/core/money';
import { monthEnd, monthKey, monthStart, todayISO } from '@/core/dates';
import { budgetOverview, spendByCategory } from '@/modules/gastos/domain/budget';
import { Banner, Button, Card, Chip, ChipRow, Empty, Field, Loading, ProgressBar, Screen, SectionTitle, T } from '@/components/ui';
import { SPACE } from '@/core/theme';

export default function Presupuestos() {
  const { db, palette, fmt, baseCurrency } = useApp();
  const { data, reload } = useLoad(async () => {
    const month = monthKey(todayISO());
    const [categories, budgets, txns] = await Promise.all([listCategories(db), listBudgets(db), listTxns(db, { from: monthStart(month), to: monthEnd(month) })]);
    return { categories, budgets, lines: budgetOverview(budgets, spendByCategory(txns, month, baseCurrency)) };
  });
  const [editing, setEditing] = useState<string | null>(null); // categoryId
  const [limit, setLimit] = useState('');
  const [alertPct, setAlertPct] = useState(80);

  if (!data) return <Screen><Loading /></Screen>;
  const catName = (id: string) => data.categories.find((c) => c.id === id)?.name ?? 'Categoría';
  const free = data.categories.filter((c) => c.kind === 'gasto' && !data.budgets.some((b) => b.categoryId === c.id));

  const startEdit = (categoryId: string, current?: { limitMinor: number; alertPct: number }) => {
    setEditing(categoryId);
    setLimit(current ? minorToInput(current.limitMinor) : '');
    setAlertPct(current?.alertPct ?? 80);
  };

  async function save() {
    const minor = parseAmount(limit);
    if (!editing || !minor || minor <= 0) return Alert.alert('Monto inválido', 'Escribí el límite mensual.');
    await upsertBudget(db, { categoryId: editing, limitMinor: minor, alertPct });
    setEditing(null);
    reload();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Presupuestos' }} />
      <Banner icon="notifications-outline">Te avisamos en la app cuando una categoría llega al porcentaje que elijas y cuando te pasás del límite del mes.</Banner>
      {data.lines.length === 0 && !editing ? <Empty icon="speedometer-outline" title="Sin presupuestos" text="Poné un límite mensual a las categorías donde más se te va la plata." /> : null}

      {data.lines.map((b) => (
        <Card key={b.categoryId} onPress={() => startEdit(b.categoryId, { limitMinor: b.limitMinor, alertPct: data.budgets.find((x) => x.categoryId === b.categoryId)?.alertPct ?? 80 })}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T style={{ fontWeight: '700' }}>{catName(b.categoryId)}</T>
            <T variant="small">{fmt(b.spentMinor)} de {fmt(b.limitMinor)}</T>
          </View>
          <ProgressBar pct={b.pct} tone={b.state === 'pasado' ? 'bad' : b.state === 'cerca' ? 'warn' : 'good'} />
          <T variant="small" color={b.state === 'pasado' ? palette.danger : undefined}>
            {b.state === 'pasado' ? `Te pasaste ${fmt(b.overMinor)}` : `Te quedan ${fmt(b.remainingMinor)}`}
          </T>
        </Card>
      ))}

      {editing ? (
        <Card>
          <T variant="h2">{catName(editing)}</T>
          <Field label="Límite mensual" value={limit} onChangeText={setLimit} keyboardType="decimal-pad" autoFocus />
          <T variant="small" style={{ fontWeight: '700' }}>Avisarme al llegar a</T>
          <ChipRow>{[70, 80, 90].map((p) => <Chip key={p} label={`${p}%`} selected={alertPct === p} onPress={() => setAlertPct(p)} />)}</ChipRow>
          <Button title="Guardar" onPress={save} />
          {data.budgets.some((b) => b.categoryId === editing) ? <Button title="Quitar presupuesto" variant="danger" onPress={async () => { await deleteBudget(db, editing); setEditing(null); reload(); }} /> : null}
          <Button title="Cancelar" variant="ghost" onPress={() => setEditing(null)} />
        </Card>
      ) : (
        <>
          <SectionTitle>Agregar presupuesto</SectionTitle>
          <ChipRow>{free.map((c) => <Chip key={c.id} label={c.name} icon={c.icon} onPress={() => startEdit(c.id)} />)}</ChipRow>
        </>
      )}
    </Screen>
  );
}
