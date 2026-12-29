import { describe, expect, it } from 'vitest';
import { addDays, addPayPeriods, monthsOfPayPeriod, payPeriodLabel, payPeriodsCovering, payPeriodStart, shortDate, weekDates, weekStart } from '../src/shared/dates';
import { createNwa, updateNwa } from '../src/shared/nwa';
import { exportTable, formatTable } from '../src/shared/export';
import { buildWeek } from '../src/shared/week';
import { entry, useTempStorage } from './helpers';

let nwas = createNwa([], { number: '000000000007', activityNumber: '0010', projectName: 'Zulu' });
nwas = createNwa(nwas, { number: '000000000009', activityNumber: '0010', projectName: 'Alpha|One' });

describe('week dates', () => {
  it('covers Sunday to Saturday', () => {
    const full = weekDates('2026-12-03');
    expect(full).toHaveLength(7);
    expect([full[0], full[6]]).toEqual(['2026-11-29', '2026-12-05']);
  });

  it('treats Sunday as the start of the week and crosses months and years', () => {
    expect(weekStart('2026-12-05')).toBe('2026-11-29');
    expect(weekStart('2026-12-06')).toBe('2026-12-06');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(monthsOfPayPeriod('2026-12-31')).toEqual(['2026-12', '2027-01']);
    expect(shortDate('2026-12-01')).toBe('Dec 1');
  });
});

describe('pay periods', () => {
  it('are two weeks long, counted from Dec 27, 2026', () => {
    expect(payPeriodStart('2026-12-27')).toBe('2026-12-27');
    expect(payPeriodStart('2027-01-09')).toBe('2026-12-27');
    expect(payPeriodStart('2027-01-10')).toBe('2027-01-10');
  });

  it('extend back before the first one', () => {
    expect(payPeriodStart('2026-12-26')).toBe('2026-12-13');
    expect(payPeriodStart('2026-12-13')).toBe('2026-12-13');
    expect(payPeriodStart('2026-12-12')).toBe('2026-11-29');
  });

  it('stay on Sundays across daylight saving changes', () => {
    expect(payPeriodStart('2027-03-21')).toBe('2027-03-21');
    expect(payPeriodStart('2027-07-04')).toBe('2027-06-27');
  });

  it('are labelled with their first and last day', () => {
    expect(payPeriodLabel('2026-12-15')).toBe('Dec 13 – Dec 26, 2026');
    expect(payPeriodLabel('2027-01-01')).toBe('Dec 27, 2026 – Jan 9, 2027');
  });

  it('list every period between the earliest and latest dates, newest first', () => {
    expect(payPeriodsCovering(['2026-12-29', '2027-01-12', '2026-12-01'])).toEqual([
      '2027-01-10', '2026-12-27', '2026-12-13', '2026-11-29',
    ]);
  });

  it('step to the next and previous period', () => {
    expect(payPeriodStart(addPayPeriods('2026-12-29', 1))).toBe('2027-01-10');
    expect(payPeriodStart(addPayPeriods('2026-12-29', -1))).toBe('2026-12-13');
  });
});

describe('week grouping', () => {
  const entries = [
    entry({ nwa: '000000000007-0010', date: '2026-11-30', hours: 1 }),
    entry({ nwa: '000000000007-0010', date: '2026-11-30', hours: 0.5 }),
    entry({ nwa: '000000000007-0010', date: '2026-12-02', hours: 2 }),
    entry({ nwa: '000000000007-0010', date: '2026-12-02', hours: 3, timeTypeSpecial: 'TS' }),
    entry({ nwa: '000000000007-0010', date: '2026-12-02', hours: 4, timeType: 'OT' }),
    entry({ nwa: '000000000009-0010', date: '2026-12-03', hours: 1 }),
    entry({ nwa: '000000000009-0010', date: '2026-12-03', hours: null, timeType: 'EMPTY' }),
    entry({ nwa: '000000000009-0010', date: '2026-12-04', hours: 0, timeType: 'ZERO' }),
    entry({ nwa: '000000000009-0010', date: '2026-12-07', hours: 8 }),
  ];

  it('shows one Week pane row per NWA, combining Att values and skipping empty hours', () => {
    const week = buildWeek(entries, nwas, '2026-12-03');
    expect(week.rows.map((r) => [r.nwa, r.total])).toEqual([
      ['000000000009-0010', 1],
      ['000000000007-0010', 10.5],
    ]);
    expect(week.rows[1].daily['2026-11-30']).toBe(1.5);
    expect(week.rows[1].daily['2026-12-02']).toBe(9);
    expect(week.dayTotals['2026-12-02']).toBe(9);
    expect(week.total).toBe(11.5);
  });

  it('groups by NWA + Att + Premium ID for export', () => {
    const week = buildWeek(entries, nwas, '2026-12-03', 'charge');
    expect(week.rows.map((r) => [r.number, r.timeType, r.timeTypeSpecial, r.total])).toEqual([
      ['000000000009', 'RG', '', 1],
      ['000000000007', 'OT', '', 4],
      ['000000000007', 'RG', '', 3.5],
      ['000000000007', 'RG', 'TS', 3],
    ]);
  });
});

