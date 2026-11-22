# TV App + Post-Game — Fleshed (Lane L04, Gap-Filling Wave)

Date: 2026-11-10. Status: DRAFT throughout — nothing in this file is locked. The user locks it.
Lane: L04 (TV app + post-game, B2-06). Do NOT edit any master file. This is a new fleshed spec; the user folds it in after locking.

## Inputs read in full
- `hidden_files/tv-app-postgame-20261110.md` — the B2-06 TV web app + post-game spec (cited below as "TV app").
- `hidden_files/mystery-box-20261110.md` — the mystery-box spec (cited below as "Mystery Box").
- Cross-checked by grep only (no edits): `hidden_files/build-outlines-20261110.md` §9, `hidden_files/numbers-economy-fleshed-20261110.md` (§2, §6, §10 and the 2026-11-10 numbers lock at L468), `hidden_files/visual-style-recording-tv-vending.md` (via the TV app's §0 verification table).

## Conventions used in this file
- **LOCKED** = a user lock, with file + section cited. Quoted verbatim where the value matters.
- **PROPOSED** = a recommendation in this file or carried forward as DRAFT from the TV app / Mystery Box files, with reasoning and its source section cited. A carried-forward DRAFT is still PROPOSED until the user locks it.
- **OPEN** = left in the OPEN QUESTIONS section at the end, never silently picked.
- No new numbers are invented in this file. Every number below is either LOCKED (cited), PROPOSED and already present in a source file (cited), or PROPOSED in the Mystery Box file (cited). Where a number is needed and no source supplies one, the gap is recorded as an open question instead of a number.
- No prayer texts. No sacred text quoted or paraphrased. Reading-only sacred texts (Quran, Torah, Guru Granth/Gutka) are never weapons, shop items, reel props, or unlock rewards (TV app §9, DRAFT extension of the locked rule).
- Architecture carried forward, not re-decided: local-only, zero-knowledge; assets offline and bundled, nothing fetched at runtime; host PC authoritative; LAN-first, no cloud in the party path (TV app §1.2; build outlines §9 hard gates).

## 0. What this lane fleshes out — and what it does not
This file fleshes out the TV app + post-game loop (B2-06) in five areas the TV app file left as structure or DRAFT:
1. The TV-room layout as the room's AR anchor map (§1–§2).
2. Capture windows — how clips are cut and queued (§3).
3. Reels — live front/back-camera footage only, opt-in recording (§4).
4. The merchant / alien box reactions — what the alien does on the TV when the shop, the table, or the mystery box is used, and the trigger-log line the TV owns (§5–§7).
5. The post-game flow — debrief, XP award at Debrief, results screen, what persists (§8–§9).

It does NOT re-price the shop, re-decide the mystery-box cost or pool, re-decide crafting rules, or set XP thresholds. Those belong to their owning lanes and are cited here only where the TV must display them.

---

## 1. TV-room layout as the room's AR anchor map

### 1.1 The locked layout (LOCKED)
- **TV-room rule — LOCKED 2026-11-10** (build outlines §9; TV app §1.2): the TV is in ONE OF THE 3 ROOMS or the STARTING HALL — either satisfies the TV requirement.
- **TV room is a play room, NOT safe by default — LOCKED 2026-11-10** (build outlines §9; TV app §1.2; Mystery Box §0). Monsters can enter it. The TV app must never assume the TV room is safe, and must never tell players to gather at the TV during a round as if it were safe.
- **Three-anchor layout — USER-LOCKED 2026-11-10** (Mystery Box §0; TV app §1.2 via the 2026-11-10 lock; crafting spec §6.1 per Mystery Box §10):
  - **Left: Mystery Box.**
  - **Corner: Shop (MyR5 alien merchant, 5 slots).**
  - **Right: Crafting table, extending right from the shop in an 'L' formation.**
- The table placement next to the shop is a separate user lock: **crafting table placed NEXT TO THE SHOP — LOCKED** (task lock list; Mystery Box §3, "USER-LOCKED" relation to the table + shop). Its two stated purposes are TV 3D room presence (shop + table anchors around the TV) and filling empty inventory slots after combining, with the shop right there to buy replacements.

### 1.2 Anchor map — what sits where (PROPOSED reading of the locked layout)
The locked layout fixes order and formation, not measurements. No distance, height, or angle is locked anywhere in the sources read, and none is invented here — exact spacing is OPEN (OQ-L04-01).

```
                [ TV screen — the shared screen ]
   ┌───────────────────────────────────────────────────┐
   │  MYSTERY BOX        SHOP (corner)      CRAFTING   │
   │  (left anchor)      alien merchant     TABLE      │
   │                     5 slots            (right,   │
   │                                        L-formation)
   └───────────────────────────────────────────────────┘
        ← left ─────── corner ─────── right →
```

- **PROPOSED (reasoning: the lock names the shop as the "corner", so the corner is the anchor the other two are defined against):** the shop anchor is the corner of the L; the mystery box sits on the shop's left arm and the crafting table on the shop's right arm. The L is the TV room's identity (Mystery Box §7) — the three anchors together are what makes the room recognisable as the TV room in the dark, not the TV alone.
- **PROPOSED (reasoning: the TV app §3.2 already places the alien on the TV, not in AR, and the Mystery Box §6 puts the box cycle on the phone only):** the TV screen itself is NOT an AR anchor for the box or the table. It is the shared display and, for the shop only, the visual shelf the phone locks to (TV app §3.2: QR/ArUco marker + screen code, phone tracks the TV plane). The box and the table are room anchors in the host's anchor map, like chests (Mystery Box §6: "AR anchor, like the table and the chests").
- **PROPOSED (reasoning: the shop window is the between-rounds window, TV app §3.3, and the box is "used in the shop window between rounds, like the shop", Mystery Box §0):** all three anchors are used in the same between-rounds window. A player goes to the TV room, watches the reel, then uses the three anchors in any order: box (gamble), shop (choice), table (combine). The flow is reel → shop window → next round (TV app §7.1), and the three anchors are the physical form of that window.
- **PROPOSED (reasoning: the TV room is not safe during a round, so the anchors cannot be relied on mid-round):** during a round the TV stays on the dashboard (§2) and the three anchors are not presented as destinations. The only mid-round exception is the class-ability merchant access (§6.4), which is a phone panel, not a trip to the TV room.

### 1.3 What the player sees on the TV vs on the phone
The split is LOCKED in principle and PROPOSED in layout. Principle (TV app §1.1; build outlines §9 secret-view stripper): the TV is the shared screen and shows public state only; phones are the private screens. Nothing private ever appears on the TV.

| TV (shared, public only) | Phone (private, per-player) |
|---|---|
| Reel rows: vertical face + AR feeds, synced by event timestamp (TV app §2.2, LOCKED layout) | Own face feed is never shown back to the player on their own phone as a reel; the phone shows the player's own private result at round end (TV app §7.1) |
| Shop shelf graphic with empty slots; SOLD state per slot; shop countdown bar (TV app §3.2–§3.3) | AR items floating at shelf slots with name, price, tap-to-buy; fallback plain list view with the same items/prices/SOLD states (TV app §3.2, §3.5) |
| Alien merchant, on the TV only, never an AR overlay (TV app §3.2, DRAFT) | Item detail: name, price, effect, uses left in plain language; primary use + throw rule shown, contextual uses discovered in play (TV app §3.4, DRAFT) |
| Dashboard: map (anchor graph, public only), public trigger log, scream meters, public Director warnings, ALL-STOP (TV app §1.1, §4.2, §5.1) | Private objectives, private prompts, own scream meter only, own inventory/uses/sanity/health (TV app §4.3, §7.2) |
| Score screen: per-round + night-total public stats, no per-player ranking (TV app §7.2, DRAFT) | Own XP breakdown per round; own private stats; traitor stats only if revealed (TV app §7.2–§7.3, §8.3, DRAFT) |
| Night-end summary, unlock reveals, locked history, deletion notice, debrief screen (TV app §8) | Own full night record, saved locally on the phone; own clips only if kept under §4.5 (TV app §8.3, §6.4, DRAFT) |

- **PROPOSED (reasoning: the TV app §3.2 marker placement and §2.2 layout are both DRAFT, and the two DRAFTs must not collide on one screen):** the TV never shows the reel and the shop at the same time, and never shows the dashboard and the shop at the same time. One state at a time (§2.1). This keeps the bottom-right marker corner (§6.2) free of the reel title/score bar and keeps the alien's position from overlapping the shop slots.

---

## 2. TV app states — the state machine the room sees

### 2.1 States (DRAFT in TV app §1.3; carried forward as PROPOSED, no change)
One state machine, host-driven. The TV never changes its own state; the host tells it which mode to show.

| State | When | What the TV shows |
|---|---|---|
| LOBBY | Before round 1 | QR join code, room code, player slots, front-camera opt-in status per player, ALL-STOP button, Mom greeting lines |
| DASHBOARD | During a round | Map (anchor graph, public only), trigger log, scream meters, Director public warnings, ALL-STOP |
| REEL | Between rounds | Playback reel (§4), then score |
| SHOP | Between rounds, after the reel | MyR5 alien merchant shelf (§6), shop timer, currency balances (see OQ-L04-02 on what balance form the TV shows) |
| NIGHT END | Party night over | Night summary, XP, unlocks (§8–§9), locked history, deletion notice |
| ALL-STOP | Any state, on trigger | Full-screen ALL-STOP overlay over whatever was showing; stops outbound broadcasts; cleared only by host (DRAFT — TV app OQ-01) |

- Transition order in a normal night — **PROPOSED, from TV app §1.3**: LOBBY → DASHBOARD → REEL → SHOP → DASHBOARD (next round) → … → NIGHT END. The reel ALWAYS plays before the shop opens in a round break (source loop: round ends → reel plays → shop opens → next round starts). Host-may-skip-reel is DRAFT in the TV app (OQ-02) and is carried forward as OPEN here (OQ-L04-03), not decided.
- **ALL-STOP within 2 seconds — LOCKED for phones** (build outlines §1, §9 hard gates: "ALL-STOP within 2s from every state"; "ANY player or host can hit ALL-STOP and every phone stops within 2 seconds"). The TV app §1.3 proposes extending the same 2-second bound to the TV overlay as DRAFT. Carried forward as **PROPOSED** (reasoning: the phone bound is locked, the TV bound is the same bound applied to the shared screen; the user has not locked the TV bound separately). Whether the TV itself is a valid ALL-STOP source is OPEN (TV app OQ-01; OQ-L04-04).
- **ALL-STOP is a top-level transition from EVERY state and also stops outbound broadcasts — LOCKED as the scaffold rule** (build outlines §1; task lock list). The TV overlay must follow the same rule: it is reached from every TV state, and it stops outbound broadcasts. The alignment note that this exact wording is not yet user-confirmed as a lock is preserved here: the TV app §1.3 records the host-only clear as DRAFT, and this file does not upgrade it.

### 2.2 Visual style on the TV (DRAFT in TV app §1.4; carried forward as PROPOSED)
- Same "Cursed Footage" pipeline as the phones: grain, vignette, haze, genre tint. The TV is part of the same cursed camera, not a clean menu screen.
- Genre tint applies to the TV chrome (reel titles, shop frame, dashboard) the same way it tints phone AR.
- Idle TV (no round running) shows a low static loop in the current genre tint, never a bright clean menu (TV app §1.4: the TV ambient lane is the one ambient lane that is NOT genre-independent).
- Text on TV is large and short — readable from across a dark room. Handler lines on TV follow the same short-sentence rule as phone lines (never more than 4 words at Phase 1–2, never more than 3 words at Phase 3–4 — TV app §1.4, from the persona file). The alien merchant's upsell lines are the exception in tone (jokes) but stay short.
- **PROPOSED (reasoning: the TV is watched in the dark between rounds, and the reel/score/shop states already fill the screen):** no TV state shows a bright clean menu, a settings page, or a debug readout during a party night. Host controls live on the host PC, not on the TV face.

---

## 3. Capture windows — how clips are cut and queued

### 3.1 Verified windows (LOCKED as quoted source values)
The TV app §0 verified these against `visual-style-recording-tv-vending.md` §2 ("Capture windows (Director knows, so no guessing)"). They are quoted verbatim here; the −3s / +5s / −5s / 8s values are NOT ×10 — they come from the locked source file and are kept verbatim (TV app §0). The ×10 rule governs new magnitudes proposed in this spec, not quoted source values.

| Window | Save range | Trigger source |
|---|---|---|
| Event trigger | −3s to +5s around trigger | Director trigger time (host log) |
| Death / flip to haunt side | −5s to +5s around death | Death event time |
| Peak volume | 8-sec window, tagged with volume peak | Front-camera mic / scream meter crossing threshold |
| Scare peak (tag, not a window) | At trigger time | Director flags clip "gore peak" / "jump peak" / "reveal peak" so the reel editor knows what to feature |

No other capture windows exist in the source file (TV app §0). This lane adds no new window.

### 3.2 Capture sources (source-grounded, TV app §6.2)
- Back camera: AR scare as seen through the phone, with grain/filter on.
- Front camera: player's face at peak volume. Opt-in at lobby; opt-out = reaction meter + audio only, face blurred or replaced by avatar in the reel, no video on TV.
- Host log: Director trigger times, so capture windows are known, not guessed.
- **PROPOSED (TV app §6.2, DRAFT):** the back-camera clip and the front-camera clip for the same window are recorded as a PAIR with the same event timestamp, so the reel can place them side-by-side without re-syncing. If one half of a pair is missing (e.g. front camera opted out), the pair is still logged with the missing half marked, and the reel falls back per §4.4.

### 3.3 How clips are cut (PROPOSED, from TV app §6.3 + §2.2)
- Clips are saved locally on phones during the round. No live upload, no bandwidth hit, no spoilers to other players (TV app §6.3, source).
- Cutting is by event timestamp from the host log, not by the phone guessing: the Director trigger time / death time / peak-volume time is the cut centre, and the window in §3.1 is cut around it.
- **PROPOSED (TV app §6.3, DRAFT):** clip filenames carry event type + event timestamp + player slot (e.g. `death-<timestamp>-<slot>` — DRAFT pattern), so the host can assemble the reel without opening any clip.
- **PROPOSED (TV app §6.3, DRAFT):** the host keeps a sync manifest (which clips arrived, from which phone, at what time) in the audit log. A missing clip is logged as missing, not silently dropped.
- Sync order — **PROPOSED (TV app §6.3, DRAFT priority):** deaths first, then scare peaks, then reveal pairs. Reasoning in the source: deaths are the reel's spine.
- Reel start — **PROPOSED (TV app §6.3, DRAFT): 30 seconds after round end** for clip sync. Carried forward as PROPOSED, not locked. Whether the reel waits for all phones or starts on a fixed timer is OPEN (TV app OQ-10; OQ-L04-05).
- Late clips — **PROPOSED (TV app §2.4, DRAFT):** the reel plays with whatever clips have synced by reel time; late clips (phone reconnects mid-reel) are added to locked history, not spliced into the playing reel. If a phone leaves, its clips stay local until it reconnects — no clip is lost, no clip is forced (source).
- A phone with a slow sync does not hold up the reel (TV app §6.3, DRAFT).

### 3.4 How clips are queued inside the reel (PROPOSED, from TV app §2.4)
- The reel is built once per round break and cached on the host for the rest of the night (TV app §2.4, DRAFT — replayable from the night-end screen, §8.4). It is deleted after the party night with everything else (§4.5).
- The reel editor (host-side, automatic) uses the Director's "gore peak" / "jump peak" / "reveal peak" tags to order clips inside each reel section — highest peak first (TV app §2.4, DRAFT ordering).
- Reel length cap — **PROPOSED (TV app §2.2, DRAFT): 100 seconds per reel section** (×10 rule). If a section has more qualifying clips than fit, the Director picks the highest-peak ones and the rest go to locked history (TV app §8.5). Reasoning in the source: prevents a 10-minute reel between rounds.
- Sync rule inside a row — **LOCKED layout, TV app §2.2**: all feeds in a row share the same event timestamp — they start and end on the same clock. If one phone's clip is shorter, it holds its last frame / grain still until the row ends; feeds never drift out of sync.
- Skip control — **PROPOSED (TV app §2.2, DRAFT):** host only. Players cannot skip another player's death reel. Host skip jumps to the next reel section, not past the whole reel. Whether the group can vote-skip, and whether skipping is possible at max tier, is OPEN (TV app OQ-02; OQ-L04-03).

---

## 4. Reels — live front/back-camera footage only

### 4.1 Reference and rule
Reference: Content Warning — record scary stuff, upload after, watch together, faces at peak moments are the content (TV app §2). What changes here: no public upload by default; upload is to the house TV only, after the round, private to the party. Public/social sharing is opt-in per clip, per player, after the round, never automatic.

### 4.2 Reel structure (PROPOSED order, from TV app §2.1)
Four reels, in this order (DRAFT order in the source — the source lists them death / scare / reveal / score; keep that order unless the user changes it):
1. **Death reel** — each death, front face + back AR view side-by-side, 8 sec each.
2. **Scare reel** — top 5 peak-volume moments, faces at scream peak, each face side-by-side with that player's AR view at the same moment. "Top 5" is the source count (TV app §2.1); it is carried forward as PROPOSED, not re-decided here.
3. **Reveal reel** — asymmetric views side-by-side (what A saw vs what others saw), with Director narration: "This is what the house showed you."
4. **Score** — views / currency earned from danger + screaming, Content Warning style, but currency is in-game shop currency, not real money.

### 4.3 Layout — side-by-side verticals (LOCKED 2026-11-09 23:53 PST, TV app §2.2, from the visual file)
- Every clip is vertical (portrait). The reel NEVER shows one big horizontal clip.
- 2–4 vertical feeds sit adjacent on the same TV screen, synced by event timestamp.
- Which feeds sit next to which: death reel — dead player's front-camera face on the left, their back-camera AR view on the right (same 8-sec window, same timestamps); scare reel — screaming player's face next to their AR view; reveal reel — player A's asymmetric view next to what the others saw, same moment; 3–4 players in one moment — 3–4 vertical feeds in a row, left to right in player order (host's player order, not random).
- TV layout: vertical feeds are the same height, centered as a row, with grain-filled black bars on the left/right edges of the TV (not stretched, not cropped to fill). 2 feeds = two tall panels with a gap between them; 3–4 feeds = narrower tall panels, still full height. The reel title / score bar sits above or below the row, never over the feeds.
- Phone debrief view: the same row scrolls horizontally if 3–4 feeds do not fit — the feeds stay vertical, the row scrolls, never rotates.
- **PROPOSED (TV app §2.2, DRAFT):** a small "LIVE" grain bug / timestamp in the corner of each feed showing the in-round clock time, so players can tell the feeds are the same moment.

