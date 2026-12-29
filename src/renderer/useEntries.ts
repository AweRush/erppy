import { useCallback, useEffect, useRef, useState } from 'react';
import { monthOf } from '../shared/dates';
import { replaceDay, type Entry } from '../shared/entries';

/** Month files held in memory. Every change to a day is saved immediately. */
export function useEntries(neededMonths: string[]) {
  const [months, setMonths] = useState<Record<string, Entry[]>>({});
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const monthsRef = useRef(months);
  const loading = useRef(new Set<string>());

  const put = useCallback((month: string, entries: Entry[]) => {
    monthsRef.current = { ...monthsRef.current, [month]: entries };
    setMonths(monthsRef.current);
  }, []);

  const load = useCallback(
    async (month: string) => {
      if (loading.current.has(month)) return;
      loading.current.add(month);
      try {
        put(month, await window.api.loadMonth(month));
        setLoadErrors(({ [month]: _, ...rest }) => rest);
      } catch (error) {
        setLoadErrors((current) => ({ ...current, [month]: (error as Error).message }));
      } finally {
        loading.current.delete(month);
      }
    },
    [put],
  );

  const needed = neededMonths.join(',');
  useEffect(() => {
    for (const month of needed.split(',')) if (!monthsRef.current[month]) void load(month);
  }, [needed, load]);

  const save = useCallback(async (date: string) => {
    const day = (monthsRef.current[monthOf(date)] ?? []).filter((e) => e.date === date);
    try {
      await window.api.saveDay(date, day);
      setSaveErrors(({ [date]: _, ...rest }) => rest);
    } catch (error) {
      setSaveErrors((current) => ({ ...current, [date]: (error as Error).message }));
    }
  }, []);

  /** Applies a change to one day. Ignored until that day's month file has loaded. */
  const changeDay = useCallback(
    (date: string, change: (day: Entry[]) => Entry[]) => {
      const month = monthOf(date);
      const entries = monthsRef.current[month];
      if (!entries) return;
      put(month, replaceDay(entries, date, change(entries.filter((e) => e.date === date))));
      return save(date);
    },
    [put, save],
  );

  const retrySaves = () => Object.keys(saveErrors).forEach((date) => void save(date));

  /** Re-reads a month from disk, unless it holds changes that have not been saved. */
  const reload = (month: string) => {
    if (!Object.keys(saveErrors).some((date) => monthOf(date) === month)) void load(month);
  };

  return { months, loadErrors, saveErrors, changeDay, retrySaves, reload };
}
