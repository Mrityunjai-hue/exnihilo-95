/**
 * scripts/generate-demo-splats.mjs — Generates 3 crisp real antimatter15 `.splat` scenes
 * in `public/ml-splats/` (~350-500 KB each, 11K-15K real 3D Gaussians per scene).
 * Format per splat (32 bytes LE): float32 x,y,z | float32 sx,sy,sz | uint8 r,g,b,a | uint8 q0,q1,q2,q3
 */

import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.join(process.cwd(), 'public', 'ml-splats');
fs.mkdirSync(OUT_DIR, { recursive: true });

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function writeSplatFile(filename, splats) {
  const buf = Buffer.alloc(splats.length * 32);
  splats.forEach((g, i) => {
    const o = i * 32;
    buf.writeFloatLE(g.x, o);
    buf.writeFloatLE(g.y, o + 4);
    buf.writeFloatLE(g.z, o + 8);
    buf.writeFloatLE(g.sx, o + 12);
    buf.writeFloatLE(g.sy, o + 16);
    buf.writeFloatLE(g.sz, o + 20);
    buf.writeUInt8(Math.max(0, Math.min(255, Math.round(g.r))), o + 24);
    buf.writeUInt8(Math.max(0, Math.min(255, Math.round(g.g))), o + 25);
    buf.writeUInt8(Math.max(0, Math.min(255, Math.round(g.b))), o + 26);
    buf.writeUInt8(Math.max(10, Math.min(255, Math.round(g.a * 255))), o + 27);
    // Identity rotation quaternion encoded as uint8 (128 = 0, 255 = +1)
    buf.writeUInt8(255, o + 28);
    buf.writeUInt8(128, o + 29);
    buf.writeUInt8(128, o + 30);
    buf.writeUInt8(128, o + 31);
  });
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, buf);
  console.log(`Wrote ${filename}: ${splats.length} splats (${(buf.length / 1024).toFixed(1)} KB)`);
}

// Scene 1: Stone Arch & Mossy Courtyard (~12,500 splats)
function buildGardenArch() {
  const r = rng(101);
  const s = [];
  // Ground meadow & cobbled center path
  for (let i = 0; i < 4200; i++) {
    const x = (r() - 0.5) * 3.6;
    const z = (r() - 0.5) * 3.2;
    const isPath = Math.abs(x) < 0.52;
    const y = -0.78 + Math.sin(x * 2.2) * Math.cos(z * 1.8) * 0.03 + (r() - 0.5) * 0.025;
    if (isPath) {
      const shade = 152 + r() * 45;
      s.push({ x, y, z, sx: 0.055, sy: 0.03, sz: 0.055, r: shade + 12, g: shade + 5, b: shade - 10, a: 0.88 });
    } else {
      s.push({ x, y, z, sx: 0.06, sy: 0.032, sz: 0.06, r: 48 + r() * 42, g: 105 + r() * 58, b: 42 + r() * 28, a: 0.82 });
    }
  }
  // Twin stone pillars + top arch
  const addPillar = (cx, cz, h, count) => {
    for (let i = 0; i < count; i++) {
      const ang = r() * Math.PI * 2;
      const rad = 0.22 + (r() - 0.5) * 0.03;
      const y = -0.78 + r() * h;
      const lit = Math.max(0, Math.cos(ang - 0.8)) * 55;
      s.push({
        x: cx + Math.cos(ang) * rad,
        y,
        z: cz + Math.sin(ang) * rad,
        sx: 0.042, sy: 0.048, sz: 0.042,
        r: 148 + lit + (r() - 0.5) * 20,
        g: 136 + lit * 0.92 + (r() - 0.5) * 18,
        b: 118 + lit * 0.78 + (r() - 0.5) * 16,
        a: 0.92,
      });
    }
  };
  for (const cz of [-0.75, 0.75]) {
    addPillar(-0.82, cz, 1.35, 950);
    addPillar(0.82, cz, 1.35, 950);
    // Semicircular arch span
    for (let i = 0; i < 1200; i++) {
      const a = r() * Math.PI;
      const rad = 0.82 + (r() - 0.5) * 0.19;
      const thick = (r() - 0.5) * 0.28;
      const lit = Math.sin(a) * 48;
      s.push({
        x: Math.cos(a) * rad,
        y: 0.57 + Math.sin(a) * rad * 0.72,
        z: cz + thick,
        sx: 0.048, sy: 0.042, sz: 0.048,
        r: 162 + lit + (r() - 0.5) * 20,
        g: 148 + lit * 0.9 + (r() - 0.5) * 18,
        b: 126 + lit * 0.75 + (r() - 0.5) * 16,
        a: 0.93,
      });
    }
  }
  // Bushes / sunlit canopy flanking the arch
  const trees = [[-1.35, -0.3, 0.35], [1.35, 0.25, 0.38], [-1.2, 0.95, 0.32], [1.22, -0.85, 0.34]];
  for (const [tx, tz, tr] of trees) {
    for (let i = 0; i < 550; i++) {
      const u = r() * Math.PI * 2;
      const w = r() * 2 - 1;
      const d = Math.cbrt(r()) * tr;
      const sn = Math.sqrt(Math.max(0, 1 - w * w));
      const sun = Math.max(0, w) * 60;
      s.push({
        x: tx + d * sn * Math.cos(u),
        y: -0.32 + d * w * 1.15,
        z: tz + d * sn * Math.sin(u),
        sx: 0.055, sy: 0.05, sz: 0.055,
        r: 55 + sun + r() * 30,
        g: 125 + sun * 0.8 + r() * 40,
        b: 45 + sun * 0.25 + r() * 22,
        a: 0.78,
      });
    }
  }
  return s;
}

