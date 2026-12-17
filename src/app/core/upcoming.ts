import { EventType, TimelineItem } from './models';

/** Service intervals for one vehicle. 0 switches a rule off. */
export interface ServicePlan {
  inspectionMonths: number;
  oilMonths: number;
  oilKm: number;
}
export const DEFAULT_PLAN: ServicePlan = { inspectionMonths: 12, oilMonths: 12, oilKm: 10000 };

// shortcut: plan kept in localStorage per device, not in the database/backup; move to a table if it should sync or be exported.
const key = (vehicleId: string) => `tk-plan-${vehicleId}`;
export function loadPlan(vehicleId: string): ServicePlan {
  try {
    return { ...DEFAULT_PLAN, ...JSON.parse(localStorage.getItem(key(vehicleId)) ?? '{}') };
  } catch {
    return DEFAULT_PLAN;
  }
}
export function savePlan(vehicleId: string, plan: ServicePlan) {
  localStorage.setItem(key(vehicleId), JSON.stringify(plan));
}

/** A planned event derived from the last real one; never stored. */
export interface Upcoming {
  type: EventType;
  /** yyyy-mm-dd; for a km rule estimated from the average daily distance. */
  dueDate: string;
  dueKm: number | null;
  /** Which rule decided the date. */
  by: 'time' | 'km';
  /** The last real event this is counted from. */
  last: TimelineItem;
}

const DAY = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const addMonths = (date: string, months: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() !== day) d.setUTCDate(0); // 31 Jan + 1 month -> end of February
  return iso(d.getTime());
};

/** Km per day over the last year of readings (all readings when the last year has too few). */
export function dailyKm(items: TimelineItem[], today: string): number | null {
  const r = items.filter(e => e.odometer).map(e => ({ t: Date.parse(e.date), km: e.odometer! })).sort((a, b) => a.t - b.t);
  if (r.length < 2) return null;
  const yearAgo = Date.parse(today) - 365 * DAY;
  const recent = r.filter(x => x.t >= yearAgo);
  const use = recent.length >= 2 ? recent : r;
  const [a, b] = [use[0], use[use.length - 1]];
  return b.t > a.t && b.km > a.km ? (b.km - a.km) / ((b.t - a.t) / DAY) : null;
}

/** Next inspection and oil change from the last ones, whichever rule (time or km) comes first. Sorted by date. */
export function upcomingEvents(items: TimelineItem[], plan: ServicePlan, today = iso(Date.now())): Upcoming[] {
  const lastOf = (t: EventType) => items.filter(e => e.type === t).sort((a, b) => b.date.localeCompare(a.date))[0];
  const out: Upcoming[] = [];

  const insp = lastOf('INSPECTION');
  if (insp && plan.inspectionMonths > 0) {
    out.push({ type: 'INSPECTION', dueDate: addMonths(insp.date, plan.inspectionMonths), dueKm: null, by: 'time', last: insp });
  }

  const oil = lastOf('OIL_CHANGE');
  if (oil && (plan.oilMonths > 0 || plan.oilKm > 0)) {
    const byTime = plan.oilMonths > 0 ? addMonths(oil.date, plan.oilMonths) : null;
    let byKm: string | null = null;
    const dueKm = plan.oilKm > 0 && oil.odometer ? oil.odometer + plan.oilKm : null;
    const rate = dailyKm(items, today);
    if (dueKm != null && rate) {
      const latest = items.filter(e => e.odometer).sort((a, b) => b.date.localeCompare(a.date))[0];
      byKm = iso(Date.parse(latest.date) + ((dueKm - latest.odometer!) / rate) * DAY);
    }
    const dates = [byTime, byKm].filter((d): d is string => !!d).sort();
    if (dates.length) out.push({ type: 'OIL_CHANGE', dueDate: dates[0], dueKm, by: dates[0] === byKm ? 'km' : 'time', last: oil });
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
