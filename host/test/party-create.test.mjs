import { test } from "node:test";
import { strict as assert } from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";

function waitForServer(port, maxAttempts = 30) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const check = () => {
      attempts++;
      const req = http.request({
        hostname: "127.0.0.1",
        port,
        path: "/health",
        method: "GET",
      }, res => {
        resolve(res);
      });
      req.on("error", () => {
        if (attempts >= maxAttempts) {
          reject(new Error(`Server not ready after ${maxAttempts} attempts`));
        } else {
          setTimeout(check, 500);
        }
      });
      req.end();
    };
    check();
  });
}

function postPartyCreate() {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1",
      port: 3217,
      path: "/party/create",
      method: "POST",
      headers: { "Content-Type": "application/json" },
    }, res => {
      let data = "";
      res.on("data", chunk => data += chunk);
      res.on("end", () => {
        resolve(data);
      });
    });
    req.on("error", reject);
    req.write(JSON.stringify({ hostName: "Host", frontCameraOptIn: false }));
    req.end();
  });
}

test("party create", async () => {
  const serverProcess = spawn("node", ["dist/server.js"], {
    env: { ...process.env, PORT: "3217", HOST: "127.0.0.1" },
    stdio: "pipe",
  });

  try {
    // Wait for server to be ready
    const healthRes = await waitForServer(3217);

    // POST /party/create
    const body = await postPartyCreate();

    // Parse the create response
    const parsed = JSON.parse(body);
    assert.strictEqual(healthRes.statusCode, 200, `Health: ${healthRes.statusCode}`);
    assert.strictEqual(parsed.ok, true, `ok: ${JSON.stringify(parsed.ok)}`);
    assert.strictEqual(typeof parsed.partyId, "string", `partyId type: ${typeof parsed.partyId}`);
    assert.strictEqual(parsed.partyId.length > 0, true, `partyId length: ${parsed.partyId.length}`);
  } finally {
    serverProcess.kill("SIGKILL");
    await new Promise(resolve => serverProcess.on("exit", resolve));
  }
});