### 4.4 Opt-out handling (LOCKED, TV app §2.3, from the visual file)
- Front-camera recording is opt-in at lobby. Opt-out player = reaction meter + audio only, face blurred or replaced by avatar in the reel, no video on TV.
- Concretely, in the reel an opt-out player's face feed is replaced by ONE of these (DRAFT choice, host picks at lobby — TV app OQ-04): (a) their player-card avatar/head shape with the scream-meter waveform under it; (b) a blurred face with audio only. The back-camera AR view still plays — only the face is withheld. Which one, and whether the player picks for themselves, is OPEN (OQ-L04-06).
- An opt-out player's audio is included only if they also opted into audio (DRAFT in TV app §2.3: separate audio opt-in at lobby, default ON if front-camera video is opted out — TV app OQ-04). Whether audio opt-in is separate from video opt-in is OPEN (OQ-L04-06).
- No audio, no face, no meter = that player's reel slot shows their avatar + "No reaction recorded" (TV app §2.3, DRAFT wording).
- The game must work with the reaction meter off entirely (source). If all players opt out, the death/scare reels show AR views only, single-feed rows, with the score reel unchanged.
- **PROPOSED (reasoning: consent is per-player, per-night, TV app §9, DRAFT — consent from a past night never carries over):** front-camera opt-in, audio opt-in, and clip-keeping are re-asked every night at lobby. The TV shows opt-in status per player in LOBBY (§2.1) and never assumes last night's answer.

