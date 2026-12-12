import React from 'react';
import { useRouter } from 'expo-router';
import { useApp } from '@/core/AppContext';
import { setSetting } from '@/core/db/repos';
import { Card, Chip, ChipRow, Row, Screen, SectionTitle, T } from '@/components/ui';

const THEMES: Array<{ value: 'system' | 'light' | 'dark'; label: string }> = [
  { value: 'system', label: 'Automático' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
];

export default function Mas() {
  const { db, settings, refresh, profile } = useApp();
  const router = useRouter();
  const PROFILE_LABEL: Record<string, string> = { empleado: 'Empleado/a', monotributista: 'Monotributista', autonomo: 'Autónomo/a', jubilado: 'Jubilado/a', estudiante: 'Estudiante' };
  return (
    <Screen>
      <T variant="title">Más</T>
      <Card>
        <Row icon="person-outline" title="Mi perfil" subtitle={profile ? PROFILE_LABEL[profile.kind] : 'Sin completar'} onPress={() => router.push('/perfil')} />
        <Row icon="wallet-outline" title="Cuentas y tarjetas" onPress={() => router.push('/cuentas')} />
        <Row icon="grid-outline" title="Categorías y reglas" onPress={() => router.push('/categorias')} />
        <Row icon="speedometer-outline" title="Presupuestos" onPress={() => router.push('/presupuestos')} />
        <Row icon="logo-usd" title="Cotización del dólar" onPress={() => router.push('/cotizacion')} />
      </Card>

      <SectionTitle>Apariencia</SectionTitle>
      <Card>
        <ChipRow>
          {THEMES.map((t) => <Chip key={t.value} label={t.label} selected={settings.theme === t.value} onPress={async () => { await setSetting(db, 'theme', t.value); await refresh(); }} />)}
        </ChipRow>
      </Card>

      <SectionTitle>Privacidad y datos</SectionTitle>
      <Card>
        <Row icon="lock-closed-outline" title="Seguridad (PIN y huella)" onPress={() => router.push('/seguridad')} />
        <Row icon="folder-open-outline" title="Mis datos: exportar o borrar" onPress={() => router.push('/datos')} />
        <Row icon="library-outline" title="Datos y fuentes" subtitle="Versiones y estado de promos, tasas y fechas" onPress={() => router.push('/catalogos')} />
        <Row icon="document-text-outline" title="Privacidad y avisos legales" onPress={() => router.push('/legal')} />
      </Card>
      <T variant="small">PlataClara · versión de prueba (Fase 1)</T>
    </Screen>
  );
}
