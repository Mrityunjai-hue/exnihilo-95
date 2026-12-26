import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeSplat3DStats,
  generateDemo3DSplatCloud,
  initGaussians2D,
  packSplatsForGpu,
  parseSplatBinary,
  parseSplatBinaryGpu,
  projectAndSort3DSplats,
  rgbaToSplat3DRelief,
  stepGaussianFit2D,
} from '../../engine/ml/cv/gaussianSplatEngine';

describe('Gaussian Splatting — 3D Viewer & .splat Parser', () => {
  it('generates valid finite 3D Gaussian clouds and sorts strictly back-to-front', () => {
    for (const preset of ['torus', 'helix', 'cluster'] as const) {
      const cloud = generateDemo3DSplatCloud(preset, 180, 42);
      expect(cloud.length).toBe(180);
      const stats = computeSplat3DStats(cloud);
      expect(stats.count).toBe(180);
      expect(stats.memoryKB).toBeGreaterThan(0);
      expect(stats.meanOpacity).toBeGreaterThan(0);
      expect(stats.meanOpacity).toBeLessThanOrEqual(1);

      const proj = projectAndSort3DSplats(cloud, 0.7, 0.3, 1.0, 360, 270);
      expect(proj.projected.length).toBeGreaterThan(100);
      for (let i = 1; i < proj.projected.length; i++) {
        expect(proj.projected[i - 1].depth).toBeGreaterThanOrEqual(proj.projected[i].depth);
      }
    }
  });

  it('parses standard 32-byte antimatter15 .splat binary records cleanly', () => {
    const buf = new ArrayBuffer(32 * 3);
    const dv = new DataView(buf);
    const rows = [
      { x: 0, y: 0, z: 0, sx: 0.1, sy: 0.1, sz: 0.1, r: 255, g: 10, b: 20, a: 204 },
      { x: 2, y: 0, z: 0, sx: 0.2, sy: 0.2, sz: 0.2, r: 10, g: 240, b: 30, a: 128 },
      { x: 0, y: 2, z: 1, sx: 0.15, sy: 0.15, sz: 0.15, r: 30, g: 40, b: 250, a: 255 },
    ];
    rows.forEach((row, i) => {
      const o = i * 32;
      dv.setFloat32(o, row.x, true);
      dv.setFloat32(o + 4, row.y, true);
      dv.setFloat32(o + 8, row.z, true);
      dv.setFloat32(o + 12, row.sx, true);
      dv.setFloat32(o + 16, row.sy, true);
      dv.setFloat32(o + 20, row.sz, true);
      dv.setUint8(o + 24, row.r);
      dv.setUint8(o + 25, row.g);
      dv.setUint8(o + 26, row.b);
      dv.setUint8(o + 27, row.a);
    });

    const parsed = parseSplatBinary(buf, 100);
    expect(parsed.length).toBe(3);
    expect(parsed[0].r).toBe(255);
    expect(parsed[1].g).toBe(240);
    expect(parsed[2].b).toBe(250);
    expect(parsed[2].opacity).toBeCloseTo(1.0, 2);

    const gpu = parseSplatBinaryGpu(buf, 100);
    expect(gpu.count).toBe(3);
    expect(gpu.positions.length).toBe(9);
    expect(gpu.colors[0]).toBeCloseTo(1.0, 2);
    expect(gpu.colors[4]).toBeCloseTo(240 / 255, 2);
    expect(gpu.opacities[2]).toBeCloseTo(1.0, 2);

    const repacked = packSplatsForGpu(parsed);
    expect(repacked.count).toBe(3);
    expect(repacked.positions.length).toBe(9);
  });
});

describe('Gaussian Splatting — Live 2D Photo Fitter', () => {
  it('strictly reduces MSE and raises PSNR dB over 12 optimization steps', () => {
    const w = 48;
    const h = 36;
    const target = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const left = x < w / 2;
        target[i] = left ? 225 : 40;
        target[i + 1] = left ? 75 : 135;
        target[i + 2] = left ? 55 : 235;
        target[i + 3] = 255;
      }
    }

    let g = initGaussians2D(target, w, h, 36, 42);
    const step0 = stepGaussianFit2D(g, target, w, h, 0.05, false);
    g = step0.gaussians;
    let last = step0;
    for (let s = 0; s < 12; s++) {
      last = stepGaussianFit2D(g, target, w, h, 0.45, true);
      g = last.gaussians;
    }

    expect(last.mse).toBeLessThan(step0.mse);
    expect(last.psnrDb).toBeGreaterThan(step0.psnrDb);
    expect(last.compressionRatio).toBeGreaterThan(1);
    expect(last.errorRgba.length).toBe(w * h * 4);
  });

  it('converts an RGBA frame into a 2.5D Gaussian relief cloud with higher z for brighter pixels', () => {
    const w = 16;
    const h = 12;
    const buf = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const bright = x >= 8;
        buf[i] = bright ? 240 : 20;
        buf[i + 1] = bright ? 240 : 20;
        buf[i + 2] = bright ? 240 : 20;
        buf[i + 3] = 255;
      }
    }
    const cloud = rgbaToSplat3DRelief(buf, w, h, 8, 6, 1.0);
    expect(cloud.length).toBe(48);
    const leftZ = cloud.filter((s) => s.x < 0)[0].z;
    const rightZ = cloud.filter((s) => s.x > 0)[0].z;
    expect(rightZ).toBeGreaterThan(leftZ);
  });

  it('loads all 3 pre-saved public/ml-splats/*.splat binary scenes cleanly', () => {
    for (const fname of ['garden_arch.splat', 'city_block.splat', 'mountain_lake.splat']) {
      const fullPath = path.join(process.cwd(), 'public', 'ml-splats', fname);
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.byteLength % 32).toBe(0);
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const packed = parseSplatBinaryGpu(ab, 160_000);
      expect(packed.count).toBeGreaterThan(10_000);
    }
  });
});
