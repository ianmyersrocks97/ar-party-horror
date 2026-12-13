import { createServer } from "http";
import os from "node:os";
import express from "express";
import QRCode from "qrcode";
import { Server } from "socket.io";
import { registerSocketHandlers } from "./socket.js";
import { safeParse, CreateRoomRequestSchema } from "./events.js";
import { closeDatabase, backupDatabase } from "./database.js";
import { getParty, createParty } from "./rooms.js";

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const HOST = process.env.HOST || "0.0.0.0";

const app = express();
app.use(express.json());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
  transports: ["websocket", "polling"],
});

function getLocalIP(): string {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] ?? []) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return "127.0.0.1";
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

app.get("/join/:partyId", async (req, res) => {
  const { partyId } = req.params;
  const room = getParty(partyId as any);
  if (!room) {
    return res.status(404).send("Party not found");
  }

  const localIP = getLocalIP();
  const joinUrl = `http://${localIP}:${PORT}/socket.io/?partyId=${partyId}`;

  try {
    const qrSvg = await QRCode.toString(joinUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    res.setHeader("Content-Type", "image/svg+xml");
    res.send(qrSvg);
  } catch (err) {
    console.error("QR generation error:", err);
    res.status(500).send("Failed to generate QR code");
  }
});

app.get("/party/:partyId/qr", async (req, res) => {
  const { partyId } = req.params;
  const room = getParty(partyId as any);
  if (!room) {
    return res.status(404).json({ error: "Party not found" });
  }

  const localIP = getLocalIP();
  const joinUrl = `http://${localIP}:${PORT}/join/${partyId}`;

  try {
    const qrSvg = await QRCode.toString(joinUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    res.json({
      partyId,
      joinUrl,
      qrSvg,
      localIP,
      port: PORT,
    });
  } catch (err) {
    console.error("QR generation error:", err);
    res.status(500).json({ error: "Failed to generate QR code" });
  }
});

app.post("/party/create", async (req, res) => {
  const result = safeParse(CreateRoomRequestSchema, req.body);
  if (!result.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const { hostName, frontCameraOptIn } = result.data;

  const response = createParty(hostName, frontCameraOptIn || false);

  if (!response.ok) {
    return res.status(500).json({ error: response.error });
  }

  const localIP = getLocalIP();
  const joinUrl = `http://${localIP}:${PORT}/join/${response.partyId}`;

  try {
    const qrSvg = await QRCode.toString(joinUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    res.json({
      ...response,
      joinUrl,
      qrSvg,
      localIP,
      port: PORT,
    });
  } catch (err) {
    console.error("QR generation error:", err);
    res.status(500).json({ error: "Failed to generate QR code" });
  }
});

registerSocketHandlers(io);

httpServer.listen(PORT, HOST, () => {
  const localIP = getLocalIP();
  console.log(`[AR Party Horror] Host server listening on ${HOST}:${PORT}`);
  console.log(`[AR Party Horror] LAN IP: ${localIP}:${PORT}`);
  console.log(`[AR Party Horror] Socket.IO ready`);
  console.log(`[AR Party Horror] LAN-only mode - no cloud dependencies`);
  console.log(`[AR Party Horror] QR endpoint: http://${localIP}:${PORT}/party/<CODE>/qr`);
  console.log(`[AR Party Horror] Create party: POST http://${localIP}:${PORT}/party/create`);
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

export { io, httpServer, app };