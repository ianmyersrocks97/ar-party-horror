import { Server } from "socket.io";
import { PartyId, PlayerId } from "./events.js";
import type { RoomsAPI } from "./rooms.js";
import { partyMachine } from "./machine.js";
import { createActor } from "xstate";
interface PartyActorEntry {
    actor: ReturnType<typeof createActor<typeof partyMachine>>;
    generation: number;
}
export interface SocketHandlersDeps {
    rooms: RoomsAPI;
}
declare function createSocketHandlers(deps: SocketHandlersDeps): {
    registerSocketHandlers: (io: Server) => void;
    triggerPartyAllStop: (io: Server, partyId: PartyId, triggeredBy: PlayerId, reason: string) => void;
    getPartyActor: (partyId: PartyId) => PartyActorEntry | undefined;
    setPartyActor: (partyId: PartyId, actor: unknown, generation: number) => void;
    incrementPartyGeneration: (partyId: PartyId) => void;
};
export declare const registerSocketHandlers: (io: Server) => void;
export declare const triggerPartyAllStop: (io: Server, partyId: PartyId, triggeredBy: PlayerId, reason: string) => void;
export declare const getPartyActor: (partyId: PartyId) => PartyActorEntry | undefined;
export declare const setPartyActor: (partyId: PartyId, actor: unknown, generation: number) => void;
export declare const incrementPartyGeneration: (partyId: PartyId) => void;
export { createSocketHandlers };
export declare function addPartyStopListener(fn: (partyId: string) => void): () => void;
//# sourceMappingURL=socket.d.ts.map