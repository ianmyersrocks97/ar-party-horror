import { Request, Express } from "express";
import { Server as SocketIOServer } from "socket.io";
import { CaptureStore } from "./capture-store.js";
import { MapRunner } from "./map-runner.js";
export declare function registerDesktopRoutes(app: Express, io: SocketIOServer, store: CaptureStore, originCallback: (req: Request) => string, runner?: MapRunner, appRoot?: string): void;
//# sourceMappingURL=desktop-routes.d.ts.map