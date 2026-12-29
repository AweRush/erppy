import { toCsv } from './csv';
import type { Entry } from './entries';
import { formatHours } from './hours';
import type { Nwa } from './nwa';
import type { ExportFormat } from './settings';
import { buildWeek } from './week';

// The column layout of CLIPBOARD HEADERS.csv, which the ERP expects. NA columns are left blank.
const EXPORT_HEADER = [
  'Network',
  'Activity',
  'NA',
  'Att (Time Type)',
  'Premium ID (Special)',
  'NA',
  'NA',
  'NA',
  'NA',
  'SUN',
  'MON',
  'TUES',
  'WED',
  'THUR',
  'FRI',
  'SAT',
];

/**
 * Header row, then one row per Network + Activity + Att + Premium ID. A project whose NWA
 * was updated during the week has a row for each NWA, holding the days that NWA was in effect.
 * Covers Sunday to Saturday, the same days as the Week pane.
 */
export function exportTable(entries: Entry[], nwas: Nwa[], date: string): string[][] {
  const week = buildWeek(entries, nwas, date, 'charge');
  const rows = week.rows.map((r) => [
    r.number,
    r.activityNumber,
    '',
    r.timeType,
    r.timeTypeSpecial,
    '',
    '',
    '',
    '',
    ...week.dates.map((d) => (r.daily[d] > 0 ? formatHours(r.daily[d]) : '')),
  ]);
  return [EXPORT_HEADER, ...rows];
}

const toTsv = (rows: string[][]) => rows.map((r) => r.map((v) => v.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\r\n');

function toMarkdown(rows: string[][]): string {
  const line = (cells: string[]) =>
    `| ${cells.map((v) => v.replace(/[\r\n]+/g, ' ').replace(/\\/g, '\\\\').replace(/\|/g, '\\|')).join(' | ')} |`;
  const [header, ...body] = rows;
  return [line(header), line(header.map(() => '---')), ...body.map(line)].join('\n');
}

/** Leaves out the header row, so the rows paste straight into the ERP. Markdown keeps it: its tables need one. */
export function formatTable(rows: string[][], format: ExportFormat): string {
  if (format === 'markdown') return toMarkdown(rows);
  const body = rows.slice(1);
  return format === 'csv' ? toCsv(body) : toTsv(body);
}
