/**
 * Zero-dependency pure-Node procedural tileable PBR PNG texture pack generator & LAN HTTP server.
 * Generates 256x256 seamless albedo/normal/rma/decay/trim maps per style (fp01..fp30), cached on disk.
 * Serves artist-authored .ktx2/.png files from `customAssetsDir` first when present.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { Router, type Request, type Response } from 'express';
import { getWallStyleByPack, getWallStyleCatalog, type WallStyleEntry } from './wall-styles.js';

const MAP_NAMES = ['albedo', 'normal', 'rma', 'decay', 'trim'] as const;
type MapName = (typeof MAP_NAMES)[number];

const TEX_SIZE = 256;

// CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 6 });
  return Buffer.concat([signature, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function parseHexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2Periodic(ix, iy, freq, seed);
  const b = hash2Periodic(ix + 1, iy, freq, seed);
  const c = hash2Periodic(ix, iy + 1, freq, seed);
  const d = hash2Periodic(ix + 1, iy + 1, freq, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function fbm(u: number, v: number, seed: number): number {
  return (
    tileableValueNoise(u, v, 4, seed) * 0.5 +
    tileableValueNoise(u, v, 8, seed + 17) * 0.25 +
    tileableValueNoise(u, v, 16, seed + 43) * 0.15 +
    tileableValueNoise(u, v, 32, seed + 91) * 0.10
  );
}

const clamp255 = (x: number) => Math.max(0, Math.min(255, Math.round(x)));

function styleSeed(style: WallStyleEntry): number {
  const num = parseInt(style.style_id.slice(3, 5), 10) || 1;
  return num * 131 + style.tier * 37;
}

function patternHeight(style: WallStyleEntry, u: number, v: number, seed: number): { height: number; accent: number; metal: number } {
  const n = fbm(u, v, seed);
  const tags = style.tags;
  const id = style.style_id;

  if (id === 'FP_07_CENTURY_BRICK') {
    const rows = 8;
    const cols = 4;
    const ry = Math.floor(v * rows);
    const ox = (ry % 2) * 0.5;
    const fx = (u * cols + ox) % 1;
    const fy = (v * rows) % 1;
    const mortar = fx < 0.06 || fx > 0.94 || fy < 0.10 || fy > 0.90;
    return { height: mortar ? 0.15 : 0.72 + n * 0.25, accent: mortar ? -0.25 : (n - 0.5) * 0.2, metal: 0 };
  }
  if (tags.includes('tile') || id === 'FP_15_MORGUE_STAINLESS') {
    const g = id === 'FP_15_MORGUE_STAINLESS' ? 4 : 6;
    const fx = (u * g) % 1;
    const fy = (v * g) % 1;
    const grout = fx < 0.05 || fx > 0.95 || fy < 0.05 || fy > 0.95;
    const chip = n < 0.19 ? -0.28 : 0;
    return { height: grout ? 0.12 : 0.8 + chip, accent: grout ? -0.35 : chip * 0.8 + (n - 0.5) * 0.12, metal: id === 'FP_15_MORGUE_STAINLESS' ? 0.82 : 0.05 };
  }
  if (tags.includes('wood')) {
    const planks = 6;
    const fx = (u * planks) % 1;
    const seam = fx < 0.04 || fx > 0.96;
    const grain = Math.sin((u * 40 + n * 4) * Math.PI * 2) * 0.08 + tileableValueNoise(u, v, 16, seed + 5) * 0.12;
    return { height: seam ? 0.18 : 0.65 + grain, accent: seam ? -0.3 : grain * 1.4, metal: 0 };
  }
  if (id === 'FP_02_70S_FLORAL' || id === 'FP_06_VICTORIAN_DAMASK' || id === 'FP_28_UPSIDE_DOWN') {
    const sx = Math.sin(u * Math.PI * 8);
    const sy = Math.cos(v * Math.PI * 8);
    const motif = Math.pow(Math.abs(sx * sy), 0.7);
    const flip = id === 'FP_28_UPSIDE_DOWN' ? Math.sin((1 - v) * Math.PI * 4) * 0.12 : 0;
    return { height: 0.48 + motif * 0.28 + n * 0.15 + flip, accent: motif * 0.28 - 0.08 + flip, metal: 0.04 };
  }
  if (tags.includes('metal') || tags.includes('rust')) {
    const seam = (u * 2) % 1 < 0.03 || (v * 2) % 1 < 0.03;
    const rust = n > 0.55 ? (n - 0.55) * 0.8 : 0;
    return { height: seam ? 0.2 : 0.62 + rust * 0.25 + n * 0.15, accent: rust * 0.35 - (seam ? 0.35 : 0), metal: Math.max(0.15, 0.8 - rust) };
  }
  if (tags.includes('body_horror') || tags.includes('organic')) {
    const vein = Math.pow(Math.max(0, 1 - Math.abs(Math.sin((u * 6 + v * 3 + n * 2.5) * Math.PI))), 4);
    const pulse = Math.sin((u + v) * Math.PI * 4) * 0.12;
    return { height: 0.45 + vein * 0.42 + pulse + n * 0.18, accent: vein * 0.32 - 0.1, metal: 0 };
  }
  if (tags.includes('glitch') || tags.includes('digital')) {
    const band = hash2Periodic(0, Math.floor(v * 32), 32, seed) > 0.65 ? 0.32 : -0.15;
    const staticN = hash2Periodic(Math.floor(u * 128), Math.floor(v * 128), 128, seed);
    return { height: 0.4 + band + staticN * 0.25, accent: band * 0.6 + (staticN - 0.5) * 0.4, metal: 0.3 };
  }
  if (tags.includes('doors') || id === 'FP_30_FALSE_DOORWAYS') {
    const fx = (u * 2) % 1;
    const frame = (fx > 0.16 && fx < 0.84 && v > 0.12 && v < 0.94);
    const border = frame && (fx < 0.21 || fx > 0.79 || v < 0.17 || v > 0.89);
    return { height: border ? 0.85 : frame ? 0.32 : 0.55 + n * 0.15, accent: border ? 0.25 : frame ? -0.22 : (n - 0.5) * 0.15, metal: 0.05 };
  }
  if (tags.includes('occult') || tags.includes('ritual')) {
    const dx = u - 0.5;
    const dy = v - 0.5;
    const r = Math.hypot(dx, dy);
    const ring = Math.abs(r - 0.30) < 0.02 || Math.abs(r - 0.18) < 0.015;
    const spokes = Math.abs(Math.sin(Math.atan2(dy, dx) * 3)) < 0.06 && r < 0.31;
    const sigil = ring || spokes;
    return { height: 0.45 + n * 0.3 + (sigil ? 0.25 : 0), accent: sigil ? 0.45 : (n - 0.5) * 0.25, metal: 0.08 };
  }
  if (tags.includes('reflective') || tags.includes('glass') || tags.includes('ice')) {
    const shard = Math.abs(Math.sin((u * 5 - v * 7 + n * 1.4) * Math.PI));
    const crack = shard < 0.05;
    return { height: crack ? 0.2 : 0.78 + n * 0.12, accent: crack ? -0.25 : (1 - shard) * 0.18, metal: 0.45 };
  }
  // Plaster, stucco, concrete, limewash, paper, bone, wicker, ash
  const streak = tileableValueNoise(u, v * 0.25, 8, seed + 71) * 0.25;
  return { height: 0.35 + n * 0.48 + streak, accent: (n - 0.5) * 0.35 - streak * 0.2, metal: 0 };
}

export function generateStyleTextureBuffer(style: WallStyleEntry, map: MapName, size = TEX_SIZE): Buffer {
  const seed = styleSeed(style);
  const [br, bg, bb] = parseHexRgb(style.shader_params.ambient_tint);
  const rgba = new Uint8Array(size * size * 4);
  const heights = map === 'normal' ? new Float32Array(size * size) : null;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const p = patternHeight(style, u, v, seed);

      if (map === 'normal') {
        heights![y * size + x] = p.height;
      } else if (map === 'albedo') {
        const shade = 0.76 + p.height * 0.34 + p.accent * 0.55;
        const drip = Math.pow(1 - v, 3) * (tileableValueNoise(u, v, 8, seed + 13) * 0.35);
        rgba[idx] = clamp255(br * (shade - drip * 0.45));
        rgba[idx + 1] = clamp255(bg * (shade - drip * 0.42));
        rgba[idx + 2] = clamp255(bb * (shade - drip * 0.38));
        rgba[idx + 3] = 255;
      } else if (map === 'rma') {
        // R = roughness, G = metallic, B = ambient occlusion
        const wetness = style.shader_params.wetness_smoothness;
        const rough = Math.max(0.05, Math.min(0.98, 1 - wetness * (0.5 + 0.5 * fbm(u, v, seed + 29))));
        const ao = Math.max(0.25, Math.min(1, 0.55 + p.height * 0.45));
        rgba[idx] = clamp255(rough * 255);
        rgba[idx + 1] = clamp255(p.metal * 255);
        rgba[idx + 2] = clamp255(ao * 255);
        rgba[idx + 3] = 255;
      } else if (map === 'decay') {
        const n = fbm(u, v, seed + 59);
        const edge = Math.max(0, 1 - Math.min(v, 1 - v) * 3.8);
        const mask = Math.max(0, Math.min(1, n * 0.72 + edge * 0.48 - 0.12));
        const val = clamp255(mask * 255);
        rgba[idx] = val;
        rgba[idx + 1] = val;
        rgba[idx + 2] = val;
        rgba[idx + 3] = 255;
      } else {
        // trim: dark baseboard/molding stripes along top/bottom
        const molding = Math.sin(v * Math.PI * 6) * 0.5 + 0.5;
        const bevel = 0.58 + molding * 0.3 + fbm(u, v, seed + 97) * 0.16;
        rgba[idx] = clamp255(br * bevel * 0.72);
        rgba[idx + 1] = clamp255(bg * bevel * 0.72);
        rgba[idx + 2] = clamp255(bb * bevel * 0.72);
        rgba[idx + 3] = 255;
      }
    }
  }

  if (map === 'normal' && heights) {
    const strength = 2.8 + style.tier * 0.45;
    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const dx = (heights[y * size + xp]! - heights[y * size + xm]!) * strength;
        const dy = (heights[yp * size + x]! - heights[ym * size + x]!) * strength;
        const len = Math.hypot(-dx, -dy, 1);
        const idx = (y * size + x) * 4;
        rgba[idx] = clamp255((-dx / len * 0.5 + 0.5) * 255);
        rgba[idx + 1] = clamp255((-dy / len * 0.5 + 0.5) * 255);
        rgba[idx + 2] = clamp255((1 / len * 0.5 + 0.5) * 255);
        rgba[idx + 3] = 255;
      }
    }
  }

  return encodeRgbaPng(size, size, rgba);
}

export interface StyleTextureRoutesOptions {
  cacheDir?: string | undefined;
  customAssetsDir?: string | undefined;
}

export function createStyleRoutes(options: StyleTextureRoutesOptions = {}): Router {
  const router = Router();
  const memCache = new Map<string, { buf: Buffer; etag: string }>();
  const packRe = /^fp(0[1-9]|[12]\d|30)$/;
  const fileRe = /^(albedo|normal|rma|decay|trim)\.(png|ktx2)$/;

  router.get('/api/styles/catalog', (req: Request, res: Response) => {
    const proto = req.protocol || 'http';
    const host = req.headers.host || '127.0.0.1:3000';
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(getWallStyleCatalog(`${proto}://${host}`));
  });

  router.get('/styles/:pack/:filename', (req: Request, res: Response) => {
    const pack = String(req.params.pack ?? '').toLowerCase();
    const filename = String(req.params.filename ?? '').toLowerCase();
    if (!packRe.test(pack)) {
      res.status(404).json({ error: 'Unknown style pack' });
      return;
    }
    const match = fileRe.exec(filename);
    if (!match) {
      res.status(404).json({ error: 'Unknown texture file' });
      return;
    }
    const style = getWallStyleByPack(pack);
    if (!style) {
      res.status(404).json({ error: 'Style not found' });
      return;
    }
    const mapName = match[1] as MapName;
    const ext = match[2] as 'png' | 'ktx2';

    // Prefer artist-authored files on disk when present.
    if (options.customAssetsDir) {
      const customPath = join(options.customAssetsDir, pack, filename);
      if (existsSync(customPath)) {
        const buf = readFileSync(customPath);
        const etag = `"${createHash('sha1').update(buf).digest('hex').slice(0, 16)}"`;
        res.setHeader('ETag', etag);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        if (req.headers['if-none-match'] === etag) {
          res.status(304).end();
          return;
        }
        res.type(ext === 'ktx2' ? 'image/ktx2' : 'image/png').send(buf);
        return;
      }
    }

    if (ext === 'ktx2') {
      res.setHeader('X-Fallback-Png', `/styles/${pack}/${mapName}.png`);
      res.status(404).json({ error: 'KTX2 pack not installed; fetch PNG fallback', fallback: `/styles/${pack}/${mapName}.png` });
      return;
    }

    const key = `${pack}/${mapName}.png`;
    let entry = memCache.get(key);
    if (!entry) {
      const diskPath = options.cacheDir ? join(options.cacheDir, pack, `${mapName}.png`) : null;
      let buf: Buffer;
      if (diskPath && existsSync(diskPath)) {
        buf = readFileSync(diskPath);
      } else {
        buf = generateStyleTextureBuffer(style, mapName);
        if (diskPath && options.cacheDir) {
          mkdirSync(join(options.cacheDir, pack), { recursive: true });
          writeFileSync(diskPath, buf);
        }
      }
      entry = { buf, etag: `"${createHash('sha1').update(buf).digest('hex').slice(0, 16)}"` };
      memCache.set(key, entry);
    }

    res.setHeader('ETag', entry.etag);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (req.headers['if-none-match'] === entry.etag) {
      res.status(304).end();
      return;
    }
    res.type('image/png').send(entry.buf);
  });

  return router;
}
