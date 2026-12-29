import { DEFAULT_TIME_TYPE } from './entries';

export type ExportFormat = 'tsv' | 'csv' | 'markdown';

export interface Settings {
  exportFormat: ExportFormat;
  timeTypes: string[];
  timeTypeSpecials: string[];
}

export type UiSettings = Partial<Pick<Settings, 'exportFormat'>>;

export const DEFAULT_SETTINGS: Settings = {
  exportFormat: 'tsv',
  timeTypes: [DEFAULT_TIME_TYPE], // TBD: #2 full list of Att values
  timeTypeSpecials: ['TS'], // TBD: #3 full list of Premium ID values
};

function stringList(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  return [...new Set(value.filter((v): v is string => typeof v === 'string' && v.trim() !== ''))];
}

/** Fills in anything missing or malformed from the defaults. */
export function normalizeSettings(raw: unknown): Settings {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const timeTypes = stringList(data.timeTypes, DEFAULT_SETTINGS.timeTypes);
  return {
    exportFormat: data.exportFormat === 'csv' || data.exportFormat === 'markdown' ? data.exportFormat : 'tsv',
    // RG is the default for new entries, so it is always offered.
    timeTypes: timeTypes.includes(DEFAULT_TIME_TYPE) ? timeTypes : [DEFAULT_TIME_TYPE, ...timeTypes],
    timeTypeSpecials: stringList(data.timeTypeSpecials, DEFAULT_SETTINGS.timeTypeSpecials),
  };
}

/** Dropdown options: the configured list, plus the entry's current value if it was removed from the list. */
export const optionsFor = (list: string[], current: string) =>
  current === '' || list.includes(current) ? list : [...list, current];
