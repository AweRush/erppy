import { promises as fs } from 'node:fs';
import path from 'node:path';
import { checkWritable, readTextFile, retry, writeFileAtomic } from './atomicWrite';
import { isValidDate, isValidMonth, monthOf } from '../src/shared/dates';
import { parseEntries, replaceDay, serializeEntries, timesheetFileName, type Entry } from '../src/shared/entries';
import * as nwaRules from '../src/shared/nwa';
import type { NewNwa, Nwa, NwaChanges } from '../src/shared/nwa';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings, type UiSettings } from '../src/shared/settings';

const NWA_FILE = 'nwas.json';
const SETTINGS_FILE = 'settings.json';
const MONTH_FILE = /^timesheet-(\d{4}-\d{2})\.csv$/i;

const toJson = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

export class Storage {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly dir: string) {}

  /** Runs read-modify-write operations one at a time so saves cannot overwrite each other. */
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation);
    this.queue = result.catch(() => {});
    return result;
  }

  /** Resolves once every queued write has finished. */
  idle(): Promise<unknown> {
    return this.queue;
  }

  private file(name: string) {
    return path.join(this.dir, name);
  }

  private async parseFile<T>(name: string, parse: (text: string) => T): Promise<T | null> {
    const text = await readTextFile(this.file(name));
    if (text === null) return null;
    try {
      return parse(text);
    } catch (error) {
      throw new Error(`${this.file(name)} could not be understood and was left unchanged. ${(error as Error).message}`);
    }
  }

  checkWritable() {
    return checkWritable(this.dir);
  }

  /** Creates settings.json and the month's CSV if they are not there yet. */
  initialize(month: string) {
    return this.serial(async () => {
      if ((await readTextFile(this.file(SETTINGS_FILE))) === null) {
        await writeFileAtomic(this.file(SETTINGS_FILE), toJson(DEFAULT_SETTINGS));
      }
      const name = timesheetFileName(requireMonth(month));
      if ((await readTextFile(this.file(name))) === null) {
        await writeFileAtomic(this.file(name), serializeEntries([]));
      }
    });
  }

  async listMonths(): Promise<string[]> {
    const names = await retry(() => fs.readdir(this.dir));
    return names
      .map((name) => MONTH_FILE.exec(name)?.[1])
      .filter((month): month is string => !!month && isValidMonth(month))
      .sort();
  }

  async loadMonth(month: string): Promise<Entry[]> {
    const name = timesheetFileName(requireMonth(month));
    return (await this.parseFile(name, (text) => parseEntries(text, month))) ?? [];
  }

  /** Replaces one day's entries in that date's month file and returns the month. */
  saveDay(date: string, dayEntries: Entry[]): Promise<Entry[]> {
    return this.serial(async () => {
      if (!isValidDate(date)) throw new Error(`Invalid date: ${date}`);
      const month = monthOf(date);
      const name = timesheetFileName(month);
      const existing = await this.parseFile(name, (text) => parseEntries(text, month));
      const next = replaceDay(existing ?? [], date, dayEntries);
      if (existing === null && next.length === 0) return next;
      const content = serializeEntries(next);
      parseEntries(content, month); // never write something that cannot be read back
      await writeFileAtomic(this.file(name), content);
      return next;
    });
  }

  async loadNwas(): Promise<Nwa[]> {
    return (await this.parseFile(NWA_FILE, nwaRules.parseNwaList)) ?? [];
  }

  /** Ids of every NWA used by any entry in any month file. */
  async referencedNwas(): Promise<string[]> {
    const used = new Set<string>();
    for (const month of await this.listMonths()) {
      for (const entry of await this.loadMonth(month)) used.add(entry.nwa);
    }
    return [...used];
  }

  private changeNwas(change: (list: Nwa[]) => Nwa[] | Promise<Nwa[]>): Promise<Nwa[]> {
    return this.serial(async () => {
      const next = await change(await this.loadNwas());
      await writeFileAtomic(this.file(NWA_FILE), toJson(next));
      return next;
    });
  }

  createNwa(input: NewNwa) {
    return this.changeNwas((list) => nwaRules.createNwa(list, input));
  }

  updateNwa(id: string, changes: NwaChanges) {
    return this.changeNwas(async (list) => {
      const referenced = changes.number !== undefined && (await this.referencedNwas()).includes(id);
      return nwaRules.updateNwa(list, id, changes, referenced);
    });
  }

  deleteNwa(id: string) {
    return this.changeNwas(async (list) =>
      nwaRules.deleteNwa(list, id, (await this.referencedNwas()).includes(id)),
    );
  }

  private async readSettingsObject(): Promise<Record<string, unknown>> {
    const data = await this.parseFile(SETTINGS_FILE, (text) => {
      const value: unknown = JSON.parse(text.replace(/^﻿/, ''));
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
      return value as Record<string, unknown>;
    });
    return data ?? { ...DEFAULT_SETTINGS };
  }

  async loadSettings(): Promise<Settings> {
    return normalizeSettings(await this.readSettingsObject());
  }

  /** Re-reads the file first, so hand edits to the Att and Premium ID lists are kept. */
  saveUiSettings(changes: UiSettings): Promise<Settings> {
    return this.serial(async () => {
      const data = await this.readSettingsObject();
      if (changes.exportFormat) data.exportFormat = changes.exportFormat;
      await writeFileAtomic(this.file(SETTINGS_FILE), toJson(data));
      return normalizeSettings(data);
    });
  }
}

function requireMonth(month: string): string {
  if (!isValidMonth(month)) throw new Error(`Invalid month: ${month}`);
  return month;
}
