import { useEffect, useState, type FormEvent } from 'react';
import { shortDate, today } from '../shared/dates';
import { chargeOn, isValidActivityNumber, isValidNwaNumber, sortNwas, type Nwa } from '../shared/nwa';

interface Props {
  nwas: Nwa[];
  onChange: (nwas: Nwa[]) => void;
}

/** What the form does. Without an id it creates a new NWA. */
type Mode = { id: string; form: 'edit' | 'update' } | null;

type Run = (operation: () => Promise<Nwa[]>) => Promise<boolean>;

const fullDate = (date: string) => `${shortDate(date)}, ${date.slice(0, 4)}`;

export function NwaView({ nwas, onChange }: Props) {
  const [mode, setMode] = useState<Mode>(null);
  const [referenced, setReferenced] = useState<Set<string> | null>(null);
  const [error, setError] = useState('');
  const [formKey, setFormKey] = useState(0);
  const current = nwas.find((n) => n.id === mode?.id);

  useEffect(() => {
    window.api.referencedNwas().then(
      (list) => setReferenced(new Set(list)),
      (e: Error) => setError(e.message),
    );
  }, []);

  const open = (next: Mode) => {
    setMode(next);
    setError('');
    setFormKey((k) => k + 1);
  };

  const run: Run = async (operation) => {
    setError('');
    try {
      onChange(await operation());
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  return (
    <main className="nwa-view">
      <section className="pane">
        <header>
          <h2>NWAs</h2>
          <span className="spacer" />
          <button onClick={() => open(null)}>New NWA</button>
        </header>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Network</th>
                <th>Activity</th>
                <th className="grow">Project name</th>
                <th>Active</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sortNwas(nwas).map((nwa) => {
                const used = !referenced || referenced.has(nwa.id);
                const charge = chargeOn(nwa, today());
                const upcoming = nwa.updates.filter((u) => u.effectiveDate > today());
                return (
                  <tr key={nwa.id} className={nwa.id === mode?.id ? 'selected' : nwa.active ? '' : 'inactive'}>
                    <td>{charge.number}</td>
                    <td>{charge.activityNumber}</td>
                    <td className="grow">
                      {nwa.projectName}
                      {upcoming.map((u) => (
                        <small key={u.effectiveDate} className="upcoming">
                          From {fullDate(u.effectiveDate)}: Network {u.number}, Activity {u.activityNumber}
                        </small>
                      ))}
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${nwa.projectName} ${charge.number} ${charge.activityNumber} active`}
                        checked={nwa.active}
                        onChange={(e) => void run(() => window.api.updateNwa(nwa.id, { active: e.target.checked }))}
                      />
                    </td>
                    <td>
                      <div className="actions">
                        <button onClick={() => open({ id: nwa.id, form: 'edit' })}>Edit</button>
                        <button
                          title="Switch this project to a new NWA from a date"
                          onClick={() => open({ id: nwa.id, form: 'update' })}
                        >
                          Update
                        </button>
                        <button
                          disabled={used}
                          title={used ? 'Used by time entries. Deactivate it instead.' : ''}
                          onClick={async () => {
                            if (!window.confirm(`Delete NWA ${charge.number} ${charge.activityNumber} (${nwa.projectName})?`)) return;
                            if ((await run(() => window.api.deleteNwa(nwa.id))) && mode?.id === nwa.id) open(null);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {nwas.length === 0 && <p className="empty">No NWAs yet. Create one with the form.</p>}
        </div>
      </section>

      <section className="pane nwa-form">
        {error && (
          <div className="banner error" role="alert">
            {error}
          </div>
        )}
        {current && mode?.form === 'update' ? (
          <UpdateForm key={formKey} nwa={current} run={run} onSaved={() => open(mode)} onClose={() => open(null)} />
        ) : (
          <NwaForm
            key={formKey}
            current={current}
            numberLocked={!!current && (!referenced || referenced.has(current.id))}
            run={run}
            onSaved={() => open(mode)}
            onClose={() => open(null)}
          />
        )}
      </section>
    </main>
  );
}

interface ChargeProps {
  number: string;
  activityNumber: string;
  onNumber: (value: string) => void;
  onActivityNumber: (value: string) => void;
  numberLocked?: boolean;
  /** The number already saved, accepted unchanged even if it has an older length. */
  savedNumber?: string;
  autoFocus?: boolean;
}

/** The Network box with the Activity box immediately to its right. */
function ChargeInputs({ number, activityNumber, onNumber, onActivityNumber, numberLocked, savedNumber, autoFocus }: ChargeProps) {
  const numberError = !numberLocked && number !== '' && number !== savedNumber && !isValidNwaNumber(number);
  const activityError = activityNumber !== '' && !isValidActivityNumber(activityNumber);
  return (
    <div className="charge">
      <label>
        Network
        <input
          value={number}
          onChange={(e) => onNumber(e.target.value.trim())}
          disabled={numberLocked}
          autoFocus={autoFocus}
          inputMode="numeric"
          placeholder="12 digits"
          aria-invalid={numberError}
          className={numberError ? 'invalid' : ''}
        />
      </label>
      <label>
        Activity
        <input
          value={activityNumber}
          onChange={(e) => onActivityNumber(e.target.value.trim())}
          inputMode="numeric"
          placeholder="4 digits"
          aria-invalid={activityError}
          className={activityError ? 'invalid' : ''}
        />
      </label>
      {numberLocked && <small>Network is locked because time entries use it.</small>}
      {numberError && <small className="bad">Network must be exactly 12 digits ({number.length} characters entered).</small>}
      {activityError && (
        <small className="bad">Activity must be exactly 4 digits ({activityNumber.length} characters entered).</small>
      )}
    </div>
  );
}

interface FormProps {
  current: Nwa | undefined;
  numberLocked: boolean;
  run: Run;
  onSaved: () => void;
  onClose: () => void;
}

function NwaForm({ current, numberLocked, run, onSaved, onClose }: FormProps) {
  const [number, setNumber] = useState(current?.number ?? '');
  const [activityNumber, setActivityNumber] = useState(current?.activityNumber ?? '');
  const [projectName, setProjectName] = useState(current?.projectName ?? '');

  // An NWA saved with an older Network length, or before Activity existed, can still be edited.
  const numberValid = numberLocked || isValidNwaNumber(number) || number === current?.number;
  const activityValid = isValidActivityNumber(activityNumber) || (!!current && activityNumber === current.activityNumber);
  const valid = numberValid && activityValid && projectName.trim() !== '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    const saved = await run(() =>
      current
        ? window.api.updateNwa(current.id, { number: numberLocked ? undefined : number, activityNumber, projectName })
        : window.api.createNwa({ number, activityNumber, projectName }),
    );
    if (saved) onSaved();
  };

  return (
    <form onSubmit={submit}>
      <h2>{current ? 'Edit NWA' : 'New NWA'}</h2>
      <ChargeInputs
        number={number}
        activityNumber={activityNumber}
        onNumber={setNumber}
        onActivityNumber={setActivityNumber}
        numberLocked={numberLocked}
        savedNumber={current?.number}
        autoFocus={!current}
      />
      {current && current.updates.length > 0 && (
        <small>
          This is the original NWA, used before {fullDate(current.updates[0].effectiveDate)}. Later ones are under Update.
        </small>
      )}
      <label>
        Project name
        <input value={projectName} onChange={(e) => setProjectName(e.target.value)} />
      </label>
      <div className="actions">
        <button type="submit" disabled={!valid}>
          {current ? 'Save changes' : 'Create NWA'}
        </button>
        {current && (
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

interface UpdateProps {
  nwa: Nwa;
  run: Run;
  onSaved: () => void;
  onClose: () => void;
}

/** Schedules a new NWA for the same project, and lists the ones already scheduled. */
function UpdateForm({ nwa, run, onSaved, onClose }: UpdateProps) {
  const [number, setNumber] = useState('');
  const [activityNumber, setActivityNumber] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');

  // The year check ignores partly typed years such as 0002.
  const valid = isValidNwaNumber(number) && isValidActivityNumber(activityNumber) && effectiveDate >= '1970';
  const replaces = nwa.updates.some((u) => u.effectiveDate === effectiveDate);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    if (await run(() => window.api.updateNwa(nwa.id, { update: { number, activityNumber, effectiveDate } }))) onSaved();
  };

  return (
    <form onSubmit={submit}>
      <h2>Update NWA</h2>
      <div>
        Project: <strong>{nwa.projectName}</strong>
      </div>
      <ChargeInputs
        number={number}
        activityNumber={activityNumber}
        onNumber={setNumber}
        onActivityNumber={setActivityNumber}
        autoFocus
      />
      <label>
        Effective date
        <input type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} />
        <small>
          Time on or after this date uses the new NWA, including time already entered. Earlier time keeps the old one.
        </small>
        {replaces && <small>Replaces the update already set for this date.</small>}
      </label>
      <div className="actions">
        <button type="submit" disabled={!valid}>
          Save update
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <table>
        <thead>
          <tr>
            <th>Network</th>
            <th>Activity</th>
            <th>Effective</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{nwa.number}</td>
            <td>{nwa.activityNumber}</td>
            <td>Original</td>
            <td />
          </tr>
          {nwa.updates.map((u) => (
            <tr key={u.effectiveDate}>
              <td>{u.number}</td>
              <td>{u.activityNumber}</td>
              <td>{fullDate(u.effectiveDate)}</td>
              <td>
                <button
                  type="button"
                  onClick={() => {
                    const text = `Remove the update to NWA ${u.number} ${u.activityNumber} from ${fullDate(u.effectiveDate)}? Time from that date on goes back to the NWA before it.`;
                    if (window.confirm(text)) void run(() => window.api.updateNwa(nwa.id, { removeUpdate: u.effectiveDate }));
                  }}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </form>
  );
}
