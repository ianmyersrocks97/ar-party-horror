import { createServer } from "http";
import { Server } from "socket.io";
import { registerSocketHandlers } from "./socket";
import { closeDatabase, backupDatabase } from "./database";

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const HOST = process.env.HOST || "0.0.0.0";

const httpServer = createServer();
const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
  transports: ["websocket", "polling"],
});

registerSocketHandlers(io);

httpServer.listen(PORT, HOST, () => {
  console.log(`[AR Party Horror] Host server listening on ${HOST}:${PORT}`);
  console.log(`[AR Party Horror] Socket.IO v${Server.VERSION} ready`);
  console.log(`[AR Party Horror] LAN-only mode - no cloud dependencies`);
});

process.on("SIGINT", async () => {
  console.log("\n[AR Party Horror] Shutting down...");
  backupDatabase();
  closeDatabase();
  io.close();
  httpServer.close();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  console.log("\n[AR Party Horror] Shutting down...");
  backupDatabase();
  closeDatabase();
  io.close();
  httpServer.close();
  process.exit(0);
});

process.on("uncaughtException", (err) => {
  console.error("[AR Party Horror] Uncaught exception:", err);
  backupDatabase();
  closeDatabase();
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  console.error("[AR Party Horror] Unhandled rejection:", reason);
});

export { io, httpServer };