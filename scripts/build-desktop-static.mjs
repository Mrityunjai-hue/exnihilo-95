/**
 * scripts/build-desktop-static.mjs
 *
 * Non-destructive isolated static exporter for Tauri v2 Desktop (.exe):
 * 1. Stages clean copy in .desktop-stage/ excluding server-only /api/* & SEO metadata routes
 *    (zero mutations to real src/, Vercel config, or working tree).
 * 2. Junctions node_modules into .desktop-stage/node_modules for instant build speed.
 * 3. Runs DESKTOP_STATIC_EXPORT=1 next build --webpack -> outputs static HTML/JS/WASM.
 * 4. Publishes verified static bundle into src-tauri/frontend-dist/ (checks sql-wasm.wasm).
 * 5. Cleans .desktop-stage/ unconditionally inside finally{}.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const stageDir = path.join(root, '.desktop-stage');
const outDistDir = path.join(root, 'src-tauri', 'frontend-dist');

const EXCLUDED_APP_ENTRIES = new Set([
  'api',
  'robots.ts',
  'sitemap.ts',
  'manifest.ts',
  'opengraph-image.tsx',
  'sw.ts',
]);

function copyDirFiltered(src, dest, isAppDir = false) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (isAppDir && EXCLUDED_APP_ENTRIES.has(entry.name)) {
      continue;
    }
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirFiltered(s, d, !isAppDir && path.basename(src) === 'src' && entry.name === 'app');
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function main() {
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(stageDir, { recursive: true });

  try {
    const configFiles = ['package.json', 'next.config.ts', 'tsconfig.json', 'postcss.config.mjs'];
    for (const file of configFiles) {
      const p = path.join(root, file);
      if (fs.existsSync(p)) {
        fs.copyFileSync(p, path.join(stageDir, file));
      }
    }

    // Copy public/ and src/ (excluding /api/* and server metadata files cleanly)
    copyDirFiltered(path.join(root, 'public'), path.join(stageDir, 'public'), false);
    copyDirFiltered(path.join(root, 'src'), path.join(stageDir, 'src'), false);

    // Strip server-only .desktop-stage tests so tsconfig/build stays lean
    fs.rmSync(path.join(stageDir, 'src', 'tests'), { recursive: true, force: true });

    // Remove Serwist client registration in desktop static stage if needed, or leave noop
    const swRegPath = path.join(stageDir, 'src', 'components', 'PWA', 'ServiceWorkerRegistration.tsx');
    if (fs.existsSync(swRegPath)) {
      fs.writeFileSync(
        swRegPath,
        `'use client';\nexport function ServiceWorkerRegistration() { return null; }\n`
      );
    }

    // Junction node_modules on Windows / symlink on POSIX
    const nmSrc = path.join(root, 'node_modules');
    const nmDest = path.join(stageDir, 'node_modules');
    fs.symlinkSync(nmSrc, nmDest, process.platform === 'win32' ? 'junction' : 'dir');

    console.log('[desktop-static] Building isolated Next.js static export in .desktop-stage...');
    execSync('npx next build --webpack', {
      cwd: stageDir,
      stdio: 'inherit',
      env: { ...process.env, DESKTOP_STATIC_EXPORT: '1' },
    });

    const stageOut = path.join(stageDir, 'out');
    if (!fs.existsSync(path.join(stageOut, 'index.html'))) {
      throw new Error('Static export failed: missing out/index.html');
    }

    fs.rmSync(outDistDir, { recursive: true, force: true });
    copyDirFiltered(stageOut, outDistDir, false);

    // Explicitly guarantee sql-wasm.wasm is in frontend-dist root
    const wasmSrc = path.join(root, 'public', 'sql-wasm.wasm');
    const wasmDest = path.join(outDistDir, 'sql-wasm.wasm');
    if (fs.existsSync(wasmSrc) && !fs.existsSync(wasmDest)) {
      fs.copyFileSync(wasmSrc, wasmDest);
    }

    if (!fs.existsSync(wasmDest)) {
      throw new Error('Missing sql-wasm.wasm in src-tauri/frontend-dist');
    }

    console.log(`[desktop-static] Verified static desktop bundle ready at ${outDistDir}`);
  } finally {
    const nmLink = path.join(stageDir, 'node_modules');
    if (fs.existsSync(nmLink)) {
      try {
        fs.unlinkSync(nmLink);
      } catch {}
    }
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

main();
