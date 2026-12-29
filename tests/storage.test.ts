import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { retry } from '../electron/atomicWrite';
import { Storage } from '../electron/storage';
import { parseCsv, toCsv } from '../src/shared/csv';
import { entriesForDate, parseEntries, serializeEntries } from '../src/shared/entries';
import { isHoursDraft, parseHours, sumHours } from '../src/shared/hours';
import { entry, useTempStorage } from './helpers';

const read = (dir: string, name: string) => readFileSync(path.join(dir, name), 'utf8');

describe('CSV', () => {
  it('round-trips commas, quotes, newlines, empty and padded fields', () => {
    const rows = [
      ['a,b', 'say "hi"', 'line1\r\nline2', '', ' padded '],
      ['plain', '"', ',', 'x', 'y'],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });

  it('round-trips entries', () => {
    const entries = [
      entry({ order: 1, hours: 1.5, timeTypeSpecial: 'TS' }),
      entry({ order: 2, hours: null, timeType: 'odd,"type"' }),
      entry({ order: 3, hours: 0 }),
    ];
    expect(parseEntries(serializeEntries(entries), '2026-12')).toEqual(entries);
  });

  it('accepts a BOM and LF line endings', () => {
    const text = '﻿id,date,order,nwa,timeType,timeTypeSpecial,hours\nx,2026-12-01,1,007,RG,,2\n';
    expect(parseEntries(text, '2026-12')[0]).toMatchObject({ nwa: '007', hours: 2 });
  });

  it('rejects rows it cannot understand instead of dropping them', () => {
    const header = 'id,date,order,nwa,timeType,timeTypeSpecial,hours\n';
    expect(() => parseEntries(header + 'x,12/1/2026,1,7,RG,,2\n', '2026-12')).toThrow(/Row 2/);
    expect(() => parseEntries(header + 'x,2026-11-30,1,7,RG,,2\n', '2026-12')).toThrow(/does not belong/);
    expect(() => parseEntries(header + 'x,2026-12-01,1,7,RG,,-1\n', '2026-12')).toThrow(/hours/);
  });
});

describe('hours', () => {
  it('accepts decimals and rejects negatives and text', () => {
    expect(parseHours('1.5')).toBe(1.5);
    expect(parseHours('.25')).toBe(0.25);
    expect(parseHours('')).toBeNull();
    for (const bad of ['-1', 'abc', '1e3', '1.234', '1,5']) expect(parseHours(bad)).toBeUndefined();
    expect(isHoursDraft('1.')).toBe(true);
  });

  it('adds without floating point drift and ignores empty values', () => {
    expect(sumHours([0.1, 0.2, null, 0])).toBe(0.3);
  });
});

describe('storage', () => {
  const temp = useTempStorage();

  it('creates the current month CSV and settings.json on first start', async () => {
    await temp.storage.initialize('2026-12');
    expect(read(temp.dir, 'timesheet-2026-12.csv')).toBe('id,date,order,nwa,timeType,timeTypeSpecial,hours\r\n');
    expect(JSON.parse(read(temp.dir, 'settings.json'))).toMatchObject({
      exportFormat: 'tsv',
      timeTypes: ['RG'],
      timeTypeSpecials: ['TS'],
    });
  });

  it('keeps leading zeros in Network', async () => {
    await temp.storage.createNwa({ number: '000000000123', activityNumber: '0010', projectName: 'Zero' });
    await temp.storage.saveDay('2026-12-03', [entry({ nwa: '000000000123-0010' })]);
    const reopened = new Storage(temp.dir);
    expect((await reopened.loadMonth('2026-12'))[0].nwa).toBe('000000000123-0010');
    expect((await reopened.loadNwas())[0].number).toBe('000000000123');
  });

  it('loads an NWA list saved with the earlier separate charge code', async () => {
    const old = [{ number: '42', projectName: 'Old', active: false, history: [{ code: '001234567890' }] }];
    writeFileSync(path.join(temp.dir, 'nwas.json'), JSON.stringify(old));
    expect(await temp.storage.loadNwas()).toEqual([
      { id: '42', number: '42', activityNumber: '', projectName: 'Old', active: false, updates: [] },
    ]);
  });

  it('allows the same NWA more than once in a day', async () => {
    await temp.storage.saveDay('2026-12-03', [entry({ hours: 1 }), entry({ hours: 2 }), entry({ hours: 3, timeTypeSpecial: 'TS' })]);
    const loaded = await temp.storage.loadMonth('2026-12');
    expect(loaded.map((e) => [e.nwa, e.hours])).toEqual([
      ['001234', 1],
      ['001234', 2],
      ['001234', 3],
    ]);
    expect(new Set(loaded.map((e) => e.id)).size).toBe(3);
  });

  it('keeps entry order after reload', async () => {
    const day = ['c', 'a', 'b'].map((nwa) => entry({ nwa }));
    await temp.storage.saveDay('2026-12-03', day);
    await temp.storage.saveDay('2026-12-01', [entry({ nwa: 'z' })]);
    let loaded = entriesForDate(await new Storage(temp.dir).loadMonth('2026-12'), '2026-12-03');
    expect(loaded.map((e) => [e.nwa, e.order])).toEqual([['c', 1], ['a', 2], ['b', 3]]);

    await temp.storage.saveDay('2026-12-03', [loaded[0], loaded[2]]);
    loaded = entriesForDate(await new Storage(temp.dir).loadMonth('2026-12'), '2026-12-03');
    expect(loaded.map((e) => [e.nwa, e.order])).toEqual([['c', 1], ['b', 2]]);
  });

  it('writes each date to its own month file and creates files only when needed', async () => {
    await temp.storage.saveDay('2026-11-30', [entry()]);
    await temp.storage.saveDay('2026-12-01', [entry()]);
    await temp.storage.saveDay('2027-01-01', []);
    expect(await temp.storage.listMonths()).toEqual(['2026-11', '2026-12']);
    expect((await temp.storage.loadMonth('2026-11')).map((e) => e.date)).toEqual(['2026-11-30']);
    expect((await temp.storage.loadMonth('2026-12')).map((e) => e.date)).toEqual(['2026-12-01']);
    expect(await temp.storage.loadMonth('2027-01')).toEqual([]);
  });

  it('does not lose entries when saves overlap, and leaves no temp files', async () => {
    await Promise.all(
      ['01', '02', '03', '04', '07'].map((d) => temp.storage.saveDay(`2026-12-${d}`, [entry()])),
    );
    expect(await temp.storage.loadMonth('2026-12')).toHaveLength(5);
    expect(readdirSync(temp.dir)).toEqual(['timesheet-2026-12.csv']);
  });

  it('never overwrites a file it cannot read', async () => {
    const file = path.join(temp.dir, 'timesheet-2026-12.csv');
    writeFileSync(file, 'not,a,timesheet\n1,2,3\n');
    await expect(temp.storage.saveDay('2026-12-03', [entry()])).rejects.toThrow(/left unchanged/);
    expect(readFileSync(file, 'utf8')).toBe('not,a,timesheet\n1,2,3\n');
    writeFileSync(path.join(temp.dir, 'nwas.json'), '{ broken');
    await expect(temp.storage.createNwa({ number: '001234567890', activityNumber: '0010', projectName: 'p' })).rejects.toThrow();
    expect(read(temp.dir, 'nwas.json')).toBe('{ broken');
  });

  it('keeps hand-edited lists and unknown keys when saving UI settings', async () => {
    writeFileSync(path.join(temp.dir, 'settings.json'), JSON.stringify({ timeTypes: ['RG', 'OT'], mine: 1 }));
    const settings = await temp.storage.saveUiSettings({ exportFormat: 'csv' });
    expect(settings.timeTypes).toEqual(['RG', 'OT']);
    expect(JSON.parse(read(temp.dir, 'settings.json'))).toEqual({ timeTypes: ['RG', 'OT'], mine: 1, exportFormat: 'csv' });
    expect((await new Storage(temp.dir).loadSettings()).exportFormat).toBe('csv');
  });

  it('reports a folder it cannot write to', async () => {
    const missing = new Storage(path.join(temp.dir, 'nope'));
    await expect(missing.checkWritable()).rejects.toThrow(/not writable/);
    expect(existsSync(path.join(temp.dir, 'nope'))).toBe(false);
  });
});

describe('retry', () => {
  it('retries EBUSY and EPERM, then gives up', async () => {
    let calls = 0;
    const flaky = async () => {
      if (++calls < 3) throw Object.assign(new Error('busy'), { code: calls === 1 ? 'EBUSY' : 'EPERM' });
      return 'ok';
    };
    await expect(retry(flaky, [1, 1, 1])).resolves.toBe('ok');
    await expect(retry(async () => { throw Object.assign(new Error('x'), { code: 'EBUSY' }); }, [1])).rejects.toThrow('x');
  });
});
