/**
 * scripts/generate-nsis-assets.mjs
 *
 * Zero-dependency generator for ExNihilo SQL Studio's custom Windows NSIS installer BMPs:
 * - src-tauri/nsis/installer-sidebar.bmp (164x314, 24-bit uncompressed BMP)
 * - src-tauri/nsis/installer-header.bmp  (150x57,  24-bit uncompressed BMP)
 *
 * Matches the flagship obsidian matte (#0e0f11), emerald (#10b981), and sky-blue (#38bdf8)
 * design tokens with subtle SQL grid lines and a clean geometric "N" monogram.
 */

import fs from 'node:fs';
import path from 'node:path';

const outDir = path.join(process.cwd(), 'src-tauri', 'nsis');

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

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function writeBmp24(filePath, width, height, pixelFn) {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const headerSize = 54;
  const buf = Buffer.alloc(headerSize + pixelBytes);

  // BITMAPFILEHEADER (14 bytes)
  buf.write('BM', 0);
  buf.writeUInt32LE(headerSize + pixelBytes, 2);
  buf.writeUInt32LE(0, 6);
  buf.writeUInt32LE(headerSize, 10);

  // BITMAPINFOHEADER (40 bytes)
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22); // bottom-up BGR
  buf.writeUInt16LE(1, 26); // planes
  buf.writeUInt16LE(24, 28); // bits per pixel
  buf.writeUInt32LE(0, 30); // BI_RGB (uncompressed)
  buf.writeUInt32LE(pixelBytes, 34);
  buf.writeInt32LE(2835, 38); // ~72 DPI
  buf.writeInt32LE(2835, 42);
  buf.writeUInt32LE(0, 46);
  buf.writeUInt32LE(0, 50);

  for (let y = 0; y < height; y++) {
    const bmpRow = height - 1 - y;
    const rowOff = headerSize + bmpRow * rowStride;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixelFn(x, y, width, height);
      const off = rowOff + x * 3;
      buf[off] = clampByte(b);
      buf[off + 1] = clampByte(g);
      buf[off + 2] = clampByte(r);
    }
  }

  fs.writeFileSync(filePath, buf);
}

/** Draws the geometric ExNihilo diamond badge + crisp N stroke */
function drawMonogram(rgb, x, y, cx, cy, size) {
  const half = size * 0.5;
  const rx = Math.abs(x - cx) / half;
  const ry = Math.abs(y - cy) / half;
  const corner = 0.24;
  const qx = Math.max(rx - (1 - corner), 0);
  const qy = Math.max(ry - (1 - corner), 0);
  const sdf = Math.hypot(qx, qy) + Math.min(Math.max(rx, ry) - (1 - corner), 0) - corner;

  let out = rgb;

  // Rounded badge background with soft blue-emerald diagonal gradient
  if (sdf < 0.04) {
    const gradT = Math.max(0, Math.min(1, (x - (cx - half) + (y - (cy - half))) / (size * 2)));
    const badgeFill = [lerp(20, 16, gradT), lerp(28, 36, gradT), lerp(40, 48, gradT)];
    const edge = Math.max(0, Math.min(1, (0.04 - sdf) / 0.06));
    out = mixRgb(out, badgeFill, edge * 0.96);

    // Subtle crisp border highlight
    const borderDist = Math.abs(sdf + 0.03);
    if (borderDist < 0.045) {
      const borderCol = mixRgb([56, 189, 248], [16, 185, 129], gradT);
      out = mixRgb(out, borderCol, (1 - borderDist / 0.045) * 0.85);
    }
  }

  // Stylized "N" monogram strokes inside badge
  const pad = size * 0.26;
  const xL = cx - pad;
  const xR = cx + pad;
  const yT = cy - pad;
  const yB = cy + pad;
  const strokeW = Math.max(1.8, size * 0.095);

  const dLeft = distToSegment(x, y, xL, yT, xL, yB);
  const dRight = distToSegment(x, y, xR, yT, xR, yB);
  const dDiag = distToSegment(x, y, xL, yT, xR, yB);

  const strokeDist = Math.min(dLeft, dRight);
  if (strokeDist < strokeW + 0.9) {
    const alpha = Math.max(0, Math.min(1, strokeW + 0.6 - strokeDist));
    out = mixRgb(out, [243, 244, 246], alpha);
  }
  if (dDiag < strokeW + 0.9) {
    const alpha = Math.max(0, Math.min(1, strokeW + 0.6 - dDiag));
    out = mixRgb(out, [16, 185, 129], alpha);
  }

  return out;
}

function generateSidebar() {
  const filePath = path.join(outDir, 'installer-sidebar.bmp');
  writeBmp24(filePath, 164, 314, (x, y, w, h) => {
    const ty = y / (h - 1);
    let col = [lerp(11, 15, ty), lerp(12, 18, ty), lerp(15, 25, ty)];

    // Subtle architectural grid lines
    const gx = x % 24 === 0;
    const gy = y % 24 === 0;
    if (gx || gy) {
      col = mixRgb(col, [255, 255, 255], gx && gy ? 0.08 : 0.032);
    }

    // Soft sky-blue & emerald ambient studio glow
    const dBlue = Math.hypot((x - 40) / 110, (y - 78) / 110);
    if (dBlue < 1) {
      col = mixRgb(col, [56, 189, 248], (1 - dBlue) * (1 - dBlue) * 0.22);
    }
    const dGreen = Math.hypot((x - 118) / 120, (y - 220) / 135);
    if (dGreen < 1) {
      col = mixRgb(col, [16, 185, 129], (1 - dGreen) * (1 - dGreen) * 0.22);
    }

    // Right edge hairline divider (emerald tint at middle)
    if (x === w - 1) {
      const midGlow = Math.max(0, 1 - Math.abs(ty - 0.45) * 2.2);
      col = mixRgb([31, 34, 39], [16, 185, 129], midGlow * 0.65);
    }

    // Horizontal subtle accent rule beneath emblem
    if (y === 180 && x >= 44 && x <= 120) {
      const edgeFade = 1 - Math.abs((x - 82) / 38);
      col = mixRgb(col, [16, 185, 129], edgeFade * 0.72);
    }

    return drawMonogram(col, x, y, w / 2, 118, 66);
  });
  return filePath;
}

function generateHeader() {
  const filePath = path.join(outDir, 'installer-header.bmp');
  writeBmp24(filePath, 150, 57, (x, y, w, h) => {
    const tx = x / (w - 1);
    let col = [lerp(14, 18, tx), lerp(15, 22, tx), lerp(17, 30, tx)];

    // Soft emerald ambient glow around right-aligned monogram
    const dGlow = Math.hypot((x - 116) / 56, (y - 28) / 40);
    if (dGlow < 1) {
      col = mixRgb(col, [16, 185, 129], (1 - dGlow) * (1 - dGlow) * 0.2);
    }

    // Bottom crisp hairline border
    if (y === h - 1) {
      col = mixRgb([31, 34, 39], [16, 185, 129], tx * 0.65);
    }

    return drawMonogram(col, x, y, 118, 28, 32);
  });
  return filePath;
}

fs.mkdirSync(outDir, { recursive: true });
const sidebarPath = generateSidebar();
const headerPath = generateHeader();
console.log(`[nsis-assets] Generated ${path.relative(process.cwd(), sidebarPath)} & ${path.relative(process.cwd(), headerPath)}`);
