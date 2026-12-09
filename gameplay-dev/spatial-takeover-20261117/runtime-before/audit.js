import { appendAuditLog, getAuditLog, verifyAuditChain as dbVerifyAuditChain, tamperAuditLogForTest, } from "./database.js";
export function logRoomCreate(roomId, hostId, hostName) {
    return appendAuditLog(roomId, "room_created", { hostId, hostName, timestamp: Date.now() });
}
export function logPlayerJoin(roomId, playerId, playerName, frontCameraOptIn) {
    return appendAuditLog(roomId, "player_joined", { playerId, playerName, frontCameraOptIn, timestamp: Date.now() });
}
export function logPlayerReady(roomId, playerId, ready) {
    return appendAuditLog(roomId, "player_ready", { playerId, ready, timestamp: Date.now() });
}
export function logPlayerLeave(roomId, playerId) {
    return appendAuditLog(roomId, "player_left", { playerId, timestamp: Date.now() });
}
export function logAllStop(roomId, reason, triggeredBy) {
    return appendAuditLog(roomId, "all_stop", { reason, triggeredBy, timestamp: Date.now() });
}
export function logPhaseChange(roomId, from, to) {
    return appendAuditLog(roomId, "phase_changed", { from, to, timestamp: Date.now() });
}
export function logAnchorMapUpdate(roomId, anchors, version) {
    return appendAuditLog(roomId, "anchor_map_update", { anchors, count: Array.isArray(anchors) ? anchors.length : 0, version, timestamp: Date.now() });
}
export function getRoomAuditTrail(roomId, limit = 100) {
    return getAuditLog(roomId, limit);
}
export function verifyAuditChain(roomId) {
    return dbVerifyAuditChain(roomId);
}
export function tamperAuditForTest(roomId, seq, newPayload) {
    tamperAuditLogForTest(roomId, seq, newPayload);
}
//# sourceMappingURL=audit.js.map