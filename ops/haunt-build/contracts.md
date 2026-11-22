# HAUNT additive runtime contracts v1

Frozen by Sol for the 2026-11-21 full-roster campaign. Audit base: `D:/AR-Party-Horror`, `master`, `4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76`. These contracts describe integration and acceptance, not implemented or verified coverage. Existing persistent preview identity/status is owned by root; no service action is part of this contract.

## Ownership and integration

T3 project rebinding/worktree setup is ENV_BLOCKED in this thread. The authorized fallback is one shared checkout with exclusive files and serialized integration. No lane edits another lane's file. Root resolves shared changes and runs integration only after the lane yields its files.

| Owner | Exclusive files |
|---|---|
| I / items_lane | `gameplay-dev/minotaur-scene/sandbox/content/item-effects.cjs`, `item-effects.test.cjs`, `item-effects-data.json` |
| P / professions_lane | `gameplay-dev/minotaur-scene/sandbox/content/progression.cjs`, `progression.test.cjs`, `profession-tiers.json` |
| H / next assigned builder | New `gameplay-dev/minotaur-scene/sandbox/content/haunt-handlers.cjs`, `haunt-handlers.test.cjs`, `haunt-definitions.json` (root must assign before writes) |
| Sol | `ops/haunt-build/contracts.md`, `ops/haunt-build/sol-audit.json` |
| Root / C-Q | All existing runtime/catalog/professions/extra-haunts/UI/routes/storage files, full-roster import/build, queue/ledger, frozen independent checks, integration evidence, source seals and commits |

The following APIs are v1 frozen. Additive exports may be negotiated; changing arguments or mutation ownership requires root/Sol review. An adapter can preserve these contracts while a lane supplies a smaller supported subset.

## Shared runtime boundary

- Preserve `ContentRuntime` and catalog export names. Existing command envelope is exactly `{actor,commandId,generation,payload,type}`. Root alone extends command schemas. Preserve stale-generation rejection, signed-in connected actor checks, duplicate retry signatures and input watermarks. Reconnect/class selection must not refill consumable abilities.
- Use injected `rt.now()` (milliseconds) and `rt.event(type,actor,data)`; no ambient clocks, random numbers, timers or global mutable gameplay state. Any random branch needs an explicit deterministic seed/state. All session/profile state is finite JSON data. Retrying a command cannot repeat effects or payments.
- Source IDs remain exact (`D01`, `D209`, `COM-01`, `profession-1`, `H0-01`); never renumber to make parsing easier. A tier ledger key is `profession-N:T1`, `:T2`, or `:T3`. Existing scenario IDs retain their suffixes; source haunt IDs remain a separate provenance field.
- Source record holds file + 1-based line + original status and effect wording. Executable op records point back to that record. Unknown ops/hooks fail explicitly; a source row with an unsupported operation stays visibly pending. Data presence, modifier calculation, unit checks and integrated gameplay are distinct statuses.
- Validate complete action before mutation. Item acquisition, ownership, exhaustion, cooldown, cost, lifecycle and actor checks stay root-owned. No partial debit/use decrement on a rejected target. Timed effects expire when `now >= until`; protected revive/bag-open channels remain 3000ms.
- Damage, Sanity expenditure and item Health costs are separate events. Existing order is Tattoo pool then Insurance before Spotter for Health; Mortician flat, strongest living connected Bud Tender room aura, next-hit shield, Hoodie for Sanity. These interaction orders are explicitly DRAFT integration choices, not user locks. No accidental double application when moving a hook into a new module.
- Existing defaults clamp healing to 100. Exact source percentages remain exact; no new floor/rounding except an explicit source rule. Any change to existing rounding is a documented root integration decision with regression evidence.
- Physical room contains all seven anchors in this lab; anchor-group is a different scope. Teammate actions require a different connected living participant at the same anchor unless a source explicitly says room-wide. Do not silently reinterpret a source saying every player as same-anchor only.
- `../contract.cjs` remains geometry authority: `resolvePlacement(room,role)` resolves room.placements to copied metric positions or a diagnostic; graph adjacency and existing room/frame/revision checks remain intact. No world-space constants in new haunt behavior, no physical AR/occlusion claim from simulated inputs.
- Existing storage persists layouts, not complete gameplay sessions. Session save/load/replay must be an explicit root-owned versioned feature; serializable snapshots alone do not prove restart recovery. Preserve original 30 instance IDs and saved coordinates. Current 43-instance saves also need an exact known-schema migration if appending new instances; validate old bytes before in-memory append and do not overwrite on read.

