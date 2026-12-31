/**
 * HIVE v4 Hardware-Tier Probe & Local SLM Runner (Ollama / deterministic fallbacks).
 * Runs strictly during intermissions (0-LLM during active AR frames).
 */
import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { SUPPORTED_BEHAVIOR_FLAGS, SLM_MUTATION_JSON_SCHEMA, type RoundTelemetrySummary } from './schema.js';

const SlmProposalSchema = z
  .object({
    mutation_summary: z.string().min(1).max(320),
    discoverable_tell: z.string().min(1).max(200),
    counter_play: z.string().min(1).max(240),
    behavior_flags_enable: z.array(z.enum(SUPPORTED_BEHAVIOR_FLAGS)).min(1).max(6),
    anim_var_posture_hunch: z.number().finite().min(0).max(1.5),
    anim_var_locomotion_sprint: z.number().finite().min(0.7).max(1.6),
    anim_var_neck_twitch_rate: z.number().finite().min(0).max(1.5),
    aggression_curve: z.number().finite().min(0.7).max(1.6),
    recovery_window_sec: z.number().finite().min(0.8).max(4.0),
    amb_id: z.string().regex(/^(amb_[a-z0-9_]{1,60}|R\d{3})$/),
    trigger_anchor: z.enum(['nearest_doorway', 'darkest_corner', 'behind_player', 'center_room', 'wet_room']),
    grimoire_hint: z.string().min(1).max(320),
  })
  .strict();

const INCOMPATIBLE_CHAT_MODEL_RE = /embed|nomic|bge|mxbai|llava|moondream|whisper|cloud/i;

export type HardwareTier = 'high' | 'mid' | 'low';

export interface SlmStack {
  tier: HardwareTier;
  vramMb: number;
  ollamaUrl: string;
  ollamaOnline: boolean;
  compressorModel: string | null;
  directorModel: string | null;
  visionModel: string | null;
  embedModel: string | null;
  installedModels: string[];
}

export interface SlmMutationProposal {
  mutation_summary: string;
  discoverable_tell: string;
  counter_play: string;
  behavior_flags_enable: string[];
  anim_var_posture_hunch: number;
  anim_var_locomotion_sprint: number;
  anim_var_neck_twitch_rate: number;
  aggression_curve: number;
  recovery_window_sec: number;
  amb_id: string;
  trigger_anchor: 'nearest_doorway' | 'darkest_corner' | 'behind_player' | 'center_room' | 'wet_room';
  grimoire_hint: string;
}

const HIGH_DIRECTOR_PREFS = ['gemma4:e4b', 'gemma-4-e4b', 'qwen3:30b', 'qwen3:1.7b', 'phi4-mini'];
const MID_DIRECTOR_PREFS = ['gemma4:e2b', 'gemma-4-e2b', 'qwen3:1.7b', 'phi4-mini'];
const LOW_DIRECTOR_PREFS = ['phi4-mini', 'qwen3:0.8b', 'qwen3:1.7b'];
const COMPRESSOR_PREFS = ['qwen3:2b', 'qwen3:1.7b', 'qwen3:0.8b'];
const VISION_PREFS = ['qwen3:4b', 'qwen3-vl', 'gemma4:e4b'];

function pickInstalled(installed: readonly string[], prefs: readonly string[]): string | null {
  const chatEligible = installed.filter((name) => !INCOMPATIBLE_CHAT_MODEL_RE.test(name));
  for (const pref of prefs) {
    const match = chatEligible.find((name) => name.toLowerCase().includes(pref.toLowerCase()));
    if (match) return match;
  }
  return null;
}

/**
 * Deterministic 64-dim normalized character-trigram hash embedding.
 * Ensures House Memory similarity retrieval works identically with zero external deps.
 */
export function deterministicEmbed(text: string, dim = 64): number[] {
  const vec = new Array<number>(dim).fill(0);
  const clean = text.toLowerCase().replace(/[^a-z0-9_ ]+/g, ' ').trim();
  if (!clean) return vec;
  const padded = ` ${clean} `;
  for (let i = 0; i <= padded.length - 3; i++) {
    const a = padded.charCodeAt(i);
    const b = padded.charCodeAt(i + 1);
    const c = padded.charCodeAt(i + 2);
    let h = Math.imul(a * 31 + b, 31) + c;
    h = (h ^ (h >>> 13)) >>> 0;
    const slot = h % dim;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[slot] = (vec[slot] ?? 0) + sign;
  }
  const norm = Math.sqrt(vec.reduce((acc, x) => acc + x * x, 0));
  if (norm > 1e-8) {
    for (let i = 0; i < dim; i++) vec[i] = Math.round((vec[i]! / norm) * 10000) / 10000;
  }
  return vec;
}

