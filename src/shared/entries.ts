import { parseCsv, toCsv } from './csv';
import { isValidDate, monthOf } from './dates';
import { formatHours, parseHours, sumHours } from './hours';

// TBD: #5 Notes, Start Time and End Time are not part of the entry model.
export interface Entry {
  id: string;
  date: string;
  order: number;
  /** The id of the NWA. Its number and activity depend on the date: see chargeOn. */
  nwa: string;
  timeType: string;
  timeTypeSpecial: string;
  hours: number | null;
}

export const DEFAULT_TIME_TYPE = 'RG';

export const ENTRY_COLUMNS = ['id', 'date', 'order', 'nwa', 'timeType', 'timeTypeSpecial', 'hours'] as const;

export const timesheetFileName = (month: string) => `timesheet-${month}.csv`;

export const compareEntries = (a: Entry, b: Entry) => a.date.localeCompare(b.date) || a.order - b.order;

export function entriesForDate(entries: Entry[], date: string): Entry[] {
  return entries.filter((e) => e.date === date).sort(compareEntries);
}

export function newEntry(dayEntries: Entry[], date: string, nwa: string, id: string): Entry {
  const order = dayEntries.reduce((max, e) => Math.max(max, e.order), 0) + 1;
  return { id, date, order, nwa, timeType: DEFAULT_TIME_TYPE, timeTypeSpecial: '', hours: null };
}

/** Replaces one day's entries and renumbers their order to match the array. */
export function replaceDay(entries: Entry[], date: string, dayEntries: Entry[]): Entry[] {
  const day = dayEntries.map((e, i) => ({ ...e, date, order: i + 1 }));
  return [...entries.filter((e) => e.date !== date), ...day].sort(compareEntries);
}

export const totalHours = (entries: Entry[]) => sumHours(entries.map((e) => e.hours));

export function serializeEntries(entries: Entry[]): string {
  const rows = [...entries]
    .sort(compareEntries)
    .map((e) => [
      e.id,
      e.date,
      String(e.order),
      e.nwa,
      e.timeType,
      e.timeTypeSpecial,
      e.hours === null ? '' : formatHours(e.hours),
    ]);
  return toCsv([[...ENTRY_COLUMNS], ...rows]);
}

/**
 * Strict on purpose: a row that cannot be understood throws, so that a later save
 * can never silently drop it from the file.
 */
export function parseEntries(text: string, month: string): Entry[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const index = ENTRY_COLUMNS.map((name) => header.indexOf(name));
  const missing = ENTRY_COLUMNS.filter((_, i) => index[i] < 0);
  if (missing.length) throw new Error(`Missing column(s): ${missing.join(', ')}`);

  return rows
    .map((row, rowNumber) => {
      const [id, date, order, nwa, timeType, timeTypeSpecial, hoursText] = index.map((i) => row[i] ?? '');
      const hours = parseHours(hoursText);
      const problem = !id
        ? 'empty id'
        : !isValidDate(date)
          ? `date "${date}" is not YYYY-MM-DD`
          : monthOf(date) !== month
            ? `date ${date} does not belong in ${month}`
            : !Number.isFinite(Number(order))
              ? `order "${order}" is not a number`
              : hours === undefined
                ? `hours "${hoursText}" is not valid`
                : '';
      if (problem) throw new Error(`Row ${rowNumber + 2}: ${problem}`);
      return { id, date, order: Number(order), nwa, timeType, timeTypeSpecial, hours: hours as number | null };
    })
    .sort(compareEntries);
}
