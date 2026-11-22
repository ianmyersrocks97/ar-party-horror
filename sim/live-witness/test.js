const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { review } = require("./index.js");

const APK = "horror-phase01-pixel10-4e9c21f-dirty-20261111-v3.apk";

function legal() {
  return {
    phase0: {
      phones: 4,
      joinSeconds: 10,
      manualCodeUsed: true,
      hostStartOnly: true,
      allStopHostMs: 500,
      allStopPhoneMs: 600,
      afterReconnect: true,
      secretStripped: true,
      malformedRejected: true,
      auditVerified: true,
      cloudGrepZero: true,
      apkFile: APK,
      commit: "4e9c21f",
      sameWifi: true,
      qrHost: "192.168.1.1",
    },
    phase1: {
      anchorJsonShown: true,
      anchorIds: ["a", "b", "c", "d", "e"],
      archetypes: ["door", "window", "mirror", "vent", "corner"],
      noGoRefused: true,
      errorsCm: [1, 2, 3],
      fps: 30,
      afterRestartCm: [1, 2, 3],
      allStopScanMs: 500,
      allStopPlayMs: 600,
    },
  };
}

describe("live-witness", () => {
  it("rejects an empty object", () => {
    const result = review({});
    assert.equal(result.shapeComplete, false);
    assert.equal(result.livePass, false);
  });

  it("rejects an editor-only flag even with a full body", () => {
    const evidence = legal();
    evidence.editorOnly = true;
    const result = review(evidence);
    assert.equal(result.shapeComplete, false);
    assert.equal(result.livePass, false);
  });

  it("rejects localhost and 127.0.0.1", () => {
    const local = legal();
    local.phase0.qrHost = "http://localhost:3000";
    assert.equal(review(local).shapeComplete, false);
    const loop = legal();
    loop.phase0.qrHost = "127.0.0.1";
    assert.equal(review(loop).shapeComplete, false);
  });

  it("rejects an 11cm error and an empty centimeter list", () => {
    const over = legal();
    over.phase1.errorsCm = [11];
    assert.equal(review(over).shapeComplete, false);
    const empty = legal();
    empty.phase1.errorsCm = [];
    assert.equal(review(empty).shapeComplete, false);
  });

  it("rejects a false cloud grep and a different commit", () => {
    const grep = legal();
    grep.phase0.cloudGrepZero = false;
    assert.equal(review(grep).shapeComplete, false);
    const other = legal();
    other.phase0.commit = "abc123";
    assert.equal(review(other).shapeComplete, false);
  });

  it("keeps livePass false when the v3 shape is complete", () => {
    const result = review(legal());
    assert.equal(result.shapeComplete, true);
    assert.equal(result.livePass, false);
    assert.deepEqual(result.missing, []);
  });
});