function deterministicDossier(summary: RoundTelemetrySummary, roomContext: string): string {
  const lines = [
    `Round ${summary.round_number}: ${roomContext}.`,
    `Stationary ${summary.player_stationary_seconds}s at ${summary.distance_to_wall}m from wall; longest room tag=${summary.longest_room_tag}.`,
    `Doorway crossings=${summary.doorway_crossings}, path resets=${summary.monster_path_reset_count}.`,
    `Flashlight on ratio=${summary.flashlight_on_ratio}, toggle rate=${summary.flashlight_toggle_rate}/s, dark stealth=${summary.darkness_stealth_duration}s.`,
    `Mic spikes=${summary.mic_peak_events}, quiet move ratio=${summary.quiet_movement_ratio}.`,
    `Gaze turns=${summary.rapid_camera_turn_away}, head severs=${summary.head_severed_count}.`,
  ];
  return lines.join(' ');
}

export class SlmRunner {
  private stack: SlmStack;
  private probed = false;
  private readonly customUrl: string;

  constructor(ollamaUrl?: string) {
    this.customUrl = (ollamaUrl ?? process.env.HAUNT_HIVE_OLLAMA_URL ?? 'http://127.0.0.1:11434').replace(/\/$/, '');
    this.stack = {
      tier: 'low',
      vramMb: 0,
      ollamaUrl: this.customUrl,
      ollamaOnline: false,
      compressorModel: null,
      directorModel: null,
      visionModel: null,
      embedModel: null,
      installedModels: [],
    };
  }

  getStack(): SlmStack {
    return { ...this.stack, installedModels: [...this.stack.installedModels] };
  }