## I contract

`prepareItemEffect(rt,{actorId,itemId,target,definition}) -> plan` is pure validation/planning. It validates effect-specific scenario, target, position and recipients; no state/event mutation. The plain JSON plan includes source/definition IDs and resolved actor/target IDs.

`applyItemEffect(rt,plan)` mutates only the prepared effect and emits semantic events. Root validates generic ownership/cooldown/cost/uses, prepares, charges once, applies, decrements once and snapshots. Applying a plan must not debit cost or decrement uses again. Root must guard against stale plans or call prepare/apply synchronously without intervening state changes.

`modifyIncomingSanityDamage(rt,actorId,amount) -> {amount,consumed}` runs once after flat profession/aura reductions and before final subtraction. It implements documented shield/Hoodie behavior; root removes the old duplicate branch. Additional I exports for D239: `tickItemEffects(rt)` completes a nap at >=10000ms exactly once; `isItemMovementBlocked(rt,actorId)` guards movement; `modifyIncomingHealthDamage(rt,actorId,amount)` adds 10 while napping; `clearItemEffects(rt)` removes terminal effects. Nap data is `player.effects.floorNap={startedAt,completeAt,damageBonus:10}`. Root consumes each hook before D239 is counted playable. D100 is whole-room, not anchor-group. D169 participant selection must be explicitly accepted.

Initial compatibility batch contains existing D172/D183/D198/D199/D218/D221/D228/D231/D233/D255/D258/D271/D283. Refactoring these adds no new item coverage. Source correction: D231 detailed source row L14:128 specifies three hood uses (existing catalog has two). Root records the correction separately. Source-complete next gain candidates include D100 room +20 Sanity, D239 timed nap, D242 fear-clear +20 Sanity and D246 anti-panic food once typed status hooks exist. D169 exact party average needs explicit participant selection semantics; do not invent a rounding rule. Ward/reveal/cleanse/light/noise/chase rules are engine dependency jobs, not globally missing specifications.

## P contract

Proposed exports accepted: `TIERS`, `createProfileProgression()`, `canUnlock(profile,professionId,tier)`, `unlockTier(profile,professionId,tier)`, `effectTier(profile,professionId)`, `serializeProgression(profile)`, `deserializeProgression(raw)`, `resetRunProgression(profile)`, `applyEffect(professionId,tier,hook,context)`, `readModifier(professionId,tier,hook,context)`. Root supplies the actual runtime consumers; pure results alone are not playable tier coverage. The lane reports `HOOKS`; agreed actual hooks are `capacity(classId,tier,base=2)`, `healingBonuses(classId,tier,{self,type,health,sanity})`, `sanityDamage(classId,tier,amount,{roomHasBudTender})`, `meleeDamage(classId,tier,base)`, `absorbHealthDamage(classId,tier,runState,amount)`, `applyAbility(classId,tier,runState,{baseHealth,baseSanity})`, `discoveryCoins(classId,tier,runState,{firstDiscovery})`. Run mutation is limited to explicit counters/pools in the passed runState. `resetRunState` only resets those counters/pools. Any earlier generic applyEffect/readModifier API is an optional adapter; root must use actual exported hook names in the artifact. Session-start and round income must stay distinct so Investor cannot pay every tick.

