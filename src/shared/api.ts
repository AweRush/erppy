import type { Entry } from './entries';
import type { NewNwa, Nwa, NwaChanges } from './nwa';
import type { Settings, UiSettings } from './settings';

export interface InitialData {
  dataDir: string;
  settings: Settings;
  nwas: Nwa[];
  months: string[];
  errors: string[];
}

/** Everything the renderer can ask of the main process (exposed by the preload). */
export interface TimesheetApi {
  init(): Promise<InitialData>;
  listMonths(): Promise<string[]>;
  loadMonth(month: string): Promise<Entry[]>;
  saveDay(date: string, entries: Entry[]): Promise<Entry[]>;
  createNwa(input: NewNwa): Promise<Nwa[]>;
  updateNwa(id: string, changes: NwaChanges): Promise<Nwa[]>;
  deleteNwa(id: string): Promise<Nwa[]>;
  referencedNwas(): Promise<string[]>;
  saveUiSettings(changes: UiSettings): Promise<Settings>;
  copyText(text: string): Promise<void>;
}

export const API_METHODS: (keyof TimesheetApi)[] = [
  'init',
  'listMonths',
  'loadMonth',
  'saveDay',
  'createNwa',
  'updateNwa',
  'deleteNwa',
  'referencedNwas',
  'saveUiSettings',
  'copyText',
];

export type ApiResult = { ok: true; value: unknown } | { ok: false; error: string };
