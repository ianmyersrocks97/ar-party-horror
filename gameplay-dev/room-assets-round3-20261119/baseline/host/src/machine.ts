import { createMachine, assign, setup } from "xstate";
import { canEnterPlay } from "./rooms.js";

export interface PartyContext {
  partyId: string;
  hostId: string;
  players: Array<{ id: string; name: string; isHost: boolean; ready?: boolean; frontCameraOptIn?: boolean }>;
  anchorMapVersion: number;
  anchorMap: unknown | null;
  allStopTriggered: boolean;
  allStopReason: string | null;
  socketGeneration: number;
}

export type PartyEvent =
  | { type: "PLAYER_JOINED"; player: { id: string; name: string; isHost: boolean; frontCameraOptIn?: boolean } }
  | { type: "PLAYER_LEFT"; playerId: string }
  | { type: "PLAYER_READY"; playerId: string; ready: boolean }
  | { type: "ALL_READY" }
  | { type: "ANCHOR_MAP_RECEIVED"; anchorMap: { version: number; anchors: unknown[] } }
  | { type: "HOST_REQUESTS_PLAY" }
  | { type: "ALL_STOP"; reason: string; triggeredBy: string; timestamp?: number }
  | { type: "RESET" }
  | { type: "SOCKET_DISCONNECTED" };

export const partyMachine = setup({
  types: {
    context: {} as PartyContext,
    events: {} as PartyEvent,
  },
  guards: {
    anchorsAllowPlay: ({ context }): boolean => {
      const map = context.anchorMap as { anchors?: { type?: string }[] } | null;
      if (!map || !Array.isArray(map.anchors)) return false;
      return canEnterPlay({ anchors: map.anchors } as never).ok === true;
    },
  },
}).createMachine({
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
    socketGeneration: 0,
  } as PartyContext,
  on: {
    ALL_STOP: {
      target: ".ended",
      actions: assign({
        allStopTriggered: true,
        allStopReason: ({ event }) => event.reason,
        socketGeneration: ({ context }) => context.socketGeneration + 1,
      }),
    },
  },
  states: {
    lobby: {
      on: {
        PLAYER_JOINED: {
          actions: assign({
            players: ({ context, event }) => [...context.players, { ...event.player, ready: false }],
          }),
        },
        PLAYER_LEFT: {
          actions: assign({
            players: ({ context, event }) => context.players.filter((p) => p.id !== event.playerId),
          }),
        },
        PLAYER_READY: {
          actions: assign({
            players: ({ context, event }) =>
              context.players.map((p) =>
                p.id === event.playerId ? { ...p, ready: event.ready } : p
              ),
          }),
        },
        ALL_READY: {
          target: "scan",
          actions: assign({ allStopTriggered: false, allStopReason: null, socketGeneration: ({ context }) => context.socketGeneration + 1 }),
        },
      },
    },
    scan: {
      on: {
        PLAYER_JOINED: {
          actions: assign({
            players: ({ context, event }) => [...context.players, { ...event.player, ready: false }],
          }),
        },
        PLAYER_LEFT: {
          actions: assign({
            players: ({ context, event }) => context.players.filter((p) => p.id !== event.playerId),
          }),
        },
        ANCHOR_MAP_RECEIVED: {
          actions: assign({
            anchorMap: ({ event }) => {
              const map = event.anchorMap;
              if (!map || !Array.isArray(map.anchors) || typeof map.version !== "number") {
                return null;
              }
              return map;
            },
            anchorMapVersion: ({ event }) => {
              const map = event.anchorMap;
              return (map && typeof map.version === "number") ? map.version : 0;
            },
          }),
        },
        HOST_REQUESTS_PLAY: {
          target: "play",
          guard: "anchorsAllowPlay",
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
        HOST_REQUESTS_PLAY: {
          target: "play",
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
            socketGeneration: ({ context }) => context.socketGeneration + 1,
          }),
        },
      },
    },
  },
});

export function getSnapshotForPlayer(actor: any, playerId: string): unknown {
  const snapshot = actor.getSnapshot();
  const context = snapshot.context as PartyContext;
  const requestingPlayer = context.players.find((p) => p.id === playerId);
  if (!requestingPlayer) return null;

  return {
    playerId,
    visibleAnchors: context.anchorMap,
    otherPlayers: context.players
      .filter((p) => p.id !== playerId)
      .map(({ ready, frontCameraOptIn, ...rest }) => rest),
    phase: snapshot.value,
    isHost: requestingPlayer.isHost,
    anchorMapVersion: context.anchorMapVersion,
    personalState: { ready: requestingPlayer.ready, frontCameraOptIn: requestingPlayer.frontCameraOptIn },
  };
}