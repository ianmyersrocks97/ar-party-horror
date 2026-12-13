# Sol unblock decision — diagnostic gate

Recorded: 2026-11-18. Target: D:/AR-Party-Horror, dirty master base 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76. Interface: haunt-metric-sandbox/1.

**Decision: keep the Grok diagnostic gate BLOCKED. Sol does not authorize a replacement model without Ian changing the explicit assignment.** No implementation, activation, payment, retry, or promotion is authorized by this decision.

## Authority and evidence

- CONTRACT.md records Ian's latest words: "Let's switch nemotron and grok for positions. The review is taking quite sometime and I think it will lag out". Its amendment explicitly assigns Nemotron independent review and Grok 4.7 diagnosis; it supersedes the attachment's original assignments.
- The original attached brief's Availability rule says: "If unavailable, mark that gate BLOCKED and report it to Astra."
- Attachment Gate C says: "BLOCKED (missing model, unavailable tools, irreproducible environment, unclear requirements): Do not pretend a review or fix happened. Sol owns unblock decisions."
- The attachment also says: "No role may bypass these gates." The contract says: "Explicit user model pipeline overrides generic recommendation; no silent model substitution."

Sol's unblock authority permits documenting the obstacle, defining a proposed compatible route, and escalating the required assignment change. It does not supersede Ian's more recent explicit named-model instruction. Generic routing suggestions do not change that conclusion.

stage-status.json records Grok HTTP 402, usage balance exhausted, and no diagnostic report. This is an endpoint availability failure, not a failed corrective cycle. Keep correctiveCycles at 0. Nemotron review remains CHANGES REQUIRED; no Grok verdict/diagnosis exists and no Sol acceptance is implied by this decision.

## Concrete route for Ian to authorize

Recommended replacement: Astra performs the bounded read-only diagnostic step using astra-triage1.md, triage-probe.json, the actual source and review; Terra implements that written repair specification; mandatory tests run; Nemotron independently re-reviews; Sol independently verifies section fit; Astra integrates only after both acceptance gates. Keep the existing three-cycle cap and protected ownership. Astra diagnosis and Sol final acceptance remain separate roles. Record the authorized substitution explicitly in CONTRACT.md and stage-status.json rather than labeling it a Grok diagnosis.

One short question for Ian: "Grok's diagnostic run is blocked by exhausted credits (HTTP 402). May Astra diagnose the verified defects so Terra can repair them, keeping Nemotron as reviewer?"

This question is required because Ian explicitly assigned Grok to the diagnostic role and the attached workflow forbids bypassing that gate. It is not an automatic approval-review rejection.

While pending, preserve all code, snapshots, logs, review findings and live processes. Read-only reconciliation and preparation of a concrete repair packet may continue, but Terra implementation depends on the assignment decision. Alternatively, restored Grok availability may satisfy the existing assignment; do not purchase credits or retry without evidence that availability changed.

## Verified pending repair scope

astra-triage1.md and triage-probe.json establish a substantive repair need despite the 76 reported passing checks: eight authored visual boxes omitted by the renderer filter; raw TypeError for a missing placement; unknown role accepted. Additional source-backed findings concern resolver use, marker disposal/rebuild, asynchronous lifecycle ordering, LOS updates and finite-query validation. A replacement diagnostician must inspect those claims, distinguish confirmed runtime evidence from source inference, and prescribe targeted regression tests. Existing passing tests do not waive these findings or authorize implementation promotion.

No implementation files changed by Sol. This evidence note is the only write.
