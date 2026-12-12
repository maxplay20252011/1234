import React, { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { useApp } from '@/core/AppContext';
import { useLoad } from '@/core/hooks';
import { addCustomDeadline, deadlineStates, deleteCustomDeadline, listCustomDeadlines, setDeadlineState, setSetting } from '@/core/db/repos';
import { addDays, addMonths, diffDays, formatLongDate, todayISO, type ISODate } from '@/core/dates';
import { catalogHealth, HEALTH_LABEL } from '@/core/data/catalog';
import { ensureNotificationPermission, replaceReminders } from '@/core/notifications';
import { generateDeadlines, planReminders, type Deadline } from '@/modules/impuestos/domain/vencimientos';
import { parseDate } from '@/modules/gastos/domain/csv';
import { Badge, Banner, Button, Card, Chip, ChipRow, Disclaimer, Empty, Field, Loading, Row, Screen, SectionTitle, T } from '@/components/ui';
import { useRouter } from 'expo-router';
import { SPACE } from '@/core/theme';

interface Item { id: string; name: string; description: string; dueDate: ISODate; link: string | null; moved: boolean; custom: boolean }

function relative(due: ISODate, today: ISODate): string {
  const d = diffDays(today, due);
  if (d === 0) return 'Vence hoy';
  if (d === 1) return 'Vence mañana';
  if (d > 1) return `Faltan ${d} días`;
  return `Venció hace ${-d} ${-d === 1 ? 'día' : 'días'}`;
}

export default function Vencimientos() {
  const { db, profile, catalogs, settings, refresh, palette } = useApp();
  const router = useRouter();
  const today = todayISO();
  const [showDone, setShowDone] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [repeat, setRepeat] = useState<'none' | 'mensual' | 'anual'>('none');

  const { data, reload } = useLoad(async () => {
    const [states, customs] = await Promise.all([deadlineStates(db), listCustomDeadlines(db)]);
    const holidays = new Set(catalogs.feriados.items.map((h) => h.date));
    const gen = profile
      ? generateDeadlines(catalogs.vencimientos.items, { from: addDays(today, -30), to: addDays(today, 150), profile: profile.kind, cuitDigit: profile.cuitLastDigit, holidays })
      : { deadlines: [] as Deadline[], needsCuit: [] };
    const items: Item[] = gen.deadlines.map((d) => ({ id: d.id, name: d.name, description: d.description, dueDate: d.dueDate, link: d.link, moved: d.moved, custom: false }));
    const winFrom = addDays(today, -30);
    const winTo = addDays(today, 150);
    for (const c of customs) {
      const stepMonths = c.repeat === 'mensual' ? 1 : c.repeat === 'anual' ? 12 : 0;
      let due = c.dueDate;
      for (let guard = 0; guard < 600 && due <= winTo; guard++) {
        if (due >= winFrom || stepMonths === 0) items.push({ id: `custom:${c.id}@${due}`, name: c.title, description: c.note, dueDate: due, link: null, moved: false, custom: true });
        if (stepMonths === 0) break;
        due = addMonths(c.dueDate, stepMonths * (guard + 1));
      }
    }
    items.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.name.localeCompare(b.name)));
    return { items, states, needsCuit: gen.needsCuit };
  }, [profile?.kind, profile?.cuitLastDigit]);

  if (!data) return <Screen><Loading /></Screen>;
  const health = catalogHealth(catalogs.vencimientos.meta, today);
  const visible = data.items.filter((i) => {
    const st = data.states.get(i.id);
    if (showDone) return true;
    if (st) return false;
    return i.dueDate >= addDays(today, -7);
  });

  async function resync() {
    if (settings.reminders_enabled !== '1') return;
    const granted = await ensureNotificationPermission();
    if (!granted) return;
    const fresh = await deadlineStates(db);
    const now = new Date();
    const planned = planReminders(
      data!.items.map((i) => ({ id: i.id, name: i.name, dueDate: i.dueDate, done: fresh.has(i.id) })),
      { offsetsDays: settings.reminder_offsets.split(',').map(Number).filter((n) => Number.isFinite(n)), hour: Number(settings.reminder_hour), now: { date: today, hour: now.getHours(), minute: now.getMinutes() } },
    );
    await replaceReminders(planned);
  }

  async function setState(id: string, st: 'hecho' | 'omitido' | null) {
    await setDeadlineState(db, id, st);
    await reload();
    await resync();
  }

  async function toggleReminders() {
    if (settings.reminders_enabled === '1') {
      await setSetting(db, 'reminders_enabled', '0');
      await replaceReminders([]);
    } else {
      const ok = await ensureNotificationPermission();
      if (!ok) return Alert.alert('Permiso necesario', 'Activá las notificaciones para PlataClara desde los ajustes del teléfono.');
      await setSetting(db, 'reminders_enabled', '1');
    }
    await refresh();
    await resync();
  }

  async function addCustom() {
    const iso = parseDate(date);
    if (!title.trim() || !iso) return Alert.alert('Faltan datos', 'Escribí un título y una fecha como 25/12/2026.');
    await addCustomDeadline(db, { title: title.trim(), dueDate: iso, repeat, note: '' });
    setTitle(''); setDate(''); setRepeat('none');
    await reload();
    await resync();
  }

  return (
    <Screen>
      <T variant="title">Vencimientos</T>
      {health !== 'verificado' ? (
        <Banner tone="warn" icon="alert-circle-outline">
          Las fechas de este calendario están «{HEALTH_LABEL[health].toLowerCase()}». Confirmalas en ARCA antes de depender de ellas. Esto no reemplaza a un contador.
        </Banner>
      ) : null}
      {!profile ? (
        <Empty icon="person-outline" title="Contanos tu perfil" text="Necesitamos saber si sos empleado, monotributista, etc. para mostrarte lo que te toca." action={<Button title="Completar perfil" onPress={() => router.push('/perfil')} />} />
      ) : null}
      {data.needsCuit.length > 0 ? (
        <Banner icon="id-card-outline">
          Hay vencimientos que dependen de la terminación de tu CUIT ({data.needsCuit.map((d) => d.name).join(', ')}). Cargá el último dígito en tu perfil para verlos.{' '}
        </Banner>
      ) : null}
      {data.needsCuit.length > 0 ? <Button title="Cargar terminación de CUIT" variant="secondary" onPress={() => router.push('/perfil')} /> : null}

      <Card>
        <Row icon="notifications-outline" title="Recordatorios" subtitle={settings.reminders_enabled === '1' ? `Te avisamos ${settings.reminder_offsets.split(',').join(', ')} días antes, a las ${settings.reminder_hour}:00` : 'Desactivados'} right={<Badge label={settings.reminders_enabled === '1' ? 'Activos' : 'Apagados'} tone={settings.reminders_enabled === '1' ? 'good' : 'neutral'} />} onPress={toggleReminders} />
      </Card>

      {visible.length === 0 ? <Empty icon="calendar-outline" title="Sin vencimientos próximos" text="No hay nada pendiente en los próximos meses según tu perfil." /> : null}
      {visible.map((i) => {
        const st = data.states.get(i.id);
        const overdue = !st && i.dueDate < today;
        return (
          <Card key={i.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.sm }}>
              <T variant="h2" style={{ flex: 1 }}>{i.name}</T>
              {st ? <Badge label={st === 'hecho' ? 'Hecho' : 'Omitido'} tone={st === 'hecho' ? 'good' : 'neutral'} /> : <Badge label={relative(i.dueDate, today)} tone={overdue ? 'bad' : diffDays(today, i.dueDate) <= 3 ? 'warn' : 'neutral'} />}
            </View>
            <T>{formatLongDate(i.dueDate)}</T>
            {i.moved ? <T variant="small" color={palette.muted}>Se corrió al próximo día hábil.</T> : null}
            {i.description ? <T variant="small" color={palette.muted}>{i.description}</T> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm }}>
              {!st ? <Button title="Marcar hecho" variant="secondary" onPress={() => setState(i.id, 'hecho')} /> : <Button title="Deshacer" variant="ghost" onPress={() => setState(i.id, null)} />}
              {!st ? <Button title="Omitir" variant="ghost" onPress={() => setState(i.id, 'omitido')} /> : null}
              {i.link ? <Button title="Ver en ARCA" variant="ghost" icon="open-outline" onPress={() => Linking.openURL(i.link!)} /> : null}
              {i.custom ? <Button title="Borrar" variant="ghost" onPress={async () => { await deleteCustomDeadline(db, i.id.replace('custom:', '').split('@')[0]); reload(); }} /> : null}
            </View>
          </Card>
        );
      })}
      <Button title={showDone ? 'Ocultar hechos y viejos' : 'Mostrar hechos y viejos'} variant="ghost" onPress={() => setShowDone(!showDone)} />

      <SectionTitle>Agregar un recordatorio propio</SectionTitle>
      <Card>
        <Field label="Qué vence" value={title} onChangeText={setTitle} placeholder="Ej: Renovar seguro" />
        <Field label="Fecha (día/mes/año)" value={date} onChangeText={setDate} placeholder="25/12/2026" keyboardType="numbers-and-punctuation" />
        <ChipRow>
          <Chip label="Una vez" selected={repeat === 'none'} onPress={() => setRepeat('none')} />
          <Chip label="Se repite cada mes" selected={repeat === 'mensual'} onPress={() => setRepeat('mensual')} />
          <Chip label="Se repite cada año" selected={repeat === 'anual'} onPress={() => setRepeat('anual')} />
        </ChipRow>
        <Button title="Agregar" onPress={addCustom} />
      </Card>
      <Disclaimer>Calendario orientativo. Las fechas oficiales las define ARCA y pueden cambiar: verificalas siempre en arca.gob.ar o con tu contador.</Disclaimer>
    </Screen>
  );
}
