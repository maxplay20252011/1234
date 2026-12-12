import React from 'react';
import { Stack } from 'expo-router';
import { Card, Screen, T } from '@/components/ui';

export default function Legal() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Privacidad y avisos' }} />
      <Card>
        <T variant="h2">Tus datos</T>
        <T variant="small">Todo lo que cargás (movimientos, cuentas, presupuestos, perfil) se guarda cifrado en este teléfono. PlataClara no tiene servidores ni cuentas de usuario y no incluye analítica ni publicidad.</T>
        <T variant="small">Nunca te pedimos ni guardamos contraseñas del banco, de ARCA ni de brokers. Si en el futuro se sumara algo que envíe datos a un tercero, te lo vamos a pedir de forma explícita y vas a poder decir que no.</T>
        <T variant="small">Según la Ley 25.326 de Protección de los Datos Personales podés acceder, rectificar y suprimir tus datos: desde Más → Mis datos podés exportarlos y borrarlos.</T>
      </Card>
      <Card>
        <T variant="h2">Lo que PlataClara no es</T>
        <T variant="small">Información educativa. No es asesoramiento financiero, impositivo ni legal. Consultá con un asesor registrado en CNV y con un contador matriculado antes de tomar decisiones.</T>
        <T variant="small">No está afiliada a bancos, billeteras, ARCA ni a ningún organismo. Los beneficios, tasas, tarifas y fechas mostrados son referencias que pueden estar desactualizadas: confirmá siempre en la fuente oficial.</T>
        <T variant="small">Las proyecciones (simulador, ahorro estimado) usan supuestos y datos pasados; no garantizan resultados futuros.</T>
      </Card>
      <Card>
        <T variant="h2">Datos de ejemplo</T>
        <T variant="small">Esta versión incluye datos de ejemplo para promos, tasas, tarifas y vencimientos. Están marcados como tales en la app. Antes de usarla en serio hay que cargarlos y verificarlos contra las fuentes oficiales (ver Datos y fuentes).</T>
      </Card>
    </Screen>
  );
}
