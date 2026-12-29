// Starts the Vite dev server, builds the Electron processes, then runs Electron against it.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import './build-electron.mjs';

const server = await createServer();
await server.listen();
const url = server.resolvedUrls.local[0];

const electron = createRequire(import.meta.url)('electron');
const child = spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, VITE_DEV_SERVER_URL: url } });
child.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
