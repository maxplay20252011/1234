import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, Text, useColorScheme, View, ActivityIndicator } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '@/core/AppContext';
import { deleteDatabaseFile, openEncryptedDb } from '@/core/db/expoDb';
import { migrate } from '@/core/db/migrations';
import { recordCatalogInstall, seedDefaults } from '@/core/db/repos';
import type { Db } from '@/core/db/types';
import { loadCatalogs } from '@/core/data/registry';
import { configureNotifications } from '@/core/notifications';
import { deleteDbKey, getOrCreateDbKey } from '@/core/security/keyStore';
import { disableLock, isLockEnabled } from '@/core/security/lock';
import { LockScreen } from '@/components/LockScreen';
import { DARK, FONT, LIGHT, SPACE } from '@/core/theme';

configureNotifications();

type Phase = 'checking' | 'locked' | 'opening' | 'ready' | 'error';
const RELOCK_AFTER_MS = 60_000;

async function openAndPrepare(): Promise<Db> {
  const key = await getOrCreateDbKey();
  const db = await openEncryptedDb(key);
  await migrate(db);
  await seedDefaults(db);
  for (const c of Object.values(loadCatalogs())) await recordCatalogInstall(db, c.name, c.meta.dataVersion, c.meta.status);
  return db;
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const p = scheme === 'dark' ? DARK : LIGHT;
  const [phase, setPhase] = useState<Phase>('checking');
  const [db, setDb] = useState<Db | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [overlayLock, setOverlayLock] = useState(false);
  const backgroundedAt = useRef<number | null>(null);

  const open = useCallback(async () => {
    setPhase('opening');
    try {
      setDb(await openAndPrepare());
      setPhase('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (await isLockEnabled()) setPhase('locked');
      else open();
    })();
  }, [open]);

  // Si la app estuvo en segundo plano más de un minuto, vuelve a pedir el PIN.
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'background' || s === 'inactive') {
        backgroundedAt.current ??= Date.now();
      } else if (s === 'active') {
        const since = backgroundedAt.current;
        backgroundedAt.current = null;
        if (since && Date.now() - since > RELOCK_AFTER_MS && (await isLockEnabled())) setOverlayLock(true);
      }
    });
    return () => sub.remove();
  }, []);

  const resetEverything = () =>
    Alert.alert('¿Borrar todo y empezar de cero?', 'No pudimos abrir tus datos. Si seguís, se borran los datos guardados en este teléfono. No se puede deshacer.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Borrar todo',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDatabaseFile();
          } catch {}
          await deleteDbKey();
          await disableLock();
          open();
        },
      },
    ]);

  if (phase === 'locked') return <LockScreen onUnlock={open} />;
  if (phase === 'checking' || phase === 'opening') {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={p.primary} />
      </View>
    );
  }
  if (phase === 'error' || !db) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg, padding: SPACE.xl, justifyContent: 'center', gap: SPACE.lg }}>
        <Text style={{ color: p.text, fontSize: FONT.title, fontWeight: '800' }}>No pudimos abrir tus datos</Text>
        <Text style={{ color: p.muted, fontSize: FONT.body }}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={open} style={{ backgroundColor: p.primary, borderRadius: 999, padding: 14, alignItems: 'center' }}>
          <Text style={{ color: p.onPrimary, fontWeight: '700', fontSize: FONT.body }}>Reintentar</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={resetEverything} style={{ padding: 14, alignItems: 'center' }}>
          <Text style={{ color: p.danger, fontWeight: '700', fontSize: FONT.body }}>Borrar todo y empezar de cero</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AppProvider db={db}>
        <Shell />
        {overlayLock ? (
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
            <LockScreen onUnlock={() => setOverlayLock(false)} />
          </View>
        ) : null}
      </AppProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const { palette, isDark } = useApp();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.bg },
          headerTintColor: palette.text,
          headerTitleStyle: { fontWeight: '700' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: palette.bg },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}
