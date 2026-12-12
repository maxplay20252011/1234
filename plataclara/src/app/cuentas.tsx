import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Stack } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { addAccount, addPaymentMethod, archiveAccount, deletePaymentMethod, listAccounts, listPaymentMethods } from '@/core/db/repos';
import type { Account } from '@/core/types';
import { Banner, Button, Card, Chip, ChipRow, Field, Loading, Row, Screen, SectionTitle, T } from '@/components/ui';

const ACCOUNT_TYPES: Array<{ value: Account['type']; label: string }> = [
  { value: 'banco', label: 'Cuenta bancaria' },
  { value: 'billetera', label: 'Billetera virtual' },
  { value: 'tarjeta_credito', label: 'Tarjeta de crédito' },
  { value: 'tarjeta_debito', label: 'Tarjeta de débito' },
  { value: 'efectivo', label: 'Efectivo' },
];

export default function Cuentas() {
  const { db, refresh } = useApp();
  const { data, reload } = useLoad(async () => ({ accounts: await listAccounts(db), methods: await listPaymentMethods(db) }));
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<Account['type']>('banco');
  const [pmKind, setPmKind] = useState<'tarjeta' | 'billetera'>('tarjeta');
  const [pmIssuer, setPmIssuer] = useState('');
  const [pmBrand, setPmBrand] = useState('');

  if (!data) return <Screen><Loading /></Screen>;

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Cuentas y tarjetas' }} />
      <SectionTitle>Mis cuentas</SectionTitle>
      <Card>
        {data.accounts.map((a) => (
          <Row key={a.id} icon="wallet-outline" title={a.name} subtitle={ACCOUNT_TYPES.find((t) => t.value === a.type)?.label}
            right={a.id === 'acc_efectivo' ? undefined : <Button title="Quitar" variant="ghost" onPress={() => Alert.alert('¿Quitar esta cuenta?', 'Sus movimientos se conservan.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Quitar', style: 'destructive', onPress: async () => { await archiveAccount(db, a.id); reload(); } }])} />} />
        ))}
      </Card>
      <Card>
        <Field label="Nueva cuenta" value={accName} onChangeText={setAccName} placeholder="Ej: Cuenta sueldo" />
        <ChipRow>{ACCOUNT_TYPES.map((t) => <Chip key={t.value} label={t.label} selected={accType === t.value} onPress={() => setAccType(t.value)} />)}</ChipRow>
        <Button title="Agregar cuenta" disabled={!accName.trim()} onPress={async () => { await addAccount(db, { name: accName.trim(), type: accType, issuer: null, currency: 'ARS', closingDay: null, dueDay: null }); setAccName(''); reload(); }} />
      </Card>

      <SectionTitle>Mis tarjetas y billeteras</SectionTitle>
      <Banner icon="pricetag-outline">Declará solo lo que realmente tenés: con esto buscamos promos para tus gastos. Escribí el banco o billetera como figura en la promo (ej: «Banco Ejemplo»).</Banner>
      <Card>
        {data.methods.length === 0 ? <T variant="small">Todavía no cargaste ninguna.</T> : null}
        {data.methods.map((m) => (
          <Row key={m.id} icon={m.kind === 'tarjeta' ? 'card-outline' : 'phone-portrait-outline'} title={`${m.issuer}${m.brand ? ` ${m.brand}` : ''}`} subtitle={m.kind === 'tarjeta' ? 'Tarjeta' : 'Billetera'}
            right={<Button title="Quitar" variant="ghost" onPress={async () => { await deletePaymentMethod(db, m.id); await refresh(); reload(); }} />} />
        ))}
      </Card>
      <Card>
        <ChipRow>
          <Chip label="Tarjeta" selected={pmKind === 'tarjeta'} onPress={() => setPmKind('tarjeta')} />
          <Chip label="Billetera" selected={pmKind === 'billetera'} onPress={() => setPmKind('billetera')} />
        </ChipRow>
        <Field label="Banco o billetera" value={pmIssuer} onChangeText={setPmIssuer} placeholder="Ej: Banco Ejemplo" />
        {pmKind === 'tarjeta' ? <Field label="Marca (opcional)" value={pmBrand} onChangeText={setPmBrand} placeholder="Visa, Mastercard…" /> : null}
        <Button title="Agregar" disabled={!pmIssuer.trim()} onPress={async () => { await addPaymentMethod(db, { kind: pmKind, issuer: pmIssuer.trim(), brand: pmKind === 'tarjeta' && pmBrand.trim() ? pmBrand.trim() : null, tier: null }); setPmIssuer(''); setPmBrand(''); await refresh(); reload(); }} />
      </Card>
    </Screen>
  );
}
