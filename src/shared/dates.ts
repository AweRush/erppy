// All dates are local calendar dates written as YYYY-MM-DD strings. Never use
// Date#toISOString or new Date('YYYY-MM-DD') here: both work in UTC and shift
// the day in some time zones.

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n: number) => String(n).padStart(2, '0');

export function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && formatDate(parseDate(value)) === value;
}

export function isValidMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export const today = () => formatDate(new Date());

export function addDays(value: string, days: number): string {
  const date = parseDate(value);
  date.setDate(date.getDate() + days);
  return formatDate(date);
}

/** Sunday = 0 ... Saturday = 6 */
export const weekdayIndex = (value: string) => parseDate(value).getDay();

/** Weeks run Sunday to Saturday, as in the ERP. */
export const weekStart = (value: string) => addDays(value, -weekdayIndex(value));

export const monthOf = (value: string) => value.slice(0, 7);

/** The seven dates of the week, Sunday to Saturday. */
export const weekDates = (value: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(value), i));

/** The first day of a pay period. Periods repeat every two weeks in both directions from here. */
const PAY_PERIOD_ANCHOR = '2026-12-27';
const PAY_PERIOD_DAYS = 14;

/** The Sunday that starts the pay period containing the date. */
export function payPeriodStart(value: string): string {
  // Rounding absorbs the hour gained or lost to daylight saving.
  const days = Math.round((parseDate(value).getTime() - parseDate(PAY_PERIOD_ANCHOR).getTime()) / 86_400_000);
  return addDays(PAY_PERIOD_ANCHOR, Math.floor(days / PAY_PERIOD_DAYS) * PAY_PERIOD_DAYS);
}

/** The same weekday in the next (1) or previous (-1) pay period. */
export const addPayPeriods = (value: string, count: number) => addDays(value, count * PAY_PERIOD_DAYS);

/** The month files a pay period touches (one, or two when it spans a month boundary). */
export function monthsOfPayPeriod(value: string): string[] {
  const start = payPeriodStart(value);
  return [...new Set([start, addDays(start, PAY_PERIOD_DAYS - 1)].map(monthOf))];
}

/** "Dec 1" */
export function shortDate(value: string): string {
  const date = parseDate(value);
  return `${MONTH_NAMES[date.getMonth()]} ${date.getDate()}`;
}

/** "Dec 13 – Dec 26, 2026", or "Dec 27, 2026 – Jan 9, 2027" across a year end. */
export function payPeriodLabel(value: string): string {
  const start = payPeriodStart(value);
  const end = addDays(start, PAY_PERIOD_DAYS - 1);
  const [startYear, endYear] = [start.slice(0, 4), end.slice(0, 4)];
  return `${shortDate(start)}${startYear === endYear ? '' : `, ${startYear}`} – ${shortDate(end)}, ${endYear}`;
}

/** The starts of every pay period from the earliest to the latest of the dates, newest first. */
export function payPeriodsCovering(dates: string[]): string[] {
  const starts = dates.map(payPeriodStart).sort();
  const list: string[] = [];
  for (let start = starts[starts.length - 1]; start >= starts[0]; start = addPayPeriods(start, -1)) list.push(start);
  return list;
}

/** "Thu, Dec 3, 2026" */
export const longDate = (value: string) => `${DAY_NAMES[weekdayIndex(value)]}, ${shortDate(value)}, ${value.slice(0, 4)}`;

/** "Dec 2026" */
export const monthLabel = (month: string) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
