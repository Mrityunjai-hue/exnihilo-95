/**
 * scripts/generate-desktop-icons.mjs
 * Generates src-tauri/icons/{32x32.png,128x128.png,128x128@2x.png,icon.png,icon.ico}
 * AND refreshes public/ favicon + PWA icon assets from public/icon.svg.
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const svgPath = path.join(root, 'public', 'icon.svg');
const outDir = path.join(root, 'src-tauri', 'icons');
const pubDir = path.join(root, 'public');
const pubIconsDir = path.join(pubDir, 'icons');

function buildMultiSizeIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);

  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type 1 = ICO
  header.writeUInt16LE(count, 4);

  let offset = headerSize;
  const chunks = [header];

  for (let i = 0; i < count; i++) {
    const { size, buf } = pngBuffersWithSizes[i];
    const entryOff = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, entryOff + 0); // Width (0 == 256)
    header.writeUInt8(size >= 256 ? 0 : size, entryOff + 1); // Height
    header.writeUInt8(0, entryOff + 2); // Color palette
    header.writeUInt8(0, entryOff + 3); // Reserved
    header.writeUInt16LE(1, entryOff + 4); // Color planes
    header.writeUInt16LE(32, entryOff + 6); // Bits per pixel
    header.writeUInt32LE(buf.length, entryOff + 8);
    header.writeUInt32LE(offset, entryOff + 12);
    offset += buf.length;
    chunks.push(buf);
  }

  return Buffer.concat(chunks);
}

async function main() {
  if (!fs.existsSync(svgPath)) {
    throw new Error(`Missing source icon: ${svgPath}`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(pubIconsDir, { recursive: true });
  const svgBuffer = fs.readFileSync(svgPath);

  const renderPng = async (size) =>
    sharp(svgBuffer, { density: 300 }).resize(size, size).png().toBuffer();

  const [png16, png32, png48, png128, png180, png192, png256, png512] = await Promise.all([
    renderPng(16),
    renderPng(32),
    renderPng(48),
    renderPng(128),
    renderPng(180),
    renderPng(192),
    renderPng(256),
    renderPng(512),
  ]);

  const icoBuffer = buildMultiSizeIco([
    { size: 16, buf: png16 },
    { size: 32, buf: png32 },
    { size: 48, buf: png48 },
    { size: 256, buf: png256 },
  ]);

  // Tauri native desktop icons
  fs.writeFileSync(path.join(outDir, '32x32.png'), png32);
  fs.writeFileSync(path.join(outDir, '128x128.png'), png128);
  fs.writeFileSync(path.join(outDir, '128x128@2x.png'), png256);
  fs.writeFileSync(path.join(outDir, 'icon.png'), png512);
  fs.writeFileSync(path.join(outDir, 'icon.ico'), icoBuffer);

  // Sync Web/PWA/Favicon icons
  fs.writeFileSync(path.join(pubDir, 'icon.png'), png512);
  fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), png180);
  fs.writeFileSync(path.join(pubDir, 'favicon.ico'), icoBuffer);
  fs.writeFileSync(path.join(pubIconsDir, 'icon-192x192.png'), png192);
  fs.writeFileSync(path.join(pubIconsDir, 'icon-512x512.png'), png512);
  fs.writeFileSync(path.join(pubIconsDir, 'icon-maskable-512x512.png'), png512);

  console.log(`[desktop-icons] Synced Tauri & PWA icons from public/icon.svg`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
