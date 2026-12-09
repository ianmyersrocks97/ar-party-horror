import { assign, setup } from "xstate";
import { canEnterPlay } from "./rooms.js";
export const partyMachine = setup({
    types: {
        context: {},
        events: {},
    },
    guards: {
        anchorsAllowPlay: ({ context }) => {
            const map = context.anchorMap;
            if (!map || !Array.isArray(map.anchors))
                return false;
            return canEnterPlay({ anchors: map.anchors }).ok === true;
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
    },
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
                        players: ({ context, event }) => context.players.map((p) => p.id === event.playerId ? { ...p, ready: event.ready } : p),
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
export function getSnapshotForPlayer(actor, playerId) {
    const snapshot = actor.getSnapshot();
    const context = snapshot.context;
    const requestingPlayer = context.players.find((p) => p.id === playerId);
    if (!requestingPlayer)
        return null;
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
//# sourceMappingURL=machine.js.map