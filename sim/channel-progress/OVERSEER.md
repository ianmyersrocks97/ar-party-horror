# Channel progress L8 — Grok mini-overseer

CODE NOT REVIEWED

Lane: `D:\AR-Party-Horror\sim\channel-progress` only. This note does not cover `phone/`, `host/`, `sim/channels`, or any other folder. `index.js`, `test.js`, and `STATUS.json` were not edited, not run, and not graded. No commit.

Source: `D:\AR-Party-Horror\sim\part2\Build-Outlines-20261110.md` section 12, lesson L8. A timed channel shows progress in haptics and sound and light at 50% and at 100%. Haptics alone is never enough. This sheet is the pass/fail contract for that lesson. It is not a sim PASS. It is not a live PASS.

`simPassClaimed` stays false. `livePassClaimed` stays false.

## Pass/fail

Any one miss fails the lesson.

1. **Marks `0.5` and `1` only.** Progress cues exist at halfway and at completion. No other mark is emitted. `0`, `0.25`, and `0.75` fail this rule.
2. **Each cue has `haptic` true, `sound` true, and `light` true.** A cue that sets haptic and leaves sound or light false fails. Haptics alone is never enough.
3. **`quickDraw` is false.** Quick-draw stays rejected. A true value fails.
4. **`screenTapFallback` is false.** Silent screen-tap fallback stays off. A true value fails.
5. **`lockedDuration('revive')` is 3000 with status `LOCKED`.** **`lockedDuration('bagOpen')` is 3000 with status `LOCKED`.** The number is milliseconds. Any other duration for those two names fails.
6. **Any other name returns status `DRAFT` and no invented seconds.** `lockedDuration` of a name other than `revive` or `bagOpen` returns status `DRAFT` and includes no numeric duration. Copying a draft second-count from the outline into that return fails. Outline conflicts (ritual 10s vs 5s, barricade 10s vs 2s, scry 10s vs 2s) stay unpicked.
7. **Tier `'kid'` sets `hapticStrength` `'gentle'`.** Sound still true. Light still true. Dropping sound or light on the kid tier fails. Other tier strengths stay unpicked.
8. **A cancelled call returns `cues` `[]`.** A cancelled channel emits no cues. A leftover 50% or 100% cue on that return fails.
9. **`simPassClaimed` is false. `livePassClaimed` is false.** Setting either true fails.

## Do not pick

- `HACK_TIME_S`, and whether the 1%/s discount can cut a prohibitive off-class price.
- Interrupt rules: what cancels a channel (move away, line-of-sight, hit, ALL-STOP) stays draft. The cancelled return is `cues` `[]`. The cause list is not chosen here.
- Use-speed stacking, the agility formula, and the 50% floor. Revive and bag-open stay 3000 and `LOCKED`. This sheet does not define a stacking rule.
- The existing `sim/channels` module. This lane does not edit it and does not replace it.
- L10 options (a) keep fail-loud, (b) logged visible degradation, (c) slower screen path. `screenTapFallback` stays false while that choice is open.
- The lobby / between-rounds simpler bag path. `quickDraw` stays false while that flag is open.
- Haptic strength words other than `'gentle'` for tier `'kid'`.

## Bounds

This round writes only `D:\AR-Party-Horror\sim\channel-progress\OVERSEER.md`. `index.js`, `test.js`, `STATUS.json`, `phone/`, `host/`, `sim/channels`, and every other folder stay untouched.

## Not done

CODE NOT REVIEWED. These checks are the contract. They were not run. This note claims no sim PASS and no live PASS.
