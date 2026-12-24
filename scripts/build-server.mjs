import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'dist', 'server.mjs');

execFileSync(process.execPath, [path.join(__dirname, 'build-proton-sdk.mjs')], {
  stdio: 'inherit'
});

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [path.join(rootDir, 'server.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info'
});

const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);
console.log(`Built production Express server bundle: dist/server.mjs (${sizeKb} KB)`);
