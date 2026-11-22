const APK = "horror-phase01-pixel10-4e9c21f-dirty-20261111-v3.apk";
const COMMIT = "4e9c21f";

function review(evidence) {
  const missing = [];
  let shapeComplete = false;

  if (
    evidence == null ||
    typeof evidence !== "object" ||
    evidence.editorOnly === true ||
    evidence.simOnly === true ||
    evidence.screenshotOnly === true
  ) {
    return { livePass: false, shapeComplete: false, missing: ["rejected"] };
  } else {
    // Phase 0 validation
    const phase0 = evidence.phase0;
    if (!phase0) {
      missing.push("phase0");
    } else {
      // phones must be 4
      if (phase0.phones !== 4) {
        missing.push("phase0.phones");
      }

      // joinSeconds must be a number and < 30
      if (
        typeof phase0.joinSeconds !== "number" ||
        isNaN(phase0.joinSeconds) ||
        phase0.joinSeconds >= 30
      ) {
        missing.push("phase0.joinSeconds");
      }

      // allStopHostMs must be a number and < 2000
      if (
        typeof phase0.allStopHostMs !== "number" ||
        isNaN(phase0.allStopHostMs) ||
        phase0.allStopHostMs >= 2000
      ) {
        missing.push("phase0.allStopHostMs");
      }

      // allStopPhoneMs must be a number and < 2000
      if (
        typeof phase0.allStopPhoneMs !== "number" ||
        isNaN(phase0.allStopPhoneMs) ||
        phase0.allStopPhoneMs >= 2000
      ) {
        missing.push("phase0.allStopPhoneMs");
      }

      // qrHost must be a string and must not include localhost or 127.0.0.1
      if (
        typeof phase0.qrHost !== "string" ||
        phase0.qrHost.toLowerCase().includes("localhost") ||
        phase0.qrHost.toLowerCase().includes("127.0.0.1")
      ) {
        missing.push("phase0.qrHost");
      }

      // Boolean keys must be true
      const boolKeys = [
        "manualCodeUsed",
        "hostStartOnly",
        "afterReconnect",
        "secretStripped",
        "malformedRejected",
        "auditVerified",
        "cloudGrepZero",
        "sameWifi"
      ];
      for (const key of boolKeys) {
        if (typeof phase0[key] !== "boolean" || phase0[key] !== true) {
          missing.push(`phase0.${key}`);
        }
      }

      // Remaining Phase 0 keys presence check
      const requiredPhase0Keys = [
        "phones",
        "joinSeconds",
        "manualCodeUsed",
        "hostStartOnly",
        "allStopHostMs",
        "allStopPhoneMs",
        "afterReconnect",
        "secretStripped",
        "malformedRejected",
        "auditVerified",
        "cloudGrepZero",
        "apkFile",
        "commit",
        "sameWifi",
        "qrHost"
      ];
      for (const key of requiredPhase0Keys) {
        if (!phase0.hasOwnProperty(key)) {
          missing.push(`phase0.${key}`);
        }
      }
      if (phase0.apkFile !== APK) missing.push("phase0.apkFile");
      if (phase0.commit !== COMMIT) missing.push("phase0.commit");

      // Phase 1 validation
      const phase1 = evidence.phase1;
      if (!phase1) {
        missing.push("phase1");
      } else {
        // anchorJsonShown true
        if (phase1.anchorJsonShown !== true) {
          missing.push("phase1.anchorJsonShown");
        }

        // anchorIds length 5
        if (!Array.isArray(phase1.anchorIds) || phase1.anchorIds.length !== 5) {
          missing.push("phase1.anchorIds");
        }

        // archetypes deep-equal ['door','window','mirror','vent','corner']
        const expectedArchetypes = ["door", "window", "mirror", "vent", "corner"];
        const archetypesMatch =
          Array.isArray(phase1.archetypes) &&
          phase1.archetypes.length === 5 &&
          phase1.archetypes.every(
            (t, i) => t === expectedArchetypes[i]
          );
        if (!archetypesMatch) {
          missing.push("phase1.archetypes");
        }

        // noGoRefused true
        if (phase1.noGoRefused !== true) {
          missing.push("phase1.noGoRefused");
        }

        // errorsCm an array of numbers each <= 10
        if (
          !Array.isArray(phase1.errorsCm) ||
          phase1.errorsCm.length === 0 ||
          !phase1.errorsCm.every((n) => typeof n === "number" && n <= 10)
        ) {
          missing.push("phase1.errorsCm");
        }

        // fps a number >= 30
        if (
          typeof phase1.fps !== "number" ||
          isNaN(phase1.fps) ||
          phase1.fps < 30
        ) {
          missing.push("phase1.fps");
        }

        // afterRestartCm an array of numbers each <= 10
        if (
          !Array.isArray(phase1.afterRestartCm) ||
          phase1.afterRestartCm.length === 0 ||
          !phase1.afterRestartCm.every((n) => typeof n === "number" && n <= 10)
        ) {
          missing.push("phase1.afterRestartCm");
        }

        // allStopScanMs and allStopPlayMs numbers < 2000
        if (
          typeof phase1.allStopScanMs !== "number" ||
          isNaN(phase1.allStopScanMs) ||
          phase1.allStopScanMs >= 2000
        ) {
          missing.push("phase1.allStopScanMs");
        }
        if (
          typeof phase1.allStopPlayMs !== "number" ||
          isNaN(phase1.allStopPlayMs) ||
          phase1.allStopPlayMs >= 2000
        ) {
          missing.push("phase1.allStopPlayMs");
        }

        // Check shapeComplete only if no missing fields
        if (missing.length === 0) {
          shapeComplete = true;
        }
      }
    }

  }

  return { livePass: false, shapeComplete, missing };
}

module.exports = { review };