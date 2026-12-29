import { useEffect, useRef, useState } from 'react';
import type { InitialData } from '../shared/api';
import { monthLabel, monthOf, monthsOfPayPeriod, today } from '../shared/dates';
import type { Nwa } from '../shared/nwa';
import type { Settings, UiSettings } from '../shared/settings';
import { DailyPane } from './DailyPane';
import { NwaView } from './NwaView';
import { useEntries } from './useEntries';
import { WeekPane } from './WeekPane';

export function App() {
  const [data, setData] = useState<InitialData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    window.api.init().then(setData, (e: Error) => setError(e.message));
  }, []);

  if (error) return <div className="banner error">{error}</div>;
  return data ? <Shell initial={data} /> : null;
}

type View = 'time' | 'nwas';

function Shell({ initial }: { initial: InitialData }) {
  const [view, setView] = useState<View>('time');
  const [selected, setSelected] = useState(today);
  const [nwas, setNwas] = useState<Nwa[]>(initial.nwas);
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [months, setMonths] = useState(initial.months);
  const [errors, setErrors] = useState(initial.errors);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number>(undefined);

  const selectedMonth = monthOf(selected);
  const needed = [...new Set([selectedMonth, ...monthsOfPayPeriod(selected)])];
  const entries = useEntries(needed);
  const unsaved = Object.keys(entries.saveErrors).length > 0;

  const reportError = (error: Error) => setErrors((list) => [...new Set([...list, error.message])]);

  const showToast = (text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2000);
  };

  const changeSettings = (changes: UiSettings) => {
    setSettings((current) => ({ ...current, ...changes }));
    window.api.saveUiSettings(changes).catch(reportError);
  };

  const refreshMonths = () => window.api.listMonths().then(setMonths, reportError);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey) return;
      if (event.key === '1') setView('time');
      if (event.key === '2') setView('nwas');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!unsaved) return;
    const block = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = false;
    };
    window.addEventListener('beforeunload', block);
    return () => window.removeEventListener('beforeunload', block);
  }, [unsaved]);

  const monthOptions = [...new Set([...months, monthOf(today()), selectedMonth])].sort().reverse();

  const pickMonth = async (month: string) => {
    entries.reload(month);
    if (month === monthOf(today())) return setSelected(today());
    try {
      const list = await window.api.loadMonth(month);
      setSelected(list[0]?.date ?? `${month}-01`);
    } catch (error) {
      reportError(error as Error);
      setSelected(`${month}-01`);
    }
  };

  const problems = [...errors, ...Object.values(entries.loadErrors)];

  return (
    <div className="app">
      <nav className="menu">
        <button className={view === 'time' ? 'active' : ''} onClick={() => setView('time')} title="Ctrl+1">
          Time Entry
        </button>
        <button className={view === 'nwas' ? 'active' : ''} onClick={() => setView('nwas')} title="Ctrl+2">
          NWAs
        </button>
        {view === 'time' && (
          <label className="month-picker">
            Month
            <select value={selectedMonth} onFocus={refreshMonths} onChange={(e) => void pickMonth(e.target.value)}>
              {monthOptions.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="data-dir" title="Data folder">
          {initial.dataDir}
        </span>
      </nav>

      {unsaved && (
        <div className="banner error" role="alert">
          <span>Not saved: {[...new Set(Object.values(entries.saveErrors))].join(' ')}</span>
          <button onClick={entries.retrySaves}>Retry</button>
        </div>
      )}
      {problems.length > 0 && (
        <div className="banner error" role="alert">
          <span>{problems.join(' ')}</span>
          <button
            onClick={() => {
              setErrors([]);
              Object.keys(entries.loadErrors).forEach(entries.reload);
            }}
          >
            {Object.keys(entries.loadErrors).length ? 'Reload' : 'Dismiss'}
          </button>
        </div>
      )}

      {view === 'time' ? (
        <main className="split">
          <WeekPane
            selected={selected}
            onSelect={setSelected}
            entries={monthsOfPayPeriod(selected).flatMap((m) => entries.months[m] ?? [])}
            loaded={monthsOfPayPeriod(selected).every((m) => entries.months[m])}
            months={months}
            nwas={nwas}
            settings={settings}
            onSettings={changeSettings}
            onCopied={() => showToast('Copied!')}
            onError={reportError}
          />
          <DailyPane
            date={selected}
            onSelect={setSelected}
            monthEntries={entries.months[selectedMonth]}
            nwas={nwas}
            settings={settings}
            changeDay={entries.changeDay}
          />
        </main>
      ) : (
        <NwaView nwas={nwas} onChange={setNwas} />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
