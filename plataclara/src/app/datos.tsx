import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useApp } from '@/core/AppContext';
import { exportAll, wipeAll } from '@/core/db/repos';
import { cancelAllReminders } from '@/core/notifications';
import { Banner, Button, Card, Screen, T } from '@/components/ui';

export default function Datos() {
  const { db } = useApp();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function doExport() {
    setBusy(true);
    try {
      const data = await exportAll(db);
      const file = new File(Paths.cache, `plataclara-datos-${new Date().toISOString().slice(0, 10)}.json`);
      if (file.exists) file.delete();
      file.create();
      file.write(JSON.stringify({ app: 'PlataClara', exportedAt: new Date().toISOString(), data }, null, 2));
      if (!(await Sharing.isAvailableAsync())) return Alert.alert('No se puede compartir', 'Este dispositivo no permite compartir archivos.');
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Exportar mis datos' });
    } catch (e) {
      Alert.alert('No pudimos exportar', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmWipe() {
    Alert.alert('¿Borrar todos tus datos?', 'Se eliminan movimientos, cuentas, presupuestos y ajustes de este teléfono. No se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar todo',
        style: 'destructive',
        onPress: async () => {
          await wipeAll(db);
          await cancelAllReminders();
          router.replace('/');
        },
      },
    ]);
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Mis datos' }} />
      <Card>
        <T variant="h2">Exportar</T>
        <T variant="small">Genera un archivo JSON con todo lo que guardaste. Ese archivo NO está cifrado: guardalo en un lugar seguro y no lo mandes por canales que no controlás.</T>
        <Button title="Exportar mis datos" icon="download-outline" onPress={doExport} loading={busy} />
      </Card>
      <Card>
        <T variant="h2">Borrar</T>
        <T variant="small">Elimina todos tus datos de este teléfono (derecho de supresión, Ley 25.326). El PIN y la clave de cifrado se mantienen; para quitar el PIN usá Seguridad.</T>
        <Button title="Borrar todos mis datos" variant="danger" onPress={confirmWipe} />
      </Card>
      <Banner icon="shield-checkmark-outline">PlataClara no envía tus datos a ningún servidor. Todo vive cifrado en este teléfono.</Banner>
    </Screen>
  );
}
