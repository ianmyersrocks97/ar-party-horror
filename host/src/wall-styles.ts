/**
 * 30-style wall catalog validation, escalation curve, and telemetry-driven style selection.
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';

const hexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const WallStyleSchema = z
  .object({
    style_id: z.string().regex(/^FP_(0[1-9]|[12]\d|30)_[A-Z0-9_]+$/),
    tier: z.number().int().min(1).max(6),
    category: z.string().min(1),
    name: z.string().min(1),
    tags: z.array(z.string().min(1)).min(1),
    textures: z
      .object({
        albedo: z.string().min(1),
        normal: z.string().min(1),
        rma: z.string().min(1),
        decay_mask: z.string().min(1),
        trim: z.string().min(1),
      })
      .strict(),
    shader_params: z
      .object({
        tiling_meters: z.number().positive(),
        wetness_smoothness: z.number().min(0).max(1),
        vertex_breathe_amp: z.number().min(0).max(0.1),
        ambient_tint: hexColorSchema,
      })
      .strict(),
    audio_loop: z.string().min(1),
  })
  .strict();

export const WallStyleCatalogSchema = z
  .object({
    catalog_version: z.string().min(1),
    shader_target: z.string().min(1),
    base_url: z.string().min(1),
    styles: z.array(WallStyleSchema).length(30),
  })
  .strict();

export type WallStyleEntry = z.infer<typeof WallStyleSchema>;
export type WallStyleCatalog = z.infer<typeof WallStyleCatalogSchema>;

const RAW_CATALOG: WallStyleCatalog = WallStyleCatalogSchema.parse(
  JSON.parse(readFileSync(new URL('../data/wall_styles_catalog.json', import.meta.url), 'utf8')),
);

const STYLE_BY_ID = new Map<string, WallStyleEntry>();
const STYLE_BY_PACK = new Map<string, WallStyleEntry>();

for (const style of RAW_CATALOG.styles) {
  if (STYLE_BY_ID.has(style.style_id)) {
    throw new Error(`Duplicate style_id in wall_styles_catalog.json: ${style.style_id}`);
  }
  STYLE_BY_ID.set(style.style_id, style);
  const slug = stylePackSlug(style);
  STYLE_BY_PACK.set(slug, style);
}

export function stylePackSlug(style: WallStyleEntry): string {
  const m = /^\/(fp\d{2})\//.exec(style.textures.albedo);
  if (!m) throw new Error(`Invalid texture path for ${style.style_id}: ${style.textures.albedo}`);
  return m[1]!;
}

export function allWallStyles(): readonly WallStyleEntry[] {
  return RAW_CATALOG.styles;
}

export function getWallStyleCatalog(originBaseUrl?: string): WallStyleCatalog & { png_fallback: true } {
  const baseUrl = originBaseUrl ? `${originBaseUrl.replace(/\/$/, '')}/styles` : RAW_CATALOG.base_url;
  return {
    catalog_version: RAW_CATALOG.catalog_version,
    shader_target: RAW_CATALOG.shader_target,
    base_url: baseUrl,
    png_fallback: true,
    styles: RAW_CATALOG.styles.map((s) => ({ ...s })),
  };
}

export function getWallStyleById(styleId: string): WallStyleEntry | undefined {
  return STYLE_BY_ID.get(styleId);
}

export function getWallStyleByPack(packSlug: string): WallStyleEntry | undefined {
  return STYLE_BY_PACK.get(packSlug.toLowerCase());
}

/** Round escalation curve matching HIVE v4 spec §3A. */
export function allowedTiersForRound(roundNumber: number): [number, number] {
  const r = Math.max(1, Math.floor(roundNumber));
  if (r === 1) return [1, 1];
  if (r === 2) return [1, 2];
  if (r === 3) return [2, 3];
  if (r === 4) return [3, 4];
  if (r === 5) return [4, 5];
  return [5, 6];
}

export function baseIntensityForRound(roundNumber: number): number {
  const r = Math.max(1, Math.floor(roundNumber));
  if (r === 1) return 0.15;
  if (r === 2) return 0.35;
  if (r === 3) return 0.55;
  if (r === 4) return 0.72;
  if (r === 5) return 0.85;
  return 1.0;
}

export function maxScarsForRound(roundNumber: number): number {
  const r = Math.max(1, Math.floor(roundNumber));
  if (r <= 5) return r;
  return 32; // "Unlimited" capped safely to phone scar pool capacity
}

export interface SelectStyleOptions {
  roundNumber: number;
  preferTags?: readonly string[];
  excludeStyleId?: string | undefined;
  votedStyleId?: string | undefined;
  overrideTier?: boolean | undefined;
  kidMode?: boolean;
  seed?: number;
}

export function selectStyleForRound(options: SelectStyleOptions): WallStyleEntry {
  const { roundNumber, preferTags = [], excludeStyleId, votedStyleId, overrideTier = false, kidMode = false, seed = 1 } = options;
  const [rawMin, rawMax] = allowedTiersForRound(roundNumber);
  const minTier = kidMode ? 1 : rawMin;
  const maxTier = kidMode ? Math.min(2, rawMax) : rawMax;

  if (votedStyleId) {
    const voted = getWallStyleById(votedStyleId);
    const tierAllowed = voted ? (overrideTier || (voted.tier >= minTier && voted.tier <= maxTier)) : false;
    if (voted && tierAllowed && (!kidMode || (!voted.tags.includes('body_horror') && voted.tier <= maxTier))) {
      return voted;
    }
  }
  let pool = RAW_CATALOG.styles.filter(
    (s) => s.tier >= minTier && s.tier <= maxTier && (!kidMode || !s.tags.includes('body_horror')),
  );
  if (pool.length === 0) pool = [RAW_CATALOG.styles[0]!];

  const nonRepeat = pool.filter((s) => s.style_id !== excludeStyleId);
  if (nonRepeat.length > 0) pool = nonRepeat;

  const preferred = new Set(preferTags.map((t) => t.toLowerCase()));
  let bestScore = -1;
  let best: WallStyleEntry[] = [];
  for (const style of pool) {
    let score = 0;
    for (const tag of style.tags) {
      if (preferred.has(tag.toLowerCase())) score += 2;
    }
    // Slight preference for the highest newly unlocked tier as rounds escalate.
    if (style.tier === maxTier) score += 0.5;
    if (score > bestScore + 1e-6) {
      bestScore = score;
      best = [style];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      best.push(style);
    }
  }

  const idx = Math.abs(Math.floor(seed * 2654435761)) % best.length;
  return best[idx]!;
}
