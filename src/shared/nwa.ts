import { isValidDate } from './dates';

// A Network (12 digits) and its Activity (4 digits) together are the NWA. Both are text.
export const NWA_NUMBER_PATTERN = /^[0-9]{12}$/;
export const ACTIVITY_NUMBER_PATTERN = /^[0-9]{4}$/;

export interface NwaCharge {
  number: string;
  /** Empty only for NWAs saved before Activity existed. */
  activityNumber: string;
}

/** A charge that replaces the previous one from its effective date on. */
export interface NwaUpdate extends NwaCharge {
  effectiveDate: string;
}

/** One project. `number` and `activityNumber` are the original charge; use chargeOn for a given date. */
export interface Nwa extends NwaCharge {
  /** What entries refer to. Set once and never changed, so entries follow the project through updates. */
  id: string;
  projectName: string;
  active: boolean;
  /** Sorted by effective date, at most one per date. */
  updates: NwaUpdate[];
}

export interface NewNwa extends NwaCharge {
  projectName: string;
}

export interface NwaChanges {
  number?: string;
  activityNumber?: string;
  projectName?: string;
  active?: boolean;
  /** Adds a dated change of charge, replacing any update with the same effective date. */
  update?: NwaUpdate;
  /** Effective date of the update to remove. */
  removeUpdate?: string;
}

export const isValidNwaNumber = (number: string) => NWA_NUMBER_PATTERN.test(number);
export const isValidActivityNumber = (activityNumber: string) => ACTIVITY_NUMBER_PATTERN.test(activityNumber);

const sameCharge = (a: NwaCharge, b: NwaCharge) => a.number === b.number && a.activityNumber === b.activityNumber;

/** The charge in effect on a date: the latest update effective by then, otherwise the original. */
export function chargeOn(nwa: Nwa, date: string): NwaCharge {
  const { number, activityNumber } = nwa.updates.filter((u) => u.effectiveDate <= date).at(-1) ?? nwa;
  return { number, activityNumber };
}

function requireText(value: string, label: string): string {
  const text = String(value ?? '').trim();
  if (!text) throw new Error(`${label} is required.`);
  return text;
}

function requireNumber(value: string): string {
  const number = requireText(value, 'Network');
  if (!isValidNwaNumber(number)) throw new Error('Network must be exactly 12 digits.');
  return number;
}

function requireActivityNumber(value: string): string {
  const activityNumber = requireText(value, 'Activity');
  if (!isValidActivityNumber(activityNumber)) throw new Error('Activity must be exactly 4 digits.');
  return activityNumber;
}

/** One Network can have several activities, so only the pair must be unique, across every other project's charges. */
function requireUnusedCharge(others: Nwa[], charge: NwaCharge) {
  const owner = others.find((n) => [n, ...n.updates].some((c) => sameCharge(c, charge)));
  if (owner) {
    throw new Error(`Network ${charge.number} Activity ${charge.activityNumber} already exists (${owner.projectName}).`);
  }
}

export function createNwa(list: Nwa[], input: NewNwa): Nwa[] {
  const number = requireNumber(input.number);
  const activityNumber = requireActivityNumber(input.activityNumber);
  const projectName = requireText(input.projectName, 'Project name');
  requireUnusedCharge(list, { number, activityNumber });
  // Readable in the CSV files. A suffix is needed only if an edited NWA still holds this id.
  const base = `${number}-${activityNumber}`;
  let id = base;
  for (let i = 2; list.some((n) => n.id === id); i++) id = `${base}-${i}`;
  return [...list, { id, number, activityNumber, projectName, active: true, updates: [] }];
}

function addUpdate(nwa: Nwa, others: Nwa[], input: NwaUpdate): NwaUpdate[] {
  const number = requireNumber(input.number);
  const activityNumber = requireActivityNumber(input.activityNumber);
  const { effectiveDate } = input;
  if (!isValidDate(effectiveDate)) throw new Error('Effective date is not a valid date.');
  const charge = { number, activityNumber };
  requireUnusedCharge(others, charge);
  const updates = nwa.updates.filter((u) => u.effectiveDate !== effectiveDate);
  if (sameCharge(chargeOn({ ...nwa, updates }, effectiveDate), charge)) {
    throw new Error(`Network ${number} Activity ${activityNumber} is already in effect on ${effectiveDate}.`);
  }
  return [...updates, { ...charge, effectiveDate }].sort(compareUpdates);
}

