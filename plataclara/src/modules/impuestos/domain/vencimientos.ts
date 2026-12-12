import { addDays, daysInMonth, nextBusinessDay, parseISO, toISO, type ISODate } from '@/core/dates';
import type { DeadlineDef } from '@/core/data/catalog';
import type { ProfileKind } from '@/core/types';

/**
 * Genera los vencimientos concretos a partir de las REGLAS del JSON de /data/vencimientos.
 * Las fechas son tan buenas como el dato: mientras el catálogo esté "sin verificar",
 * la app lo dice y manda a confirmar en ARCA.
 */

export interface Deadline {
  /** `${defId}@${dueDate}` */
  id: string;
  defId: string;
  name: string;
  description: string;
  link: string | null;
  /** Fecha después de correrla al próximo día hábil. */
  dueDate: ISODate;
  /** Fecha nominal según la regla. */
  nominalDate: ISODate;
  moved: boolean;
}

export interface GenerateOptions {
  from: ISODate;
  to: ISODate;
  profile: ProfileKind;
  /** Último dígito del CUIT/CUIL; null si no lo cargó. */
  cuitDigit: number | null;
  holidays?: ReadonlySet<ISODate>;
}

export interface GenerateResult {
  deadlines: Deadline[];
  /** Obligaciones que dependen del CUIT y no se pueden calcular sin él. */
  needsCuit: DeadlineDef[];
}

function nominalDates(def: DeadlineDef, from: ISODate, to: ISODate, cuitDigit: number | null): ISODate[] | 'needs_cuit' {
  const f = parseISO(from);
  const t = parseISO(to);
  const out: ISODate[] = [];
  const r = def.rule;

  // Se parte un mes/año antes por si un vencimiento nominal se corre al período pedido.
  const months: Array<{ y: number; m: number }> = [];
  let y = f.m === 1 ? f.y - 1 : f.y;
  let m = f.m === 1 ? 12 : f.m - 1;
  while (y < t.y || (y === t.y && m <= t.m)) {
    months.push({ y, m });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }

  switch (r.type) {
    case 'monthly_day':
      for (const mo of months) out.push(toISO(mo.y, mo.m, Math.min(r.day, daysInMonth(mo.y, mo.m))));
      break;
    case 'monthly_by_cuit': {
      if (cuitDigit === null) return 'needs_cuit';
      const day = r.days[String(cuitDigit)];
      if (!day) return [];
      for (const mo of months) out.push(toISO(mo.y, mo.m, Math.min(day, daysInMonth(mo.y, mo.m))));
      break;
    }
    case 'annual_by_cuit': {
      if (cuitDigit === null) return 'needs_cuit';
      const day = r.days[String(cuitDigit)];
      if (!day) return [];
      for (let yy = f.y - 1; yy <= t.y; yy++) out.push(toISO(yy, r.month, Math.min(day, daysInMonth(yy, r.month))));
      break;
    }
    case 'fixed_dates':
      for (let yy = f.y - 1; yy <= t.y; yy++) {
        for (const md of r.dates) {
          const [mm, dd] = md.split('-').map(Number);
          out.push(toISO(yy, mm, Math.min(dd, daysInMonth(yy, mm))));
        }
      }
      break;
  }
  return out;
}

export function generateDeadlines(defs: DeadlineDef[], opts: GenerateOptions): GenerateResult {
  const holidays = opts.holidays ?? new Set<ISODate>();
  const deadlines: Deadline[] = [];
  const needsCuit: DeadlineDef[] = [];

  for (const def of defs) {
    if (!(def.profiles.includes('todos') || def.profiles.includes(opts.profile))) continue;
    const dates = nominalDates(def, opts.from, opts.to, opts.cuitDigit);
    if (dates === 'needs_cuit') {
      needsCuit.push(def);
      continue;
    }
    for (const nominal of dates) {
      const due = nextBusinessDay(nominal, holidays);
      if (due < opts.from || due > opts.to) continue;
      deadlines.push({
        id: `${def.id}@${due}`,
        defId: def.id,
        name: def.name,
        description: def.description,
        link: def.link,
        dueDate: due,
        nominalDate: nominal,
        moved: due !== nominal,
      });
    }
  }
  deadlines.sort((a, b) => (a.dueDate === b.dueDate ? a.name.localeCompare(b.name) : a.dueDate < b.dueDate ? -1 : 1));
  return { deadlines, needsCuit };
}

/* ----------------------------- Recordatorios ----------------------------- */

export interface PlannedReminder {
  /** Identificador estable para poder reprogramar/cancelar. */
  id: string;
  deadlineId: string;
  title: string;
  body: string;
  /** Fecha y hora local en que debe sonar. */
  fireAt: { date: ISODate; hour: number; minute: number };
}

export interface ReminderOptions {
  offsetsDays: number[];
  hour: number;
  minute?: number;
  now: { date: ISODate; hour: number; minute: number };
  /** iOS permite como máximo 64 notificaciones locales pendientes. */
  maxCount?: number;
}

export interface ReminderSource {
  id: string;
  name: string;
  dueDate: ISODate;
  /** Estado: las hechas no avisan. */
  done?: boolean;
}

export function planReminders(items: ReminderSource[], opts: ReminderOptions): PlannedReminder[] {
  const minute = opts.minute ?? 0;
  const out: PlannedReminder[] = [];
  for (const it of items) {
    if (it.done) continue;
    for (const off of [...new Set(opts.offsetsDays)]) {
      const date = addDays(it.dueDate, -off);
      const past = date < opts.now.date || (date === opts.now.date && (opts.hour < opts.now.hour || (opts.hour === opts.now.hour && minute <= opts.now.minute)));
      if (past) continue;
      out.push({
        id: `venc:${it.id}:${off}`,
        deadlineId: it.id,
        title: off === 0 ? `Hoy vence: ${it.name}` : `Vence en ${off} ${off === 1 ? 'día' : 'días'}: ${it.name}`,
        body: 'Confirmá la fecha en el sitio oficial de ARCA.',
        fireAt: { date, hour: opts.hour, minute },
      });
    }
  }
  out.sort((a, b) => (a.fireAt.date === b.fireAt.date ? a.id.localeCompare(b.id) : a.fireAt.date < b.fireAt.date ? -1 : 1));
  return out.slice(0, opts.maxCount ?? 48);
}
