import { weekDates } from './dates';
import type { Entry } from './entries';
import { sumHours } from './hours';
import { chargeOn, compareNwas, type Nwa } from './nwa';

export interface WeekRow {
  key: string;
  /** The id of the NWA. */
  nwa: string;
  projectName: string;
  /** The four fields below are empty when rows are grouped by NWA only. */
  number: string;
  activityNumber: string;
  timeType: string;
  timeTypeSpecial: string;
  daily: Record<string, number>;
  total: number;
}

/**
 * 'nwa' has one row per project, combining Att values and NWA updates. 'charge' has one row per
 * Network + Activity in effect on the day + Att + Premium ID.
 */
export type WeekGrouping = 'nwa' | 'charge';

export interface Week {
  /** Always Sunday to Saturday. */
  dates: string[];
  rows: WeekRow[];
  dayTotals: Record<string, number>;
  total: number;
}

export const UNKNOWN_PROJECT = '(unknown NWA)';

/** Rows for the NWAs (or NWA + Att + Premium ID combinations) that have hours in the week containing `date`. */
export function buildWeek(entries: Entry[], nwas: Nwa[], date: string, grouping: WeekGrouping = 'nwa'): Week {
  const dates = weekDates(date);
  const inWeek = entries.filter((e) => dates.includes(e.date) && (e.hours ?? 0) > 0);
  const byId = new Map(nwas.map((n) => [n.id, n]));

  const groups = new Map<string, { row: Omit<WeekRow, 'daily' | 'total'>; entries: Entry[] }>();
  for (const e of inWeek) {
    const nwa = byId.get(e.nwa);
    const detail = { number: '', activityNumber: '', timeType: '', timeTypeSpecial: '' };
    if (grouping === 'charge') {
      Object.assign(detail, nwa ? chargeOn(nwa, e.date) : { number: e.nwa });
      detail.timeType = e.timeType;
      detail.timeTypeSpecial = e.timeTypeSpecial;
    }
    const key = JSON.stringify([e.nwa, ...Object.values(detail)]);
    let group = groups.get(key);
    if (!group) {
      const row = { key, nwa: e.nwa, projectName: nwa?.projectName ?? UNKNOWN_PROJECT, ...detail };
      groups.set(key, (group = { row, entries: [] }));
    }
    group.entries.push(e);
  }

  const totalsByDate = (list: Entry[]) =>
    Object.fromEntries(dates.map((d) => [d, sumHours(list.filter((e) => e.date === d).map((e) => e.hours))]));

  const rows = [...groups.values()]
    .map((g) => ({ ...g.row, daily: totalsByDate(g.entries), total: sumHours(g.entries.map((e) => e.hours)) }))
    .sort(
      (a, b) =>
        compareNwas(a, b) ||
        a.nwa.localeCompare(b.nwa) ||
        a.timeType.localeCompare(b.timeType) ||
        a.timeTypeSpecial.localeCompare(b.timeTypeSpecial),
    );

  return { dates, rows, dayTotals: totalsByDate(inWeek), total: sumHours(inWeek.map((e) => e.hours)) };
}
