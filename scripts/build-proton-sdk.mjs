import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const outFile = path.join(rootDir, 'server', 'protonSdk.bundle.mjs');

fs.mkdirSync(path.dirname(outFile), { recursive: true });

await build({
  stdin: {
    contents: `
      import 'core-js/proposals/array-buffer-base64';
      import { CryptoProxy } from '@protontech/crypto';
      import { Api as CryptoApi } from '@protontech/crypto/proxy/endpoint/api.ts';
      import { computeKeyPassword, generateKeySalt, getSrp } from '@protontech/crypto/srp';
      import {
        MemoryCache,
        OpenPGPCryptoWithCryptoProxy,
        ProtonDriveClient,
        NodeType,
        ProtonDriveError,
        ValidationError
      } from '@protontech/drive-sdk';

      export {
        CryptoProxy,
        CryptoApi,
        computeKeyPassword,
        generateKeySalt,
        getSrp,
        MemoryCache,
        OpenPGPCryptoWithCryptoProxy,
        ProtonDriveClient,
        NodeType,
        ProtonDriveError,
        ValidationError
      };
    `,
    resolveDir: rootDir,
    loader: 'ts'
  },
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  minify: true,
  sourcemap: false,
  logLevel: 'warning',
  plugins: [
    {
      name: 'proton-openpgp-node',
      setup(b) {
        b.onResolve({ filter: /^openpgp\/lightweight$/ }, async (args) => {
          return b.resolve('openpgp', { resolveDir: args.resolveDir, kind: args.kind });
        });
      }
    }
  ]
});

const sizeKb = (fs.statSync(outFile).size / 1024).toFixed(1);
console.log(`Built Proton Drive SDK runtime bundle: server/protonSdk.bundle.mjs (${sizeKb} KB)`);
