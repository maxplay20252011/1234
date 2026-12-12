import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { saveProfile } from '@/core/db/repos';
import { minorToInput, parseAmount } from '@/core/money';
import type { FxKind, ProfileKind } from '@/core/types';
import { Banner, Button, Card, Chip, ChipRow, Field, Screen, T } from '@/components/ui';

const PROFILES: Array<{ value: ProfileKind; label: string }> = [
  { value: 'empleado', label: 'Empleado/a' },
  { value: 'monotributista', label: 'Monotributista' },
  { value: 'autonomo', label: 'Autónomo/a' },
  { value: 'jubilado', label: 'Jubilado/a' },
  { value: 'estudiante', label: 'Estudiante' },
];
const FX: Array<{ value: FxKind; label: string }> = [
  { value: 'oficial', label: 'Oficial' },
  { value: 'mep', label: 'MEP' },
  { value: 'blue', label: 'Blue' },
];

export default function Perfil() {
  const { db, profile, refresh } = useApp();
  const router = useRouter();
  const [kind, setKind] = useState<ProfileKind>(profile?.kind ?? 'empleado');
  const [cuit, setCuit] = useState(profile?.cuitLastDigit != null ? String(profile.cuitLastDigit) : '');
  const [income, setIncome] = useState(profile?.monthlyIncomeMinor ? minorToInput(profile.monthlyIncomeMinor) : '');
  const [fx, setFx] = useState<FxKind>(profile?.fxReference ?? 'oficial');

  async function save() {
    const digit = cuit.trim() === '' ? null : Number(cuit);
    if (digit !== null && (!Number.isInteger(digit) || cuit.trim().length !== 1)) return Alert.alert('CUIT', 'Escribí solo el último dígito (0 a 9).');
    const incomeMinor = income.trim() ? parseAmount(income) : null;
    if (income.trim() && (!incomeMinor || incomeMinor <= 0)) return Alert.alert('Ingreso inválido', 'Escribí un monto mayor a cero o dejalo vacío.');
    await saveProfile(db, { kind, cuitLastDigit: digit, baseCurrency: 'ARS', fxReference: fx, monthlyIncomeMinor: incomeMinor });
    await refresh();
    router.back();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Mi perfil' }} />
      <Banner icon="lock-closed-outline">Solo guardamos el último dígito de tu CUIT, no el número completo. Se usa para calcular tus fechas de vencimiento.</Banner>
      <Card>
        <T style={{ fontWeight: '700' }}>Tu situación</T>
        <ChipRow>{PROFILES.map((p) => <Chip key={p.value} label={p.label} selected={kind === p.value} onPress={() => setKind(p.value)} />)}</ChipRow>
        <Field label="Último dígito del CUIT/CUIL" value={cuit} onChangeText={(t) => setCuit(t.replace(/\D/g, '').slice(0, 1))} keyboardType="number-pad" placeholder="Opcional" />
        <Field label="Ingreso mensual neto (opcional)" value={income} onChangeText={setIncome} keyboardType="decimal-pad" hint="Lo usamos para calcular cuánto podés ahorrar este mes." />
        <T style={{ fontWeight: '700' }}>Dólar de referencia</T>
        <ChipRow>{FX.map((f) => <Chip key={f.value} label={f.label} selected={fx === f.value} onPress={() => setFx(f.value)} />)}</ChipRow>
        <Button title="Guardar" onPress={save} />
      </Card>
    </Screen>
  );
}
