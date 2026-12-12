import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '@/core/AppContext';
import { saveFxManual, saveProfile, setConsent, setSetting } from '@/core/db/repos';
import { parseAmount } from '@/core/money';
import { disableLock, biometricAvailable, setBiometric, setPin } from '@/core/security/lock';
import { isValidPinFormat, isWeakPin } from '@/core/security/lockPolicy';
import type { FxKind, ProfileKind } from '@/core/types';
import { Banner, Button, Chip, ChipRow, Field, Icon, T } from '@/components/ui';
import { SPACE } from '@/core/theme';
import { ScrollView } from 'react-native';

const PROFILES: Array<{ value: ProfileKind; label: string }> = [
  { value: 'empleado', label: 'Empleado/a' },
  { value: 'monotributista', label: 'Monotributista' },
  { value: 'autonomo', label: 'Autónomo/a' },
  { value: 'jubilado', label: 'Jubilado/a' },
  { value: 'estudiante', label: 'Estudiante' },
];

const FX_OPTIONS: Array<{ value: FxKind; label: string }> = [
  { value: 'oficial', label: 'Oficial' },
  { value: 'mep', label: 'MEP' },
  { value: 'blue', label: 'Blue (referencia informal)' },
];

export default function Onboarding() {
  const { db, palette, refresh } = useApp();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<ProfileKind>('empleado');
  const [cuit, setCuit] = useState('');
  const [income, setIncome] = useState('');
  const [fxKind, setFxKind] = useState<FxKind>('oficial');
  const [fxSell, setFxSell] = useState('');
  const [pin, setPinText] = useState('');
  const [pin2, setPin2] = useState('');
  const [bio, setBio] = useState(false);
  const [busy, setBusy] = useState(false);

  const incomeMinor = income.trim() ? parseAmount(income) : null;
  const cuitDigit = cuit.trim() === '' ? null : Number(cuit);
  const cuitOk = cuitDigit === null || (Number.isInteger(cuitDigit) && cuitDigit >= 0 && cuitDigit <= 9 && cuit.length === 1);
  const incomeOk = income.trim() === '' || (incomeMinor !== null && incomeMinor > 0);
  const fxMinor = fxSell.trim() ? parseAmount(fxSell) : null;
  const fxOk = fxSell.trim() === '' || (fxMinor !== null && fxMinor > 0);

  async function finish() {
    if (pin) {
      if (!isValidPinFormat(pin)) return Alert.alert('PIN inválido', 'Tiene que tener entre 4 y 6 números.');
      if (pin !== pin2) return Alert.alert('Los PIN no coinciden', 'Escribilo de nuevo en los dos campos.');
      if (isWeakPin(pin)) return Alert.alert('PIN muy fácil', 'Evitá secuencias o números repetidos (1234, 1111…).');
    }
    setBusy(true);
    try {
      await saveProfile(db, { kind, cuitLastDigit: cuitDigit, baseCurrency: 'ARS', fxReference: fxKind, monthlyIncomeMinor: incomeMinor });
      if (fxMinor) {
        const rate = (fxMinor / 100).toFixed(2);
        await saveFxManual(db, fxKind, rate, rate);
      }
      await setConsent(db, 'datos_locales', true);
      await setConsent(db, 'envio_a_terceros', false);
      if (pin) {
        await setPin(pin);
        await setBiometric(bio);
      } else {
        await disableLock();
      }
      await setSetting(db, 'onboarded', '1');
      await refresh();
      router.replace('/(tabs)/inicio');
    } catch (e) {
      Alert.alert('No pudimos guardar', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const next = () => setStep((s) => s + 1);
  const back = () => setStep((s) => s - 1);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: palette.bg }}>
      <ScrollView contentContainerStyle={{ padding: SPACE.xl, gap: SPACE.lg, paddingBottom: SPACE.xxl * 2 }} keyboardShouldPersistTaps="handled">
        <T variant="small">Paso {step + 1} de 4</T>

        {step === 0 && (
          <>
            <Icon name="wallet-outline" size={44} color={palette.primary} />
            <T variant="title">Hola, esto es PlataClara</T>
            <T>Te ayudamos a entender tu plata, ahorrar más y no llevarte sorpresas con los vencimientos.</T>
            <Banner tone="good" icon="lock-closed-outline">
              Tus datos se guardan cifrados solo en este teléfono. No los mandamos a ningún lado, no pedimos claves del banco ni de ARCA, y nunca vamos a presentar nada por vos.
            </Banner>
            <Banner icon="information-circle-outline">
              PlataClara es una herramienta de organización. Las estimaciones y fechas son orientativas: confirmá siempre en las fuentes oficiales o con un contador.
            </Banner>
            <Button title="Entendido, empezar" onPress={next} />
          </>
        )}

        {step === 1 && (
          <>
            <T variant="title">Contanos un poco de vos</T>
            <T>Con esto adaptamos los vencimientos y calculamos cuánto podés ahorrar.</T>
            <T variant="small" style={{ fontWeight: '700' }}>¿Cuál es tu situación?</T>
            <ChipRow>
              {PROFILES.map((p) => (
                <Chip key={p.value} label={p.label} selected={kind === p.value} onPress={() => setKind(p.value)} />
              ))}
            </ChipRow>
            <Field label="¿Cuánto cobrás por mes, más o menos? (opcional)" value={income} onChangeText={setIncome} keyboardType="decimal-pad" placeholder="Ej: 1.200.000" hint={incomeOk ? 'Sin este dato no podemos calcular tu ahorro del mes.' : 'Escribí un monto válido.'} />
            <Field label="Última cifra de tu CUIT/CUIL (opcional)" value={cuit} onChangeText={(t) => setCuit(t.replace(/\D/g, '').slice(0, 1))} keyboardType="number-pad" placeholder="Ej: 3" hint="Muchos vencimientos de ARCA dependen de este número." />
            <View style={{ flexDirection: 'row', gap: SPACE.md }}>
              <View style={{ flex: 1 }}><Button title="Atrás" variant="secondary" onPress={back} /></View>
              <View style={{ flex: 1 }}><Button title="Seguir" onPress={next} disabled={!cuitOk || !incomeOk} /></View>
            </View>
          </>
        )}

        {step === 2 && (
          <>
            <T variant="title">Tu dólar de referencia</T>
            <T>Lo usamos para convertir gastos en dólares. Cargás vos la cotización: no mostramos un valor que no hayamos podido confirmar.</T>
            <ChipRow>
              {FX_OPTIONS.map((o) => (
                <Chip key={o.value} label={o.label} selected={fxKind === o.value} onPress={() => setFxKind(o.value)} />
              ))}
            </ChipRow>
            <Field label="Cotización de hoy (pesos por dólar, opcional)" value={fxSell} onChangeText={setFxSell} keyboardType="decimal-pad" placeholder="Ej: 1.200" hint={fxOk ? 'La podés actualizar cuando quieras en Más › Cotización.' : 'Escribí un monto válido.'} />
            <View style={{ flexDirection: 'row', gap: SPACE.md }}>
              <View style={{ flex: 1 }}><Button title="Atrás" variant="secondary" onPress={back} /></View>
              <View style={{ flex: 1 }}><Button title="Seguir" onPress={next} disabled={!fxOk} /></View>
            </View>
          </>
        )}

        {step === 3 && (
          <>
            <T variant="title">Protegé la app</T>
            <T>Un PIN para que solo vos puedas abrirla. Es opcional, pero lo recomendamos.</T>
            <Field label="PIN (4 a 6 números)" value={pin} onChangeText={(t) => setPinText(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" secureTextEntry placeholder="Dejalo vacío para no usar PIN" />
            {pin ? <Field label="Repetí el PIN" value={pin2} onChangeText={(t) => setPin2(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" secureTextEntry /> : null}
            {pin ? (
              <Chip
                label={bio ? 'Usar huella o rostro: sí' : 'Usar huella o rostro: no'}
                icon="finger-print"
                selected={bio}
                onPress={async () => {
                  if (!bio && !(await biometricAvailable())) return Alert.alert('No disponible', 'Tu teléfono no tiene huella o rostro configurados.');
                  setBio(!bio);
                }}
              />
            ) : null}
            <Banner icon="warning-outline">El PIN es un candado de la app. Si lo olvidás y no tenés otro modo de entrar, vas a tener que borrar los datos del teléfono.</Banner>
            <View style={{ flexDirection: 'row', gap: SPACE.md }}>
              <View style={{ flex: 1 }}><Button title="Atrás" variant="secondary" onPress={back} /></View>
              <View style={{ flex: 1 }}><Button title="Listo" onPress={finish} loading={busy} /></View>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
