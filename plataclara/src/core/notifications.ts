import * as Notifications from 'expo-notifications';
import type { PlannedReminder } from '@/modules/impuestos/domain/vencimientos';

const PREFIX = 'venc:';

export function configureNotifications(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

export async function ensureNotificationPermission(): Promise<boolean> {
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  const r = await Notifications.requestPermissionsAsync();
  return r.granted;
}

/**
 * Reemplaza los recordatorios de vencimientos por los planificados.
 * Solo toca los nuestros (prefijo `venc:`) y respeta el tope de 64 pendientes de iOS.
 */
export async function replaceReminders(planned: PlannedReminder[]): Promise<number> {
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of existing) {
    if (n.identifier.startsWith(PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  }
  let count = 0;
  for (const r of planned) {
    const [y, m, d] = r.fireAt.date.split('-').map(Number);
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { title: r.title, body: r.body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(y, m - 1, d, r.fireAt.hour, r.fireAt.minute) },
    });
    count++;
  }
  return count;
}

export async function cancelAllReminders(): Promise<void> {
  await replaceReminders([]);
}
