import { execSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'odoo_module', 'study_alpha_pro', 'static', 'dist');
const mountPrefix = '/study';

// 1. Clean previous static/dist output inside Odoo module
fs.rmSync(outDir, { recursive: true, force: true });

// 2. Build Vite bundle with /study/ base into Odoo module static/dist
execSync(
  `npx vite build --base=${mountPrefix}/ --outDir=odoo_module/study_alpha_pro/static/dist`,
  { stdio: 'inherit', cwd: rootDir }
);

// 3. Collect all public asset root paths that need /study/ prefix when hosted under /study/
const publicDir = path.join(rootDir, 'public');
const rootAssetPaths = [];

function walkPublic(dir, relPrefix = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      walkPublic(path.join(dir, entry.name), rel);
    } else if (entry.isFile()) {
      rootAssetPaths.push(`/${rel}`);
    }
  }
}
if (fs.existsSync(publicDir)) {
  walkPublic(publicDir);
}

// Sort longest-first so nested paths replace before shorter prefixes
rootAssetPaths.sort((a, b) => b.length - a.length);

function rewriteContent(text) {
  let updated = text;
  for (const assetPath of rootAssetPaths) {
    const prefixed = `${mountPrefix}${assetPath}`;
    // Avoid double prefixing
    updated = updated.replaceAll(`"${assetPath}"`, `"${prefixed}"`);
    updated = updated.replaceAll(`'${assetPath}'`, `'${prefixed}'`);
  }
  // Fix service worker scope and root fallbacks
  updated = updated.replaceAll('scope:"/"', `scope:"${mountPrefix}/"`);
  updated = updated.replaceAll("scope: '/'", `scope: '${mountPrefix}/'`);
  updated = updated.replaceAll('scope: "/"', `scope: "${mountPrefix}/"`);
  return updated;
}

function processOutputFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      processOutputFiles(fullPath);
    } else if (/\.(html|js|json|css)$/i.test(entry.name)) {
      const original = fs.readFileSync(fullPath, 'utf8');
      const rewritten = rewriteContent(original);
      if (rewritten !== original) {
        fs.writeFileSync(fullPath, rewritten, 'utf8');
      }
    }
  }
}

processOutputFiles(outDir);

// Fix manifest.json start_url/scope/id for /study/
const manifestPath = path.join(outDir, 'manifest.json');
if (fs.existsSync(manifestPath)) {
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.id = `${mountPrefix}/`;
    manifest.start_url = `${mountPrefix}/`;
    manifest.scope = `${mountPrefix}/`;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  } catch (err) {
    console.warn('Warning: could not update manifest.json:', err.message);
  }
}

// 4. Zip the Odoo module for 1-step download/upload
const zipScript = [
  'import os, zipfile',
  "base = os.path.join(os.getcwd(), 'odoo_module')",
  "mod_dir = os.path.join(base, 'study_alpha_pro')",
  "zip_path = os.path.join(base, 'study_alpha_pro.zip')",
  "with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:",
  '    for root, _, files in os.walk(mod_dir):',
  '        for f in files:',
  '            full = os.path.join(root, f)',
  '            rel = os.path.relpath(full, base)',
  '            zf.write(full, rel)',
  "print('Created', zip_path)",
].join('\n');
execFileSync('python3', ['-c', zipScript], { stdio: 'inherit', cwd: rootDir });
