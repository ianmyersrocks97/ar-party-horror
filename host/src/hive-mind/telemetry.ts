/**
 * Lightweight 0-LLM telemetry ring buffer & Player Mastery Graph updater.
 * Runs passively during active AR rounds and summarizes behavioral metrics between rounds.
 */
import { nearestWallDistance, roomAtPoint, type HouseFloorPlan, type RoomTag } from '../house-plan.js';
import {
  MASTERY_NODES,
  type MasteryNodeId,
  type RoundTelemetrySummary,
  type TelemetryBatch,
} from './schema.js';
import type { HiveStore, MasteryRow } from './store.js';

interface RingEvent {
  t: number;
  playerId: string | null;
  type: string;
  value: number | string;
}

interface PlayerPoseState {
  lastPos: [number, number, number];
  anchorPos: [number, number, number];
  anchorT: number;
  lastYaw: number | null;
  lastT: number;
  lastRoomId: number;
  stationarySec: number;
  peakStationarySec: number;
  closestWallDist: number;
  closestWallIndex: number | null;
  closestWallAlong: number | null;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

function yawFromQuat(q?: [number, number, number, number]): number | null {
  if (!q) return null;
  const [x, y, z, w] = q;
  const siny = 2 * (w * y + z * x);
  const cosy = 1 - 2 * (x * x + y * y);
  return Math.atan2(siny, cosy);
}

function deltaAngleAbs(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

export class HiveTelemetryCollector {
  private readonly maxEvents = 2048;
  private readonly events: RingEvent[] = [];
  private readonly poseState = new Map<string, PlayerPoseState>();
  private readonly roomDwellSec = new Map<RoomTag, number>();

  private activeRound = 1;
  private monsterInFovDuration = 0;
  private phoneRapidTurns = 0;
  private poseRapidTurns = 0;
  private phoneDoorwayCrossings = 0;
  private poseDoorwayCrossings = 0;
  private monsterPathResets = 0;
  private hostHeadSeveredCount = 0;
  private phoneHeadSeveredByPlayer = new Map<string, number>();
  private headshotTtkSum = 0;
  private headshotTtkSamples = 0;
  private flashlightToggleRateMax = 0;
  private flashlightOnSum = 0;
  private flashlightSamples = 0;
  private darknessStealthDuration = 0;
  private micSpikeCount = 0;
  private quietMoveSum = 0;
  private quietMoveSamples = 0;

  getActiveRound(): number {
    return this.activeRound;
  }

  private push(playerId: string | null, type: string, value: number | string, t: number): void {
    this.events.push({ t, playerId, type, value });
    if (this.events.length > this.maxEvents) this.events.shift();
  }

  resetRound(nextRound = 1): void {
    this.activeRound = Math.max(1, Math.floor(nextRound));
    this.events.length = 0;
    this.poseState.clear();
    this.roomDwellSec.clear();
    this.monsterInFovDuration = 0;
    this.phoneRapidTurns = 0;
    this.poseRapidTurns = 0;
    this.phoneDoorwayCrossings = 0;
    this.poseDoorwayCrossings = 0;
    this.monsterPathResets = 0;
    this.hostHeadSeveredCount = 0;
    this.phoneHeadSeveredByPlayer.clear();
    this.headshotTtkSum = 0;
    this.headshotTtkSamples = 0;
    this.flashlightToggleRateMax = 0;
    this.flashlightOnSum = 0;
    this.flashlightSamples = 0;
    this.darknessStealthDuration = 0;
    this.micSpikeCount = 0;
    this.quietMoveSum = 0;
    this.quietMoveSamples = 0;
  }

  ingestBatch(playerId: string, batch: TelemetryBatch, t: number = Date.now()): void {
    if (batch.round_number !== undefined && batch.round_number !== this.activeRound) {
      return;
    }
    if (batch.monster_in_fov_duration !== undefined) {
      this.monsterInFovDuration += batch.monster_in_fov_duration;
      this.push(playerId, 'monster_in_fov_duration', batch.monster_in_fov_duration, t);
    }
    if (batch.rapid_camera_turn_away !== undefined) {
      this.phoneRapidTurns += batch.rapid_camera_turn_away;
      this.push(playerId, 'rapid_camera_turn_away', batch.rapid_camera_turn_away, t);
    }
    if (batch.anchor_doorway_crossings !== undefined) {
      this.phoneDoorwayCrossings += batch.anchor_doorway_crossings;
      this.push(playerId, 'anchor_doorway_crossings', batch.anchor_doorway_crossings, t);
    }
    if (batch.monster_path_reset_count !== undefined) {
      this.monsterPathResets += batch.monster_path_reset_count;
      this.push(playerId, 'monster_path_reset_count', batch.monster_path_reset_count, t);
    }
    if (batch.head_severed_count !== undefined) {
      this.phoneHeadSeveredByPlayer.set(
        playerId,
        (this.phoneHeadSeveredByPlayer.get(playerId) ?? 0) + batch.head_severed_count,
      );
      this.push(playerId, 'head_severed_count', batch.head_severed_count, t);
    }
    if (batch.time_to_kill_headshot !== undefined && batch.time_to_kill_headshot > 0) {
      this.headshotTtkSum += batch.time_to_kill_headshot;
      this.headshotTtkSamples += 1;
      this.push(playerId, 'time_to_kill_headshot', batch.time_to_kill_headshot, t);
    }
    if (batch.flashlight_toggle_rate !== undefined) {
      this.flashlightToggleRateMax = Math.max(this.flashlightToggleRateMax, batch.flashlight_toggle_rate);
      this.push(playerId, 'flashlight_toggle_rate', batch.flashlight_toggle_rate, t);
    }
    if (batch.flashlight_on_ratio !== undefined) {
      this.flashlightOnSum += batch.flashlight_on_ratio;
      this.flashlightSamples += 1;
      this.push(playerId, 'flashlight_on_ratio', batch.flashlight_on_ratio, t);
    }
    if (batch.darkness_stealth_duration !== undefined) {
      this.darknessStealthDuration += batch.darkness_stealth_duration;
      this.push(playerId, 'darkness_stealth_duration', batch.darkness_stealth_duration, t);
    }
    if (batch.mic_spike_count !== undefined) {
      this.micSpikeCount += batch.mic_spike_count;
      this.push(playerId, 'mic_spike_count', batch.mic_spike_count, t);
    }
    if (batch.quiet_movement_ratio !== undefined) {
      this.quietMoveSum += batch.quiet_movement_ratio;
      this.quietMoveSamples += 1;
      this.push(playerId, 'quiet_movement_ratio', batch.quiet_movement_ratio, t);
    }
  }

  observePose(
    playerId: string,
    position: [number, number, number],
    rotation: [number, number, number, number] | undefined,
    timestampMs: number,
    plan: HouseFloorPlan,
  ): void {
    const room = roomAtPoint(plan, [position[0], position[2]]);
    const wall = nearestWallDistance(plan, [position[0], position[2]]);
    const yaw = yawFromQuat(rotation);
    const prev = this.poseState.get(playerId);

    if (!prev) {
      this.poseState.set(playerId, {
        lastPos: position,
        anchorPos: position,
        anchorT: timestampMs,
        lastYaw: yaw,
        lastT: timestampMs,
        lastRoomId: room.id,
        stationarySec: 0,
        peakStationarySec: 0,
        closestWallDist: wall.distance,
        closestWallIndex: wall.wallIndex,
        closestWallAlong: wall.along,
      });
      return;
    }

    const dtSec = Math.max(0, Math.min(5, (timestampMs - prev.lastT) / 1000));
    this.roomDwellSec.set(room.tag, (this.roomDwellSec.get(room.tag) ?? 0) + dtSec);

    if (room.id !== prev.lastRoomId) {
      this.poseDoorwayCrossings += 1;
      this.push(playerId, 'room_transition', `${prev.lastRoomId}->${room.id}`, timestampMs);
      prev.lastRoomId = room.id;
    }

    const driftFromAnchor = Math.hypot(position[0] - prev.anchorPos[0], position[2] - prev.anchorPos[2]);
    if (driftFromAnchor < 0.45) {
      prev.stationarySec = Math.max(0, (timestampMs - prev.anchorT) / 1000);
      if (prev.stationarySec > prev.peakStationarySec) {
        prev.peakStationarySec = prev.stationarySec;
        prev.closestWallDist = wall.distance;
        prev.closestWallIndex = wall.wallIndex;
        prev.closestWallAlong = wall.along;
      }
    } else {
      prev.anchorPos = position;
      prev.anchorT = timestampMs;
      prev.stationarySec = 0;
    }

    if (prev.lastYaw !== null && yaw !== null && dtSec > 0.01) {
      const turnDeg = (deltaAngleAbs(prev.lastYaw, yaw) * 180) / Math.PI;
      if (turnDeg >= 75 && dtSec <= 1.2) {
        this.poseRapidTurns += 1;
        this.push(playerId, 'rapid_turn', Math.round(turnDeg), timestampMs);
      }
    }

    prev.lastPos = position;
    prev.lastYaw = yaw;
    prev.lastT = timestampMs;
    if (wall.distance < prev.closestWallDist) {
      prev.closestWallDist = wall.distance;
      prev.closestWallIndex = wall.wallIndex;
      prev.closestWallAlong = wall.along;
    }
  }

  observeGore(type: string, t: number = Date.now()): void {
    if (type === 'slice') {
      this.hostHeadSeveredCount += 1;
      this.push(null, 'gore', type, t);
    }
  }

  observeSound(level: 0 | 1, t: number = Date.now()): void {
    if (level === 1) {
      this.micSpikeCount += 1;
      this.push(null, 'mic_spike', 1, t);
    }
  }

  observeLight(level: number, t: number = Date.now()): void {
    this.flashlightOnSum += level > 0.55 ? 1 : 0;
    this.flashlightSamples += 1;
    this.push(null, 'light_sample', level, t);
  }

  recentEventsCount(): number {
    return this.events.length;
  }

  summarizeRoundTelemetry(roundNumber: number, plan: HouseFloorPlan): RoundTelemetrySummary {
    let peakStationary = 0;
    let wallDist = 99;
    let wallIdx: number | null = null;
    let wallAlong: number | null = null;
    for (const p of this.poseState.values()) {
      if (p.peakStationarySec >= peakStationary) {
        peakStationary = p.peakStationarySec;
        wallDist = p.closestWallDist;
        wallIdx = p.closestWallIndex;
        wallAlong = p.closestWallAlong;
      }
    }
    let longestTag: RoomTag = plan.rooms[0]?.tag ?? 'living_room';
    let longestSec = -1;
    for (const [tag, sec] of this.roomDwellSec.entries()) {
      if (sec > longestSec) {
        longestSec = sec;
        longestTag = tag;
      }
    }

    return {
      round_number: roundNumber,
      room_count: plan.rooms.length,
      player_stationary_seconds: Math.round(peakStationary * 10) / 10,
      distance_to_wall: Math.round((wallDist === 99 ? 2.0 : wallDist) * 100) / 100,
      flashlight_on_ratio:
        this.flashlightSamples > 0 ? Math.round((this.flashlightOnSum / this.flashlightSamples) * 1000) / 1000 : 0.5,
      flashlight_toggle_rate: Math.round(this.flashlightToggleRateMax * 100) / 100,
      darkness_stealth_duration: Math.round(this.darknessStealthDuration * 10) / 10,
      doorway_crossings: Math.max(this.phoneDoorwayCrossings, this.poseDoorwayCrossings),
      monster_path_reset_count: this.monsterPathResets,
      mic_peak_events: this.micSpikeCount,
      quiet_movement_ratio:
        this.quietMoveSamples > 0 ? Math.round((this.quietMoveSum / this.quietMoveSamples) * 1000) / 1000 : 0.5,
      longest_room_tag: longestTag,
      monster_in_fov_duration: Math.round(this.monsterInFovDuration * 10) / 10,
      rapid_camera_turn_away: Math.max(this.phoneRapidTurns, this.poseRapidTurns),
      head_severed_count: Math.max(
        this.hostHeadSeveredCount,
        ...this.phoneHeadSeveredByPlayer.values(),
        0,
      ),
      time_to_kill_headshot:
        this.headshotTtkSamples > 0 ? Math.round((this.headshotTtkSum / this.headshotTtkSamples) * 10) / 10 : 0,
      camping_wall_index: wallIdx,
      camping_wall_along: wallAlong,
    };
  }

  /**
   * Updates all 5 Player Mastery Nodes in SQLite using observed round telemetry,
   * preserving persistent House Memory `imprint` as the lower floor.
   */
  updateMasteryGraph(
    store: HiveStore,
    profileKey: string,
    summary: RoundTelemetrySummary,
    nowMs: number = Date.now(),
  ): Record<MasteryNodeId, MasteryRow> {
    const next = computeNextMasteryGraph(store.getMasteryGraph(profileKey), summary, nowMs);
    for (const id of MASTERY_NODES) {
      const row = next[id];
      store.upsertMasteryNode(profileKey, id, row.score, row.samples, row.imprint, nowMs);
    }
    return store.getMasteryGraph(profileKey);
  }
}

export function computeNextMasteryGraph(
  prev: Record<MasteryNodeId, MasteryRow>,
  summary: RoundTelemetrySummary,
  nowMs: number = Date.now(),
): Record<MasteryNodeId, MasteryRow> {
  const observations: Record<MasteryNodeId, number> = {
    tactic_gaze_aversion: clamp01(summary.rapid_camera_turn_away / 4 + Math.max(0, 1 - summary.monster_in_fov_duration / 20) * 0.25),
    tactic_doorway_kiting: clamp01(summary.doorway_crossings / 6 + summary.monster_path_reset_count / 3),
    tactic_decapitation_finish: clamp01(
      summary.head_severed_count / 3 + (summary.time_to_kill_headshot > 0 ? clamp01(1 - summary.time_to_kill_headshot / 15) * 0.35 : 0),
    ),
    tactic_flashlight_flicker: clamp01(summary.flashlight_toggle_rate / 4 + summary.darkness_stealth_duration / 30),
    tactic_audio_discipline: clamp01(summary.quiet_movement_ratio * (summary.mic_peak_events <= 2 ? 1.0 : Math.max(0.15, 1 - summary.mic_peak_events / 10))),
  };
  const next = {} as Record<MasteryNodeId, MasteryRow>;
  for (const id of MASTERY_NODES) {
    const old = prev[id];
    const obs = observations[id];
    // Responsive exponential moving average: repeated mastery climbs past 0.70 quickly.
    const blended = old.samples === 0 ? Math.max(old.imprint, obs) : Math.max(old.imprint, old.score * 0.4 + obs * 0.6);
    next[id] = {
      node_id: id,
      score: Math.round(clamp01(blended) * 1000) / 1000,
      samples: old.samples + 1,
      imprint: old.imprint,
      updated_at: nowMs,
    };
  }
  return next;
}
