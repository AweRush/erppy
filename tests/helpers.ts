import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import type { Entry } from '../src/shared/entries';
import { Storage } from '../electron/storage';

export function useTempStorage() {
  const context = {} as { dir: string; storage: Storage };
  beforeEach(() => {
    context.dir = mkdtempSync(path.join(os.tmpdir(), 'erp-timesheet-test-'));
    context.storage = new Storage(context.dir);
  });
  afterEach(() => rmSync(context.dir, { recursive: true, force: true }));
  return context;
}

let nextId = 0;
export function entry(overrides: Partial<Entry> = {}): Entry {
  nextId++;
  return {
    id: `e${nextId}`,
    date: '2026-12-03',
    order: nextId,
    nwa: '001234',
    timeType: 'RG',
    timeTypeSpecial: '',
    hours: 1,
    ...overrides,
  };
}