### 4.5 Storage, sync, deletion (source + DRAFT, TV app §6.3–§6.4)
- Clips saved locally on phones during the round; after the round ends, phones sync clips to the host PC over LAN; the host builds the reel; the reel plays on TV.
- Front-camera recording: opt-in at lobby only, local-only on host, deleted after the party night.
- No face/emotion recognition scoring. No secret recording. No public upload by default.
- Deletion rule — **PROPOSED (TV app §6.4, DRAFT):** at night end (§8.4), after the night summary, the host deletes all clips, all reels, and all front-camera video from the host and asks each phone to delete its local clips (phones confirm deletion to the host; a phone that has left the LAN deletes on next launch — DRAFT). Locked history (§9.3) keeps TEXT records (scores, events, unlocks) — never video.
- A player may keep their OWN clips — **PROPOSED (TV app §6.4, DRAFT):** per-player opt-in at night end, "Keep my clips on my phone" (TV app OQ-11). Keeping a clip never copies another player's face feed. Whether keeping is allowed at all, and whether "own clips" includes a paired face feed of another player in a shared moment, is OPEN (OQ-L04-07).
- **PROPOSED (TV app §6.4, DRAFT wording):** the TV shows a plain "Clips deleted" line at night end once host deletion is confirmed, so the room sees the privacy promise kept.

### 4.6 CONFLICT — death-reel length vs capture window (not resolved here)
- The source says the death reel shows "8 sec each" but the death capture window is −5s to +5s = 10s (TV app §2.1, OQ-03). Is the reel 8s (trimmed, e.g. −3s to +5s) or the full 10s? Which 8 seconds?
- This lane does not pick. The reel section in §4.2 records the source's "8 sec each" and the window in §3.1 records the source's 10-second window, and the discrepancy is carried as OQ-L04-08. No clip is cut to a length this file invents.

---

## 5. The alien merchant — presence on the TV

### 5.1 Who the alien is, where it lives (source-grounded)
- The merchant is the MyR5 alien (TV app §3.1; the source notes the user said "Myers 5 alien" — read as MyR5 alien, confirm name/design — source note, carried forward as OPEN in OQ-L04-09).
- The alien is the shopkeeper, in the same visual style as the game (grain, haze), not a clean cartoon. It talks in short handler-style lines, jokes, upsells.
- **PROPOSED (TV app §3.2, DRAFT):** the alien stands/sits beside the shelf on the TV (right side of the screen), reacts visibly on each purchase (see §5.2), and is never an AR overlay itself — it lives on the TV only, so it is visible to the whole room at once.
- This is the prototype for the future physical MyR5 vending machine: same alien, same AR shelf, same phone-tap buy, but the shelf is physical and the machine dispenses a real item after AR purchase (TV app §3.1). No physical item is sold or dispensed in this game — everything is software/digital AR. No physical items are invented in this lane.

### 5.2 What the alien does — reactions per trigger (PROPOSED lines are DRAFT wording from TV app §3.3; the user approves or replaces them)
The alien reacts on the TV; the purchase itself happens on the phone. The TV never shows what a player bought in a way that reveals a private choice beyond the public SOLD state — the bought slot shows "SOLD" and the item disappears from the phone AR for all players (TV app §3.3, DRAFT: the slot stays SOLD for the rest of that shop window — no restock mid-window; re-buy next round per the source re-buy rule).

| Trigger (public event) | Alien on the TV (PROPOSED) | TV trigger-log line the TV owns (PROPOSED wording) |
|---|---|---|
| Any purchase | Reacts visibly; line "Good choice. Maybe." (TV app §3.3, DRAFT line) | Slot shows "SOLD" on the TV shelf (TV app §3.3) |
| Purchase by a death-heavy buyer | Line "You died twice. Buy this." (TV app §3.3, DRAFT line) | Same SOLD state; no extra log line — the joke is the alien's, not a log entry |
| Sold-out slot tapped again | Line "Gone. Next round." (TV app §3.3, DRAFT line) | No log line (a tap on a SOLD slot is not a purchase) |
| Shop close | Line "Spend it all? Good." (TV app §3.3, DRAFT line) | Shop window closes; countdown bar reaches 0 (TV app §3.3) |
| Failed purchase (not enough currency) | Alien does NOT mock the player for being poor (TV app §3.3, DRAFT rule — satire targets the institution/stereotype, never punishes a player; mocking a broke player would punish them). Phone shows "Not enough coins" (DRAFT wording) + the player's current balance; the TV does not change | No log line — a failed purchase is not a public event |
| Unlock reveal at night end | Alien is the unlock herald too (TV app §8.4, DRAFT): line "New toy for you" (DRAFT line; user to approve) | Unlock announced on the TV with the player's name + the unlocked thing (TV app §7.4, DRAFT format: "Maya unlocked Priest" — DRAFT wording) |