// Scene 2: Isometric Mini City Block (~14,000 splats)
function buildCityBlock() {
  const r = rng(202);
  const s = [];
  // Asphalt base & sidewalks
  for (let i = 0; i < 3600; i++) {
    const x = (r() - 0.5) * 3.6;
    const z = (r() - 0.5) * 3.6;
    const isRoad = Math.abs(x) < 0.34 || Math.abs(z) < 0.34;
    const isLine = (Math.abs(x) < 0.03 && Math.floor(z * 4) % 2 === 0) || (Math.abs(z) < 0.03 && Math.floor(x * 4) % 2 === 0);
    s.push({
      x, y: -0.85, z, sx: 0.06, sy: 0.025, sz: 0.06,
      r: isLine ? 235 : isRoad ? 38 + r() * 16 : 120 + r() * 28,
      g: isLine ? 205 : isRoad ? 42 + r() * 16 : 124 + r() * 26,
      b: isLine ? 90 : isRoad ? 50 + r() * 18 : 132 + r() * 26,
      a: 0.9,
    });
  }
  const towers = [
    { x: -0.95, z: -0.95, w: 0.75, d: 0.72, h: 1.85, col: [68, 128, 185] },
    { x: 0.95, z: -0.92, w: 0.78, d: 0.68, h: 1.45, col: [155, 138, 125] },
    { x: -0.92, z: 0.92, w: 0.68, d: 0.75, h: 1.15, col: [195, 118, 92] },
    { x: 0.96, z: 0.95, w: 0.80, d: 0.76, h: 1.65, col: [82, 165, 168] },
  ];
  for (const t of towers) {
    for (let i = 0; i < 2450; i++) {
      const face = Math.floor(r() * 5);
      let x = t.x; let y = -0.85 + r() * t.h; let z = t.z;
      if (face === 0) { x = t.x + (r() - 0.5) * t.w; z = t.z + t.d / 2; }
      else if (face === 1) { x = t.x + (r() - 0.5) * t.w; z = t.z - t.d / 2; }
      else if (face === 2) { x = t.x + t.w / 2; z = t.z + (r() - 0.5) * t.d; }
      else if (face === 3) { x = t.x - t.w / 2; z = t.z + (r() - 0.5) * t.d; }
      else { x = t.x + (r() - 0.5) * t.w; z = t.z + (r() - 0.5) * t.d; y = -0.85 + t.h; }
      const winX = Math.floor(((x - t.x) + 1) * 7) % 2 === 0;
      const winZ = Math.floor(((z - t.z) + 1) * 7) % 2 === 0;
      const winY = Math.floor((y + 1) * 6.5) % 2 === 0;
      const isLit = face < 4 && winY && (face < 2 ? winX : winZ) && r() > 0.3;
      const isRoof = face === 4;
      s.push({
        x, y, z, sx: 0.044, sy: 0.044, sz: 0.044,
        r: isLit ? 252 : isRoof ? 76 + r() * 20 : t.col[0] + (r() - 0.5) * 28,
        g: isLit ? 218 : isRoof ? 82 + r() * 20 : t.col[1] + (r() - 0.5) * 28,
        b: isLit ? 140 : isRoof ? 92 + r() * 20 : t.col[2] + (r() - 0.5) * 28,
        a: 0.92,
      });
    }
  }
  return s;
}

// Scene 3: Alpine Mountain Valley & Reflective Lake (~13,000 splats)
function buildMountainLake() {
  const r = rng(303);
  const s = [];
  for (let i = 0; i < 12500; i++) {
    const x = (r() - 0.5) * 3.8;
    const z = (r() - 0.5) * 3.8;
    const dCenter = Math.hypot(x * 0.95, z * 1.15);
    const ridge1 = Math.exp(-((x + 1.15) ** 2 + (z + 0.9) ** 2) / 1.1) * 1.9;
    const ridge2 = Math.exp(-((x - 1.1) ** 2 + (z + 1.05) ** 2) / 1.0) * 1.65;
    const ridge3 = Math.exp(-((x - 0.1) ** 2 + (z + 1.35) ** 2) / 0.85) * 1.5;
    const height = Math.max(-0.55, -0.58 + ridge1 + ridge2 + ridge3 + (dCenter > 1.25 ? (dCenter - 1.25) * 0.45 : 0) + Math.sin(x * 5) * Math.cos(z * 5) * 0.04);

    if (height < -0.50) {
      // Reflective turquoise alpine lake
      const wave = Math.sin(x * 8 + z * 4) * 12;
      s.push({ x, y: -0.54, z, sx: 0.06, sy: 0.025, sz: 0.06, r: 28 + wave * 0.5, g: 132 + wave, b: 178 + wave, a: 0.86 });
    } else if (height > 0.52) {
      // Snow peaks
      const shade = 215 + r() * 40;
      s.push({ x, y: height, z, sx: 0.056, sy: 0.046, sz: 0.056, r: shade - 6, g: shade, b: Math.min(255, shade + 10), a: 0.92 });
    } else if (height > -0.10) {
      // Alpine granite slope
      const shade = 92 + r() * 48;
      s.push({ x, y: height, z, sx: 0.056, sy: 0.046, sz: 0.056, r: shade + 8, g: shade + 4, b: shade, a: 0.9 });
    } else {
      // Pine forest band along shoreline
      s.push({ x, y: height + r() * 0.08, z, sx: 0.052, sy: 0.05, sz: 0.052, r: 34 + r() * 32, g: 98 + r() * 52, b: 48 + r() * 28, a: 0.88 });
    }
  }
  return s;
}

writeSplatFile('garden_arch.splat', buildGardenArch());
writeSplatFile('city_block.splat', buildCityBlock());
writeSplatFile('mountain_lake.splat', buildMountainLake());
