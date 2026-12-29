import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { chargeOn, createNwa, deleteNwa, isValidActivityNumber, isValidNwaNumber, parseNwaList, selectableNwas, updateNwa, type Nwa } from '../src/shared/nwa';
import { Storage } from '../electron/storage';
import { entry, useTempStorage } from './helpers';

const input = { number: '000000000042', activityNumber: '0010', projectName: 'Alpha' };
const ID = '000000000042-0010';
const update = { number: '007777777777', activityNumber: '0020', effectiveDate: '2026-12-02' };

const nwa = (number: string, projectName: string, active = true): Nwa => ({
  id: number,
  number,
  activityNumber: '0010',
  projectName,
  active,
  updates: [],
});

describe('Network validation', () => {
  it('requires exactly 12 digits', () => {
    expect(isValidNwaNumber('000123456789')).toBe(true);
    expect(isValidNwaNumber('000000000000')).toBe(true);
    for (const bad of ['', '12345678901', '1234567890123', '1234567890', '123456-78901', ' 123456789012', '12345678901a', '１２３４５６７８９０１２']) {
      expect(isValidNwaNumber(bad), bad).toBe(false);
    }
    expect(() => createNwa([], { ...input, number: '123' })).toThrow(/12 digits/);
    expect(() => updateNwa(createNwa([], input), ID, { number: 'abc' }, false)).toThrow(/12 digits/);
  });

  it('keeps a 10-digit Network saved earlier, until it is changed', () => {
    const list = parseNwaList(JSON.stringify([{ id: 'old', number: '1234567890', activityNumber: '0010', projectName: 'Old' }]));
    const renamed = updateNwa(list, 'old', { number: '1234567890', projectName: 'New' }, false);
    expect(renamed[0]).toMatchObject({ number: '1234567890', projectName: 'New' });
    expect(() => updateNwa(list, 'old', { number: '1234567891' }, false)).toThrow(/12 digits/);
  });

  it('requires an Activity of exactly 4 digits, kept as text', () => {
    expect(isValidActivityNumber('0010')).toBe(true);
    for (const bad of ['', '12345678901', '1234567890123', '1234567890', '123456-78901', ' 123456789012', '12345678901a', '１２３４５６７８９０１２']) expect(isValidActivityNumber(bad), bad).toBe(false);
    expect(() => createNwa([], { ...input, activityNumber: '10' })).toThrow(/4 digits/);
    expect(createNwa([], input)[0].activityNumber).toBe('0010');
  });
});

describe('NWA management', () => {
  it('requires a unique number + activity pair and keeps it as text', () => {
    const list = createNwa([], input);
    expect(() => createNwa(list, input)).toThrow(/already exists/);
    expect(createNwa(list, { ...input, number: '004200000000' })).toHaveLength(2);
    expect(createNwa(list, { ...input, activityNumber: '0020' })).toHaveLength(2);
    expect(list[0].number).toBe('000000000042');
  });

  it('refuses to rename or delete a referenced NWA', () => {
    const list = createNwa([], input);
    expect(() => updateNwa(list, ID, { number: '009999999999' }, true)).toThrow(/cannot be changed/);
    expect(updateNwa(list, ID, { number: '009999999999' }, false)[0].number).toBe('009999999999');
    expect(() => deleteNwa(list, ID, true)).toThrow(/Deactivate/);
    expect(deleteNwa(list, ID, false)).toEqual([]);
    expect(updateNwa(list, ID, { active: false }, true)[0].active).toBe(false);
  });
});

