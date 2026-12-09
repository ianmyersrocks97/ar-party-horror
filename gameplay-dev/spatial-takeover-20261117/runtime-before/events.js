import { z } from "zod";
export const PartyIdSchema = z.string().length(6).regex(/^[A-Z0-9]{6}$/);
export const PlayerIdSchema = z.string().uuid();
export const PlayerTokenSchema = z.string().uuid();
export const PlayerSchema = z.object({
    id: PlayerIdSchema,
    name: z.string().min(1).max(20),
    isHost: z.boolean(),
    joinedAt: z.number(),
    frontCameraOptIn: z.boolean().default(false),
    token: PlayerTokenSchema.optional(),
});
export const PublicPlayerSchema = PlayerSchema.omit({ token: true, frontCameraOptIn: true });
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
export const AnchorMapSchema = z.object({
    version: z.number(),
    anchors: z.array(AnchorSchema),
    roomDimensions: z.object({
        width: z.number(),
        height: z.number(),
        depth: z.number(),
    }).optional(),
});
export const RoomSchema = z.object({
    id: PartyIdSchema,
    hostId: PlayerIdSchema,
    players: z.array(PlayerSchema),
    phase: z.enum(["lobby", "scan", "play", "ended"]),
    createdAt: z.number(),
    anchorMapVersion: z.number().default(0),
    anchorMap: AnchorMapSchema.optional(),
    hostKind: z.literal('desktop').optional(),
});
export const PublicRoomSchema = z.object({
    id: PartyIdSchema,
    hostId: PlayerIdSchema,
    players: z.array(PublicPlayerSchema),
    phase: z.enum(["lobby", "scan", "play", "ended"]),
    createdAt: z.number(),
    anchorMapVersion: z.number().default(0),
    anchorMap: AnchorMapSchema.optional(),
    hostKind: z.literal('desktop').optional(),
});
export const CreateRoomRequestSchema = z.object({
    hostName: z.string().min(1).max(20),
    frontCameraOptIn: z.boolean().default(false),
});
export const CreateRoomResponseSchema = z.object({
    ok: z.boolean(),
    room: PublicRoomSchema.optional(),
    hostPlayer: PublicPlayerSchema.optional(),
    partyId: PartyIdSchema.optional(),
    error: z.string().optional(),
});
export const JoinRequestSchema = z.object({
    partyId: PartyIdSchema,
    playerName: z.string().min(1).max(20),
    frontCameraOptIn: z.boolean().default(false),
    token: PlayerTokenSchema.optional(),
});
export const JoinResponseSchema = z.object({
    ok: z.boolean(),
    playerId: PlayerIdSchema.optional(),
    token: PlayerTokenSchema.optional(),
    room: PublicRoomSchema.optional(),
    error: z.string().optional(),
});
export const ReadyRequestSchema = z.object({
    playerId: PlayerIdSchema,
    token: PlayerTokenSchema,
    ready: z.boolean(),
});
export const ReadyResponseSchema = z.object({
    ok: z.boolean(),
    allReady: z.boolean().optional(),
    error: z.string().optional(),
});
export const ReconnectRequestSchema = z.object({
    partyId: PartyIdSchema,
    token: PlayerTokenSchema,
});
export const ReconnectResponseSchema = z.object({
    ok: z.boolean(),
    playerId: PlayerIdSchema.optional(),
    room: PublicRoomSchema.optional(),
    privateView: z.unknown().optional(),
    error: z.string().optional(),
});
export const AllStopSchema = z.object({
    reason: z.string().min(1).max(200),
    triggeredBy: PlayerIdSchema,
    timestamp: z.number(),
});
export const PhaseChangeSchema = z.object({
    from: z.enum(["lobby", "scan", "play", "ended"]),
    to: z.enum(["lobby", "scan", "play", "ended"]),
    timestamp: z.number(),
});
export const PrivateViewSchema = z.object({
    playerId: PlayerIdSchema,
    visibleAnchors: z.array(AnchorSchema),
    otherPlayers: z.array(PublicPlayerSchema),
    phase: z.enum(["lobby", "scan", "play", "ended"]),
    isHost: z.boolean(),
    anchorMapVersion: z.number(),
    personalState: z.record(z.unknown()),
});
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
};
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
};
export function safeParse(schema, data) {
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
};
//# sourceMappingURL=events.js.map