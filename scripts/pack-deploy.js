import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';

async function packDeploy() {
  const distDir = path.resolve('dist');
  if (!fs.existsSync(distDir)) {
    console.error('dist directory does not exist! Run npm run build first.');
    process.exit(1);
  }

  // Ensure crucial config files are present in dist
  if (fs.existsSync('public/_redirects')) {
    fs.copyFileSync('public/_redirects', path.join(distDir, '_redirects'));
  }
  if (fs.existsSync('netlify.toml')) {
    fs.copyFileSync('netlify.toml', path.join(distDir, 'netlify.toml'));
  }
  if (fs.existsSync('public/ads.txt')) {
    fs.copyFileSync('public/ads.txt', path.join(distDir, 'ads.txt'));
  }

  // README for deployment
  const readme = `=====================================================
STUDY ALPHA PRO - NETLIFY & WEB HOSTING DEPLOYMENT GUIDE
=====================================================

HOW TO RUN ON NETLIFY IN 1 STEP:
1. Open https://app.netlify.com/drop
2. DRAG AND DROP THIS ENTIRE ZIP FILE ("netlify-deploy.zip") directly into the box!
   Netlify automatically extracts it and deploys your website with 100% working routing!

ALTERNATIVE (IF YOU EXTRACT FIRST):
- If you unzip this file on your computer, drag the folder that DIRECTLY CONTAINS "index.html".
- Do NOT drag an empty parent folder.

FILES INCLUDED IN THIS ARCHIVE:
- index.html (Main SPA application entry)
- _redirects (Prevents 404 on page refresh on Netlify)
- netlify.toml (Headers, caching and routing rules)
- assets/ (Bundled JavaScript & CSS)
- manifest.json & webmanifest (PWA Mobile app install support)
- ads.txt (Google AdSense readiness)

Support Telegram: https://t.me/Studyalphapro
=====================================================
`;
  fs.writeFileSync(path.join(distDir, 'README-NETLIFY.txt'), readme);

  const zip = new JSZip();

  function addDir(currentDir, rootRel = '') {
    const files = fs.readdirSync(currentDir);
    for (const f of files) {
      if (f.endsWith('.zip')) continue; // Skip existing zip files
      const fullPath = path.join(currentDir, f);
      const relPath = path.join(rootRel, f);
      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        addDir(fullPath, relPath);
      } else {
        const content = fs.readFileSync(fullPath);
        zip.file(relPath, content);
      }
    }
  }

  addDir(distDir);

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 }
  });

  const publicDir = path.resolve('public');
  fs.writeFileSync(path.join(publicDir, 'netlify-deploy.zip'), buffer);
  fs.writeFileSync(path.join(publicDir, 'infinityfree-deploy.zip'), buffer);

  // Also update dist so live running server serves it immediately
  fs.writeFileSync(path.join(distDir, 'netlify-deploy.zip'), buffer);
  fs.writeFileSync(path.join(distDir, 'infinityfree-deploy.zip'), buffer);

  console.log(`Successfully generated clean netlify-deploy.zip (${(buffer.length / 1024 / 1024).toFixed(2)} MB)!`);

  // ==========================================
  // Generate Full Project Source Code ZIP Archive
  // ==========================================
  console.log('Generating full project source code archive with all new data...');
  const srcZip = new JSZip();

  const includeDirs = ['src', 'public', 'scripts'];
  const includeFiles = [
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'index.html',
    'firestore.rules',
    'firebase-blueprint.json',
    'firebase-applet-config.json',
    'netlify.toml',
    '.env.example',
    'metadata.json'
  ];

  for (const dir of includeDirs) {
    if (fs.existsSync(dir)) {
      function addSourceDir(curr, relBase) {
        const entries = fs.readdirSync(curr);
        for (const entry of entries) {
          if (entry.endsWith('.zip') || entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
          const full = path.join(curr, entry);
          const rel = path.join(relBase, entry);
          const st = fs.statSync(full);
          if (st.isDirectory()) {
            addSourceDir(full, rel);
          } else {
            srcZip.file(rel, fs.readFileSync(full));
          }
        }
      }
      addSourceDir(dir, dir);
    }
  }

  for (const f of includeFiles) {
    if (fs.existsSync(f)) {
      srcZip.file(f, fs.readFileSync(f));
    }
  }

  const srcBuffer = await srcZip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 9 }
  });

  fs.writeFileSync(path.join(publicDir, 'study-alpha-source.zip'), srcBuffer);
  fs.writeFileSync(path.join(publicDir, 'project-source.zip'), srcBuffer);
  fs.writeFileSync(path.join(distDir, 'study-alpha-source.zip'), srcBuffer);
  fs.writeFileSync(path.join(distDir, 'project-source.zip'), srcBuffer);

  console.log(`Successfully generated full source zip (${(srcBuffer.length / 1024 / 1024).toFixed(2)} MB)!`);
}

packDeploy().catch(console.error);
