# CEO money rule — Grok mini-overseer

Status: **CODE NOT REVIEWED**. No live PASS.

Lane: `D:\AR-Party-Horror\sim\ceo-steal` only. This note does not cover `phone/`, `host/`, or any other lane. JavaScript was not edited, not run, and not graded.

## Lock

Ian said: the CEO steals a single money denomination per minute automatically from others and makes 20% interest on everyone's money pooled together that is playing every 5 minutes.

Target: `tickCeo(players, ceoId, minute, denomination)`.

Balance field under test: `heldMoney`. A player counts as playing unless `playing` is false.

The gap-lane-17 sentence that puts 20% on the CEO's own money every minute is superseded. Interest is 20% of the post-steal pool of playing players, including the CEO, on the 5-minute marks.

## Open (do not pick)

- Denomination size. 10 is **PROPOSED** for the loop fixture only.
- Profession-tier scaling.
- Lobby telegraph and opt-out.

## Pass/fail — `tickCeo`

Any one miss fails the rule.

1. **One denomination per minute.** Each other playing player who can pay a whole denomination loses exactly one denomination that minute. That amount moves to the CEO.
2. **No partial steal. No negative balance. CEO is not a victim.** `heldMoney` below one denomination loses nothing. The steal never takes a remainder and never drives a balance below 0. The CEO's `heldMoney` does not fall in the steal.
3. **`playing: false` is skipped** for the steal and for the pool. That player's `heldMoney` stays unchanged. Their money is outside the 20% base.
4. **Interest on minutes 5, 10, and 15 only** (inside 1..15), and only after the steal. The CEO gains exactly 20% of the post-steal pool of playing players, including the CEO. Interest is the exact 20% product: no round, no floor, no ceil. It is added to the CEO and is not taken from the others. Every minute in 1..15 other than 5, 10, and 15 adds interest 0. The lock remains every 5 minutes after that window; this note sets no fixture past minute 15.
5. **Loop fixture.** Denomination argument 10 (PROPOSED only). Start: CEO 0, p1 50, p2 40. All three have `playing` not false. After minute 5: CEO 108, p1 0, p2 0, interest 18.

Required trace:

| minute | stolen this minute | p1 | p2 | CEO after steal | interest | CEO end |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 20 | 40 | 30 | 20 | 0 | 20 |
| 2 | 20 | 30 | 20 | 40 | 0 | 40 |
| 3 | 20 | 20 | 10 | 60 | 0 | 60 |
| 4 | 20 | 10 | 0 | 80 | 0 | 80 |
| 5 | 10 | 0 | 0 | 90 | 18 | 108 |

Minute 5 pool after the steal is 90. 20% of 90 is 18. p2 cannot pay a whole denomination on minute 5, so p2 is not stolen from on that minute.

6. **Take-all is not callable.** `tickCeo` does not call `takeHeldMoney` or any full-balance drain. Zeroing a remainder smaller than one denomination fails this rule. Moving every positive `heldMoney` to the CEO in one shot fails this rule.

## Not done

CODE NOT REVIEWED. These checks are the contract. They were not run. This note is not a live PASS.