  private probeGpuVramMb(): number {
    if (process.env.HAUNT_HIVE_SKIP_GPU_PROBE === '1') return 0;
    try {
      const out = execFileSync('nvidia-smi', ['--query-gpu=memory.total', '--format=csv,noheader,nounits'], {
        timeout: 1500,
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      const first = out.trim().split(/\r?\n/)[0]?.trim() ?? '';
      const mb = parseInt(first, 10);
      return Number.isFinite(mb) && mb > 0 ? mb : 0;
    } catch {
      return 0;
    }
  }

  async probe(force = false): Promise<SlmStack> {
    if (this.probed && !force) return this.getStack();
    this.probed = true;

    const vramMb = this.probeGpuVramMb();
    const tier: HardwareTier = vramMb >= 15000 ? 'high' : vramMb >= 7000 ? 'mid' : 'low';

    let installed: string[] = [];
    let online = false;
    try {
      const res = await fetch(`${this.customUrl}/api/tags`, {
        signal: AbortSignal.timeout(800),
      });
      if (res.ok) {
        const body = (await res.json()) as { models?: Array<{ name?: string }> };
        installed = (body.models ?? []).map((m) => String(m.name ?? '')).filter(Boolean);
        online = true;
      }
    } catch {
      online = false;
    }

    const explicitModel = process.env.HAUNT_DIRECTOR_MODEL?.trim();
    const directorPrefs = tier === 'high' ? HIGH_DIRECTOR_PREFS : tier === 'mid' ? MID_DIRECTOR_PREFS : LOW_DIRECTOR_PREFS;
    const directorModel = online
      ? explicitModel && installed.some((n) => n === explicitModel) && !INCOMPATIBLE_CHAT_MODEL_RE.test(explicitModel)
        ? explicitModel
        : pickInstalled(installed, directorPrefs)
      : explicitModel && process.env.HAUNT_HIVE_OLLAMA_URL && !INCOMPATIBLE_CHAT_MODEL_RE.test(explicitModel)
        ? explicitModel
        : null;
    const compressorModel = online ? pickInstalled(installed, COMPRESSOR_PREFS) : null;
    const visionModel = tier === 'high' && online ? pickInstalled(installed, VISION_PREFS) : null;
    const embedModel = online ? installed.find((n) => n.toLowerCase().includes('nomic-embed-text')) ?? null : null;

    this.stack = {
      tier,
      vramMb,
      ollamaUrl: this.customUrl,
      ollamaOnline: online,
      compressorModel,
      directorModel,
      visionModel,
      embedModel,
      installedModels: installed,
    };
    return this.getStack();
  }

  private numGpu(): number {
    return this.stack.tier === 'low' ? 0 : -1;
  }

  async compressTelemetry(
    summary: RoundTelemetrySummary,
    roomContext: string,
    signal?: AbortSignal,
  ): Promise<string> {
    const fallback = deterministicDossier(summary, roomContext);
    if (!this.stack.ollamaOnline || !this.stack.compressorModel || signal?.aborted) {
      return fallback;
    }
    const deadline = signal ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000);
    try {
      const res = await fetch(`${this.customUrl}/api/chat`, {
        method: 'POST',
        signal: deadline,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.stack.compressorModel,
          stream: false,
          think: false,
          options: { num_predict: 140, temperature: 0.2, num_ctx: 1024, num_gpu: this.numGpu() },
          messages: [
            {
              role: 'system',
              content: 'Summarize the horror round telemetry in 2-3 concise sentences. Mention exploited tactics and panic.',
            },
            { role: 'user', content: JSON.stringify({ summary, roomContext }) },
          ],
        }),
      });
      if (!res.ok) return fallback;
      const body = (await res.json()) as { message?: { content?: string } };
      const text = body.message?.content?.trim();
      return text && text.length > 20 ? text.slice(0, 1000) : fallback;
    } catch {
      return fallback;
    }
  }

  async embedTextWithModel(text: string, signal?: AbortSignal): Promise<{ embedding: number[]; model: string }> {
    if (!this.stack.ollamaOnline || !this.stack.embedModel || signal?.aborted) {
      return { embedding: deterministicEmbed(text), model: 'trigram-64' };
    }
    const deadline = signal ? AbortSignal.any([signal, AbortSignal.timeout(2500)]) : AbortSignal.timeout(2500);
    try {
      const res = await fetch(`${this.customUrl}/api/embeddings`, {
        method: 'POST',
        signal: deadline,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: this.stack.embedModel, prompt: text }),
      });
      if (!res.ok) return { embedding: deterministicEmbed(text), model: 'trigram-64' };
      const body = (await res.json()) as { embedding?: number[] };
      if (Array.isArray(body.embedding) && body.embedding.length >= 16) {
        return { embedding: body.embedding, model: this.stack.embedModel };
      }
      return { embedding: deterministicEmbed(text), model: 'trigram-64' };
    } catch {
      return { embedding: deterministicEmbed(text), model: 'trigram-64' };
    }
  }

  async embedText(text: string, signal?: AbortSignal): Promise<number[]> {
    return (await this.embedTextWithModel(text, signal)).embedding;
  }

  async generateNemesisMutation(
    context: {
      round_target: number;
      haunt_type: string;
      mastered_node: string;
      mastery_score: number;
      top_mastery_nodes?: Array<{ node_id: string; score: number }>;
      dossier: string;
      past_memories: string[];
      room_context: string;
    },
    signal?: AbortSignal,
  ): Promise<SlmMutationProposal | null> {
    if (!this.stack.directorModel || signal?.aborted) return null;
    if (!this.stack.ollamaOnline && !process.env.HAUNT_HIVE_OLLAMA_URL) return null;

    const deadline = signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000);
    try {
      const res = await fetch(`${this.customUrl}/api/chat`, {
        method: 'POST',
        signal: deadline,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.stack.directorModel,
          stream: false,
          think: false,
          format: SLM_MUTATION_JSON_SCHEMA,
          options: { num_predict: 260, temperature: 0.45, num_ctx: 2048, num_gpu: this.numGpu() },
          messages: [
            {
              role: 'system',
              content:
                `You are the HIVE v4 Nemesis Director for an AR horror game. Counter the mastered player tactic fairly. Only emit behavior_flags_enable values from: ${SUPPORTED_BEHAVIOR_FLAGS.join(', ')}. Always provide a discoverable_tell, counter_play, and grimoire_hint. Return strictly the requested JSON.`,
            },
            { role: 'user', content: JSON.stringify(context) },
          ],
        }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { message?: { content?: string } };
      if (!body.message?.content) return null;
      const parsed = SlmProposalSchema.safeParse(JSON.parse(body.message.content));
      return parsed.success ? (parsed.data as SlmMutationProposal) : null;
    } catch {
      return null;
    }
  }
}