const compareUpdates = (a: NwaUpdate, b: NwaUpdate) => a.effectiveDate.localeCompare(b.effectiveDate);

export function updateNwa(list: Nwa[], id: string, changes: NwaChanges, isReferenced: boolean): Nwa[] {
  const current = list.find((n) => n.id === id);
  if (!current) throw new Error(`NWA ${id} was not found.`);
  const others = list.filter((n) => n !== current);
  const next: Nwa = { ...current };

  if (changes.number !== undefined && changes.number.trim() !== current.number) {
    // TBD: #13 Correcting a used number would silently change past exports, so it is locked.
    if (isReferenced) throw new Error('This Network is used by time entries and cannot be changed.');
    next.number = requireNumber(changes.number);
  }
  if (changes.activityNumber !== undefined && changes.activityNumber.trim() !== current.activityNumber) {
    next.activityNumber = requireActivityNumber(changes.activityNumber);
  }
  if (!sameCharge(next, current)) requireUnusedCharge(others, next);
  if (changes.projectName !== undefined) next.projectName = requireText(changes.projectName, 'Project name');
  if (changes.active !== undefined) next.active = changes.active;
  if (changes.removeUpdate !== undefined) {
    next.updates = next.updates.filter((u) => u.effectiveDate !== changes.removeUpdate);
  }
  if (changes.update) next.updates = addUpdate(next, others, changes.update);
  return list.map((n) => (n === current ? next : n));
}

export function deleteNwa(list: Nwa[], id: string, isReferenced: boolean): Nwa[] {
  if (isReferenced) throw new Error('This NWA is used by time entries. Deactivate it instead.');
  return list.filter((n) => n.id !== id);
}

const compareText = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare;

type NwaSortKey = NwaCharge & { projectName: string };

/** Alphabetical by project name, ties broken by Network, then Activity. */
export function compareNwas(a: NwaSortKey, b: NwaSortKey) {
  return (
    compareText(a.projectName, b.projectName) ||
    compareText(a.number, b.number) ||
    a.number.localeCompare(b.number) ||
    a.activityNumber.localeCompare(b.activityNumber)
  );
}

export const sortNwas = (list: Nwa[]) => [...list].sort(compareNwas);

/** The Daily pane list: active NWAs only, narrowed by project name or by the charge in effect on the date. */
export function selectableNwas(list: Nwa[], date: string, filter = ''): Nwa[] {
  const needle = filter.trim().toLowerCase();
  return sortNwas(
    list.filter((n) => {
      const { number, activityNumber } = chargeOn(n, date);
      return n.active && `${n.projectName}\n${number} ${activityNumber}`.toLowerCase().includes(needle);
    }),
  );
}

const isCharge = (c: Partial<NwaCharge> | null) =>
  !!c && typeof c.number === 'string' && ['string', 'undefined'].includes(typeof c.activityNumber);

const isUpdate = (u: Partial<NwaUpdate> | null) =>
  isCharge(u) && typeof u?.effectiveDate === 'string' && isValidDate(u.effectiveDate);

/**
 * Does not apply the digit rules: an existing file must always load. NWAs saved before
 * Activity existed keep their number as id, because their entries refer to it.
 * Fields left over from the earlier separate charge code are dropped.
 */
export function parseNwaList(text: string): Nwa[] {
  const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  const valid =
    Array.isArray(data) &&
    data.every(
      (n) =>
        isCharge(n) &&
        typeof n.projectName === 'string' &&
        ['string', 'undefined'].includes(typeof n.id) &&
        (n.updates === undefined || (Array.isArray(n.updates) && n.updates.every(isUpdate))),
    );
  if (!valid) throw new Error('Expected a list of NWAs with text "number" and "projectName", and valid "updates".');
  return (data as (Nwa & Partial<Nwa>)[]).map((n) => ({
    id: n.id ?? n.number,
    number: n.number,
    activityNumber: n.activityNumber ?? '',
    projectName: n.projectName,
    active: n.active !== false,
    updates: (n.updates ?? [])
      .map(({ number, activityNumber, effectiveDate }) => ({ number, activityNumber: activityNumber ?? '', effectiveDate }))
      .sort(compareUpdates),
  }));
}
