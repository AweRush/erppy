import { contextBridge, ipcRenderer } from 'electron';
import { API_METHODS, type ApiResult, type TimesheetApi } from '../src/shared/api';

const api = Object.fromEntries(
  API_METHODS.map((method) => [
    method,
    async (...args: unknown[]) => {
      const result: ApiResult = await ipcRenderer.invoke(method, ...args);
      if (!result.ok) throw new Error(result.error);
      return result.value;
    },
  ]),
) as unknown as TimesheetApi;

contextBridge.exposeInMainWorld('api', api);
