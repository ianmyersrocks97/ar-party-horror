# HAUNT v42 · The changing case file

For the playable interaction catalog, see [v43](case-file-v43.md). This page describes v42.

## Play a generated case

1. Run **Start Haunt Case File.cmd** for Werewolf or **"Start Haunt Case File.cmd" scarecrow** for Scarecrow.
   Install the v42 APK from the LAN link printed by the host. The [PC panel](http://localhost:3100/host)
   works with or without [a calibrated TV](case-file-v39.md).
2. In PREP, wait for **Puzzle · AI verified** and for every phone to be ready. The panel can show
   **loading local AI** or **generating locally** first. You can start early with an authored case.
3. In the first break, open CASE FILE and pin an observation. Each other card tells you which
   conditions differ from the pin. Tap the pinned card again to clear it. Pick the explanation
   that fits **all four** records. You can switch to SHOP without submitting.
4. Let the break run. A correct and an incorrect deduction can prompt different sounds on the
   respective phones. The recap stays up through the opening cue when practical. Keep an eye
   on the shared wall for later cues. Audio from a speaker can give away the result to others.
5. In the next break, apply the same rule to a different object. If you solved the first case,
   tap CANDLE and CAMERA to reconstruct the conditions from memory. Each cycles back to **?**.
   Only the action buttons submit an answer. A miss or skip brings the evidence back for another try.

### Example

Suppose an owl turns its head when the candle is lit and the camera points away. That observation
alone supports three explanations. If it also moves in darkness when unseen, but never moves on
camera, **Unseen alone** explains both movements. If it stays still in that dark test, examine
the lit, watched test to distinguish **Candle lit alone** from **Lit AND unseen**.

## What can change

The private CPU model on this PC proposes a cause, light and camera states, a pair of props and
a follow-up variation. The host constructs four observations and checks all 16 possible truth
tables. It checks that exactly one explanation fits and exactly one intervention succeeds on
both follow-up paths. It locks the verified case when R1 begins. Each seat gets separate shuffled
cards, choices and IDs. A reconnect keeps the notebook for that seat. Replays can repeat a rule.

There are 384 valid input combinations for Werewolf and 128 for Scarecrow. These combine prop
pairs and follow-up variations with eight underlying movement rules. Scarecrow permits only
three of those rules, all of which require the object to be unseen. These are fictional
reconstructions. The observations do not describe actual camera activity in the room.

During each break the model can choose an eligible scene, compose two opening sounds and
add up to 0.8 seconds of suspense to the first sound. Answers stay on the host and the
answering phone. The model receives the haunt, round, team pressure tier, TV availability
and allowed scenes. It never receives identities, answers, case IDs, microphone data, photos
or positions. It cannot supply arbitrary text, asset names or commands. The 400 unprofiled
ideas in the [v41 inventory](case-file-v41.md) remain inactive.

## Fallbacks and testing

- An incomplete or invalid proposal never delays play. Generation has an 18-second deadline
  and a single retry after interruption. The host ignores new scene choices in the last four
  seconds of a break. STOP and host pause cancel in-flight requests.
- Skipping a break, losing the model or needing a cheaper scene leaves a whisper for a hit
  and a knock for a miss, subject to readiness. An unanswered case keeps the original scene.
  Quiet scenes, Kid Mode and missing confirmations silence the director. Kid Mode at R1 start
  gives an authored case. Changing modes later never rewrites a locked puzzle.
- v41 phones can play the new host's cases and sounds. Install v42 for pinning, memory notes
  and extended recaps. A v40 phone cannot confirm readiness and silences the new sound plan.
- Set **HAUNT_GENERATE=0** before launching to return to the v41 director. Set
  **HAUNT_DIRECTOR_MODEL=off** for authored puzzles and authored reactions, or
  **HAUNT_DIRECTOR=0** to disable the director. Restart the host after changing settings.
- For a physical check, use two phones. Give opposite answers, interrupt one connection,
  then check the first sound and the shared shadow. Try a skip and STOP, confirm the two
  follow-up paths, and repeat with the TV off. Check text fit, tap accuracy, audio balance
  and heat after multiple rounds. Automated simulations cannot establish these on a phone.
