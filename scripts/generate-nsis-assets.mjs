/**
 * scripts/generate-nsis-assets.mjs
 *
 * Generates ExNihilo SQL Studio's custom Windows NSIS installer BMPs
 * compositing the official interlocking blue & emerald ribbon "N" logo (public/icon.svg):
 * - src-tauri/nsis/installer-sidebar.bmp (164x314, 24-bit uncompressed BMP)
 * - src-tauri/nsis/installer-header.bmp  (150x57,  24-bit uncompressed BMP)
 */

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const outDir = path.join(root, 'src-tauri', 'nsis');
const svgPath = path.join(root, 'public', 'icon.svg');

function clampByte(n) {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixRgb(base, top, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    lerp(base[0], top[0], a),
    lerp(base[1], top[1], a),
    lerp(base[2], top[2], a),
  ];
}

function writeBmp24FromRgba(filePath, width, height, rgba) {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const headerSize = 54;
  const buf = Buffer.alloc(headerSize + pixelBytes);

  // BITMAPFILEHEADER
  buf.write('BM', 0);
  buf.writeUInt32LE(headerSize + pixelBytes, 2);
  buf.writeUInt32LE(0, 6);
  buf.writeUInt32LE(headerSize, 10);

  // BITMAPINFOHEADER
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(0, 30);
  buf.writeUInt32LE(pixelBytes, 34);
  buf.writeInt32LE(2835, 38);
  buf.writeInt32LE(2835, 42);
  buf.writeUInt32LE(0, 46);
  buf.writeUInt32LE(0, 50);

  for (let y = 0; y < height; y++) {
    const bmpRow = height - 1 - y;
    const rowOff = headerSize + bmpRow * rowStride;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const off = rowOff + x * 3;
      buf[off] = clampByte(rgba[i + 2]);
      buf[off + 1] = clampByte(rgba[i + 1]);
      buf[off + 2] = clampByte(rgba[i]);
    }
  }
  fs.writeFileSync(filePath, buf);
}

async function renderOfficialAsset(width, height, logoSize, logoLeft, logoTop, bgFn) {
  const bg = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = bgFn(x, y, width, height);
      const i = (y * width + x) * 4;
      bg[i] = clampByte(r);
      bg[i + 1] = clampByte(g);
      bg[i + 2] = clampByte(b);
      bg[i + 3] = 255;
    }
  }

  const iconBuf = await sharp(fs.readFileSync(svgPath), { density: 300 })
    .resize(logoSize, logoSize)
    .png()
    .toBuffer();

  return sharp(bg, { raw: { width, height, channels: 4 } })
    .composite([{ input: iconBuf, left: logoLeft, top: logoTop }])
    .raw()
    .toBuffer();
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });

  const sidebarRgba = await renderOfficialAsset(164, 314, 78, 43, 86, (x, y, w, h) => {
    const ty = y / (h - 1);
    let col = [lerp(11, 15, ty), lerp(12, 18, ty), lerp(15, 25, ty)];
    const gx = x % 24 === 0;
    const gy = y % 24 === 0;
    if (gx || gy) col = mixRgb(col, [255, 255, 255], gx && gy ? 0.08 : 0.03);
    const dBlue = Math.hypot((x - 46) / 108, (y - 90) / 110);
    if (dBlue < 1) col = mixRgb(col, [59, 130, 246], (1 - dBlue) * (1 - dBlue) * 0.24);
    const dGreen = Math.hypot((x - 118) / 116, (y - 210) / 130);
    if (dGreen < 1) col = mixRgb(col, [16, 185, 129], (1 - dGreen) * (1 - dGreen) * 0.22);
    if (y === 182 && x >= 44 && x <= 120) {
      col = mixRgb(col, [16, 185, 129], (1 - Math.abs((x - 82) / 38)) * 0.75);
    }
    if (x === w - 1) col = mixRgb([31, 34, 39], [16, 185, 129], Math.max(0, 1 - Math.abs(ty - 0.45) * 2.2) * 0.65);
    return col;
  });
  writeBmp24FromRgba(path.join(outDir, 'installer-sidebar.bmp'), 164, 314, sidebarRgba);

  const headerRgba = await renderOfficialAsset(150, 57, 42, 98, 7, (x, y, w, h) => {
    const tx = x / (w - 1);
    let col = [lerp(14, 17, tx), lerp(15, 20, tx), lerp(17, 27, tx)];
    const dGlow = Math.hypot((x - 119) / 52, (y - 28) / 38);
    if (dGlow < 1) col = mixRgb(col, [16, 185, 129], (1 - dGlow) * (1 - dGlow) * 0.2);
    if (y === h - 1) col = mixRgb([31, 34, 39], [16, 185, 129], tx * 0.68);
    return col;
  });
  writeBmp24FromRgba(path.join(outDir, 'installer-header.bmp'), 150, 57, headerRgba);

  console.log('[nsis-assets] Composited official interlocking N logo onto installer BMPs');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