describe('a week split across two months', () => {
  const temp = useTempStorage();

  it('reads and writes each day in its own month file', async () => {
    await temp.storage.saveDay('2026-11-30', [entry({ nwa: '000000000007-0010', hours: 3 })]);
    await temp.storage.saveDay('2026-12-01', [entry({ nwa: '000000000007-0010', hours: 4 })]);
    expect(await temp.storage.listMonths()).toEqual(['2026-11', '2026-12']);
    const loaded = (await Promise.all(monthsOfPayPeriod('2026-12-01').map((m) => temp.storage.loadMonth(m)))).flat();
    const week = buildWeek(loaded, nwas, '2026-12-01');
    expect(week.rows).toHaveLength(1);
    expect(week.rows[0].total).toBe(7);
    expect([week.dayTotals['2026-11-30'], week.dayTotals['2026-12-01']]).toEqual([3, 4]);
  });
});

describe('export', () => {
  const entries = [
    entry({ nwa: '000000000007-0010', date: '2026-12-01', hours: 1 }),
    entry({ nwa: '000000000007-0010', date: '2026-12-03', hours: 2 }),
    entry({ nwa: '000000000009-0010', date: '2026-12-03', hours: 1.25 }),
  ];

  it('matches the ERP clipboard layout, with blank NA columns', () => {
    const [header, ...rows] = exportTable(entries, nwas, '2026-12-03');
    expect(header).toEqual([
      'Network', 'Activity', 'NA', 'Att (Time Type)', 'Premium ID (Special)', 'NA', 'NA', 'NA', 'NA',
      'SUN', 'MON', 'TUES', 'WED', 'THUR', 'FRI', 'SAT',
    ]);
    expect(rows).toEqual([
      ['000000000009', '0010', '', 'RG', '', '', '', '', '', '', '', '', '', '1.25', '', ''],
      ['000000000007', '0010', '', 'RG', '', '', '', '', '', '', '', '1.00', '', '2.00', '', ''],
    ]);
  });

  it('splits a project whose NWA is updated midweek, while the Week pane keeps one row', () => {
    const update = { number: '001111111111', activityNumber: '0020', effectiveDate: '2026-12-03' };
    const updated = updateNwa(nwas, '000000000007-0010', { update }, true);
    const rows = exportTable(entries, updated, '2026-12-03').slice(2);
    expect(rows).toEqual([
      ['000000000007', '0010', '', 'RG', '', '', '', '', '', '', '', '1.00', '', '', '', ''],
      ['001111111111', '0020', '', 'RG', '', '', '', '', '', '', '', '', '', '2.00', '', ''],
    ]);
    const week = buildWeek(entries, updated, '2026-12-03').rows.filter((r) => r.projectName === 'Zulu');
    expect(week.map((r) => r.total)).toEqual([3]);
  });

  it('covers Sunday to Saturday, the same days as the Week pane', () => {
    const at = (date: string, hours: number) => entry({ nwa: '000000000007-0010', date, hours });
    const list = [at('2026-11-28', 9), at('2026-11-29', 1), at('2026-12-05', 2), at('2026-12-06', 3)];
    const days = (date: string) => exportTable(list, nwas, date)[1].slice(9);
    expect(days('2026-12-03')).toEqual(['1.00', '', '', '', '', '', '2.00']);
    expect(days('2026-12-06')).toEqual(['3.00', '', '', '', '', '', '']);
    const week = buildWeek(list, nwas, '2026-12-03');
    expect(week.total).toBe(3);
  });

  it('loads the month of the Sunday that starts the pay period', () => {
    expect(monthsOfPayPeriod('2027-02-01')).toEqual(['2027-01', '2027-02']);
  });

  it('formats as TSV and CSV without the header row, and as Markdown with it', () => {
    const table = [['NWA', 'Name'], ['0007', 'a,b|c\td']];
    expect(formatTable(table, 'tsv')).toBe('0007\ta,b|c d');
    expect(formatTable(table, 'csv')).toBe('0007,"a,b|c\td"\r\n');
    expect(formatTable(table, 'markdown')).toBe('| NWA | Name |\n| --- | --- |\n| 0007 | a,b\\|c\td |');
  });
});
