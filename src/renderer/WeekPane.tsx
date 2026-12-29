import { useState } from 'react';
import {
  addDays,
  addPayPeriods,
  DAY_NAMES,
  longDate,
  payPeriodLabel,
  payPeriodsCovering,
  payPeriodStart,
  shortDate,
  today,
  weekdayIndex,
} from '../shared/dates';
import type { Entry } from '../shared/entries';
import { exportTable, formatTable } from '../shared/export';
import { formatHours, isHoursDraft, parseHours, sumHours } from '../shared/hours';
import type { Nwa } from '../shared/nwa';
import type { ExportFormat, Settings, UiSettings } from '../shared/settings';
import { buildWeek, type Week, type WeekRow } from '../shared/week';

// TBD: #1 The conditions that allow editing in the Week pane are undecided, so it
// is read-only. Enabling it means changing this function and handling onCommit.
// A cell sums every Att of an NWA, so editing also needs a target entry.
function canEditWeekCell(_row: WeekRow, _date: string): boolean {
  return false;
}

/** How many pay periods before and after the current one the dropdown always offers. */
const PERIODS_AROUND_TODAY = 6;

interface Props {
  selected: string;
  onSelect: (date: string) => void;
  entries: Entry[];
  loaded: boolean;
  /** The months that have saved entries. */
  months: string[];
  nwas: Nwa[];
  settings: Settings;
  onSettings: (changes: UiSettings) => void;
  onCopied: () => void;
  onError: (error: Error) => void;
}

export function WeekPane({
  selected,
  onSelect,
  entries,
  loaded,
  months,
  nwas,
  settings,
  onSettings,
  onCopied,
  onError,
}: Props) {
  const start = payPeriodStart(selected);
  const weeks = [start, addDays(start, 7)].map((date) => buildWeek(entries, nwas, date));
  const periods = payPeriodsCovering([
    selected,
    addPayPeriods(today(), -PERIODS_AROUND_TODAY),
    addPayPeriods(today(), PERIODS_AROUND_TODAY),
    ...months.map((m) => `${m}-01`),
  ]);

  // Like the arrows, keeps the same day of the pay period selected.
  const pickPeriod = (period: string) =>
    onSelect(addDays(period, weeks.flatMap((w) => w.dates).indexOf(selected)));

  // The ERP layout holds one week, so each week is copied separately.
  const copy = async (week: Week) => {
    try {
      const table = exportTable(entries, nwas, week.dates[0]);
      await window.api.copyText(formatTable(table, settings.exportFormat));
      onCopied();
    } catch (error) {
      onError(error as Error);
    }
  };

  return (
    <section className="pane week">
      <header>
        <h2>Pay Period Starting: {longDate(start)}</h2>
        <span className="spacer" />
        <span className="total">
          Pay Period Total{' '}
          <strong data-testid="pay-period-total">{formatHours(sumHours(weeks.map((w) => w.total)))}</strong>
        </span>
      </header>
      <div className="toolbar">
        <button onClick={() => onSelect(addPayPeriods(selected, -1))} aria-label="Previous pay period">
          ‹
        </button>
        <button onClick={() => onSelect(today())}>This Pay Period</button>
        <button onClick={() => onSelect(addPayPeriods(selected, 1))} aria-label="Next pay period">
          ›
        </button>
        <select aria-label="Pay period" value={start} onChange={(e) => pickPeriod(e.target.value)}>
          {periods.map((p) => (
            <option key={p} value={p}>
              {payPeriodLabel(p)}
            </option>
          ))}
        </select>
      </div>
      <div className="toolbar">
        <label>
          Copy as
          <select
            value={settings.exportFormat}
            onChange={(e) => onSettings({ exportFormat: e.target.value as ExportFormat })}
          >
            <option value="tsv">Tab-separated (Excel/Sheets)</option>
            <option value="csv">CSV</option>
            <option value="markdown">Markdown summary</option>
          </select>
        </label>
      </div>

      <div className="scroll">
        {weeks.map((week) => (
          <WeekGrid
            key={week.dates[0]}
            week={week}
            selected={selected}
            onSelect={onSelect}
            onCopy={() => void copy(week)}
            loaded={loaded}
          />
        ))}
      </div>
    </section>
  );
}

interface GridProps {
  week: Week;
  selected: string;
  onSelect: (date: string) => void;
  onCopy: () => void;
  loaded: boolean;
}

function WeekGrid({ week, selected, onSelect, onCopy, loaded }: GridProps) {
  const days = week.dates;
  const dayClass = (date: string) => `num day${date === selected ? ' selected' : ''}${date === today() ? ' today' : ''}`;
  return (
    <>
      <table className="week-grid">
        <thead>
          <tr>
            <th className="grow">
              <button
                className="copy-week"
                onClick={onCopy}
                disabled={!loaded || week.rows.length === 0}
                title={`Copy the week of ${shortDate(week.dates[0])} to the clipboard`}
              >
                Copy Week
              </button>
              Project
            </th>
            <th className="num">Total</th>
            {days.map((d) => (
              <th key={d} className={dayClass(d)}>
                <button onClick={() => onSelect(d)} aria-pressed={d === selected}>
                  <small>{shortDate(d)}</small>
                  {DAY_NAMES[weekdayIndex(d)]}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {week.rows.map((row) => (
            <tr key={row.key}>
              <td className="grow" title={row.projectName}>
                {row.projectName}
              </td>
              <td className="num">
                <strong>{formatHours(row.total)}</strong>
              </td>
              {days.map((d) => (
                <WeekCell
                  key={d}
                  hours={row.daily[d]}
                  className={dayClass(d)}
                  editable={canEditWeekCell(row, d)}
                  onSelect={() => onSelect(d)}
                  onCommit={() => {
                    // TBD: #1 Writing an edited week cell back to entries is not defined.
                  }}
                />
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>Total</th>
            <td className="num" data-testid="week-total">
              {formatHours(week.total)}
            </td>
            {days.map((d) => (
              <td key={d} className={dayClass(d)} onClick={() => onSelect(d)}>
                {formatHours(week.dayTotals[d])}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      {week.rows.length === 0 && <p className="empty">{loaded ? 'No hours this week.' : 'Loading…'}</p>}
    </>
  );
}

interface CellProps {
  hours: number;
  className: string;
  editable: boolean;
  onSelect: () => void;
  onCommit: (hours: number | null) => void;
}

function WeekCell({ hours, className, editable, onSelect, onCommit }: CellProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = hours > 0 ? formatHours(hours) : '';
  return (
    <td className={className} onClick={onSelect}>
      {editable ? (
        <input
          className="hours"
          inputMode="decimal"
          value={draft ?? text}
          onFocus={onSelect}
          onChange={(e) => isHoursDraft(e.target.value) && setDraft(e.target.value)}
          onBlur={() => {
            const next = draft === null ? undefined : parseHours(draft);
            if (next !== undefined) onCommit(next);
            setDraft(null);
          }}
        />
      ) : (
        text
      )}
    </td>
  );
}
