import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { authenticateBiometric, biometricAvailable, biometricEnabled, verifyPin } from '@/core/security/lock';
import { DARK, FONT, LIGHT, SPACE } from '@/core/theme';

/** Pantalla de bloqueo. Se usa antes de abrir la base: sin desbloquear no se descifra nada. */
export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const scheme = useColorScheme();
  const p = scheme === 'dark' ? DARK : LIGHT;
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [bio, setBio] = useState(false);

  const tryBio = useCallback(async () => {
    if (await authenticateBiometric()) onUnlock();
  }, [onUnlock]);

  useEffect(() => {
    (async () => {
      const on = (await biometricEnabled()) && (await biometricAvailable());
      setBio(on);
      if (on) tryBio();
    })();
  }, [tryBio]);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setInterval(() => setWait((w) => Math.max(0, w - 1)), 1000);
    return () => clearInterval(id);
  }, [wait]);

  const submit = useCallback(
    async (value: string) => {
      const r = await verifyPin(value);
      if (r.ok) {
        onUnlock();
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setPin('');
      if (r.lockedSeconds > 0) {
        setWait(r.lockedSeconds);
        setMsg('Demasiados intentos. Esperá un momento.');
      } else {
        setMsg(`PIN incorrecto. Te quedan ${r.attemptsLeft} intentos antes de una pausa.`);
      }
    },
    [onUnlock],
  );

  const press = (d: string) => {
    if (wait > 0) return;
    const next = (pin + d).slice(0, 6);
    setPin(next);
    setMsg(null);
    if (next.length >= 4 && next.length === 6) submit(next);
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'bio', '0', 'del'];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg, padding: SPACE.xl, justifyContent: 'center', gap: SPACE.xl }}>
      <View style={{ alignItems: 'center', gap: SPACE.sm }}>
        <Ionicons name="lock-closed" size={40} color={p.primary} />
        <Text style={{ color: p.text, fontSize: FONT.title, fontWeight: '800' }}>PlataClara</Text>
        <Text style={{ color: p.muted, fontSize: FONT.body }}>Ingresá tu PIN</Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: SPACE.md }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <View key={i} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i < pin.length ? p.primary : p.chip }} />
        ))}
      </View>
      <Text accessibilityLiveRegion="polite" style={{ color: wait > 0 ? p.danger : p.muted, textAlign: 'center', minHeight: 40, fontSize: FONT.small }}>
        {wait > 0 ? `Probá de nuevo en ${wait} s.` : msg ?? (pin.length >= 4 ? 'Tocá OK para entrar' : ' ')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: SPACE.md }}>
        {keys.map((k) => {
          if (k === 'bio' && !bio) return <View key={k} style={{ width: 84, height: 64 }} />;
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={k === 'del' ? 'Borrar' : k === 'bio' ? 'Usar huella o rostro' : k}
              onPress={() => (k === 'del' ? setPin((v) => v.slice(0, -1)) : k === 'bio' ? tryBio() : press(k))}
              style={({ pressed }) => ({ width: 84, height: 64, borderRadius: 32, backgroundColor: p.chip, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
            >
              {k === 'del' ? <Ionicons name="backspace-outline" size={24} color={p.text} /> : k === 'bio' ? <Ionicons name="finger-print" size={26} color={p.text} /> : <Text style={{ color: p.text, fontSize: 26, fontWeight: '600' }}>{k}</Text>}
            </Pressable>
          );
        })}
      </View>
      <Pressable accessibilityRole="button" disabled={pin.length < 4 || wait > 0} onPress={() => submit(pin)} style={{ backgroundColor: p.primary, borderRadius: 999, paddingVertical: 14, alignItems: 'center', opacity: pin.length < 4 || wait > 0 ? 0.4 : 1 }}>
        <Text style={{ color: p.onPrimary, fontSize: FONT.body, fontWeight: '700' }}>OK</Text>
      </Pressable>
    </SafeAreaView>
  );
}