- **PROPOSED (reasoning: the alien's lines are DRAFT in the source and the satire rule is the constraint on them):** every alien line in this section stays short, stays a joke about the situation (dying, selling out, spending), and never mocks a player's belief, never ranks players by belief, and never mocks a player for being poor. A death reel of a player whose belief item failed is presented as a scare, not as a judgment on the belief (TV app §9, satire rule).
- The alien's upsell lines are the exception in tone (jokes) but stay short (TV app §1.4).

### 5.3 What the TV owns vs what the phone owns for a purchase
- TV owns: the shelf graphic, the SOLD state, the alien and its reaction, the countdown bar, the trigger-log line for a completed purchase (see §5.2).
- Phone owns: the AR items, the name/price/effect/uses detail, the two-tap confirm, the balance, the "Not enough coins" message.
- Confirm step — **PROPOSED (TV app §3.3, DRAFT):** one tap selects the item (phone shows name, price, effect, uses left in plain language — learning-curve rule: no obscure lore, the effect must be instantly relatable); a second tap confirms the buy. Two taps, no accidental purchases in the dark. The confirm button is large and says "BUY" with the price — no hidden cost.
- Buying is per-player: each player buys with their own currency, from their own phone (TV app §3.3). Two players can buy the same slot's item only if the shop stocks two of it — it does not (TV app §3.3, DRAFT: one unit per slot per shop window; first buyer takes it; TV app OQ-06). Whether a slot stocks one unit per PLAYER instead is OPEN and is the biggest open economy question in the TV app file (OQ-L04-10).

---

## 6. Shop on the TV

### 6.1 The 5 slots — structure LOCKED, prices LOCKED
- Structure — **LOCKED 2026-11-10** (TV app §3.4, §9 of the build outlines): 1. Necklace — fixed slot, never randomizes. 2. Blessing water — fixed slot, never randomizes. 3. Sound item — fixed slot, never randomizes. 4. Weapon spot — ROTATES, rotation cadence EACH ROUND (LOCKED), rotation pool = ANY weapon (LOCKED), the player's own-religion weapon is NOT guaranteed to appear (LOCKED). 5. Healing item — fixed slot, never randomizes.
- The 4-slot CARRIED loadout (necklace + sound + weapon + healing water, each the version for that player's religion) is separate — the shop's 5 slots are what is FOR SALE. The Light slot is dropped from the shop (light comes from found items) (TV app §3.4).
- Prices — **LOCKED** (numbers-economy lock 2026-11-10, L468; numbers-economy §2): necklace 50 / blessing water 30 / sound 40 / weapon 60 / healing 20. Loadout 200. Off-class 3× single LOCKED (numbers-economy O-02; task lock list). Pawn formula LOCKED: 50% rounded down to nearest 10 + spent 10 flat + gold +10 (task lock list; numbers-economy §6).
- **CONFLICT carried, not resolved:** the TV app §3.4 records the same prices as DRAFT "for reference only, flagged for re-check under the tier system" and says prices are DEFERRED until average earnings per round are known (TV app OQ-20). The numbers lock of 2026-11-10 (16:40 PST) locks them. This lane follows the lock and records the TV app's deferred wording as superseded on price, not as a live open question — except for the healing-item provenance note below.
- Healing-item provenance — **OPEN (numbers-economy §2, O-05):** the shop file's main price sentence lists only four prices (50/30/40/60); the 20 enters via the basic-items line ("basic/common items (healing 20 DRAFT) are never multiplied") and the C4 cross-reference ("50/30/40/60/20"). The price is supported, but its provenance is the basic-items line, not the primary list. Also OPEN in the same section: blessing water vs healing item — if they are the same item, the loadout total drops from 200 to 170 or 180. This lane does not merge them. See OQ-L04-11.
- Re-buy: the necklace / liquid can be bought again next round (same slot, same price, every round) (TV app §3.4).
- Max 2 liquids per round — **PROPOSED (TV app §3.4, DRAFT)**. Carried forward as PROPOSED, not locked.
- Multi-use formula applies to shop items the same as found items (TV app §3.4, 2026-11-10): primary use + contextual uses + state changes + universal throw (2s stun, even spent) + universal pawn + hidden slot in worn clothing. The phone's item detail view in the shop shows the primary use and the throw rule; contextual uses are discovered in play, not listed (TV app §3.4, DRAFT — listing every contextual use would spoil the discovery; TV app OQ-07). Whether contextual uses are listed or discovered is OPEN (OQ-L04-12).

### 6.2 Anchoring the shelf (source + DRAFT, TV app §3.2)
- The TV shows a shelf graphic with empty slots, or a plain shelf image, with nothing for sale visible to the naked eye.
- Phone over TV: AR overlays floating items in front of the TV, anchored to shelf positions. Each item floats where its slot is, with name, price, and a tap-to-buy button on the phone.
- QR code or ArUco marker in a corner of the TV screen, plus a screen code (color / pattern) that the phone camera locks to. Phone tracks the TV plane, then places AR items at fixed offsets from the marker, so items stay attached to shelf slots even if the player moves slightly.
- If tracking is lost, items fade, prices stay on the phone list as fallback — the shop must work without perfect AR, or players get stuck.
- Marker placement — **PROPOSED (TV app §3.2, DRAFT): bottom-right corner** of the TV screen (keeps it out of the shelf graphic's center and out of the reel's title bar; TV app OQ-05). Whether the marker corner conflicts with the reel title bar, the score bar, or the alien's position on any TV size, and whether the marker is a QR, an ArUco, or both, is OPEN (OQ-L04-13).
- Shelf slots — **PROPOSED (TV app §3.2, DRAFT): 5, matching the 5 shop slots (§6.1)**, left to right in shop-slot order: necklace, blessing water, sound, weapon (rotating), healing. The TV shelf graphic shows 5 empty slots; the phone AR fills them.
- Item float height — **PROPOSED (TV app §3.2, DRAFT):** items float at their slot, roughly TV-center height, so a standing player holding their phone at chest height sees them without crouching or reaching.
- Fallback — shop without AR (source, TV app §3.5): if TV AR fails (bright room, old TV, glare), the shop works as a plain phone list with the same items and prices; the TV just shows the reel. Never block shopping on AR tracking. **PROPOSED (TV app §3.5, DRAFT):** the phone list is ALWAYS available as a button ("List view") even when AR works. If the TV itself is off/unavailable at shop time, the host PC screen takes over as the TV (TV app §1.2). If no screen at all is available, the phone list is the whole shop and the alien appears as a still image on the phone list header (DRAFT).

### 6.3 Shop window (source + DRAFT, TV app §3.3)
- Shop window — **source: 2–3 minutes between rounds (120–180 seconds — already ×10)** (TV app §3.3). Carried forward as the window; the TV shows a countdown bar (DRAFT placement: thin bar under the shelf). At 0 the shop closes, unspent currency carries to the next round break (same night only), and the next round starts.
- Host can extend once by 60 seconds — **PROPOSED (TV app §3.3, DRAFT, host-only, logged)**. The 60 seconds is the source's DRAFT number, carried forward, not a new number.
- Shop currency persists only within the party night — **LOCKED** (task lock list; TV app §7.5). Currency resets to 0 at the next night (§8.4).
- Economy anchor for the TV's display (LOCKED, numbers-economy §6 / lock L468): co-op anchor 80 coins per round, 260 per haunt (4-player co-op). The TV does not need to display the anchor; it is recorded here so the shop window's affordability is readable against the locked prices (a full loadout is 200 = 2.5 rounds in the numbers file's wording).

### 6.4 Merchant during a round — class ability, NOT default (LOCKED, TV app §3.4)
- Corporate Capitalist BAAL-lance Worshiper (belief): merchant access during a round, full price.
- Hacker / Computer Scientist (profession): can hack the merchant during a round — takes time, leaves them open/vulnerable (cannot hide, move, or defend while hacking; phone glows / makes noise), gets a discount. Hacker discount — **LOCKED 2026-11-10: 1% per second, cap 30% (max 30s for 30%)** (TV app §3.4; numbers-economy §6). Old 25–50% proposal SUPERSEDED.
- All other players: merchant only between rounds.
- TV behaviour during a round — **PROPOSED (TV app §3.4, DRAFT):** the TV does NOT switch to the shop for a mid-round merchant call — the dashboard stays up (the round is running). The calling player's phone shows a small merchant panel; the TV shows only a public line in the trigger log, e.g. "Merchant called" (DRAFT wording), so the group knows someone is shopping without seeing what they buy. The hack glow/noise is in-world (phone glows, noise event), not a TV effect.
- Whether the TV shows anything at all for a mid-round call, and whether it shows which player called vs only that a call happened, is OPEN (TV app OQ-08; OQ-L04-14).
- **PROPOSED (reasoning: the mid-round call is a phone panel, and the TV-room anchors are a between-rounds flow, §1.2):** a mid-round merchant call does not require the player to be at the TV room, and does not light up the shop anchor on the TV. The TV-room shop anchor is the between-rounds shop; the mid-round call is the class ability's phone panel.

---

## 7. Mystery box on the TV

### 7.1 The box in the anchor map (LOCKED layout, PROPOSED values)
- Position: left of the shop, in the L-formation (§1.1). The box STAYS FIXED on the left of the shop (Mystery Box §7, PROPOSED — the L-formation is the TV room's identity; moving it would break the room's 3D presence and the between-rounds flow). A haunt file may place a SECOND box elsewhere as a haunt fixture (Mystery Box §7, PROPOSED, not locked) — the TV-room box stays fixed regardless.
- The box is used in the shop window between rounds, like the shop (Mystery Box §0).
- Fiction — **PROPOSED (Mystery Box §0):** the MyR5 alien runs the box — it is the alien's crate, sitting next to the alien's shop. No Black Ops art, text, or names are copied. "Mystery Box" is the user's own word for it, so the name stands. The in-fiction name/skin is OPEN in the Mystery Box file (OQ-MB-06) and the TV branch (B2-06) owns the final skin — carried as OQ-L04-15.
- No teddy bear — the box never gives a dud and never moves away as a joke; the gamble is WHAT you get, not whether you get anything (Mystery Box §0, USER-LOCKED mechanic description).

### 7.2 Cost, pool, swap (PROPOSED, Mystery Box §§1–3, §5)
- Cost — **40 coins per use, PROPOSED** (Mystery Box §1). Grounding in the source: the shop weapon is 60 coins (LOCKED), a KNOWN item seen before you buy. The box is 40 — a random, unseen item. The 20-coin discount is the price of losing the choice. In rounds of earnings (anchor 80/round co-op, 130 solo, 70 traitor hero — numbers-economy, cited in Mystery Box §1): 0.5 co-op rounds, 0.31 solo rounds, 0.57 traitor-hero rounds. A full co-op haunt (260) buys 6 uses — but each use risks the held weapon (§7.2 swap rule), so the coin cost is not the real cost. Alternatives recorded in the source: 30 (same as blessing water — too cheap) / 50 (same as necklace — too close to the shop's 60). 40 is the proposal. Not locked.
- Pool — **PROPOSED (Mystery Box §2):** the Director picks uniformly at random from one combined pool: (a) ALL weapons in the weapons master EXCEPT Level 3 belief weapons (and except the Block Glock, L3) — L3 weapons are earned by leveling, not gambled; (b) ALL useful / common items EXCEPT light (batteries/candles — found in the world, never sold) and spent items (0 uses — never given). Excluded from the draw: any WEAPON the player already carries (loadout + bag) — the box never gives a duplicate weapon. Items may duplicate. Own-religion weapons CAN come out of the box — that is the best outcome (your own weapon for 40 instead of 60).
- Swap vs fill — **PROPOSED (Mystery Box §3):** if the weapon slot is EMPTY, the box FILLS it; items go to the bag. If the weapon slot is OCCUPIED, the box SWAPS: the new random weapon goes into the weapon slot, and the old weapon is TAKEN by the box — it is gone (the Director removes it). The player can avoid the loss by pawning the old weapon first, if they have merchant access — pawn is the locked formula (50% of shop price rounded down to nearest 10; a 60 weapon pawns for 30).
- Off-class rule — **PROPOSED (Mystery Box §5): flat 40, NO 3× rule.** Reasoning in the source: the randomness and the swap cost are the balancing price — you cannot target a specific off-class weapon. The 3× rule exists to stop players RELYING on the shop for off-class power; the box cannot be relied on. The L3 exclusion is what closes the worst exploit. The alternative (box respects 3× — an off-class result costs an extra 120 coins after the reveal, or is forfeited) is recorded and recommended against in the source. User to lock (Mystery Box OQ-MB-01; OQ-L04-16).
- Re-rolls and limits — **PROPOSED (Mystery Box §4):** no cooldown, no per-round or per-haunt limit beyond coins. No duplicate weapons, so there is nothing to re-roll. Playtest fallback (PROPOSED, not locked): if box spam shows up, add a per-shop-window cap of 3 uses (Mystery Box OQ-MB-05). The cap number 3 is the source's fallback proposal, carried forward, not a new number.

### 7.3 Interaction — what the TV shows and what it does not (PROPOSED, Mystery Box §6)
- AR anchor, like the table and the chests: walk up to the box, tap it, **hold 3s** (pickup class — the box opens and the item is yours when the channel finishes; 3s matches pickup and bag-open in combat §6.5). Interrupt = move away or take a hit (standard channel rules). The 3s is the source's PROPOSED channel time, carried forward.
- The cycle: during the 3s channel the box cycles through weapons on the player's phone (AR — the lid opens, weapons flash by). The result lands with a shader + a message (the same result language as combining: shader + message; KIRIKO voice line later).
- **The TV does not show the cycle — the cycle is on the phone only** (Mystery Box §6). This is the box's version of the TV/phone split in §1.3: the gamble is private until it resolves.
- The Director picks the random item (host is authoritative for game state). The pick is made on the host PC, not the phone (Mystery Box §6).

### 7.4 Alien reaction + trigger-log line for the box (PROPOSED — the TV owns this line)
The Mystery Box §6 says only: "The TV: the alien reacts (short line — e.g. 'Good luck. You'll need it.' — DRAFT wording) and the result is logged in the trigger log." This lane fleshes that into the TV's owned line, without adding a new mechanic:

| Trigger (public event) | Alien on the TV (PROPOSED) | TV trigger-log line the TV owns (PROPOSED wording) |
|---|---|---|
| Box opened (channel starts) | Alien reacts; line "Good luck. You'll need it." (Mystery Box §6, DRAFT wording) | "Mystery Box opened" — no player name, no result yet (the result is not known until the channel finishes) |
| Box result lands | Alien reacts visibly on the TV (same visible-reaction rule as a purchase, §5.2); no line is proposed in the sources for the result itself — the result message is on the player's phone (shader + message, Mystery Box §6) | "Mystery Box — [player] drew [item]" is NOT proposed here: whether the result is public on the TV log or private to the drawing player is OPEN (OQ-L04-17). The TV log records that a box use resolved; the item name stays on the phone until the user locks the publicity |
| Box swap takes the old weapon | No alien mockery of the loss (same satire-rule reasoning as §5.2: the loss is the gamble's price, not a joke at the player's expense) | The swap is a public inventory event only in the sense the trigger log already records public events; whether the taken weapon is named on the TV is part of OQ-L04-17 |

- **PROPOSED (reasoning: the box is the alien's crate, Mystery Box §0, and the shop is the alien's shop, §5.1):** the alien is the single merchant presence for both the shop and the box. One alien, two anchors, one voice. The table has no alien presence (§8.2) — the table is the player's workbench, not the alien's.
- Access rules — **OPEN (Mystery Box OQ-MB-02; same open flag as crafting OQ-C08):** does the box (and the table) follow the shop's access rules (BAAL-lance merchant access during a round; Hacker hack)? Box window proposed as the shop window (between rounds, 2–3 min). Carried as OQ-L04-18. This lane assumes the between-rounds window (§1.2) until the user locks otherwise, and does not put a mid-round box call on the TV.

---

## 8. Crafting table on the TV

### 8.1 The table in the anchor map (LOCKED layout, LOCKED rules cited)
- Position: right of the shop, L-formation (§1.1). Table next to the shop, two purposes: TV 3D room presence and filling empty inventory slots after combining (§1.1).
- Table channels — **LOCKED (task lock list; crafting spec §10)**: table channels 2s / 1s / 10s / 3s. This lane does not re-assign which channel is which; the owning crafting spec does.
- Table rules the TV must respect (all **LOCKED**, crafting spec §10, per the task lock list): myth/crime 150%, 50% fail both destroyed, no un-combining, nailed-bat pull-out 10s, both items consumed, material combos L1, no guessing below L3, fire-hammer burn 10 total/10s, salt split, COM-84 Fire Torch, combined keeps base uses, combined pawn = locked formula on base + 20, Block Glock chain-fed 10s, recipe learning by watching / clue item, table in any phase, no second combination, Director decides unlisted pairs.
- Combos Reading A — **LOCKED**: same-sect 200%, other-sect 170%, myth/crime 150% (task lock list).
- Uses ≠ durability — **LOCKED** (task lock list): buff-table uses = base 1–3 +1/level; weapons-master durability = 10/20/30 swings/throws. Uses 3 +1/level standard. The TV never displays a use count as a durability count.
- Sikh projectile Spicy Pocket Sand D294 — **LOCKED** (task lock list; crafting spec): cayenne + paprika + salt + sand, thrown. Whether the powder triggers the M-01 salt rule is undecided (task lock list) — the TV does not decide it.

### 8.2 What the TV shows for the table (PROPOSED — the table is the one anchor with no alien)
- **PROPOSED (reasoning: the table is the player's workbench, the shop and the box are the alien's — §7.4 — and the TV shows public state only, §1.3):** the TV shows a public trigger-log line when a combination resolves, and nothing else for the table. It does not show the two items being combined, the recipe, or the result's stats — those are the combining player's private inventory until the result is in their loadout, and recipe learning is by watching / clue item (LOCKED, crafting §10), not by the TV broadcasting the recipe.
- Trigger-log line the TV owns — **PROPOSED wording:** "Crafting — [player] combined at the table" on resolve; no line on a failed combination beyond the public fact that a combination was attempted, if the user wants even that logged (see OQ-L04-19). A failed combination destroys both items (LOCKED, 50% fail both destroyed) — the TV does not celebrate or mock the failure (satire rule, §5.2 reasoning).
- **PROPOSED (reasoning: the table is in any phase, LOCKED, crafting §10, and the TV room is not safe during a round):** the table anchor is present in the anchor map in every phase, but the TV does not direct players to the table during a round. Between rounds it is part of the shop-window flow (§1.2).
- Access rules for the table — **OPEN** (same flag as the box, §7.4; crafting OQ-C08; OQ-L04-18): does table access follow shop access rules (BAAL-lance / Hacker)?

---

## 9. Post-game flow

### 9.1 Round-end sequence (PROPOSED order, TV app §7.1, built from the source loop)
1. Round ends (Win / Lose / all downed — per the haunt's Win/Lose slots).
2. Phones stop AR and show "Round over" (DRAFT wording) + their own private result (survived / downed / flipped — private, not on TV yet).
3. Clips sync to host over LAN (§3.3).
4. Reel plays on TV (§4).
5. Score shows on TV (§9.2).
6. Shop opens on TV (§6), 120–180 seconds.
7. Shop closes; next round starts with new items in inventory; the haunt math re-runs for the new round (V2: G = sum of all players' x+y+z; Genre = G mod 11; Archetype = (G div 11) mod 12; Game = (G div 132) mod 11 — LOCKED, TV app §7.1).
8. Repeat until the party night ends (host ends the night, or the group stops — DRAFT in TV app §7.1: the night has no fixed round count; TV app OQ-12). Whether a night has a suggested length is OPEN (OQ-L04-20).

### 9.2 Stats shown — score screen (PROPOSED, TV app §7.2 — the source names "score" but does not list the stat sheet)
Shown on TV after the reel, before the shop (DRAFT placement in the source — the score is the bridge between watching and shopping). All numbers are per-round; night totals accumulate below them (DRAFT layout in the source: per-round row, then a night-total row).
- Per player (public — the TV shows everyone's): rounds survived (count); deaths / flips to haunt side (count); peak scream (meter tier reached — DRAFT in the source: shown as "Loudest scream" tier, not a number); evidence / proof pieces collected (count, for A6 haunts — DRAFT); objectives completed (count); coins earned this round (count) and night total (count).
- Group (public): haunt result — Win / Lose (per the haunt's Win slot); genre + game played (e.g. "Demon — Tag" — DRAFT format in the source; names stay verbatim from the genre/game lists); total coins earned by the group this round (count).
- Private (phone only, never on TV): the player's own uses left per item, sanity/health at round end, private objectives, traitor-specific stats (DRAFT in the source: a traitor's stats are revealed only if the traitor was revealed in the round — otherwise they stay private; TV app OQ-13).
- No per-player ranking ("1st / 2nd / 3rd") on the TV score screen — **PROPOSED rule (TV app §7.2, DRAFT):** the game is cooperative survival with a traitor twist, not a leaderboard (a leaderboard would punish the players who died most, which the satire rule forbids in spirit — dying is content, not failure). The reel already celebrates deaths; the score screen counts them, it does not rank them.

### 9.3 XP awards — at Debrief (LOCKED timing; PROPOSED values)
- **XP timing — USER-LOCKED 2026-11-10: Debrief** (numbers-economy §10, "XP timing (RESOLVED — recommend Debrief)": TV app L242 awards XP at round end; roguelite L77 awards all XP at Debrief. USER-LOCKED: Debrief. XP is a meta currency, not a round currency — it is counted once, at the end, where the anti-farm rules can actually apply. Round-end awarding would pay XP for a haunt that later ends in ALL-STOP.)
- **CONFLICT carried, not resolved:** the TV app §7.3 awards XP at round end and shows it on the phone (private) and as a night total on the TV. That conflicts with the Debrief lock above. This lane follows the lock: XP is counted once, at Debrief (§9.4). The TV app's round-end XP display is recorded as superseded on timing, and the per-round XP breakdown the TV app withholds from the TV but shows on the phone is re-read here as a Debrief-time phone breakdown (§9.4). See OQ-L04-21 for the one display question this leaves open.
- XP scale — **LOCKED in outline (numbers-economy lock L468: "XP scale C6/roguelite")**, gates **Level 5 / 10 LOCKED** (numbers-economy lock L468; task lock list). Unlock tiers — **USER-LOCKED 2026-11-10** (numbers-economy §6): Tier 0 0 EC / Level 1; Tier 1 500 EC / Level 1 / ~1 night; Tier 2 1,500 EC / Level 5 / ~3–4 nights; Tier 3 3,000 EC / Level 10 / ~8–10 nights. The "~1 night / ~3–4 nights / ~8–10 nights" are the source's pacing notes, carried forward, not new numbers.
- XP values per action — **PROPOSED (TV app §7.3, DRAFT, in multiples of 10 under the ×10 rule):** survival +10 XP per round survived; death / flip +10 XP (dying is content; the flip teaches the haunt side, so it earns the same as surviving); peak scream (scream tier crossed, haunt only — not Pre-Haunt) +10 XP; evidence / proof piece collected +10 XP each; objective completed +10 XP each; haunt Win (group) +20 XP to every player in the round (group bonus, same for all, including dead/flipped players); first-time genre played (per player, per genre) +30 XP (encourages reaching all 11 genres). All of these are DRAFT in the source — none is locked by this lane. XP thresholds for level-ups are OPEN (TV app OQ-14; the class system says thresholds are OPEN — the unlock system owns them). This spec sets no thresholds.
- XP is the roguelite meta currency: it persists across nights; it is NOT shop currency (TV app §7.3). Do not confuse currency with XP.
- Anti-farm — **LOCKED in the numbers file as cited (numbers-economy §6):** repeat the same haunt at 100% / 50% / 25% for 1st/2nd/3rd+ completion; no XP for ALL-STOP runs. Performance cap 200/haunt and traitor cap T-04 50/haunt are in the numbers lock (L468) and are cited here, not re-decided.
- **PROPOSED (reasoning: XP is counted at Debrief, so the TV has nothing to award between rounds):** between rounds the TV shows only the score in §9.2 (coins, survival, deaths, objectives) and no XP figure. XP appears on the TV only at night end (§9.4).

### 9.4 Night end — the full post-game loop (PROPOSED, TV app §8)
- When a night ends — **PROPOSED (TV app §8.1, DRAFT):** the host ends the night (host-only button on the TV dashboard / night-end screen). There is no fixed round count. The TV asks the host to confirm ("End the night?" — DRAFT wording) and shows how many rounds were played. A night ends automatically if all phones disconnect and do not reconnect within 60 seconds (×10, DRAFT in the source) — the host saves the night state (text only) and shows the night-end screen when the host confirms. The 60 seconds is the source's DRAFT number, carried forward.
- Night summary — **PROPOSED layout (TV app §8.2, DRAFT), one screen, in this order:**
  1. "Night over" + rounds played + genres played (list, verbatim genre names).
  2. Group totals: haunts won / lost, total coins earned (and spent — DRAFT in the source: both shown, so the group sees the economy), total deaths, total peak screams.
  3. Per-player night totals (public): rounds survived, deaths/flips, XP earned this night, level-ups earned (DRAFT in the source: shown as the new level name, e.g. "Priest").
  4. The night's best reel moment (DRAFT in the source: one clip row replayed — the highest-peak clip of the night, opt-in faces only; TV app OQ-16). Whether a replay is wanted at all is OPEN (OQ-L04-22).
  5. Unlock reveals (§9.5).
  6. Debrief (§9.6) at max tier (mandatory) / available at every tier.
  7. Deletion notice (§4.5).
- What the group sees vs what each player sees — **PROPOSED (TV app §8.3, DRAFT):** group (TV): everything in the night summary — all public, all shared. Each player (phone): their own full night record — private objectives, traitor stats (revealed now, even if hidden during rounds — DRAFT in the source; the night is over, so the secret no longer needs protecting), their own XP breakdown per round (DRAFT in the source: the phone shows the per-round XP the TV withholds), their own clips (opt-in keep, §4.5). The phone night record is saved on the phone (local only) as the player's personal history; the host keeps the text locked history (§9.5). Neither is uploaded anywhere.
- Traitor stats — **PROPOSED (TV app §7.2/§8.3, DRAFT) + OPEN:** traitor stats stay private during rounds and are revealed at night end; locked history records "Traitor unrevealed" if never revealed (TV app §8.5, DRAFT). Confirm both: is night-end the right reveal moment, and should locked history ever name an unrevealed traitor? (TV app OQ-13; OQ-L04-23.)
- Next night — **PROPOSED (TV app §8.7, DRAFT):** starting a new night — lobby resets (new room code — DRAFT in the source: a new 4–6 char code each night, never reused from the last night), currency resets to 0, stats reset, bag resets (§9.5), XP/levels/memories/locked history carry over. The lobby shows "Last night" (locked history summary, §9.5) so returning players see continuity without any video replay. A player who missed the last night sees only the public locked history, not anyone's private night record.

### 9.5 What persists, what resets (source-grounded, TV app §7.5)
| Thing | Persists across rounds in one night? | Persists across party nights? |
|---|---|---|
| Shop currency (coins/salvage) | YES — across back-to-back rounds in one night | NO — never (LOCKED) |
| Bag contents / inventory | YES — bag contents carry within a party night | NO — reset each party night (DRAFT reading in the source of outlines §7 "bag contents carry within a party night; stats reset each party night" — TV app OQ-15) |
| Health / Sanity / stats | Reset each round (DRAFT reading in the source; per-round reset is the DRAFT reading — TV app OQ-15) | NO |
| XP | YES (accumulates through the night) | YES — roguelite meta |
| Levels (belief/profession) | YES | YES |
| Memories / draft cards / profile | YES | YES |
| Locked history (text records) | YES | YES (DRAFT — text only, never video) |
| Clips / reels / front-camera video | YES (until night end) | NO — deleted after the party night (LOCKED) |

Health/Sanity 100 — **LOCKED** (task lock list; numbers lock L468). Whether the bag fully empties between nights or players keep one keepsake item, and whether Health/Sanity reset each round or only each night, is OPEN (TV app OQ-15; OQ-L04-24).

### 9.6 Unlocks (PROPOSED structure, TV app §7.4 — no unlock list is locked)
- What unlocks exist (DRAFT list in the source, from the sources' mentions — Rainbow Six Siege-style unlock: operators / religions cost XP or earned currency; NO real-money packs, packs CANCELLED 2026-11-09): new beliefs (the 6 new beliefs 21–26, and any future beliefs) — unlock by XP (DRAFT); new professions — unlock by XP (DRAFT); level-ups within a belief (e.g. Catholic Altar Boy → Priest → Bishop — level ORDER locked, thresholds OPEN); memories / draft cards (roguelite meta — DRAFT in the source: memories are text records of past haunts, e.g. "Survived Demon Tag"); profile cosmetics: bag handles / interiors (cosmetic only — LOCKED as cosmetic, outlines §7), player-card frames (DRAFT).
- Unlock moment — **PROPOSED (TV app §7.4, DRAFT):** unlocks are revealed at NIGHT END (§9.4), not between rounds — mid-night unlocks would interrupt the reel → shop → next-round flow. Between rounds the TV shows only XP earned (night total); the unlock reveal waits for the night to end. (Read with §9.3: under the Debrief lock, the between-rounds TV shows no XP figure at all; the unlock reveal at night end is where XP and unlocks appear together. The TV app's "XP earned (night total)" between rounds is part of the superseded round-end XP display — see §9.3 conflict.)
- Unlock reveal — **PROPOSED (TV app §7.4/§8.4, DRAFT):** an unlock is announced on the TV with the player's name + the unlocked thing + a short line (DRAFT format: "Maya unlocked Priest"). No unlock is ever sold for real money. No loot-box / pack mechanic of any kind. Unlocks earned this night are revealed one at a time on the TV, in player order, with the alien merchant delivering the line (DRAFT: the alien is the unlock herald too — "New toy for you" — DRAFT line; user to approve). If the group prefers, the host may skip the reveal and show a plain list (DRAFT option — host-only).
- An unlock reveal never shows a locked (unearned) unlock as a teaser — **PROPOSED rule (TV app §8.4, DRAFT):** no "you almost unlocked X" (it would pressure the player to grind, and the game does not sell progression).
- If a player unlocks a belief mid-night-end, it is available from the next party night, not retroactively in the night just ended (TV app §7.4, DRAFT).
- Locked history — **PROPOSED (TV app §8.5, DRAFT):** the night's TEXT record — rounds played, genres/games, Win/Lose, deaths, unlocks earned, XP earned, Director trigger log (public events only). It persists across nights (DRAFT). Stored on the host PC (local only — DRAFT) and shown on the TV at night end as a scrollable list (DRAFT) and at the start of the next night's lobby as "Last night" (DRAFT). It NEVER contains video, faces, audio, or private prompts. It never contains a player's private objective text or unrevealed traitor identity from a night where the traitor was never revealed (DRAFT: if the traitor was never revealed, locked history records "Traitor unrevealed" — not who it was; TV app OQ-13). Locked history is capped at 10 nights (×10, DRAFT in the source) — older nights are summarized to one line each ("Night 11 — 3 rounds, Demon Tag, Win") and the detail is dropped. The 10-night cap is the source's DRAFT number, carried forward.

### 9.7 Debrief (source: mandatory at max tier, available at every tier — TV app §8.6)
- At No Holds Barred (max tier): mandatory debrief. At every other tier: available — the host offers it, the group may take it or skip it (DRAFT in the source: the TV shows a "Debrief" button; skipping is allowed below max tier).
- Debrief content (DRAFT in the source, from the persona file):
  - The host shows it was a fictional handler: players were never in real danger, and the Mom-to-Waller arc was a designed betrayal, not a real person abandoning them.
  - The TV replays the side-by-side Mom/Phase 1 vs Handler/Phase 4 messages (§10.2).
  - The host names the in-game-only rules that were in play: the bomb threat was in-game only, cure/death was a phone tap or simultaneous touch, no real device, no real harm, ALL-STOP always worked.
  - Kid/family tier: the debrief is Mom-only (DRAFT in the source — no Waller reveal, because there was no Waller arc at that tier; the debrief instead confirms "Mom was pretend, and she was always on your side" — DRAFT wording).
- The debrief screen has no timer and no skip pressure at max tier — the host advances it when the room is ready (TV app §8.6, DRAFT). Below max tier, the host may skip it with one tap.
- **XP award at Debrief:** under the lock in §9.3, the Debrief is where XP is counted once. The TV's night-end screen therefore shows XP earned this night (§9.4, item 3) as part of the Debrief flow, not as a separate round-end award. No XP figure is shown between rounds (§9.3).

---

## 10. Safety, consent, and tiers (applies to the whole TV + post-game loop)

### 10.1 Safety (TV app §9)
- Only real-physical boundary: no real harm, no real unsafe eating, no leaving the house, no-go zones, ALL-STOP. The TV never instructs a player to do any of these, and the reel never celebrates a clip of a player doing one (DRAFT in the source: if such a clip exists — e.g. a player stepped toward a no-go zone — it is cut from the reel and logged for the host, not played; TV app OQ-17). Whether to cut it or play it as a teaching moment in the debrief, and who decides — host or automatic — is OPEN (OQ-L04-25).
- **PROPOSED (reasoning: the TV room is not safe, §1.1, and the reel is the between-rounds moment when the room is together):** the reel never instructs the room to gather at the TV during a round, and the dashboard never presents the TV room as a safe room.

### 10.2 Mom → Waller on the TV (DRAFT, TV app §5.2)
- The Mom → Waller arc plays out on PHONES (private handler messages). The TV does NOT run the arc: the TV never pretends to be Mom, and the TV never delivers the Waller reveal.
- The reveal mechanic (persona file §Phase 4) shows Phase 1 Mom messages side-by-side with Phase 4 Handler messages on ALL PHONES, same voice / same sender ID. **PROPOSED (TV app §5.2, DRAFT):** the TV shows the same side-by-side pair during the night-end debrief (§9.7) — the whole room sees the proof together, after the phones have shown it. The TV reveal is a replay of the phone reveal, not the reveal itself.
- Tier mapping (source, TV app §5.2): Kid/Family — Mom only, never shifts to Waller, no bomb threat, no expendable language. Teen — Mom cracks slightly, no bomb threat. Standard — Mom cracks, Handler slips once, reveal is quick. Intense — full arc, bomb threat in-game, reveal at end. No Holds Barred — full arc, longest Mom phase, sharpest Waller turn, mandatory debrief.
- Debrief is mandatory at max tier, available at every tier (source). The TV debrief screen (§9.7) is where the host runs it.

### 10.3 Tiers on the TV / reel / post-game (TV app §9)
- Horror intensity: build scary first (traumatic, gory, manipulative, no holds barred at max), then package down into tiers (kid/family easiest). The TV/reel/post-game respects the tier chosen at lobby:
  - Kid/family: Mom only (no Waller), no bomb threat, no expendable language, light grain, gentle haptics, benign anomalies, no punishment for screaming, scream meter display-only, reel shows no gore-peak clips (DRAFT in the source: gore-peak clips are withheld at kid tier and replaced with the next-highest non-gore clip; TV app OQ-18). Whether the replacement rule stands or the scare reel is skipped entirely at kid tier is OPEN (OQ-L04-26).
  - Teen: Mom cracks slightly, no bomb threat.
  - Standard: Mom cracks, Handler slips once, reveal is quick.
  - Intense: full arc, bomb threat in-game, reveal at end.
  - No Holds Barred: full arc, longest Mom phase, sharpest Waller turn, mandatory debrief.
- Satire rule: satirize the institution/stereotype, never punish a player for their real belief. The reel, the score, the alien's jokes, and the unlock lines never mock a player's belief, and never rank players by belief. A death reel of a player whose belief item failed is presented as a scare, not as a judgment on the belief.
- Per-player opt-out drops that player to Mom-only views without stopping the group (persona file safety note, via TV app §9). **PROPOSED TV reading (TV app §9, DRAFT):** an opted-out player's TV meters still show (public), but their face never appears and their private prompts are never summarized on the TV.
- No animated/CG hands ever — **LOCKED** (task lock list: the fist is the player's real hand). The TV never draws a hand; the alien is the only on-TV character, and it is not a hand.
- No move-speed change ever — **LOCKED** (task lock list, C-13). Nothing on the TV implies a speed change.
- No physical items — **LOCKED** (task lock list: everything AR/digital). The TV shelf, the box, and the table are AR/digital; the future physical MyR5 vending machine is a prototype note (§5.1), not a purchase in this game.

### 10.4 Scream-meter display (DRAFT layout, TV app §4)
- What it is (source, TV app §4.1): the scream meter measures mic loudness against a per-player lobby-calibrated baseline. No audio is stored for the meter — only loudness level. Crossing the loud/scream tier during a hunt sends a noise event to the Director, redirecting the monster toward that player's anchor. In Pre-Haunt, screaming is SAFE — it does not attract the monster, it does not ping; Mom laughs at screams. In the Haunt it attracts the monster (flip S-09, discovered in play, logged for debrief). No face/emotion recognition scoring. The game must work with the reaction meter off. Do not punish kid-tier players for screaming.
- On the TV — **PROPOSED (TV app §4.2, DRAFT — the source does not spec the TV meter layout):** during a round (dashboard), one small meter per player, in host player order, along the bottom edge of the TV (under the map, never over it). Each meter is a horizontal bar: green (quiet) → yellow (loud) → red (scream tier). The player's name sits under their meter. No waveform, no decibel number — a bar reads at a glance in the dark. Peak marker (DRAFT): when a player crosses the scream tier, their meter flashes red for 10 seconds (×10, DRAFT in the source) and a small "!" appears (DRAFT) — the room sees who screamed, which is the point (shared tension), but the TV never shows WHY they screamed (no private view, no AR feed on the dashboard). The 10 seconds is the source's DRAFT number, carried forward.
- Between rounds (reel): the scream meter appears under each face feed in the scare reel as a thin bar synced to the clip, peaking at the scream moment (TV app §4.2, DRAFT). This is the only place the meter and a face appear together, and only for opt-in players (§4.4).
- Kid/family tier: meters still show (DRAFT in the source), but crossing the scream tier does NOT redirect anything, does NOT flash red, and the reel score does not reward screaming (DRAFT in the source — "do not punish kid-tier players for screaming" extends to "do not reward it either," so the meter is display-only at kid tier; TV app OQ-09). Whether the meter appears on the TV at all at kid tier, or is hidden so kids are not watched for loudness, is OPEN (OQ-L04-27).
- Calibration display — **PROPOSED (TV app §4.2, DRAFT):** at lobby, after each player's baseline is set, the TV shows a plain "Meter ready" check per player (DRAFT wording) — never the baseline number, never a loudness score. If a player's meter is off, the TV shows "Meter off" for that player (DRAFT wording) and the game proceeds normally.
- On the phone — **PROPOSED (TV app §4.3, DRAFT):** the player's own meter is a small bar at the edge of their play view (top edge, out of the AR center). It shows their own loudness only, never another player's. The phone meter does NOT warn the player before they cross the scream tier during a hunt — the risk is the game (they learn the flip in play, S-09). In Pre-Haunt the meter is labelled "Safe" (DRAFT) so players learn screaming is free there.

### 10.5 Director warnings on the TV (DRAFT, TV app §5.1)
- The TV shows PUBLIC state only: the map (anchor graph, public), the trigger log (public events), reaction meters (§10.4), and Director PUBLIC warnings.
- A Director public warning is a short line the whole room is meant to see, e.g. "Something moved" (DRAFT example in the source). Private prompts — each phone's own objective text, timer, and AR overlay — NEVER appear on the TV. If a warning would reveal a private view, it is not a TV warning; it goes to the phone only.
- The trigger log (DRAFT format in the source): one line per public event, newest at the bottom, in-round clock time + short text, e.g. "02:10 — Door opened" (DRAFT example). Private events (a player's private scare, a traitor prompt) are NOT in the TV log; they are in the host's private audit log only.
- ALL-STOP is always visible on the TV dashboard: a large ALL-STOP button/zone on screen (DRAFT placement in the source — top-right corner, always on top). Tapping it on the TV (if the TV is touch) or pressing it on the host keyboard triggers ALL-STOP. Whether the TV is a valid ALL-STOP source is OPEN (OQ-L04-04).

---

## 11. Data the TV app needs from the host (PROPOSED contracts, TV app §10)
These are proposed event/message names for the coder, not locked API. Host is authoritative; the TV renders what the host sends.
- `tv.state` — current app state (LOBBY / DASHBOARD / REEL / SHOP / NIGHT_END / ALL_STOP) + genre tint + tier.
- `tv.reel` — reel sections with clip pairs (event type, timestamp, player slot, face-feed availability, peak tag).
- `tv.score` — per-round + night-total stats (§9.2).
- `tv.shop` — 5 slots (item, price, SOLD state, rotation result for the weapon spot), shop countdown, per-player balances (DRAFT in the source: the TV shows balances only as "can afford / cannot afford" per player? — TV app OQ-19; the phone always shows the exact number). Whether exact balances are public on the TV or money is private is OPEN (OQ-L04-02).
- `tv.meters` — per-player scream-meter level (loudness tier only, no audio).
- `tv.log` — public trigger-log lines (including the TV-owned lines in §5.2, §7.4, §8.2 — shop SOLD, box opened/resolved, table combination resolved).
- `tv.warnings` — public Director warnings.
- `tv.night` — night summary, unlocks, locked history, debrief state.
- `host.allStop` — ALL-STOP trigger + clear (TV is a valid source, TV app §5.1 — DRAFT, see OQ-L04-04).
- **PROPOSED (TV app §10, DRAFT):** every TV message passes through the same secret-view stripper as phone snapshots — the TV's "player" is the public view, and it receives no private field for any player. If a message would carry a private field, the stripper removes it and logs the removal (DRAFT).
- **PROPOSED addition in this lane (no new message name invented — it rides on `tv.log`):** the three TV-room anchors' public events (shop purchase SOLD, box opened/resolved, table combination resolved) are `tv.log` lines, not separate messages. The TV owns the wording of those three lines (§5.2, §7.4, §8.2); the host owns the event and the timestamp.

---

## OPEN QUESTIONS

Carried forward from the TV app file (OQ-01–OQ-20) and the Mystery Box file (OQ-MB-01–OQ-MB-07) where they touch this lane, plus new L04 questions. Nothing in this section is decided by this file.

- **OQ-L04-01 — Anchor spacing (NEW):** The locked layout fixes order (box left, shop corner, table right, L-formation) but no distance, height, or angle. What are the anchor positions relative to the TV — how far left/right of the screen, and how far out into the room? Or is spacing left to the host's per-house anchor scan with no fixed measurement?
- **OQ-L04-02 — Balances on TV (TV app OQ-19):** The TV shows "can afford / cannot afford" per player, phones show exact numbers (DRAFT, TV app §10). Should exact balances be public on the TV, or is money private? (Note: the shop is per-player currency — making balances public changes the social dynamic.)
- **OQ-L04-03 — Reel skip (TV app OQ-02):** Host-only skip is DRAFT (TV app §2.2). Should the group be able to vote-skip a reel section, or is skip host-only? Should skipping be possible at all at max tier (where the reel is part of the debrief arc)?
- **OQ-L04-04 — ALL-STOP clear authority + TV as source (TV app OQ-01):** The TV overlay is cleared only by the host (DRAFT, TV app §1.3). Should any player be able to clear ALL-STOP from their phone, or is clear host-only? And is the TV itself a valid ALL-STOP source, or only the host keyboard / phones? (The 2s bound for the TV overlay is PROPOSED in §2.1, not locked.)
- **OQ-L04-05 — Reel start delay (TV app OQ-10):** 30 seconds after round end for clip sync (DRAFT, TV app §6.3). Too long / too short? Should the reel wait for all phones or start on a fixed timer?
- **OQ-L04-06 — Opt-out face replacement + audio (TV app OQ-04):** Host picks at lobby between avatar-head vs blurred face (DRAFT, TV app §2.3). Which one, or should the player pick for themselves? And is audio opt-in separate from video opt-in, or does opting out of video also opt out of audio?
- **OQ-L04-07 — Keeping your own clips (TV app OQ-11):** Per-player opt-in at night end to keep their own clips on their phone (DRAFT, TV app §6.4). Allowed at all? And does "own clips" include the paired face feed of another player in a shared moment (e.g. a 3-feed row) — or only single-player clips?
- **OQ-L04-08 — Death-reel length vs capture window (TV app OQ-03):** The source says the death reel shows "8 sec each" but the death capture window is −5s to +5s = 10s. Is the reel 8s (trimmed, e.g. −3s to +5s) or the full 10s? Which 8 seconds?
- **OQ-L04-09 — Alien name/design (TV app §3.1 source note):** The user said "Myers 5 alien" — read as MyR5 alien. Confirm name/design. (Also Mystery Box OQ-MB-06: in-fiction name/skin — "Mystery Box" is the user's word; the alien runs it, PROPOSED; TV branch B2-06 owns the final skin.)
- **OQ-L04-10 — One unit per shop slot (TV app OQ-06):** First buyer takes the slot's item; no restock mid-window (DRAFT, TV app §3.3). Should a slot stock one unit per PLAYER instead (everyone can buy the necklace), or is scarcity the point? This changes the shop economy — it is the biggest open economy question in the TV app file.
- **OQ-L04-11 — Blessing water vs healing item + healing-20 provenance (numbers-economy O-05):** The shop has both a blessing-water slot (30) and a healing-item slot (20). If they are the same item, the loadout total drops from 200 to 170 (if the 20 survives) or 180 (if the 30 survives). The healing 20's provenance is the basic-items line, not the primary price list. User call: one item or two? If one item, the healing slot needs a new occupant or the shop drops to 4 slots.
- **OQ-L04-12 — Contextual uses in the shop (TV app OQ-07):** The phone item detail shows the primary use + throw rule, not contextual uses (DRAFT, TV app §3.4). Should contextual uses be listed in the shop (informed buying) or discovered in play (surprise)?
- **OQ-L04-13 — Marker placement (TV app OQ-05):** Bottom-right corner is DRAFT (TV app §3.2). Does the marker corner conflict with the reel title bar, the score bar, or the alien's position on any TV size? Should the marker be a QR, an ArUco, or both?
- **OQ-L04-14 — Mid-round merchant call on TV (TV app OQ-08):** The TV stays on the dashboard and only logs "Merchant called" (DRAFT, TV app §3.4). Should the TV show nothing at all (fully silent), or should it show which player called (public knowledge) vs only that a call happened?
- **OQ-L04-15 — Mystery-box skin (Mystery Box OQ-MB-06):** "Mystery Box" is the user's word; the alien runs it (PROPOSED). Final in-fiction name/skin owned by this lane (B2-06) — user to lock.
- **OQ-L04-16 — Mystery-box off-class rule (Mystery Box OQ-MB-01):** Does the box respect the shop's 3× off-class multiplier? PROPOSED in this file (§7.2, from Mystery Box §5): flat 40, no 3×. User to lock.
- **OQ-L04-17 — Mystery-box result publicity (NEW):** The box cycle is on the phone only (Mystery Box §6) and the result lands as a shader + message on the phone. Is the drawn item named on the TV trigger log, or does the TV log only that a box use resolved? Same question for the swap: is the taken weapon named on the TV?
- **OQ-L04-18 — Box + table access rules (Mystery Box OQ-MB-02; crafting OQ-C08):** Do the box and the table follow the shop's access rules (BAAL-lance merchant access during a round; Hacker hack)? Box window proposed as the shop window (between rounds, 2–3 min). User to lock.
- **OQ-L04-19 — Table trigger-log wording (NEW):** This lane proposes the TV logs only "Crafting — [player] combined at the table" on resolve, with no items, recipe, or result stats (§8.2). Should a failed combination (LOCKED: 50% fail, both destroyed) get a TV log line at all, and if so, what does it say without mocking the player or revealing the recipe?
- **OQ-L04-20 — Night length (TV app OQ-12):** No fixed round count (DRAFT, TV app §7.1/§8.1). Should a night have a suggested length (e.g. 30 minutes / 3 rounds — DRAFT numbers in the TV app file, not proposed as locks here), or is it purely host-ended?
- **OQ-L04-21 — XP display after the Debrief lock (NEW, conflict §9.3):** The TV app §7.3 shows XP at round end (phone private breakdown, TV night total). The numbers lock puts XP at Debrief. This lane follows the lock. Open: at Debrief, does the TV show a per-round XP breakdown per player, or only the night total — and does the phone still show its own per-round breakdown?
- **OQ-L04-22 — Night's best moment replay (TV app OQ-16):** One clip row replayed at night end (DRAFT, TV app §8.2). Is a replay wanted at all, or should night end be text-only after the last reel already played?
- **OQ-L04-23 — Traitor stats (TV app OQ-13):** Traitor stats stay private during rounds and are revealed at night end (DRAFT, TV app §7.2/§8.3), and locked history records "Traitor unrevealed" if never revealed (DRAFT, TV app §8.5). Confirm both: is night-end the right reveal moment, and should locked history ever name an unrevealed traitor?
- **OQ-L04-24 — Bag + stats reset across nights (TV app OQ-15):** Bag resets each party night and stats reset each round (DRAFT reading, TV app §7.5). Confirm: does the bag fully empty between nights, or do players keep one keepsake item? And do Health/Sanity reset each round or only each night?
- **OQ-L04-25 — Unsafe-clip cut rule (TV app OQ-17):** A clip showing a player approaching a no-go zone is cut from the reel and logged (DRAFT, TV app §9). Confirm: cut it, or play it as a teaching moment in the debrief? Who decides — host, or automatic?
- **OQ-L04-26 — Kid-tier gore-peak clips (TV app OQ-18):** Withheld and replaced with the next-highest non-gore clip (DRAFT, TV app §9). Confirm the replacement rule — or should the scare reel be skipped entirely at kid tier?
- **OQ-L04-27 — Kid-tier scream meter (TV app OQ-09):** Display-only, no redirect, no reward (DRAFT, TV app §4.2). Confirm: at kid tier, does the scream meter appear on the TV at all, or is it hidden so kids are not watched for loudness?
- **OQ-L04-28 — Mystery-box bag-capacity interaction (Mystery Box OQ-MB-04):** Box results go to the bag for items, and the weapon-slot rule covers weapons. The inventory capacity rule is an open lock elsewhere (start 2 equipment slots proposed, cap 5). Owned by the inventory lock; this lane does not decide it.
- **OQ-L04-29 — Mystery-box per-window cap (Mystery Box OQ-MB-05):** Per-shop-window cap of 3 uses is the PROPOSED playtest fallback if box spam shows up, not locked. User to lock or leave as fallback.
- **OQ-L04-30 — Mystery-box second box (Mystery Box OQ-MB-07):** A haunt file may place a SECOND box elsewhere as a haunt fixture (PROPOSED, Mystery Box §7). TV-room box stays fixed regardless. User to lock.
- **OQ-L04-31 — XP thresholds (TV app OQ-14):** Level-up XP thresholds are OPEN (class system). This spec proposes XP awards (§9.3) but deliberately sets no thresholds — the user (or the unlock-system owner) must supply them before levels can be implemented.
- **OQ-L04-32 — Shop prices re-check (TV app OQ-20, superseded in part):** Prices are LOCKED by the numbers lock (see §6.1 conflict note). The TV app's deferred re-check ("until average earnings per round are known") is recorded as superseded on price. Open only in the narrow sense: when, if ever, should the locked prices be re-checked — after the first live Pixel test with real earnings, or from sim earnings first?
