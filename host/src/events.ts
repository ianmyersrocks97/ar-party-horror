import { z } from "zod";

export const PartyIdSchema = z.string().length(6).regex(/^[A-Z0-9]{6}$/);
export type PartyId = z.infer<typeof PartyIdSchema>;

export const PlayerIdSchema = z.string().uuid();
export type PlayerId = z.infer<typeof PlayerIdSchema>;

export const PlayerTokenSchema = z.string().uuid();
export type PlayerToken = z.infer<typeof PlayerTokenSchema>;

export const PlayerSchema = z.object({
  id: PlayerIdSchema,
  name: z.string().min(1).max(20),
  isHost: z.boolean(),
  joinedAt: z.number(),
  frontCameraOptIn: z.boolean().default(false),
  token: PlayerTokenSchema.optional(),
  connected: z.boolean().optional(),
  disconnectedAt: z.number().optional(),
});
export type Player = z.infer<typeof PlayerSchema>;

export const PublicPlayerSchema = PlayerSchema.omit({ token: true, frontCameraOptIn: true, disconnectedAt: true });
export type PublicPlayer = z.infer<typeof PublicPlayerSchema>;

export const AnchorSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(["door", "window", "mirror", "vent", "corner"]),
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

export const RoomSchema = z.object({
  id: PartyIdSchema,
  hostId: PlayerIdSchema,
  players: z.array(PlayerSchema),
  phase: z.enum(["lobby", "scan", "play", "ended"]),
  createdAt: z.number(),
  anchorMapVersion: z.number().default(0),
  anchorMap: AnchorMapSchema.optional(),
  hostKind: z.literal('desktop').optional(),
  hostPaused: z.boolean().optional(),
});
export type Room = z.infer<typeof RoomSchema>;

export const PublicRoomSchema = z.object({
  id: PartyIdSchema,
  hostId: PlayerIdSchema,
  players: z.array(PublicPlayerSchema),
  phase: z.enum(["lobby", "scan", "play", "ended"]),
  createdAt: z.number(),
  anchorMapVersion: z.number().default(0),
  anchorMap: AnchorMapSchema.optional(),
  hostKind: z.literal('desktop').optional(),
  hostPaused: z.boolean().optional(),
});
export type PublicRoom = z.infer<typeof PublicRoomSchema>;

export const CreateRoomRequestSchema = z.object({
  hostName: z.string().min(1).max(20),
  frontCameraOptIn: z.boolean().default(false),
});
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;

export const CreateRoomResponseSchema = z.object({
  ok: z.boolean(),
  room: PublicRoomSchema.optional(),
  hostPlayer: PublicPlayerSchema.optional(),
  partyId: PartyIdSchema.optional(),
  error: z.string().optional(),
});
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;

export const JoinRequestSchema = z.object({
  partyId: PartyIdSchema,
  playerName: z.string().min(1).max(20),
  frontCameraOptIn: z.boolean().default(false),
  token: PlayerTokenSchema.optional(),
});
export type JoinRequest = z.infer<typeof JoinRequestSchema>;

export const JoinResponseSchema = z.object({
  ok: z.boolean(),
  playerId: PlayerIdSchema.optional(),
  token: PlayerTokenSchema.optional(),
  room: PublicRoomSchema.optional(),
  error: z.string().optional(),
});
export type JoinResponse = z.infer<typeof JoinResponseSchema>;

export const ReadyRequestSchema = z.object({
  playerId: PlayerIdSchema,
  token: PlayerTokenSchema,
  ready: z.boolean(),
});
export type ReadyRequest = z.infer<typeof ReadyRequestSchema>;

export const ReadyResponseSchema = z.object({
  ok: z.boolean(),
  allReady: z.boolean().optional(),
  error: z.string().optional(),
});
export type ReadyResponse = z.infer<typeof ReadyResponseSchema>;

export const ReconnectRequestSchema = z.object({
  partyId: PartyIdSchema,
  token: PlayerTokenSchema,
});
export type ReconnectRequest = z.infer<typeof ReconnectRequestSchema>;

export const ReconnectResponseSchema = z.object({
  ok: z.boolean(),
  playerId: PlayerIdSchema.optional(),
  room: PublicRoomSchema.optional(),
  privateView: z.unknown().optional(),
  hostResumed: z.boolean().optional(),
  error: z.string().optional(),
});
export type ReconnectResponse = z.infer<typeof ReconnectResponseSchema>;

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

export const PrivateViewSchema = z.object({
  playerId: PlayerIdSchema,
  visibleAnchors: z.array(AnchorSchema),
  otherPlayers: z.array(PublicPlayerSchema),
  phase: z.enum(["lobby", "scan", "play", "ended"]),
  isHost: z.boolean(),
  anchorMapVersion: z.number(),
  personalState: z.record(z.unknown()),
});
export type PrivateView = z.infer<typeof PrivateViewSchema>;

export const ClientToServerEvents = {
  createRoom: CreateRoomRequestSchema,
  join: JoinRequestSchema,
  reconnect: ReconnectRequestSchema,
  leave: z.object({ playerId: PlayerIdSchema, token: PlayerTokenSchema }),
  ready: ReadyRequestSchema,
  anchorTagged: z.object({
    anchor: AnchorSchema,
  }),
  allStop: AllStopSchema,
  phaseRequest: z.object({
    targetPhase: z.enum(["scan", "play"]),
  }),
} as const;

export const ServerToClientEvents = {
  roomCreated: CreateRoomResponseSchema,
  joined: JoinResponseSchema,
  reconnected: ReconnectResponseSchema,
  playerJoined: PublicPlayerSchema,
  playerLeft: z.object({ playerId: PlayerIdSchema }),
  roomState: PublicRoomSchema,
  phaseChanged: PhaseChangeSchema,
  anchorMapUpdate: AnchorMapSchema,
  allStop: AllStopSchema,
  error: z.object({ code: z.string(), message: z.string() }),
  privateView: PrivateViewSchema,
  readyUpdate: z.object({
    playerId: PlayerIdSchema,
    ready: z.boolean(),
    allReady: z.boolean(),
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

// Schema map for runtime validation
export const EventSchemas = {
  createRoom: CreateRoomRequestSchema,
  join: JoinRequestSchema,
  reconnect: ReconnectRequestSchema,
  leave: z.object({ playerId: PlayerIdSchema, token: PlayerTokenSchema }),
  ready: ReadyRequestSchema,
  anchorTagged: z.object({ anchor: AnchorSchema }),
  allStop: AllStopSchema,
  phaseRequest: z.object({ targetPhase: z.enum(["scan", "play"]) }),
} as const satisfies Record<string, z.ZodSchema<any>>;