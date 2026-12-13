import express from "express";
import { createRoomSceneRouter } from "./dist/room-scene-routes.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFile, mkdir, rm } from "node:fs/promises";

async function runTests() {
  const outputDir = join(tmpdir(), "room-scene-minimal-test");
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
    app.use(express.json());

    const resolveOutput = () => outputDir;
    app.use("/room", createRoomSceneRouter(resolveOutput));

    const port = 3457;
    const server = app.listen(port, () => {
      console.log(`Server running at http://localhost:${port}`);
    });

    const test = async (path, method = "GET", body) => {
      const url = `http://localhost:${port}${path}`;
      const opts = { method };
      if (body) {
        opts.headers = { "Content-Type": "application/json" };
        opts.body = JSON.stringify(body);
      }
      try {
        const res = await fetch(url, opts);
        return { status: res.status };
      } catch (e) {
        return { status: 0, error: e.message };
      }
    };

    console.log("Running tests...\n");

    // Test 1: GET /room/manifest
    let r = await test("/room/manifest", "GET");
    console.log(`1. GET /manifest: ${r.status} ${r.status === 200 ? "PASS" : "FAIL"}`);

    // Test 2: PUT /edits save
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { label: "Test" } } });
    console.log(`2. PUT /edits save: ${r.status} ${r.status === 200 ? "PASS" : "FAIL"}`);

    // Test 3: Revision conflict
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { label: "Stale" } } });
    console.log(`3. PUT /edits revision conflict: ${r.status} ${r.status === 409 ? "PASS" : "FAIL"}`);

    // Test 4: Unknown object ID
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "unknown-uuid": { label: "Bad" } } });
    console.log(`4. PUT /edits unknown ID: ${r.status} ${r.status === 400 ? "PASS" : "FAIL"}`);

    // Test 5: Invalid label length
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { label: "A".repeat(101) } } });
    console.log(`5. PUT /edits invalid label: ${r.status} ${r.status === 400 ? "PASS" : "FAIL"}`);

    // Test 6: Invalid position
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { position: [1, 2] } } });
    console.log(`6. PUT /edits invalid position: ${r.status} ${r.status === 400 ? "PASS" : "FAIL"}`);

    // Test 7: Invalid rotation
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { rotation: [1, 0, 0, 0.5] } } });
    console.log(`7. PUT /edits invalid rotation: ${r.status} ${r.status === 400 ? "PASS" : "FAIL"}`);

    // Test 8: Invalid scale
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { scale: [0.001, 1, 1] } } });
    console.log(`8. PUT /edits invalid scale: ${r.status} ${r.status === 400 ? "PASS" : "FAIL"}`);

    // Test 9: Invalid color
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { color: "invalid" } } });
    console.log(`9. PUT /edits invalid color: ${r.status} ${r.status === 400 ? "PASS" : "FAIL"}`);

    // Test 10: Invalid replacement string
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { replacement: "not-a-uuid" } } });
    console.log(`10. PUT /edits invalid replacement: ${r.status} ${r.status === 400 ? "PASS" : "FAIL"}`);

    // Test 11: Valid replacement UUID
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { replacement: "obj-001" } } });
    console.log(`11. PUT /edits valid replacement: ${r.status} ${r.status === 200 ? "PASS" : "FAIL"}`);

    // Test 12: Null replacement
    await writeFile(join(outputDir, "room", "edits.json"), JSON.stringify({ version: 1, revision: 0, objects: {} }));
    r = await test("/room/edits", "PUT", { revision: 0, objects: { "obj-001": { replacement: null } } });
    console.log(`12. PUT /edits null replacement: ${r.status} ${r.status === 200 ? "PASS" : "FAIL"}`);

    // Test 13: Non-.ply filename
    r = await test("/room/assets/test.js", "GET");
    console.log(`13. GET /assets non-.ply: ${r.status} ${r.status === 400 ? "PASS" : "FAIL"}`);

    // Test 14: Filename not in manifest
    r = await test("/room/assets/unknown.ply", "GET");
    console.log(`14. GET /assets not in manifest: ${r.status} ${r.status === 403 ? "PASS" : "FAIL"}`);

    // Test 15: Path traversal
    r = await test("/room/assets/../../etc/passwd", "GET");
    console.log(`15. GET /assets path traversal: ${r.status} ${r.status === 403 ? "PASS" : "FAIL"}`);

    server.close();
    console.log("\nAll tests completed");

    rm(outputDir, { recursive: true, force: true }).catch(() => {});
  } catch (e) {
    console.error("Fatal error:", e);
  }
}

runTests();