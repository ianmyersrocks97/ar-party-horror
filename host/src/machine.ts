import { createMachine, assign, fromPromise } from "xstate";

export interface PartyContext {
  partyId: string;
  hostId: string;
  players: Array<{ id: string; name: string; isHost: boolean }>;
  anchorMapVersion: number;
  anchorMap: unknown | null;
  allStopTriggered: boolean;
  allStopReason: string | null;
}

export type PartyEvent =
  | { type: "PLAYER_JOINED"; player: { id: string; name: string; isHost: boolean } }
  | { type: "PLAYER_LEFT"; playerId: string }
  | { type: "ALL_READY" }
  | { type: "ANCHOR_MAP_RECEIVED"; anchors: unknown[] }
  | { type: "HOST_REQUESTS_PLAY" }
  | { type: "ALL_STOP"; reason: string; triggeredBy: string }
  | { type: "RESET" };

export const partyMachine = createMachine({
  id: "party",
  initial: "lobby",
  context: {
    partyId: "",
    hostId: "",
    players: [],
    anchorMapVersion: 0,
    anchorMap: null,
    allStopTriggered: false,
    allStopReason: null,
  } as PartyContext,
  states: {
    lobby: {
      on: {
        PLAYER_JOINED: {
          actions: assign({
            players: ({ context, event }) => [...context.players, event.player],
          }),
        },
        PLAYER_LEFT: {
          actions: assign({
            players: ({ context, event }) => context.players.filter((p) => p.id !== event.playerId),
          }),
        },
        ALL_READY: {
          target: "scan",
          actions: assign({ allStopTriggered: false, allStopReason: null }),
        },
        ALL_STOP: {
          target: "ended",
          actions: assign({
            allStopTriggered: true,
            allStopReason: ({ event }) => event.reason,
          }),
        },
      },
    },
    scan: {
      on: {
        PLAYER_JOINED: {
          actions: assign({
            players: ({ context, event }) => [...context.players, event.player],
          }),
        },
        PLAYER_LEFT: {
          actions: assign({
            players: ({ context, event }) => context.players.filter((p) => p.id !== event.playerId),
          }),
        },
        ANCHOR_MAP_RECEIVED: {
          actions: assign({
            anchorMap: ({ event }) => event.anchors,
            anchorMapVersion: ({ context }) => context.anchorMapVersion + 1,
          }),
        },
        HOST_REQUESTS_PLAY: {
          target: "play",
        },
        ALL_STOP: {
          target: "ended",
          actions: assign({
            allStopTriggered: true,
            allStopReason: ({ event }) => event.reason,
          }),
        },
      },
    },
    play: {
      on: {
        PLAYER_LEFT: {
          actions: assign({
            players: ({ context, event }) => context.players.filter((p) => p.id !== event.playerId),
          }),
        },
        ALL_STOP: {
          target: "ended",
          actions: assign({
            allStopTriggered: true,
            allStopReason: ({ event }) => event.reason,
          }),
        },
      },
    },
    ended: {
      type: "final",
      on: {
        RESET: {
          target: "lobby",
          actions: assign({
            allStopTriggered: false,
            allStopReason: null,
            anchorMapVersion: 0,
            anchorMap: null,
          }),
        },
      },
    },
  },
});

export function createPartyMachine(initialContext: Partial<PartyContext>) {
  return partyMachine.provide({
    context: {
      partyId: initialContext.partyId || "",
      hostId: initialContext.hostId || "",
      players: initialContext.players || [],
      anchorMapVersion: initialContext.anchorMapVersion || 0,
      anchorMap: initialContext.anchorMap || null,
      allStopTriggered: initialContext.allStopTriggered || false,
      allStopReason: initialContext.allStopReason || null,
    },
  });
}