import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

// Box sync (and virus scanners) briefly lock files, so these codes are retried.
const TRANSIENT = new Set(['EBUSY', 'EPERM', 'EACCES']);
const DELAYS_MS = [50, 100, 200, 400, 800, 1600];

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException)?.code ?? '';

export async function retry<T>(operation: () => Promise<T>, delays = DELAYS_MS): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!TRANSIENT.has(errorCode(error)) || attempt >= delays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

export function describeFsError(error: unknown, file: string, action: 'read' | 'save'): Error {
  const code = errorCode(error);
  const reason = TRANSIENT.has(code)
    ? 'The file is locked or the folder is not writable. Close any program that has it open (such as Excel), wait for Box to finish syncing, and try again.'
    : code === 'ENOSPC'
      ? 'The disk is full.'
      : (error as Error).message;
  return new Error(`Could not ${action} ${file}${code ? ` (${code})` : ''}. ${reason}`);
}

/** Returns null when the file does not exist. */
export async function readTextFile(file: string): Promise<string | null> {
  try {
    return await retry(() => fs.readFile(file, 'utf8'));
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null;
    throw describeFsError(error, file, 'read');
  }
}

/** Writes a temp file in the same folder, then renames it over the target. */
export async function writeFileAtomic(file: string, content: string): Promise<void> {
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.${randomBytes(4).toString('hex')}.tmp`);
  try {
    await retry(() => fs.writeFile(temp, content, { encoding: 'utf8', flush: true }));
    await retry(() => fs.rename(temp, file));
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {});
    throw describeFsError(error, file, 'save');
  }
}

export async function checkWritable(dir: string): Promise<void> {
  const probe = path.join(dir, `.write-test-${randomBytes(4).toString('hex')}.tmp`);
  try {
    await retry(() => fs.writeFile(probe, ''));
  } catch (error) {
    throw new Error(
      `The data folder is not writable:\n${dir}\n\nMove the app to a folder you can write to. (${errorCode(error) || (error as Error).message})`,
    );
  }
  await retry(() => fs.rm(probe, { force: true })).catch(() => {});
}