describe('NWA updates', () => {
  const updated = () => updateNwa(createNwa([], input), ID, { update }, true);

  it('switches number and activity on the effective date and keeps the project', () => {
    const [nwa] = updated();
    expect(nwa).toMatchObject({ id: ID, projectName: 'Alpha', number: '000000000042' });
    expect(chargeOn(nwa, '2026-12-01')).toEqual({ number: '000000000042', activityNumber: '0010' });
    for (const date of ['2026-12-02', '2026-12-03']) {
      expect(chargeOn(nwa, date)).toEqual({ number: '007777777777', activityNumber: '0020' });
    }
  });

  it('keeps updates in date order whatever order they are added in', () => {
    const early = { number: '005555555555', activityNumber: '0010', effectiveDate: '2026-11-01' };
    const [nwa] = updateNwa(updated(), ID, { update: early }, true);
    expect(nwa.updates.map((u) => u.effectiveDate)).toEqual(['2026-11-01', '2026-12-02']);
    expect(chargeOn(nwa, '2026-11-15').number).toBe('005555555555');
    expect(chargeOn(nwa, '2026-12-15').number).toBe('007777777777');
  });

  it('replaces an update on the same date and can remove it', () => {
    const [nwa] = updateNwa(updated(), ID, { update: { ...update, activityNumber: '0030' } }, true);
    expect(nwa.updates).toEqual([{ ...update, activityNumber: '0030' }]);
    expect(updateNwa([nwa], ID, { removeUpdate: update.effectiveDate }, true)[0].updates).toEqual([]);
  });

  it('rejects invalid, unchanged and already used charges', () => {
    const list = createNwa(updated(), { ...input, number: '004200000000', projectName: 'Beta' });
    const add = (changes: object) => () => updateNwa(list, ID, { update: { ...update, ...changes } }, true);
    expect(add({ number: '1' })).toThrow(/12 digits/);
    expect(add({ activityNumber: '1' })).toThrow(/4 digits/);
    expect(add({ effectiveDate: '2026-02-30' })).toThrow(/valid date/);
    expect(add({ effectiveDate: '2026-12-05' })).toThrow(/already in effect/);
    expect(add({ number: '004200000000', activityNumber: '0010' })).toThrow(/already exists \(Beta\)/);
    expect(() => createNwa(list, { ...input, ...update })).toThrow(/already exists \(Alpha\)/);
  });

  it('filters by the charge in effect on the date', () => {
    expect(selectableNwas(updated(), '2026-12-01', '7777')).toHaveLength(0);
    expect(selectableNwas(updated(), '2026-12-02', '7777')).toHaveLength(1);
  });
});

describe('NWA list', () => {
  it('sorts alphabetically by project name, then Network, and hides inactive ones', () => {
    const list = [nwa('9', 'beta'), nwa('200', 'Alpha'), nwa('0100', 'Alpha'), nwa('1', 'Aardvark', false), nwa('5', 'Charlie')];
    expect(selectableNwas(list, '2026-12-01').map((n) => `${n.projectName}/${n.number}`)).toEqual([
      'Alpha/0100',
      'Alpha/200',
      'beta/9',
      'Charlie/5',
    ]);
    expect(selectableNwas(list, '2026-12-01', 'alp').map((n) => n.number)).toEqual(['0100', '200']);
    expect(selectableNwas(list, '2026-12-01', '0100').map((n) => n.number)).toEqual(['0100']);
  });
});

describe('NWA storage', () => {
  const temp = useTempStorage();

  it('blocks deletion of an NWA used in any month', async () => {
    await temp.storage.createNwa(input);
    await temp.storage.saveDay('2025-03-04', [entry({ nwa: ID })]);
    await expect(temp.storage.deleteNwa(ID)).rejects.toThrow(/Deactivate/);
    await temp.storage.saveDay('2025-03-04', []);
    await expect(temp.storage.deleteNwa(ID)).resolves.toEqual([]);
  });

  it('keeps Activity and updates after a reload', async () => {
    await temp.storage.createNwa(input);
    const saved = await temp.storage.updateNwa(ID, { update });
    expect(saved[0].updates).toEqual([update]);
    expect(await new Storage(temp.dir).loadNwas()).toEqual(saved);
  });

  it('gives an NWA saved without an Activity one, even while entries use it', async () => {
    writeFileSync(path.join(temp.dir, 'nwas.json'), JSON.stringify([{ number: 'RE', projectName: 'Old', active: true }]));
    await temp.storage.saveDay('2026-12-03', [entry({ nwa: 'RE' })]);
    await temp.storage.updateNwa('RE', { active: false });
    const [nwa] = await temp.storage.updateNwa('RE', { activityNumber: '0010' });
    expect(nwa).toEqual({ id: 'RE', number: 'RE', activityNumber: '0010', projectName: 'Old', active: false, updates: [] });
    await expect(temp.storage.updateNwa('RE', { number: input.number })).rejects.toThrow(/cannot be changed/);
  });
});
