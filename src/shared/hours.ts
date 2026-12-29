// TBD: #7 Hours rules (increment, daily maximum, 8 hour warnings) are undecided.
// Placeholder: any non-negative number with up to 2 decimals.

const HOURS_DRAFT = /^(\d*)(\.\d{0,2})?$/;

/** True if the text is acceptable while the user is still typing. */
export const isHoursDraft = (text: string) => HOURS_DRAFT.test(text);

/** Empty (or a lone ".") is null. Returns undefined for invalid input. */
export function parseHours(text: string): number | null | undefined {
  const value = text.trim();
  if (!isHoursDraft(value)) return undefined;
  if (value === '' || value === '.') return null;
  const hours = Number(value);
  return Number.isFinite(hours) ? hours : undefined;
}

/** Sums in hundredths so 0.1 + 0.2 stays 0.3. Empty hours do not count. */
export function sumHours(values: Iterable<number | null>): number {
  let hundredths = 0;
  for (const value of values) hundredths += Math.round((value ?? 0) * 100);
  return hundredths / 100;
}

export const formatHours = (hours: number) => hours.toFixed(2);
