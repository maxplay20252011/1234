import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { isValidPinFormat, lockoutRemaining } from './lockPolicy';

const OPTS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const K = {
  enabled: 'pc_lock_enabled',
  hash: 'pc_pin_hash',
  salt: 'pc_pin_salt',
  bio: 'pc_lock_bio',
  fails: 'pc_pin_fails',
  lastFail: 'pc_pin_last_fail',
};

const get = (k: string) => SecureStore.getItemAsync(k, OPTS);
const set = (k: string, v: string) => SecureStore.setItemAsync(k, v, OPTS);
const del = (k: string) => SecureStore.deleteItemAsync(k, OPTS);

function randomHex(n: number): string {
  return Array.from(Crypto.getRandomBytes(n), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPin(pin: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

export async function isLockEnabled(): Promise<boolean> {
  return (await get(K.enabled)) === '1';
}

export async function setPin(pin: string): Promise<void> {
  if (!isValidPinFormat(pin)) throw new Error('El PIN debe tener entre 4 y 6 números');
  const salt = randomHex(16);
  await set(K.salt, salt);
  await set(K.hash, await hashPin(pin, salt));
  await set(K.enabled, '1');
  await set(K.fails, '0');
}

export async function disableLock(): Promise<void> {
  for (const k of Object.values(K)) await del(k);
}

export type PinResult = { ok: true } | { ok: false; lockedSeconds: number; attemptsLeft: number };

export async function verifyPin(pin: string): Promise<PinResult> {
  const fails = Number((await get(K.fails)) ?? '0');
  const last = Number((await get(K.lastFail)) ?? '0') || null;
  const wait = lockoutRemaining(fails, last, Date.now());
  if (wait > 0) return { ok: false, lockedSeconds: wait, attemptsLeft: 0 };

  const salt = (await get(K.salt)) ?? '';
  const hash = (await get(K.hash)) ?? '';
  if (salt && hash && (await hashPin(pin, salt)) === hash) {
    await set(K.fails, '0');
    return { ok: true };
  }
  const next = fails + 1;
  await set(K.fails, String(next));
  await set(K.lastFail, String(Date.now()));
  return { ok: false, lockedSeconds: lockoutRemaining(next, Date.now(), Date.now()), attemptsLeft: Math.max(0, 5 - next) };
}

export async function biometricAvailable(): Promise<boolean> {
  return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
}

export async function biometricEnabled(): Promise<boolean> {
  return (await get(K.bio)) === '1';
}

export async function setBiometric(on: boolean): Promise<void> {
  if (on) await set(K.bio, '1');
  else await del(K.bio);
}

export async function authenticateBiometric(): Promise<boolean> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Abrí PlataClara', cancelLabel: 'Usar PIN', disableDeviceFallback: true });
  return r.success;
}
