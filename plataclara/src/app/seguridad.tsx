import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Stack } from 'expo-router';
import { useLoad } from '@/core/hooks';
import { biometricAvailable, biometricEnabled, disableLock, isLockEnabled, setBiometric, setPin, verifyPin } from '@/core/security/lock';
import { isValidPinFormat, isWeakPin } from '@/core/security/lockPolicy';
import { Banner, Button, Card, Field, Loading, Row, Screen, T } from '@/components/ui';

export default function Seguridad() {
  const { data, reload } = useLoad(async () => ({ enabled: await isLockEnabled(), bioAvail: await biometricAvailable(), bio: await biometricEnabled() }));
  const [current, setCurrent] = useState('');
  const [pin, setPinText] = useState('');
  const [pin2, setPin2] = useState('');
  const [busy, setBusy] = useState(false);

  if (!data) return <Screen><Loading /></Screen>;

  async function checkCurrent(): Promise<boolean> {
    const r = await verifyPin(current);
    if (r.ok) return true;
    Alert.alert('PIN actual incorrecto', r.lockedSeconds > 0 ? `Probá de nuevo en ${r.lockedSeconds} segundos.` : `Te quedan ${r.attemptsLeft} intentos.`);
    return false;
  }

  async function savePin() {
    if (!isValidPinFormat(pin)) return Alert.alert('PIN inválido', 'Tiene que tener entre 4 y 6 números.');
    if (pin !== pin2) return Alert.alert('Los PIN no coinciden', 'Escribilo de nuevo en los dos campos.');
    if (isWeakPin(pin)) return Alert.alert('PIN muy fácil', 'Evitá secuencias o números repetidos (1234, 1111…).');
    setBusy(true);
    try {
      if (data!.enabled && !(await checkCurrent())) return;
      await setPin(pin);
      setCurrent(''); setPinText(''); setPin2('');
      Alert.alert('Listo', 'Guardamos tu PIN.');
      reload();
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    if (!(await checkCurrent())) return;
    await disableLock();
    setCurrent('');
    reload();
  }

  async function toggleBio() {
    await setBiometric(!data!.bio);
    reload();
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Seguridad' }} />
      <Banner icon="shield-checkmark-outline">Tus datos están cifrados en este teléfono. El PIN además bloquea la app: pedimos el PIN al abrirla y si la dejás más de un minuto en segundo plano.</Banner>
      <Card>
        <T variant="h2">{data.enabled ? 'Cambiar PIN' : 'Crear un PIN'}</T>
        {data.enabled ? <Field label="PIN actual" value={current} onChangeText={setCurrent} keyboardType="number-pad" secureTextEntry maxLength={6} /> : null}
        <Field label="PIN nuevo (4 a 6 números)" value={pin} onChangeText={setPinText} keyboardType="number-pad" secureTextEntry maxLength={6} />
        <Field label="Repetí el PIN nuevo" value={pin2} onChangeText={setPin2} keyboardType="number-pad" secureTextEntry maxLength={6} />
        <Button title="Guardar PIN" onPress={savePin} loading={busy} />
      </Card>
      {data.enabled ? (
        <Card>
          {data.bioAvail ? <Row icon="finger-print-outline" title="Desbloquear con huella o cara" subtitle={data.bio ? 'Activado' : 'Desactivado'} onPress={toggleBio} /> : <T variant="small">Tu teléfono no tiene huella o reconocimiento facial configurado.</T>}
        </Card>
      ) : null}
      {data.enabled ? (
        <Card>
          <T variant="h2">Quitar el PIN</T>
          <T variant="small">Los datos siguen cifrados, pero la app se abre sin pedir nada.</T>
          <Field label="PIN actual" value={current} onChangeText={setCurrent} keyboardType="number-pad" secureTextEntry maxLength={6} />
          <Button title="Quitar PIN" variant="danger" onPress={turnOff} disabled={!current} />
        </Card>
      ) : null}
      <T variant="small">Si olvidás el PIN no hay forma de recuperarlo: tendrías que borrar los datos de la app. No guardamos tu PIN en ningún servidor.</T>
    </Screen>
  );
}
