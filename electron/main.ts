import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu } from 'electron';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Storage } from './storage';
import { API_METHODS, type ApiResult, type InitialData, type TimesheetApi } from '../src/shared/api';
import { monthOf, today } from '../src/shared/dates';
import { DEFAULT_SETTINGS } from '../src/shared/settings';

const devServerUrl = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;

// The portable launcher unpacks to a temp folder and reports where the .exe really is.
const dataDir = app.isPackaged
  ? (process.env.PORTABLE_EXECUTABLE_DIR ?? path.dirname(process.execPath))
  : app.getAppPath();

// Chromium's cache goes to a temp folder, away from AppData and the synced data folder.
const profileId = createHash('sha256').update(dataDir.toLowerCase()).digest('hex').slice(0, 12);
app.setPath('userData', path.join(app.getPath('temp'), `erp-timesheet-profile-${profileId}`));

const storage = new Storage(dataDir);
let window: BrowserWindow | null = null;

const handlers: TimesheetApi = {
  async init() {
    const errors: string[] = [];
    const attempt = async <T>(operation: Promise<T>, fallback: T) => {
      try {
        return await operation;
      } catch (error) {
        errors.push((error as Error).message);
        return fallback;
      }
    };
    const data: InitialData = {
      dataDir,
      settings: await attempt(storage.loadSettings(), DEFAULT_SETTINGS),
      nwas: await attempt(storage.loadNwas(), []),
      months: await attempt(storage.listMonths(), []),
      errors,
    };
    return data;
  },
  listMonths: () => storage.listMonths(),
  loadMonth: async (month) => {
    await storage.idle();
    return storage.loadMonth(month);
  },
  saveDay: (date, entries) => storage.saveDay(date, entries),
  createNwa: (input) => storage.createNwa(input),
  updateNwa: (id, changes) => storage.updateNwa(id, changes),
  deleteNwa: (id) => storage.deleteNwa(id),
  referencedNwas: async () => {
    await storage.idle();
    return storage.referencedNwas();
  },
  saveUiSettings: (changes) => storage.saveUiSettings(changes),
  copyText: async (text) => clipboard.writeText(String(text)),
};

function registerHandlers() {
  for (const method of API_METHODS) {
    ipcMain.handle(method, async (_event, ...args: unknown[]): Promise<ApiResult> => {
      try {
        const handler = handlers[method] as (...a: unknown[]) => Promise<unknown>;
        return { ok: true, value: await handler(...args) };
      } catch (error) {
        return { ok: false, error: (error as Error).message };
      }
    });
  }
}

async function createWindow() {
  window = new BrowserWindow({
    width: 1500,
    height: 850,
    minWidth: 1000,
    minHeight: 560,
    title: 'ERP Timesheet',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  window.once('ready-to-show', () => {
    window?.maximize();
    window?.show();
  });
  window.on('closed', () => (window = null));
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  // The renderer blocks unloading while a change has not reached disk.
  window.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(window!, {
      type: 'warning',
      buttons: ['Keep open', 'Quit and lose changes'],
      defaultId: 0,
      cancelId: 0,
      message: 'Some changes have not been saved.',
    });
    if (choice === 1) event.preventDefault();
  });

  if (devServerUrl) await window.loadURL(devServerUrl);
  else await window.loadFile(path.join(__dirname, '../renderer/index.html'));
}

async function start() {
  await app.whenReady();
  Menu.setApplicationMenu(null);
  registerHandlers();
  try {
    await storage.checkWritable();
    await storage.initialize(monthOf(today()));
  } catch (error) {
    dialog.showErrorBox('ERP Timesheet cannot save data', (error as Error).message);
  }
  await createWindow();
}

if (!app.requestSingleInstanceLock()) {
  // A second copy on the same data folder would overwrite the first one's changes.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  let flushed = false;
  app.on('will-quit', (event) => {
    if (flushed) return;
    event.preventDefault();
    storage.idle().finally(() => {
      flushed = true;
      app.quit();
    });
  });
  start().catch((error) => {
    dialog.showErrorBox('ERP Timesheet could not start', String(error?.message ?? error));
    app.quit();
  });
}
