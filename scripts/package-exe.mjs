// Builds the portable x64 .exe and leaves only that file in dist/.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';

const cli = createRequire(import.meta.url).resolve('electron-builder/cli.js');
const result = spawnSync(process.execPath, [cli, '--win', 'portable', '--x64', '--publish', 'never'], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const name = `ERP-Timesheet-${version}-portable.exe`;
mkdirSync('dist', { recursive: true });
copyFileSync(`build/package/${name}`, `dist/${name}`);
console.log(`\nCreated dist/${name} (${(statSync(`dist/${name}`).size / 1e6).toFixed(1)} MB)`);