Permanent ownership/unlocked tier belongs in a validated profile separate from `player.professionState` run-consumption flags. READY class select cannot award tiers. Sequential tier upgrades cannot downgrade or bypass ownership. Reset run flags without deleting permanent earned tiers.

Critical source distinction: passive profession T2 is player Level 5, T3 player Level 10, **0 EC**, XP-gated and never bought (L20:325-326). Content ownership rarity tiers cost 500/1500/3000 EC at L1/L5/L10; those are a different ladder (L20:140-161). Do not charge EC for a passive tier. No XP award or new XP threshold is invented in this pass. First-haunt T1 and shared-vs-separate XP pools retain source DRAFT/open labels.

All core 300 tiers have text. Expansion 101-105 has another 15 proposed tiers in `sim/part2/Build-Plan-Professions-Bodycam-Filter-20261111.md` L45/71/97/124/151, omitted intentionally by the old importer. Import/source-link these rather than calling them missing. CEO denomination/frequency recipients/interest frequency/tier scaling remain precise source ambiguities; never reuse superseded `sim/ceo-steal` wholesale.

## H contract and batch order

`scenarios` contains descriptors with unique runtime ID, source haunt ID, status, minimum-player/solo declaration and named role map. `owns(scenarioId) -> boolean`, `start(rt)`, `tick(rt,now)`, `confirm(rt,actorId,hold)`, `action(rt,actorId,action)` follow the existing Extra module convention. Handlers use `rt.state.objective`, `rt.actionPlayer`, `rt.cancel`, `rt.event`, `rt.finish` and root-owned terminal cleanup. Shared hold validation/liveness stays root-owned: separate actors for simultaneous roles, movement/damage/disconnect cancellation, stale input rejection and 1500ms renewal timeout. H does not write runtime/catalog/UI.

H next batch should implement source-complete named-anchor objective families, with engine stimuli labeled simulated, then root connects them to existing commands. The L02 genre sheets describe 34 source IDs; six objective slices exist. Source ID count is not proof that every full R1/R2/R3 haunt has complete instructions. Suggested dependency order: (1) circle/name/keepsake H4-01 and light/cut H4-02 using generic roles; (2) vent/proof/free/name H3-01/H3-03 using evidence/status dependencies; (3) H0-01 thread/exit and falls, H8-01 fall/wipe via explicit fall-window dependency. Preserve independent alternative win routes where sourced.

Do not silently solve source contradictions: H1-02's 3s wipe inside a baseline 2s fall needs a fall-duration ruling; H6-03 silver condition/damage is open; H7-01 solo sequential timer unspecified; H9-02 wrong-vote 'takes' outcome unspecified; H5 solo majority-sign analogue unspecified; Golem trigger is undecided. Implement unambiguous branches and keep only the affected route/parameter blocked.

## Acceptance and queue rules

Every batch enumerates source IDs, dependencies, owned files, actual exports/hooks, source-linked assertions, executed commands/logs and remaining blockers. Tests must run an effect and assert changed gameplay state/outcomes plus negative paths; registry presence is insufficient. Integration rechecks the existing six objectives and prior 16 items/27 T1 classes, command retries, disconnect/death/stop/reset, exact expiry, old saves, two-room named-role portability and browser controls for newly exposed actions. Root alone records integrated statuses against the tested commit.

Classify a rule as `SPEC_BLOCKED` only for absent/conflicting/undefined source semantics, with exact source question. Known source plus missing engine is `PENDING_DEPENDENCY` (queued implementation); an unimplemented feature does not erase it from denominator. Unavailable model/reviewer/worktree capacity is `ENV_BLOCKED` for that attempt. Missing art is `ASSET_BLOCKED` only where required for gameplay acceptance; a fixed-point simulated rule need not wait for polished art. Preview permission/service blockers stay separate from local implementation. No live, persistence, replay, test or review claim without observed evidence.
