/**
 * Política de intentos del PIN (pura, testeable).
 * El PIN es un candado de la app: protege contra quien agarra el teléfono desbloqueado.
 * No es la clave de cifrado de la base (esa vive en el llavero seguro del sistema).
 */

export const MAX_FREE_ATTEMPTS = 5;
const BASE_LOCK_SECONDS = 30;
const MAX_LOCK_SECONDS = 60 * 60;

/** Segundos de bloqueo tras `failures` intentos fallidos consecutivos. */
export function lockoutSeconds(failures: number): number {
  if (failures < MAX_FREE_ATTEMPTS) return 0;
  const exp = failures - MAX_FREE_ATTEMPTS;
  return Math.min(MAX_LOCK_SECONDS, BASE_LOCK_SECONDS * 2 ** exp);
}

export function lockoutRemaining(failures: number, lastFailureAtMs: number | null, nowMs: number): number {
  if (!lastFailureAtMs) return 0;
  const total = lockoutSeconds(failures);
  const elapsed = Math.floor((nowMs - lastFailureAtMs) / 1000);
  return Math.max(0, total - elapsed);
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

/** PINes triviales que conviene rechazar. */
export function isWeakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const asc = '0123456789';
  const desc = '9876543210';
  return asc.includes(pin) || desc.includes(pin);
}
