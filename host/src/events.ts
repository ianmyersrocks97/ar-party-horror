import { z } from "zod";

export const PartyIdSchema = z.string().length(6).regex(/^[A-Z0-9]{6}$/);
export type PartyId = z.infer<typeof PartyIdSchema>;

export const PlayerIdSchema = z.string().uuid();
export type PlayerId = z.infer<typeof PlayerIdSchema>;

export const PlayerSchema = z.object({
  id: PlayerIdSchema,
  name: z.string().min(1).max(20),
  isHost: z.boolean(),
  joinedAt: z.number(),
  frontCameraOptIn: z.boolean().default(false),
});
export type Player = z.infer<typeof PlayerSchema>;

export const RoomSchema = z.object({
  id: PartyIdSchema,
  hostId: PlayerIdSchema,
  players: z.array(PlayerSchema),
  phase: z.enum(["lobby", "scan", "play", "ended"]),
  createdAt: z.number(),
  anchorMapVersion: z.number().default(0),
});
export type Room = z.infer<typeof RoomSchema>;

export const JoinRequestSchema = z.object({
  partyId: PartyIdSchema,
  playerName: z.string().min(1).max(20),
  frontCameraOptIn: z.boolean().default(false),
});
export type JoinRequest = z.infer<typeof JoinRequestSchema>;

export const JoinResponseSchema = z.object({
  ok: z.boolean(),
  playerId: PlayerIdSchema.optional(),
  room: RoomSchema.optional(),
  error: z.string().optional(),
});
export type JoinResponse = z.infer<typeof JoinResponseSchema>;

export const AnchorSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(["door", "window", "mirror", "vent", "corner", "custom"]),
  name: z.string().min(1).max(50),
  position: z.object({
    x: z.number(),
    y: z.number(),
    z: z.number(),
  }),
  rotation: z.object({
    x: z.number(),
    y: z.number(),
    z: z.number(),
    w: z.number(),
  }),
  scale: z.object({
    x: z.number(),
    y: z.number(),
    z: z.number(),
  }).default({ x: 1, y: 1, z: 1 }),
  trackableId: z.string().optional(),
});
export type Anchor = z.infer<typeof AnchorSchema>;

export const AnchorMapSchema = z.object({
  version: z.number(),
  anchors: z.array(AnchorSchema),
  roomDimensions: z.object({
    width: z.number(),
    height: z.number(),
    depth: z.number(),
  }).optional(),
});
export type AnchorMap = z.infer<typeof AnchorMapSchema>;

export const AllStopSchema = z.object({
  reason: z.string().min(1).max(200),
  triggeredBy: PlayerIdSchema,
  timestamp: z.number(),
});
export type AllStop = z.infer<typeof AllStopSchema>;

export const PhaseChangeSchema = z.object({
  from: z.enum(["lobby", "scan", "play", "ended"]),
  to: z.enum(["lobby", "scan", "play", "ended"]),
  timestamp: z.number(),
});
export type PhaseChange = z.infer<typeof PhaseChangeSchema>;

export const ClientToServerEvents = {
  join: JoinRequestSchema,
  leave: z.object({ playerId: PlayerIdSchema }),
  ready: z.object({ playerId: PlayerIdSchema }),
  anchorTagged: z.object({
    anchor: AnchorSchema,
    taggedBy: PlayerIdSchema,
  }),
  allStop: AllStopSchema,
  phaseRequest: z.object({
    targetPhase: z.enum(["scan", "play"]),
    requestedBy: PlayerIdSchema,
  }),
} as const;

export const ServerToClientEvents = {
  joined: JoinResponseSchema,
  playerJoined: PlayerSchema,
  playerLeft: z.object({ playerId: PlayerIdSchema }),
  roomState: RoomSchema,
  phaseChanged: PhaseChangeSchema,
  anchorMapUpdate: AnchorMapSchema,
  allStop: AllStopSchema,
  error: z.object({ code: z.string(), message: z.string() }),
  privateView: z.object({
    playerId: PlayerIdSchema,
    view: z.unknown(),
  }),
} as const;

export type ClientToServerEventMap = {
  [K in keyof typeof ClientToServerEvents]: z.infer<typeof ClientToServerEvents[K]>;
};

export type ServerToClientEventMap = {
  [K in keyof typeof ServerToClientEvents]: z.infer<typeof ServerToClientEvents[K]>;
};

export function safeParse<T>(schema: z.ZodSchema<T>, data: unknown): { success: true; data: T } | { success: false; error: z.ZodError } {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error };
}