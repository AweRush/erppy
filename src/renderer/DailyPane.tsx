import { useEffect, useRef, useState } from 'react';
import { addDays, longDate, monthLabel, monthOf, today } from '../shared/dates';
import { entriesForDate, newEntry, totalHours, type Entry } from '../shared/entries';
import { formatHours, isHoursDraft, parseHours } from '../shared/hours';
import { chargeOn, selectableNwas, type Nwa } from '../shared/nwa';
import { optionsFor, type Settings } from '../shared/settings';
import { UNKNOWN_PROJECT } from '../shared/week';

// TBD: #4 Start/stop timers are not built; their place in this pane is undecided.

interface Props {
  date: string;
  onSelect: (date: string) => void;
  /** Undefined until the month file has loaded. */
  monthEntries: Entry[] | undefined;
  nwas: Nwa[];
  settings: Settings;
  changeDay: (date: string, change: (day: Entry[]) => Entry[]) => void;
}

export function DailyPane({ date, onSelect, monthEntries, nwas, settings, changeDay }: Props) {
  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const filterBox = useRef<HTMLInputElement>(null);
  const hoursInputs = useRef(new Map<string, HTMLInputElement>());

  const day = entriesForDate(monthEntries ?? [], date);
  const list = selectableNwas(nwas, date, filter);
  const byId = new Map(nwas.map((n) => [n.id, n]));
  const hasSelection = day.some((e) => e.id === selectedId);

  useEffect(() => setSelectedId(null), [date]);

  useEffect(() => {
    if (!focusId) return;
    const input = hoursInputs.current.get(focusId);
    if (!input) return;
    input.focus();
    input.scrollIntoView({ block: 'nearest' });
    setFocusId(null);
  }, [focusId, monthEntries]);

  const add = (nwa: Nwa) => {
    if (!monthEntries) return;
    const id = crypto.randomUUID();
    changeDay(date, (current) => [...current, newEntry(current, date, nwa.id, id)]);
    setSelectedId(id);
    setFocusId(id);
  };

  const update = (id: string, changes: Partial<Entry>) =>
    changeDay(date, (current) => current.map((e) => (e.id === id ? { ...e, ...changes } : e)));

  const remove = () => {
    if (!hasSelection) return;
    changeDay(date, (current) => current.filter((e) => e.id !== selectedId));
    setSelectedId(null);
  };

  return (
    <section className="pane daily">
      <header>
        <button onClick={() => onSelect(addDays(date, -1))} aria-label="Previous day">
          ‹
        </button>
        <h2>{longDate(date)}</h2>
        <button onClick={() => onSelect(addDays(date, 1))} aria-label="Next day">
          ›
        </button>
        <button onClick={() => onSelect(today())} disabled={date === today()}>
          Today
        </button>
        <span className="spacer" />
        <span className="total">
          Day <strong data-testid="day-total">{formatHours(totalHours(day))}</strong>
        </span>
        <span className="total">
          {monthLabel(monthOf(date))} <strong data-testid="month-total">{formatHours(totalHours(monthEntries ?? []))}</strong>
        </span>
      </header>

      <div className="daily-columns">
        <div className="nwa-list">
          <input
            ref={filterBox}
            type="search"
            placeholder="Filter NWAs"
            title="Enter adds the first match"
            aria-label="Filter NWAs"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && list[0]) add(list[0]);
            }}
          />
          <ul>
            {list.map((nwa) => {
              const { number, activityNumber } = chargeOn(nwa, date);
              return (
                <li key={nwa.id}>
                  <button onClick={() => add(nwa)} disabled={!monthEntries}>
                    <span>{nwa.projectName}</span>
                    <small className="charge">
                      <span title="Network">{number}</span>
                      <span title="Activity">{activityNumber}</span>
                    </small>
                  </button>
                </li>
              );
            })}
          </ul>
          {list.length === 0 && (
            <p className="empty">{nwas.some((n) => n.active) ? 'No matches.' : 'No active NWAs. Add one under NWAs (Ctrl+2).'}</p>
          )}
        </div>

        <div className="day-entries">
          <div className="toolbar">
            <button onClick={remove} disabled={!hasSelection}>
              Delete
            </button>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Network</th>
                  <th>Activity</th>
                  <th className="grow">Project</th>
                  <th>Att</th>
                  <th>Premium ID</th>
                  <th className="num">Hours</th>
                </tr>
              </thead>
              <tbody>
                {day.map((e) => {
                  const nwa = byId.get(e.nwa);
                  const project = nwa?.projectName ?? UNKNOWN_PROJECT;
                  const charge = nwa ? chargeOn(nwa, date) : { number: e.nwa, activityNumber: '' };
                  return (
                    <tr
                      key={e.id}
                      tabIndex={0}
                      className={e.id === selectedId ? 'selected' : ''}
                      aria-selected={e.id === selectedId}
                      onClick={() => setSelectedId(e.id)}
                      onFocus={() => setSelectedId(e.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Delete' && event.target === event.currentTarget) remove();
                      }}
                    >
                      <td>{charge.number}</td>
                      <td>{charge.activityNumber}</td>
                      <td className="grow" title={project}>
                        {project}
                      </td>
                      <td>
                        <select aria-label="Att" value={e.timeType} onChange={(v) => update(e.id, { timeType: v.target.value })}>
                          {optionsFor(settings.timeTypes, e.timeType).map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select
                          aria-label="Premium ID"
                          value={e.timeTypeSpecial}
                          onChange={(v) => update(e.id, { timeTypeSpecial: v.target.value })}
                        >
                          <option value="" />
                          {optionsFor(settings.timeTypeSpecials, e.timeTypeSpecial).map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </select>
                      </td>
                      <td className="num">
                        <HoursInput
                          hours={e.hours}
                          inputRef={(node) => {
                            if (node) hoursInputs.current.set(e.id, node);
                            else hoursInputs.current.delete(e.id);
                          }}
                          onChange={(hours) => update(e.id, { hours })}
                          onDone={() => {
                            filterBox.current?.focus();
                            filterBox.current?.select();
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {day.length === 0 && (
              <p className="empty">{monthEntries ? 'No entries. Click an NWA to add one.' : 'Loading…'}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

interface HoursProps {
  hours: number | null;
  inputRef: (node: HTMLInputElement | null) => void;
  onChange: (hours: number | null) => void;
  onDone: () => void;
}

/** Negative and non-numeric keystrokes are rejected; every valid value is saved. */
function HoursInput({ hours, inputRef, onChange, onDone }: HoursProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);

  return (
    <input
      ref={inputRef}
      className={rejected ? 'hours invalid' : 'hours'}
      inputMode="decimal"
      aria-label="Hours"
      aria-invalid={rejected}
      title="Hours: a number of 0 or more, up to 2 decimals"
      value={draft ?? (hours === null ? '' : String(hours))}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const text = e.target.value;
        setRejected(!isHoursDraft(text));
        if (!isHoursDraft(text)) return;
        setDraft(text);
        const next = parseHours(text);
        if (next !== undefined && next !== hours) onChange(next);
      }}
      onBlur={() => {
        setDraft(null);
        setRejected(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone();
        // Escape returns focus to the row, where the Delete key removes the entry.
        if (e.key === 'Escape') e.currentTarget.closest('tr')?.focus();
      }}
    />
  );
}
