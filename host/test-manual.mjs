import express from "express";
import { createRoomSceneRouter } from "./dist/room-scene-routes.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFile, mkdir, rm } from "node:fs/promises";

async function runTests() {
  const outputDir = join(tmpdir(), "room-scene-manual-test");
  rm(outputDir, { recursive: true, force: true });

  try {
    const roomDir = join(outputDir, "room");
    await mkdir(roomDir, { recursive: true });

    const manifest = {
      version: 1,
      background: "background.ply",
      objects: [
        {
          id: "obj-001",
          label: "Object 1",
          filename: "object_001.ply",
          bounds: { min: [-1, -1, -1], max: [1, 1, 1] },
          center: [0, 0, 0],
        },
      ],
    };

    await writeFile(join(outputDir, "room", "scene-index.json"), JSON.stringify(manifest));
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {}}));

    const app = express();
    
    const resolveOutput = () => outputDir;

    app.use("/api/map-jobs/:jobId/room", createRoomSceneRouter(resolveOutput));

    const port = 3456;
    const server = app.listen(port, () => {
      console.log(`Server running at http://localhost:${port}`);
    });

    // Use fetch (available in Node 18+)
    const test = async (path, method = "GET", body = null) => {
      const url = `http://localhost${port}${path}`;
      const opts = { method };
      if (body) {
        opts.headers = { "Content-Type": "application/json" };
        opts.body = JSON.stringify(body);
      }
      try {
        const res = await fetch(url, opts);
        return { status: res.status, json: async () => await res.json() };
      } catch (e) {
        console.log(`  fetch error for ${path}: ${e.message}`);
        return { status: 0, json: async () => {} };
      }
    };

    // Test 1: GET /manifest
    try {
      const r = await test("/api/map-jobs/123/room/manifest");
      console.log(`GET /manifest: ${r.status}`);
      if (r.status === 200) {
        const d = await r.json();
        console.log(`  version: ${d.version}, background: ${d.background}, objects: ${d.objects.length}`);
      }
    } catch (e) {
      console.log(`GET /manifest error: ${e.message}`);
    }

    // Test 2: GET /assets/:filename 400 for non-.ply
    try {
      const r = await test("/api/map-jobs/123/room/assets/test.js");
      console.log(`GET /assets/test.js: ${r.status}`);
    } catch (e) {
      console.log(`GET /assets/test.js error: ${e.message}`);
    }

    // Test 3: GET /assets/:filename 403 for not in manifest
    try {
      const r = await test("/api/map-jobs/123/room/assets/unknown.ply");
      console.log(`GET /assets/unknown.ply: ${r.status}`);
    } catch (e) {
      console.log(`GET /assets/unknown.ply error: ${e.message}`);
    }

    // Test 4: PUT /edits save
    try {
      const r = await test("/api/map-jobs/123/room/edits", "PUT", {
        revision: 0,
        objects: { "obj-001": { label: "Renamed" } },
      });
      console.log(`PUT /edits save: ${r.status}`);
      if (r.status === 200) {
        const d = await r.json();
        console.log(`  revision: ${d.revision}`);
      }
    } catch (e) {
      console.log(`PUT /edits save error: ${e.message}`);
    }

    // Test 5: PUT /edits revision conflict 409
    try {
      // First save
      await test("/api/map-jobs/123/room/edits", "PUT", {
        revision: 0,
        objects: { "obj-001": { label: "First" } },
      });
      // Now try stale revision
      const r = await test("/api/map-jobs/123/room/edits", "PUT", {
        revision: 0,
        objects: { "obj-001": { label: "Stale" } },
      });
      console.log(`PUT /edits revision conflict: ${r.status}`);
    } catch (e) {
      console.log(`PUT /edits revision conflict error: ${e.message}`);
    }

    // Test 6: PUT /edits unknown object ID 400
    try {
      const r = await test("/api/map-jobs/123/room/edits", "PUT", {
        revision: 0,
        objects: { "unknown-uuid": { label: "Bad" } },
      });
      console.log(`PUT /edits unknown ID: ${r.status}`);
    } catch (e) {
      console.log(`PUT /edits unknown ID error: ${e.message}`);
    }

    // Test 7: PUT /edits invalid label length
    try {
      const r = await test("/api/map-jobs/123/room/edits", "PUT", {
        revision: 0,
        objects: { "obj-001": { label: "A".repeat(101) } },
      });
      console.log(`PUT /edits invalid label: ${r.status}`);
    } catch (e) {
      console.log(`PUT /edits invalid label error: ${e.message}`);
    }

    // Test 8: PUT /edits valid replacement UUID
    try {
      const r = await test("/api/map-jobs/123/room/edits", "PUT", {
        revision: 0,
        objects: { "obj-001": { replacement: "obj-001" } },
      });
      console.log(`PUT /edits valid replacement: ${r.status}`);
    } catch (e) {
      console.log(`PUT /edits valid replacement error: ${e.message}`);
    }

    // Test 9: PUT /edits null replacement
    try {
      const r = await test("/api/map-jobs/123/room/edits", "PUT", {
        revision: 0,
        objects: { "obj-001": { replacement: null } },
      });
      console.log(`PUT /edits null replacement: ${r.status}`);
    } catch (e) {
      console.log(`PUT /edits null replacement error: ${e.message}`);
    }

    server.close();
  } finally {
    rm(outputDir, { recursive: true, force: true }).catch(() => {});
  }
}

runTests();