# Item Buff Table and Profession Passives

The full rules for both systems the horror assets list only referenced: every belief item's buff (D01–D200, plus D294 as appended in the source) and every profession's Tier 1–3 passive (100 professions, 300 passives). Both source documents are reproduced in full below, with their own status notes, rules, and open locks intact.

## Where the two source documents are saved

Both live in the AR party horror game goal's `hidden_files` folder:

- **Item buff table** — `hidden_files/item-buff-table-full-200-20261109.md`
  - Merged from its part files in `hidden_files/build/items-buffs/`: part 1 (D01–D40), part 2 (D41–D80), part 3 (D81–D120), part 4 (D121–D160), part 5 (D161–D200).
- **Profession passives master** — `hidden_files/profession-passives-master-20261109.md`
  - Merged from its part files in `hidden_files/build/profession-passives/`: part A (professions 1–25), part B (26–50), part C (51–75), part D (76–100).

One related file is **not** folded into either source yet, so it is not reproduced here: the D201–D293 buff rows exist only as a separate draft in `hidden_files/gap-lane-14-buff-table-additions-20261110.md` (93 rows, ready to fold, not folded). D294 Spicy Pocket Sand is already in the buff table below, appended after the D200 row in the source.

## Status at a glance

- **Item buff table:** DRAFT proposal, not user-locked as a whole. The rules in its header that *are* locked are marked inside it — damage tiers follow weapon level (L1 Basic 100%, L2 Mythology 130%, L3 Belief 150%, 180% on religion match), uses are base uses +1 per affinity level, and the §3E weapon-conflict rows and dropped/kept orphan calls dated 2026-11-10 are user-locked where the rows say so.
- **Profession passives:** all 300 passives are user-locked 2026-11-10, approved conditional on no movement or player-speed buffs — the source's verification note (lock 38) confirms none remain. Inside the source, the CEO row (§61) already carries the later user lock dated 2026-11-11: the CEO steals a single money denomination per minute automatically from others and makes 20% interest on their own money, with denomination and tier scaling still open where the row says so. The short lock list at the very end of the source still describes the CEO mechanic as open; §61 is the newer text and is the one that stands.
- **Karen is Profession #1:** renamed from Mother on 2026-11-09. Her Tier 1 purse passive is user-locked — 2 inventory slots become 4, but she cannot put items down once picked up.

---

# Part 1 — Item Buff Table (full source text)

# Item Buff Table — Full 200 Belief Items (D01–D200)

**Status: DRAFT proposal, NOT user-locked.** Built 2026-11-09 from the class file (names + D-numbers verbatim), the C4 starter table (24 items preserved exactly), the rated v2 list, and the haunt-lane counters. All numbers are DRAFT tunables. Final abilities are the user's to lock.

## Rules this table follows (locked)
- **ONE THING:** each item defines ONE primary effect, in ONE primary haunt/genre/archetype, against ONE primary counter target. Secondary uses are labelled secondary.
- **Reskin:** same effect, same uses, same affinity, different visual/name. Holy Water D02 is canonical D1; Zamzam D23 is its reskin.
- **Damage tiers (C-14, USER-LOCKED 2026-11-10; RESOLVED 2026-11-10 — tier follows WEAPON LEVEL, not D-number):** a D-item's tier is its weapon level — **L1 Basic 100%**, **L2 Mythology 130%**, **L3 Belief / Religious 150%**, **180% on religion match** (the item's religion is the player's religion) — for damage-dealing items. Every D-item in this table (D01–D200) is belief-owned, therefore Level 3, so its tier is unchanged: Religious 150%, 180% on match. All damage numbers in this table are PRE-TIER base values; the tier multiplier applies on top at the moment the hit lands. Base magnitudes stay ×10; tiered values may be non-×10 (same as the affinity rounding rule). Full table: combat file §15.
- **Uses (USER-LOCKED 2026-11-10 — uses-mismatch lock):** each belief item has a BASE uses value (1–3, then discarded; uses stated PRE-affinity), and the locked integer rule adds +1 use per affinity level (L0 base, L1 base+1, L2 base+2, L3 base+3). "Normal uses = 3" is the standard for items without a stated value (all new items D292/D293/D294 were specced at 3). **Uses are NOT durability:** the weapons master's Durability/Ammo column (swings/throws before the weapon breaks, ×10 counts 10/20/30) is a different quantity — both numbers stand. D94/D164/D176: base uses 2 (L0 2 / L1 3 / L2 4 / L3 5); durability 20 throws / 10 bolts / 10 throws.
- **Affinity (SUPERSEDED 2026-11-09 — see `religion-levels-affinity-shop-20261109.md`):** was +30% longer use / +30% more uses flat. Now a ladder by religion level: L1 +10% (USER-LOCKED), L2 +20% DRAFT, L3 +30% DRAFT, applying to duration AND damage of affinity items; uses are integers (+1 per level), never percentages. Affinity rounding on 2 uses (+10% = 2.2) is RESOLVED 2026-11-10 by the integer-uses lock — 2.2 uses never arises.
- **Spells framework:** ward / banish / reveal / heal-cleanse / lure / freeze / bless-buff / bargain (C4). Sanity 10–20, cooldowns 10–30s. Damage uses the C4 scale (katana 20, gun 25, punch 15).
- **Learning-curve rule:** every buff must be instantly relatable from what a believer already knows about the item.
- **Respect:** living faiths are player identity/counters, never monsters. Reading-only sacred texts (Quran, Torah, Guru Granth/Gutka) are NEVER weapons. Cultural/satirical items stay in with a real, useful buff.
- **Sources:** `class-system-beliefs-professions-haunt-math.md` Part 1 (canonical names/D-numbers), `build/c4-combat-shop/c4-spells-shop.md` §1–§2, `rated-master-list-v2-20261109.md`, `mythology-anchored-haunts-20261109.md`, haunt-lane counters in `build/h*/h*-monsters-mechanics.md`.
- **Part files (this table is the merge of):** `build/items-buffs/part-1` (D01–D40), `part-2` (D41–D80), `part-3` (D81–D120), `part-4` (D121–D160), `part-5` (D161–D200).

## C4 corrections found while building (class file wins — C4 §2.2 is now fixed, USER-LOCKED 2026-11-10; this table was already correct)
- Tarot Card Token is D126, not D138*. Telescope is D131, not D141*. E-Meter Cans are D141, not D151*. Chemtrail Sample is D158, not D168*.
- Pentagram Pendant is D117, not D107 (D107 is the Flat Earther Airline Route Chart).
- Sealing Key is D58, not D68* (D68 is the Shofar Horn).
- Mammon Coin is D165, not D175. Border Wall Brick is D175, not D185.
- **D-number canonical numbers CONFIRMED USER-LOCKED 2026-11-10 (class file wins):** Pentagram Pendant **D117**, Mammon Coin **D165**, Kara **D31**, Kirpan **D32** (D38 is Khanda Emblem — the class file's Sikh item #8), Mala **D71**, Singing Bowl **D72**.
- Rated v2 duplicate note says "D11 Kara" — class file says Kara is D31, D11 is Ganesh. **RESOLVED USER-LOCKED 2026-11-10:** Kara is D31 (class file wins); D11 is Ganesh Statue. The v2 note was a typo.
- Name variants (same item, table wording kept): D69 "Torah Pointer (Yad)" = class "Torah Pointer"; D143 "ARC Triangle" = "ARC Triangle Token"; D145 "Dianetics Book" = "Dianetics Book Token"; D150 "Scientology Cross" = "Cross of Scientology". D25: rated v2 calls it "Ayat al-Kursi Plaque" vs class "Calligraphy Plaque" — same item or rename, user to lock.
- C4 "confirm D-number" flags that CAN be cleared from the class file: Singing Bowl D72 (**CONFIRMED USER-LOCKED 2026-11-10**), Hamsa D66, Menorah D65.

**USER-LOCKED 2026-11-10 (orphans):** of the 9 former orphan items ("Any" genre, no archetype), 8 are **DROPPED from the active item set** — D43 Coffee Cup Blessing, D49 Volunteer Lanyard, D59 Relief Society Basket, D60 Deseret Honey Jar, D64 Challah Bread, D80 Meditation Cushion, D144 Bridge Chart, D148 Thetan Token. They are marked DROPPED in their rows below; history is kept, not deleted. **D71 Mala Prayer Beads is KEPT** and is to be made SPECIFIC — its specific haunt/archetype assignment is OPEN (user to name it; do not invent the assignment). NOTE: four of the dropped items are belief weapons in the weapons master (D59 = 06M, D60 = 06P, D64 = 07M, D80 = 08M) and D43 is 05P's item — the weapons-master rows were NOT changed here; the user needs to call whether those weapons stay, get new items, or are reworked.

## The table

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) |
|---|---|---|---|---|---|---|---|---|---|---|
| D01 | Crucifix | Catholic | Banish — hold up vertical 2s, drive a ghost/demon/spirit out of the room. | 2 | Instant / 30s | 20 | Demon, Ghost Curse / A1, A6 | Demon Lord, vengeful ghost | Canonical D6 Exorcism/Banish | Catholics hold a crucifix up in prayer and exorcism, so holding it up to drive evil out of a room needs no explanation. |
| D02 | Holy Water | Catholic | Splash purify one anchor, clear a curse on it. | 2 | Instant / 20s | 10 | Demon, Ghost / A6 | Demon, ghost, cursed door | Canonical D1 Blessing Water | Blessed water is sprinkled to bless and cleanse, so splashing it to purify a cursed spot is the same gesture. |
| D03 | Virgin Mary Candle | Catholic | Endless light + unique candlelight view, no batteries; flickers out if you move too fast, relight by stopping. | Endless while held | Endless / — | 0 | Ghost, Demon / A6 | Darkness, sanity drain | Light — unique | A votive candle is lit before Mary and kept burning as a prayer, so a light that never needs batteries is just the candle doing its job. |
| D04 | Rosary | Catholic | Prayer count — each decade prayed restores +20 Sanity; a full rosary breaks fear/whisper. | 3 (decades) | Instant / 15s | 10 | Ghost, Demon / A6 | Panic, weak ghost | Necklace slot (Catholic necklace per C4 §3) | Catholics count Hail Marys on the beads to calm the mind, so counting beads to calm fear is the prayer itself. |
| D05 | Scapular | Catholic | Passive ward — the first dread/curse hit each haunt deals −50% sanity damage. | 1 per haunt (passive) | 1 haunt / — | 0 | Ghost, Demon / A5, A6 | First curse / dread hit | Unique (passive) | A scapular is worn over the shoulders for Mary's protection, so wearing it to blunt the first evil hit is what it is for. |
| D06 | St. Christopher Medal | Catholic | Traveller's charm — your channels complete 50% faster for 15s, and floor hazards add no extra channel time for 15s. | 2 | 15s / 15s cooldown | 0 | Monster/Leviathan, any / A8 | Floor hazard, channel-time penalty | Unique | Christopher carried the Christ child across a river and is patron of travellers, so a medal that gets you safely across a dangerous stretch is his story. |
| D07 | St. Benedict Medal | Catholic | Exorcism token — seal one door/vent against demon entry for one phase, OR force a possessing spirit to name itself. | 2 | 1 phase / 20s | 10 | Demon / A5, A6 | Demon entry, possessor | Unique | The medal carries "Vade retro satana" — "get behind me, Satan" — so using it to shut a door to evil is the inscription itself. |
| D08 | Confession Stole Token | Catholic | Absolution — clear one curse/affliction from a teammate, forgiven and gone. | 2 | Instant / 20s | 10 | Ghost, Demon / A6 | Curse, affliction | Unique | In confession the priest's stole marks sins forgiven, so a token that wipes one curse clean is absolution in one gesture. |
| D09 | Cathedral Bell Chime | Catholic | Bell call — ring once to summon all players to one anchor and reveal hidden items there for 10s. | 2 | 10s reveal / 30s | 10 | Any / A6 | Hidden items, scattered party | Bell-call group (shared with D39) | Church bells call the faithful to prayer at a set time, so a chime that gathers everyone to one place is what bells do. |
| D10 | Communion Wafer Token | Catholic | Sanctuary light — place on an anchor to make a safe node; ghosts cannot enter it, sanity recovers there. | 1 | 1 phase / — | 10 | Ghost / A6 | Ghost entry, sanity drain | Unique | The host is Christ's body kept in the tabernacle, the most sacred thing in the church, so placing it down to make one spot holy is the same reverence. |
| D11 | Ganesh Statue | Hindu | Clear one affliction / locked door / blocked path free. | 1 per haunt | Instant / — | 10 | Monster/Leviathan, Minotaur labyrinth / A1, A8 | Labyrinth block, Minotaur charge path | Unique, canonical obstacle-clearer | Ganesha is the remover of obstacles invoked first, so he clears the blocked path. |
| D12 | Blade of Kali | Hindu | Weapon — attack a ghost/demon/spirit others cannot touch, 20 damage DRAFT, short window. | 3 | Instant / 15s | 0 (weapon) | Demon, Ghost / A1 | Phase/ghost monster (5% hit rule otherwise) | Unique | Kali destroys demons no other god could stop, so a blade that can cut what others cannot is her story. |
| D13 | Arrow of Rama | Hindu | Projectile — golden arrow, returns/reloads in 10s, unlimited ammo, slow fire, 20 damage. Secondary: an arrow that hits a weak point pins the monster to its anchor for 10s. **USER-LOCKED 2026-11-10 (§3E).** History: was 25 damage, 5s return (DRAFT). | Unlimited ammo (1 item) | 10s reload / — | 0 (weapon) | Demon, Vampire / A1 | Fast monster at range | Unique | Rama is the righteous archer of the Ramayana, so an arrow that always comes back is his bow. |
| D14 | Lotus Mala | Hindu | Counting beads — restore +20 Sanity while walking calmly (not running). | 3 | Instant / 15s | 10 | Ghost / A6 | Panic, sanity drain | Canonical counting-beads (D21 is its reskin) | Hindus repeat mantras on mala beads to steady the mind, so counting beads to steady sanity is the practice. |
| D15 | Trishul of Shiva | Hindu | Three-pronged strike — pin a monster to one anchor for 3s DRAFT and deal 20 damage DRAFT. | 2 | 3s pin / 25s | 15 | Demon, Lovecraft / A1, A6 | God/demon boss | Unique | Shiva's trident holds creation, preservation and destruction in balance, so a three-point strike that pins evil in place is the trident. |
| D16 | Hanuman Blessing | Hindu | Burst strength — break a grapple, or carry a downed teammate, in one burst. | 2 | Instant / 20s | 10 | Demon / A1 | Grapple, downed teammate | Unique | Hanuman leaps any obstacle for Rama, so a blessing that lets you break free and carry a friend is his leap. |
| D17 | Lakshmi Coin | Hindu | Flip to buy a short ceasefire (30s DRAFT) from the monster, or spend at the TV merchant; Bargain — the Director may twist it. | 1 | 30s ceasefire / 30s | 20 | Demon, Fantasy / A7, A8 | Merchant price, monster aggression | Coin-fortune family (D30, D165 — user to lock reskin) | Lakshmi is the goddess of fortune invoked for prosperity, so a coin that buys luck or a breather is her blessing. |
| D18 | Om Pendant | Hindu | Chant Om — steady the room and silence fake whispers for 20s. | 2 | 20s / 20s | 10 | Lovecraft, Ghost / A6 | Fake whispers, taunts | Unique | Om is the sacred sound chanted at the start of prayer, so chanting it to silence false voices is the sound doing its work. |
| D19 | Tulsi Leaf | Hindu | Tulsi water — purify one anchor / clear a curse, same as Holy Water. | 2 | Instant / 20s | 10 | Demon, Ghost / A6 | Cursed anchor | Reskin of D02 Holy Water (D1) | Holy basil is used in daily worship and healing, so tulsi water that cleanses a cursed spot is the same blessing in a Hindu home. |
| D20 | Durga Sword | Hindu | Weapon — heavy swing stuns a demon for 2s DRAFT and breaks a binding in one hit, 25 damage DRAFT. | 2 | Instant / 20s | 0 (weapon) | Demon / A1 | Demon, binding | Unique | Durga was created to defeat the demon no other god could stop, so a sword that breaks what holds you is her battle. |
| D21 | Misbaha Prayer Beads | Muslim | Counting beads — restore +20 Sanity while walking calmly (not running). | 3 | Instant / 15s | 10 | Ghost / A6 | Panic, sanity drain | Reskin of D14 Lotus Mala (counting beads) | Tasbih beads count dhikr, remembrance of God after prayer, so counting them to steady the mind is the practice itself. |
| D22 | Prayer Rug | Muslim | Unroll to create a consecrated safe node; sanity recovers there, ghosts cannot enter. | 1 | 1 phase / — | 10 | Ghost / A6 | Ghost entry, sanity drain | Unique | A prayer rug marks a clean space facing Mecca, so unrolling it to make one spot sacred is what the rug does. |
| D23 | Zamzam Water | Muslim | Purify one anchor / clear a curse, same as Holy Water. | 2 | Instant / 20s | 10 | Demon, Ghost / A6 | Demon, ghost, cursed door | Reskin of D02 Holy Water (D1) | Zamzam water is drunk and used for blessing from the well of Hagar and Ishmael, so water that purifies a cursed spot is the same blessing. |
| D24 | Crescent Lantern | Muslim | Lantern marks a watched anchor — fake noises fail there, and the flame bends toward the real monster's room (Reveal). Also the melee weapon use (weapons master): strike deals 20, a demon struck by the lantern cannot enter the player's node for 10s, endless light while held. **USER-LOCKED 2026-11-10 (§3E): both uses.** | 2 | 1 phase / 20s | 10 | Ghost, Lovecraft / A4, A6 | Fake noise, hidden monster | Unique (light-reveal) | Lanterns mark Ramadan nights of prayer, so a lantern that watches one spot and points to the truth is the light of the holy month. |
| D25 | Calligraphy Plaque | Muslim | Plaque on a door seals that anchor against demon entry for one phase (Ward). | 2 | 1 phase / 20s | 10 | Demon / A5 | Demon entry | Unique | Calligraphy of God's names hangs in Muslim homes to honour the word, so a plaque that seals a door is the word guarding the house. |
| D26 | Attar Perfume | Muslim | Scent masks the holder's noise for one crossing — but leaves a sweet trail the monster follows after (Lure risk). | 2 | 1 crossing / 20s | 15 | Slasher, Alien / A1, A2 | Noise, detection | Unique | Attar is worn for prayer and cleanliness, so scent that hides you for a moment — and then gives you away — is the perfume's double edge. |
| D27 | Date of Breaking Fast | Muslim | Shared food — heals the group +10 Health / +10 Sanity DRAFT each, only if eaten together in one room. | 2 | Instant / 20s | 0 | Any / A6 | Downed / panicked group | Unique (shared meal) | Dates break the Ramadan fast together at iftar, so food that only heals when shared is the fast-breaking itself. |
| D28 | Compass Qibla Token | Muslim | Points to the nearest safe anchor / Starting Hall when the group splits (Reveal). | 3 | Instant / 15s | 10 | Any / A8 | Lost / split party | Unique | A qibla compass always points toward Mecca, so a token that always points to safety is the compass doing its job. |
| D29 | Hijab Veil Token | Muslim | Veil hides the wearer's face from a sight-hunting monster for one crossing. | 2 | 1 crossing / 20s | 0 | Alien, Lovecraft / A4 | Sight-hunting monster | Unique | The hijab is worn as modesty and devotion, so a veil that keeps a watching monster from seeing your face is modesty as protection. |
| D30 | Sadaqah Coin | Muslim | Give at the merchant for a discount, or tithe at an anchor for a short ceasefire (30s DRAFT); Bargain — the Director may twist it. | 1 | 30s ceasefire / 30s | 20 | Demon, Fantasy / A7, A8 | Merchant price, monster aggression | Coin-fortune family (D17, D165 — user to lock reskin) | Sadaqah is charity given freely to help others, so a coin that buys the whole party a breather is charity in action. |
| D31 | Kara Bracelet | Sikh | Steel-circle protection — block one hit (one curse grab or one physical hit, DRAFT). | 2 | Instant / 20s | 0 | Historical, Demon / A5, A1 | Golem, curse at a door | Unique — steel-circle protection (canonical form). [USER-LOCKED 2026-11-10: the old "D11" pointer here was wrong — D11 is Ganesh Statue; Kara is D31.] | The Kara is a steel circle with no beginning or end, unity with God, so a ring that blocks one blow is the circle itself. |
| D32 | Kirpan Token | Sikh | Cut one web / bargain / binding / blocked path; defend a teammate being dragged or tagged, once. | 2 | Instant / 15s | 10 | Demon, Ghost / A1, A7 | Possessor, bargain monster, web | Unique | The kirpan defends the oppressed and stands for justice, so a blade that cuts what binds someone is its purpose. |
| D33 | Kanga Comb | Sikh | Comb out one affliction / tangled curse; clears a garbled Director message for 30s. | 2 | 30s clear / 20s | 10 | Ghost, Lovecraft / A4, A6 | Affliction, garbled message | Unique | The kanga is combed through uncut hair twice daily for cleanliness and order, so a comb that straightens out a tangled curse is the comb. |
| D34 | Kesh Hair Token | Sikh | Identity anchor — resists one transformation / disguise / possession; the monster cannot swap your face or voice. | 2 | Instant / 20s | 10 | Ghost, Demon / A4 | Possession, transformation | Unique | Uncut hair is acceptance of God's will and the first mark of Sikh identity, so hair that stops a monster stealing your face is identity holding firm. |
| D35 | Kachera Token | Sikh | Discipline token — one burst of steady movement with no noise; protects against one lure/seduction. | 2 | 1 crossing / 20s | 10 | Slasher, Alien / A2 | Lure, noise | Unique | The kachera stands for self-control and readiness, so a token that lets you move silently past a lure is discipline in action. |
| D36 | Turban Wrap | Sikh | Crown — wearer becomes the protector for one phase; the monster targets them instead of a weaker teammate. | 1 | 1 phase / 30s | 10 | Any / A1 | Monster aggression on a weak teammate | Unique | The turban is a crown of honour and equality given to ordinary Sikhs, so wearing it to draw the danger onto yourself is the crown's honour. |
| D37 | Langar Bowl | Sikh | Shared meal — heals/restores sanity for the whole group in one room (+20 Health / +20 Sanity DRAFT), only if all sit together. | 1 | Instant / 30s | 0 | Any / A6 | Downed / panicked group | Unique (shared meal; Karah Prasad shares this effect — see open locks) | Langar serves everyone equally in the gurdwara kitchen, so a bowl that only heals when everyone sits together is langar. |
| D38 | Khanda Emblem | Sikh | Truth-cut — reveals which of two doors/clues/claims is true, once; marks a safe threshold (Reveal). | 2 | Instant / 20s | 10 | Lovecraft, Ghost / A4, A6 | Fake door, false clue | Unique | The Khanda is a double-edged sword of truth cutting falsehood, so an emblem that cuts one lie in half is the symbol itself. |
| D39 | Gurdwara Bell | Sikh | Call bell — ring once to summon all players to one anchor and reveal hidden items there for 10s. | 2 | 10s reveal / 30s | 10 | Any / A6 | Hidden items, scattered party | Bell-call group (shared with D09) | The gurdwara gathers the community for kirtan, so a bell that gathers everyone to one spot is the gathering. |
| D40 | Seva Apron | Sikh | Service — helping a teammate costs no item use; the helper gains +10 Sanity DRAFT in return. | 3 (helper actions) | Instant / 15s | 0 (gain) | Any / A6 | Teammate in need | Unique | Seva is selfless service without reward, so an apron that makes helping free — and lifts the helper — is service itself. |
| D41 | Worship Band Guitar Pick | Mega Church | Strum a worship swell: nearby teammates gain +20 Sanity and the monster's hearing is masked for 20s, then the monster is drawn toward the music | 2 | 20s effect / 20s cooldown | 15 | Slasher / A2 Returning Killer | Roamer hunting by sound | Unique | A worship band swells the music and everyone sings along, so the monster hears the song, not your footsteps. |
| D42 | Stadium Seat Cushion | Mega Church | Sit still on the cushion: the monster does not target you for 20s (breaks if you move or make noise) | 2 | 20s / 20s cooldown | 10 | Slasher / A1 Powerful Roamer | Roamer hunting by sight or sound | Unique | A seat cushion is for sitting quietly through a long service, so sitting still on it makes you part of the furniture. |
| D43 | Coffee Cup Blessing — **DROPPED 2026-11-10** | Mega Church | Drink: wake up, clear one sluggish-hands affliction (channels take 50% longer) and +10 Sanity | 2 | Instant / 20s cooldown | 0 | Any / — | Sluggish-hands affliction | Unique | Coffee is the lobby welcome that wakes you up before service, so it wakes you up in the house too. |
| D44 | Testimony Mic | Mega Church | Speak one true statement into the mic: reveal one lie, fake noise, or false Director message | 2 | Instant / 20s cooldown | 15 | Ghost Curse / A4 Possessor | Fake view, fake teammate | Unique | A testimony is telling the truth out loud in front of everyone, so the truth it speaks exposes a lie. |
| D45 | Life Group Notebook | Mega Church | Read the group's notes: reveal one true clue about the house (which room or anchor is safe, or what is hidden there) | 1 | Instant / 15s cooldown | 10 | Lovecraft / A6 Ritual/Banish/Proof | Hidden clue, fake room | Unique | A life group notebook holds what the group already learned together, so reading it tells you what they found. |
| D46 | Baptism Towel | Mega Church | Wrap a cursed anchor or a cursed player: cleanse it, clear one curse | 1 | Instant / 20s cooldown | 10 | Demon / A6 Ritual/Banish/Proof | Cursed anchor or player | D1 Blessing Water reskin (Holy Water D02 canonical) | Baptism washes you clean in front of everyone, so the towel washes a curse off whatever it wraps. |
| D47 | Offering Envelope | Mega Church | Give the envelope: at the TV merchant for a discount (DRAFT 25%), or tithe it at an anchor for a short ceasefire (monster holds off 20s) | 1 | 20s ceasefire / 30s cooldown | 20 | Demon / A8 Race/Treasure | Monster pressing the group | Unique | Tithing is giving money to the church and trusting God provides, so giving the envelope buys the group a little grace. |
| D48 | Sermon Series Booklet | Mega Church | Read the booklet: its theme matches the haunt, reveal the monster's next node | 1 | Instant / 15s cooldown | 10 | Alien / A12 Hive Mind | Hidden monster movement | Unique | A sermon series teaches one theme for weeks until you know it by heart, so the booklet tells you what the monster does next. |
| D49 | Volunteer Lanyard — **DROPPED 2026-11-10** | Mega Church | Wear it: you can carry one extra item for the group (+1 equipment slot while worn) | Passive while worn, 1 per haunt | Passive / — | 0 | Any / — | Inventory pressure | Unique | Volunteers wear lanyards because they are the ones carrying things and helping everyone else, so the lanyard lets you carry one more thing. |
| D50 | Fog Machine Puff | Mega Church | Release stage fog in one room: thick AR fog hides everyone inside from the monster for 20s, and hides the monster from them too | 2 | 20s / 25s cooldown | 15 | Slasher / A1 Powerful Roamer | Roamer hunting by sight | Unique | Stage fog fills the room so the crowd sees the lights, not each other, so the fog hides you from the monster too. |
| D51 | Temple Recommend Card | Mormon | Show the card: open one locked or sealed door free | 1 | Instant / — | 10 | Historical / A8 Race/Treasure | Locked or sealed door | Unique | A recommend is the card that gets you through the temple door, so it gets you through a locked door here. |
| D52 | Book of Mormon Token | Mormon | Read the token: reveal one true hint and calm the haunting (+10 Sanity) — reading only, never a weapon | 2 | Instant / 15s cooldown | 10 | Ghost Curse / A6 Ritual/Banish/Proof | Fake view, panic | Unique | Scripture is read for guidance and comfort, so reading it gives you a true hint and steadies you. |
| D53 | Missionary Name Tag | Mormon | Wear the tag: no possessor or shapeshifter can copy your face or voice while it is worn, for one phase | 1 | 1 phase / — | 10 | Ghost Curse / A4 Possessor | Possessor or shapeshifter copying you | Unique | A name tag says exactly who you are, so nothing can pretend to be you while you wear it. |
| D54 | Family History Chart | Mormon | Unroll the chart over a table: show which rooms the monster visited and one clue left by the dead | 1 | Instant / 15s cooldown | 10 | Lovecraft / A6 Ritual/Banish/Proof | Hidden monster path | Unique | Family history traces where your people have been, so the chart traces where the monster has been. |
| D55 | Word of Wisdom Tea Token | Mormon | Refuse what is offered: the monster's offered drink or bargain is refused automatically once, at no cost to you | 1 | Instant / — | 0 | Demon / A7 Hidden Traitor | Bargain, offered drink | Unique | The Word of Wisdom is about refusing drinks you should not take, so the token lets you refuse what the monster offers. |
| D56 | Garment Token | Mormon | Worn under your clothes: the first curse that would grab you is blocked, once per haunt | 1 | Passive until used / — | 0 | Demon / A5 Curse/Environment | Curse grab | Unique | Temple garments are worn close to the body as a constant reminder and protection, so they block the first curse that reaches you. |
| D57 | Pioneer Handcart Wheel | Mormon | Channel 10s to push through one blocked anchor, dragging the group with you — loud (whole-house noise, 10s decay) | 1 | 10s channel / — | 10 | Monster/Leviathan / A8 Race/Treasure | Blocked path, barricade | Unique | Pioneers pushed handcarts across the plains when there was no road, so the wheel pushes you through when the way is blocked. |
| D58 | Sealing Key | Mormon | Bind two players for one phase: damage and curses are split between them, and neither can be separated by a locked door or a pull | 1 | 1 phase / 30s cooldown | 20 | Demon / A7 Hidden Traitor | Separation, pull | Unique | A sealing binds a family together for eternity, so the key binds two players so nothing can pull them apart. |
| D59 | Relief Society Basket — **DROPPED 2026-11-10** | Mormon | Give the basket to a downed or panicked teammate: +30 Health or +20 Sanity (choose one) | 1 | Instant / 20s cooldown | 10 | Any / — | Downed or panicked teammate | Unique | A Relief Society basket is food and help carried to someone in need, so giving it heals the teammate who needs it. |
| D60 | Deseret Honey Jar — **DROPPED 2026-11-10** | Mormon | Eat the honey: +20 Health and +10 Sanity | 2 | Instant / 20s cooldown | 0 | Any / — | Low Health or Sanity | Unique | Honey is sweet food from the beehive that stands for hard work and community, so eating it restores you a little. |
| D61 | Mezuzah | Jewish | Mark a doorpost: the golem or demon cannot pass that door for one phase (Ward) | 2 | 1 phase / 10s cooldown | 10 | Historical / A5 Curse/Environment | Golem, threshold monster | D8 Threshold — canonical | A mezuzah marks the door of a Jewish home, so marking a door here keeps what is outside from coming through. |
| D62 | Star of David Pendant | Jewish | Mark a threshold: same ward as the Mezuzah, a monster cannot pass that threshold for one phase; secondary: blocks one curse grab on the wearer | 2 | 1 phase / 10s cooldown | 10 | Historical / A5 Curse/Environment | Threshold monster, curse grab | D8 reskin of Mezuzah D61 | The star marks who and what belongs, so marking a threshold with it keeps the monster on the other side. |
| D63 | Dreidel | Jewish | Throw the dreidel: it spins across the floor, 10 damage on a hit, and keeps spinning in place for 10s — while it spins it marks the monster's node in AR. Secondary (gamble): on a hit, spin again — win: +10 bonus damage (20 total); lose: no damage at all. **USER-LOCKED 2026-11-10 (§3E).** History: was "gamble one item — win a bonus use of a random held item, lose the spun item to the house" (SUPERSEDED — could eat a weapon mid-haunt). | 20 throws | 10s spin-mark / — | 0 (weapon) | Fantasy / A8 Race/Treasure | Hidden / roaming monster | Unique | A dreidel is a game of chance played at Hanukkah, so spinning it gambles one of your items for a better one. |
| D64 | Challah Bread — **DROPPED 2026-11-10** | Jewish | Eat together in one room: everyone in the room heals +10 Health and +10 Sanity | 1 | Instant / 20s cooldown | 0 | Any / — | Group low Health or Sanity | Unique | Challah is the bread shared at the Shabbat table, so eating it together heals everyone at the table. |
| D65 | Menorah Candle | Jewish | Endless light with a unique candlelight view, no batteries; flickers out if you move too fast (stop to relight) | Passive while held | Endless / — | 0 | Ghost Curse / A6 Ritual/Banish/Proof | Darkness, sanity drain | Light — unique (shares endless-light with Virgin Mary Candle D03, different visual) | A menorah is light that keeps burning, so its candle lights your way without ever needing a battery. |
| D66 | Hamsa Hand | Jewish | Ward one threshold anchor: a monster cannot pass it for one phase; secondary: blocks one curse grab on the wearer and steadies a shaking hand for a timed task | 2 | 1 phase / 10s cooldown | 10 | Demon / A5 Curse/Environment | Threshold monster, evil eye curse | D8 reskin of Mezuzah D61 | A hamsa is a hand that turns the evil eye away, so holding it up turns a curse away from the door. |
| D67 | Kippah | Jewish | Worn: the first dread hit of the haunt deals half sanity damage | 1 | Passive until used / — | 0 | Lovecraft / A5 Curse/Environment | First dread hit | Unique | A kippah is worn as a sign of reverence and humility before God, so wearing it softens the first blow of dread. |
| D68 | Shofar Horn | Jewish | Blow the horn: rally all players to one anchor and stun the monster for 3s | 2 | 3s stun / 25s cooldown | 15 | Zombies / A3 Swarm | Swarm pressing the group | Unique | A shofar is blown to call everyone to repentance and wake them up, so blowing it gathers the group and stops the monster cold. |
| D69 | Torah Pointer (Yad) | Jewish | Point at two clues or two doors: reveal which one is true, once per haunt — reading only, never a weapon | 1 | Instant / — | 10 | Lovecraft / A4 Possessor | False clue, false door | Unique | A yad follows the Torah text so hands never touch the scroll, so pointing with it shows which words — and which door — are true. |
| D70 | Shabbat Candles | Jewish | Light at an anchor: create a safe light circle where sanity recovers (+10 Sanity per 10s inside) for one phase | 2 | 1 phase / 20s cooldown | 10 | Ghost Curse / A6 Ritual/Banish/Proof | Darkness, sanity drain | Light — unique | Shabbat candles bring light and peace into the home on Friday evening, so lighting them makes a circle of peace in the house. |
| D71 | Mala Prayer Beads — **KEPT 2026-11-10, to be made SPECIFIC (assignment OPEN)** | Buddhist | Count the beads while walking calmly: restore +10 Sanity per 10s while walking (stops if you run or are chased); also the Buddhist necklace (standardized +20 max Sanity, first scare −50% sanity, C4 §3) | Passive while counting | Ongoing / — | 0 | Any / — | Sanity drain | Unique | Mala beads count mantras one by one to steady the mind, so counting them steadies your sanity while you walk. |
| D72 | Singing Bowl | Buddhist | Ring the bowl: clear all fake noise in the room and calm one panicked player (+20 Sanity) | 2 | Instant / 20s cooldown | 10 | Ghost Curse / A6 Ritual/Banish/Proof | Hungry ghost, fake noise | Unique | A singing bowl is rung to begin meditation and clear the mind, so ringing it clears the fake noise and calms the panic. |
| D73 | Lotus Flower | Buddhist | Place the lotus on an anchor: purify it, create a safe node where sanity recovers for one phase | 2 | 1 phase / 20s cooldown | 10 | Ghost Curse / A5 Curse/Environment | Cursed anchor | Unique | A lotus rises clean out of muddy water, so placing it cleans a cursed anchor into a safe place. |
| D74 | Bodhi Leaf | Buddhist | Hold the leaf up: clear one fake view or confusion on yourself and +10 Sanity | 2 | Instant / 15s cooldown | 10 | Lovecraft / A4 Possessor | Fake view, confusion | Unique | The Buddha found clarity under the Bodhi tree, so the leaf clears confusion and lets you see plainly. |
| D75 | Prayer Flag | Buddhist | Hang the flag at an anchor: spread its blessing to everyone in the room for one phase (+10 Sanity to all in the room, fake noise fails there). Also thrown as a weapon (weapons master): 10 damage, the flag unfurls over the monster's face and blinds it for 20s (cannot see players, hunts by sound only), room +10 Sanity while the flag is on the monster (20 throws). **USER-LOCKED 2026-11-10 (§3E): both uses — 20s blind flagged for playtest.** | 2 | 1 phase / 15s cooldown | 10 | Any / A5 Curse/Environment | Sanity drain, fake noise in room | Unique (see Open Lock 4) | Prayer flags carry blessings on the wind, so hanging one lets the blessing reach everyone in the room. |
| D76 | Incense Stick | Buddhist | Burn the incense: fill the room with smoke that hides all players inside from sight-hunting monsters for 20s | 2 | 20s / 20s cooldown | 15 | Slasher / A1 Powerful Roamer | Sight-hunting monster | Unique | Incense smoke rises and fills the temple, so burning it fills the room with smoke the monster cannot see through. |
| D77 | Zen Garden Rake | Buddhist | Rake a small circle in the sand at an anchor: let go of one curse or affliction clinging to you (clear one curse on yourself) | 2 | Instant / 20s cooldown | 10 | Demon / A5 Curse/Environment | Curse or affliction on holder | Unique | Raking a Zen garden is the practice of letting go, so raking lets go of the curse clinging to you. |
| D78 | Buddha Statue Token | Buddhist | Place the statue: create a calm zone where sanity recovers (+10 per 10s) and ghosts cannot enter for one phase | 1 | 1 phase / 20s cooldown | 10 | Ghost Curse / A6 Ritual/Banish/Proof | Ghost entering a room | Unique | A Buddha statue reminds you of compassion and calm, so placing it makes a calm place ghosts will not enter. |
| D79 | Dharma Wheel | Buddhist | Turn the wheel: reveal one true clue about the haunt's path (which room the monster will go to next) | 2 | Instant / 15s cooldown | 10 | Alien / A12 Hive Mind | Hidden monster path | Unique | The Dharma Wheel turns on the path to ending suffering, so turning it shows you the true path through the haunt. |
| D80 | Meditation Cushion — **DROPPED 2026-11-10** | Buddhist | Sit still on the cushion and meditate for 10s: +20 Sanity (breaks if you move or are hit) | 2 | 10s sit / 20s cooldown | 0 | Any / — | Sanity drain | Unique | A meditation cushion is for sitting still and breathing, so sitting on it restores your calm. |
| D81 | Bagua Mirror | Taoist | Ward + Reveal: hang on a door/mirror anchor — no monster can enter through it, and it shows the true reflection of anything in front of it | 2 | Ward 60s / Reveal 8s; CD 10s | 10 | Lovecraft / Ghost Curse, A4/A6 | Mirror monster, fake walls, possessor | D12 Mirror truth — canonical | A mirror hung over a door bounces bad energy back, and a mirror always shows what is really there. |
| D82 | Fu Talisman | Taoist | Freeze: stick the paper talisman on a monster's forehead — it cannot move while the talisman holds | 2 | Freeze 15s; CD 25s | 15 | Demon / Ghost Curse, A1/A3 | Charging or roaming monster | Unique — freeze | Everyone knows the image of a paper talisman pasted on a spirit to hold it still. |
| D83 | Taiji Pendant | Taoist | Balance: split one curse in half — half the damage goes to Health, half to Sanity, instead of all to one | 3 | 1 phase; CD 15s | 10 | Any, A5 Curse/Environment | Curse / dread hit | Unique — balance; necklace form uses C4 §3 standard necklace effect when worn as a necklace | Yin and yang means balance, so a yin-yang pendant balancing a blow between body and mind is obvious. |
| D84 | Jade Token | Taoist | Ward: the token blocks one curse grab or one hit, then cracks and is spent | 2 | Until used; CD 10s | 10 | Historical / Demon, A5/A1 | Curse grab / one hit | Unique — ward | Jade is the protective stone everyone wears for luck and safety, so a jade token blocking one bad hit is obvious. |
| D85 | I Ching Coins | Taoist | Reveal: cast the coins and ask the Director one yes/no question — answered truthfully, once per haunt | 1 | Instant; once per haunt | 10 | Lovecraft / Ghost Curse, A4 | Hidden monster / fake view | D13 Coin-fortune group (v2) — same fortune/coin effect family | Casting coins to consult the I Ching for guidance is the oldest divination anyone knows, so asking one true question is obvious. |
| D86 | Dragon Scale | Taoist | Cleanse: call the dragon's rain — wash one cursed anchor clean and douse fire on it | 2 | Instant; CD 20s | 10 | Ghost Curse / Zombies, A5/A6 | Cursed anchor / fire | Unique — cleanse | Chinese dragons bring rain, not evil, so a dragon scale calling rain to wash a curse away is obvious. |
| D87 | Five Elements Charm | Taoist | Cleanse: turn one cursed anchor neutral — the charm cycles wood, fire, earth, metal, water until the room's element is balanced | 2 | Instant; CD 20s | 10 | Lovecraft / Historical, A5 | Elemental curse / cursed room | Unique — cleanse | The five elements cycle and balance each other, so a charm that rebalances a wrong-feeling room is obvious. |
| D88 | Peach of Immortality | Taoist | Heal: eat the peach — restore full Health, clear all curses; the eater glows and gives off a trackable scent for 30s after | 1 | Instant; glow/scent 30s | 10 | Fantasy Magic, A6/A8 | Downed / panicked teammate | Unique — healing | Peaches from the Queen Mother's garden grant long life, so eating one to heal fully is obvious. |
| D89 | Crane Feather | Taoist | Calm: wave the feather over a panicked player — restore +20 Sanity and end panic. Also the thrown lure use (weapons master): 10 damage, the monster follows the drifting feather for 10s (20 throws). **USER-LOCKED 2026-11-10 (§3E): both uses — calm flagged as a genuine guess (no rated-v2 row).** | 2 | Instant; CD 20s | 10 | Ghost Curse, A6 | Panic / sanity drain | Unique — calm | Cranes mean longevity and calm wisdom, so a crane feather steadying a frightened player is obvious. |
| D90 | Alchemy Pill Token | Taoist | Buff: swallow the pill — +1 Might for one phase | 2 | 1 phase; CD 15s | 10 | Any, A1 Roamer | Heavy / boss monster | Unique — buff | Inner alchemy pills are taken for health and strength, so a pill that makes you stronger for a fight is obvious. |
| D91 | Gris-Gris Pouch | Witch Doctor | Ward: the worn pouch blocks one curse grab, then is spent; it also steadies a shaking hand on a timed task | 2 | Until used; CD 10s | 10 | Ghost Curse / Demon, A5 | Curse grab | Unique — ward | A small pouch of herbs carried for protection is the folk charm everyone knows, so it blocking one bad grab is obvious. |
| D92 | Healing Drum | Witch Doctor | Rally: beat the drum — all players are called to one anchor, and one panicked player is calmed | 2 | Instant; CD 20s | 10 | Any, A6 Ritual | Panicked teammate / scattered party | Unique — rally | Drums call the community together, so beating a drum to gather everyone and calm a frightened player is obvious. |
| D93 | Herbal Bundle | Witch Doctor | Cleanse: wash one anchor with the herbs — purify it, or clear one curse from a player standing at it | 2 | Instant; CD 20s | 10 | Ghost Curse / Demon, A5/A6 | Cursed anchor / cursed player | Unique — cleanse | Herbs are folk medicine for baths and floor washes, so washing a room clean with herbs is obvious. |
| D94 | Bone Dice | Witch Doctor | Reveal: cast the bones — they point to the monster's current node in AR for 10s; if the bones land showing doubles, the reveal lasts 20s instead of 10s. **USER-LOCKED 2026-11-10 (§3E).** History: was 8s. **Uses lock (USER-LOCKED 2026-11-10): base uses 2 stands (L0 2 / L1 3 / L2 4 / L3 5); the weapons master's 20 throws is durability, a different quantity — both stand.** | 2 | Reveal 10s (doubles 20s); CD 15s | 10 | Slasher Killer / Alien, A1/A2 | Hidden / roaming monster | Unique — reveal (divination family, NOT the same effect as D85: D85 asks a question, D94 shows a place) | Casting bones to read guidance is the diviner's trade, so the bones pointing at where the monster is now is obvious. |
| D95 | Ancestor Candle | Witch Doctor | Ward: light the candle at an anchor — that anchor is watched by the ancestors, and fake noises fail there for one phase | 2 | 1 phase; CD 10s | 10 | Ghost Curse, A5/A6 | Fake noise / taunts at that anchor | Unique — ward | Candles are lit to honour ancestors and ask their guidance, so a candle watching over a room is obvious. |
| D96 | River Stone | Witch Doctor | Ground: hold the stone — Sanity damage from dread is halved for one phase | 2 | 1 phase; CD 15s | 10 | Lovecraft, A5 | Dread / sanity drain | Unique — grounding | A smooth river stone is a grounding charm you hold to steady yourself, so holding one to take less dread damage is obvious. |
| D97 | Mask Token | Witch Doctor | Reveal: wear the mask and speak as an ancestor, once per haunt — the Director must answer one question truthfully | 1 | Instant; once per haunt | 15 | Ghost Curse, A6 | Hidden truth / spirit | Unique — reveal | Masks let the wearer speak as the ancestors in ceremony, so wearing the mask to ask the dead one true question is obvious. |
| D98 | Smoke Bundle | Witch Doctor | Reveal: burn the herbs and sweep the smoke over one anchor — fog and false overlays are swept off it, showing the true overlay | 2 | Instant; CD 15s | 10 | Lovecraft / Ghost Curse, A4 | False overlay / fake view | Unique — reveal | Burning herbs to smoke-cleanse a space is the folk purification everyone knows, so smoke clearing a false view is obvious. |
| D99 | Root Charm | Witch Doctor | Strength: the root gives one burst of strength — break a grapple, or push through one blocked anchor | 2 | Instant; CD 20s | 10 | Monster/Leviathan, A1/A8 | Grapple / blocked anchor | Unique — strength | Roots are folk medicine for strength and luck, so a root charm giving one burst of strength to break free is obvious. |
| D100 | Community Song Token | Witch Doctor | Heal: sing together in one room — restore +20 Sanity to every player in that room | 2 | Instant; CD 20s | 10 | Any, A6 Ritual | Group sanity drain / panic | Unique — group heal | Call-and-response song binds a community in healing, so singing together to steady the whole group is obvious. |
| D101 | Flat Map | Flat Earther | Reveal: unroll the flat disc map — it shows the house as a disc, and the map's edge is a dead zone the monster cannot cross for one phase | 1 | 1 phase; CD 30s | 10 | Alien / Slasher Killer, A1/A2 | Roaming monster | Unique — reveal (v2 notes D101+D102+D105 as one set — see Open locks) | The flat disc map is the central flat-earth image, so the edge of the map being a place the monster cannot cross is obvious. |
| D102 | Ice Wall Token | Flat Earther | Ward: raise an ice wall at a door anchor — nothing can pass through it for one phase | 2 | 1 phase; CD 10s | 10 | Zombies / Slasher Killer, A5/A9 | Monster at a door | Unique — ward (v2 set note, see Open locks) | The ice wall rings the edge of the disc world holding everything back, so an ice wall blocking a door is obvious. |
| D103 | Compass That Spins | Flat Earther | Reveal: the compass spins and settles pointing at the monster's real room for 8s | 3 | Reveal 8s; CD 15s | 10 | Lovecraft / Ghost Curse, A4 | Hidden monster | Unique — reveal | A compass behaving oddly is the flat-earther's evidence, so a compass that spins toward what is really there is obvious. |
| D104 | Level Water Bottle | Flat Earther | Reveal: pour level water on an anchor — if the surface stays level the room is real; if it ripples, a fake overlay is exposed | 2 | Instant; CD 15s | 10 | Lovecraft, A4/A6 | Fake view / fake wall | Unique — reveal; liquid form is the C4 §4 blessing liquid (Level Water, standard +30 Health / +20 Sanity / clear one curse) — see Open locks | Still water finding its level is the flat-earther's proof, so water that stays flat telling you a room is true is obvious. |
| D105 | Dome Sky Token | Flat Earther | Hide: the dome covers one room — everyone inside is hidden from the monster for 10s | 2 | Hide 10s; CD 20s | 15 | Slasher Killer / Alien, A1/A2 | Roaming monster | Unique — hide (v2 set note, see Open locks) | The dome holds the sun, moon and stars over the disc, so a dome over a room hiding everyone under it is obvious. |
| D106 | Telescope of Doubt | Flat Earther | Reveal: look through the telescope — see the monster's true form and its next node, even across the house, for 8s | 2 | Reveal 8s; CD 15s | 10 | Lovecraft / Alien, A4 | Fake view / distant monster | Unique — reveal | A telescope is used to question what is far away, so looking through it to see what is really there is obvious. |
| D107 | Airline Route Chart | Flat Earther | Reveal: the chart shows the monster's true route — predict the next node it will move to | 2 | Instant; CD 15s | 10 | Slasher Killer, A1/A2 | Roaming monster | Unique — reveal | Flight paths look curved on a globe but straight on a flat map, so a chart showing the monster's true straight route is obvious. |
| D108 | NASA Photo Doubt Stamp | Flat Earther | Reveal: stamp one captured photo or proof piece — the stamp proves whether it is real or a fake overlay | 2 | Instant; CD 15s | 10 | Lovecraft / Ghost Curse, A6 | Fake proof / fake view | Unique — reveal | Doubting space photos is the core flat-earth stance, so stamping a photo to test whether it is real is obvious. |
| D109 | Horizon Ruler | Flat Earther | Reveal: hold up the ruler — a straight horizon line exposes a fake wall or false room shape in front of you. Also the swung melee use (weapons master): every hit "measures" the monster — the Director shows the monster's next node to the whole group for 10s; a hit on a fake/decoy deals 30 and the fake dissolves. **USER-LOCKED 2026-11-10 (§3E): both uses — hold-up reveal flagged as a genuine guess (no rated-v2 row).** | 2 | Instant; CD 15s | 10 | Lovecraft, A5/A6 | Fake wall / false room | Unique — reveal | A straight horizon is the everyday evidence, so a straight edge showing what is really straight is obvious. |
| D110 | Truth Seeker Notebook | Flat Earther | Ward: write down what you saw — mark one anchor as checked, and fake noises and fake views fail at that anchor for one phase | 2 | 1 phase; CD 20s | 10 | Ghost Curse, A5/A6 | Fake noise / fake view at an anchor | Unique — ward | A notebook of alternative explanations is where you write down what is true, so a room you have checked staying checked is obvious. |
| D111 | Baphomet Sigil | Satanism | Ward: mark one room as claimed — monsters outside cannot enter it for one phase, but a monster already inside it gains +1 tier while the sigil holds (double-edged) | 2 | 1 phase; CD 10s | 15 | Demon, A5/A7 | Threshold monster | Ward family — v2 notes Pentagram / Baphomet / Leviathan Cross as one ward, build 1 (see Open locks) | A sigil claims a space, so marking a room as yours and keeping everything outside out is obvious. |
| D112 | Inverted Cross Token | Satanism | Banish: turn the symbol upside down to push a spirit out of a room — banishes weak spirits, pushes a stronger monster back one node | 2 | Instant; CD 30s | 20 | Demon / Ghost Curse, A6 | Spirit in a room | Unique — banish (weaker than Crucifix D01) | An inverted cross rejects Christian authority, so turning a symbol upside down to push a spirit back is obvious. |
| D113 | Black Candle | Satanism | Reveal: light the candle — its flame bends toward the real monster's room and burns down over one phase | 2 | 1 phase; CD 15s | 10 | Lovecraft / Ghost Curse, A4 | Hidden monster | Unique — reveal | A black candle's flame pointing at what is really there is the ritual image everyone knows, so following the flame is obvious. |
| D114 | Leviathan Cross | Satanism | Ward: hold a threshold — block a curse from spreading through one door/window anchor for one phase | 2 | 1 phase; CD 10s | 10 | Ghost Curse / Historical, A5 | Curse spread / threshold monster | Ward family — v2 duplicate note, see Open locks | The cross with infinity loops never ends, so a ward that holds a line without breaking is obvious. |
| D115 | Book of Rebellion | Satanism | Reveal: read the book — it reveals the haunt's true genre, once per haunt | 1 | Instant; once per haunt | 10 | Any, A6 Ritual | Hidden genre / unknown haunt | Unique — reveal | A book of questioning authority exists to learn the truth, so reading it to learn what haunt you are really in is obvious. |
| D116 | Goat Horn | Satanism | Lure: blow the horn — a loud call pulls the monster to your node, away from your teammates | 2 | Instant; CD 20s | 15 | Slasher Killer / Demon, A1/A2 | Roaming monster | Unique — lure | A horn call draws attention to the blower, so blowing it to pull the monster onto yourself is obvious — and risky on purpose. |
| D117 | Pentagram Pendant | Satanism | Ward: the pendant blocks one curse grab, then burns out and is spent | 2 | Until used; CD 10s | 10 | Demon / Ghost Curse, A5 | Curse grab | Ward family — v2 duplicate note, see Open locks; necklace form uses C4 §3 standard necklace effect when worn as a necklace | A five-pointed star is the classic protection symbol, so a pendant that blocks one curse is obvious. |
| D118 | Altar Chalice | Satanism | Bargain: offer the chalice to a monster or trickster — safe passage or one clue, but the Director may twist the bargain and you pay the cost either way | 2 | Instant; CD 30s | 20 | Demon / Fantasy Magic, A7/A8 | Trickster / bargain monster | Unique — bargain; liquid form is the C4 §4 blessing liquid (Altar Chalice Wine / Black Water, standard effect) — see Open locks | A chalice is offered up in ritual as a symbol of indulgence and self, so offering a cup to bargain is obvious. |
| D119 | Serpent Token | Satanism | Reveal: ask the serpent one question — the Director answers truthfully, but the knowledge costs 20 Sanity and the question is spent for the haunt | 1 | Instant; once per haunt | 20 | Lovecraft / Demon, A4/A6 | Hidden truth | Unique — reveal (priced question, NOT the same effect as D85/D97: those are free questions, this one costs 20 Sanity) | The serpent in Eden offered knowledge for a price, so a token that buys one true answer at a cost is obvious. |
| D120 | Individualist Creed Card | Satanism | Buff: stand on your own — clear one fear/panic effect on yourself and gain +1 Knowledge for one phase | 2 | 1 phase; CD 15s | 10 | Any, A6 Ritual | Panic / fear | Unique — self-buff | Modern Satanism is individualism and personal responsibility, so a card that steadies only yourself is obvious. |
| D121 | Zodiac Wheel | Astrology | Reveal spell: spin the wheel and the Director names which player the monster will hunt next. | 2 | Reveal lasts 8–10s / 15s cooldown | 10 | Lovecraft / Ghost Curse, A4 Possessor | Hidden / roaming monster | Unique | Everyone knows the zodiac is a wheel of twelve signs that says what is coming for you. |
| D122 | Birth Chart | Astrology | Reveal spell: the chart shows one player's hidden trait to the whole group — true or false, as the Director chooses. | 2 | Instant / 15s cooldown | 10 | Lovecraft, A4 Possessor | Possessor / hidden traitor | Unique — NOT a reskin of Tarot: this reveals a player's trait, Tarot predicts a node | A birth chart is read to reveal who someone really is, so players expect it to expose a hidden self. |
| D123 | Crystal Ball | Astrology | Reveal spell: gaze into the ball and see the monster's current node on the map for 8–10s. | 2 | Reveal 8–10s / 15s cooldown | 10 | Lovecraft, A4 Possessor | Hidden monster | Unique | A crystal ball is the classic fortune-telling tool for seeing what you cannot see. |
| D124 | Moon Phase Token | Astrology | Set the haunt's moon phase for one round, changing which monster powers are strong that round. | 1 | 1 round / — | 15 | Vampire / Werewolves, A1 Powerful Roamer | Moon-powered monster (werewolf) | Unique | Moon phases are cycles of growth and release, so players understand the moon changes what is strong tonight. |
| D125 | Mercury Retrograde Charm | Astrology | The monster's whispers and fake-teammate messages come out garbled and unreadable for one phase. | 2 | 1 phase / 15s cooldown | 10 | Ghost Curse, A4 Possessor | Fake-teammate taunt / whisper | Unique | Mercury retrograde is blamed for communication breakdowns, so players get that it breaks messages. |
| D126 | Tarot Card Token | Astrology | Reveal spell: draw a card to predict the monster's next node — the prediction is true OR false, and the player must judge which. **Preserved from C4 §2.1 starter table (D138* corrected to D126).** | 3 | Instant / 15s cooldown | 10 | Lovecraft / Ghost Curse, A4 Possessor | Hidden monster / fake view | Unique — the gamble reveal; Equation Notebook D136 is the certain version, Tarot is the risky one | Tarot is read for guidance through archetypal images, so players know a draw gives a clue they have to interpret. |
| D127 | Star Map | Astrology | Reveal spell: the map shows which rooms the monster has already visited, drawn as a constellation path. | 2 | Instant / 15s cooldown | 10 | Lovecraft, A11 Living House | Living house / hidden monster | Unique | A star map links stars to signs and houses, so players read it as a map of where something has been. |
| D128 | Amethyst Crystal | Astrology | Bless spell: holding the crystal halves sanity damage from dread for one phase. | 2 | 1 phase / 15s cooldown | 10 | Any — sanity-drain haunts, A5 Curse/Environment | Dread / sanity drain | Unique | Amethyst is known as the calm-and-intuition crystal, so players reach for it when they need to stay calm. |
| D129 | House Token | Astrology | Ward spell: claim one room as yours — the monster cannot enter that room's anchor for 30s. | 2 | 30s / 10s cooldown | 10 | Ghost Curse, A5 Curse/Environment | Threshold monster | Related to Bunker Key D156, NOT a reskin: House Token wards one anchor, Bunker Key locks a whole room for 1 use | The twelve houses govern areas of life like home, so players understand claiming a house as protected ground. |
| D130 | Comet Token | Astrology | Omen: show the comet and the Director must announce the haunt's next event one round early. | 1 | Announcement immediate / — | 15 | Lovecraft, A6 Ritual/Banish/Proof | Hidden event / omen | Unique | Comets are read as omens of change, so players know a comet means something is coming and should be announced. |
| D131 | Telescope | Atheism / Science | Reveal spell: from the Starting Hall, see a distant anchor's hidden item or monster without going there. **Preserved from C4 §2.2 defining item (D141* corrected to D131).** | 2 | Reveal 8–10s / 15s cooldown | 10 | Alien, A12 Hive Mind | Hidden monster / hidden item | Unique | A telescope reveals distant things, so players know to point it at what is far away to see it. |
| D132 | Periodic Table Card | Atheism / Science | Test one thing: hold the card up and the Director must answer true or false whether an object or claim in the room is real. | 2 | Instant / 15s cooldown | 10 | Lovecraft, A6 Ritual/Banish/Proof | Fake view / false claim | Unique | The periodic table organizes elements by their properties, so players treat it as the test for what something really is. |
| D133 | Lab Coat Token | Atheism / Science | Worn protection: the coat blocks one spray or splash attack (spit, acid, spray) completely. | 2 | Passive until used / — | 0 (not a spell) | Zombies / Alien, A3 Swarm | Spitter / ranged spray monster | Unique | A lab coat is protective clothing in a laboratory, so players know it is what you wear against splashes. |
| D134 | Fossil Token | Atheism / Science | Hold the fossil up and prove one Director claim in the room false — the lie is exposed to the whole group. | 2 | Instant / 15s cooldown | 10 | Lovecraft / Ghost Curse, A4 Possessor | Lying spirit / fake view | Unique | Fossils are evidence of life long before humans, so players know a fossil is proof that settles an argument. |
| D135 | Microscope Slide | Atheism / Science | Reveal spell: zoom in on the monster and show its weak point — the next hit on it deals double damage. | 2 | Weak point shown 10s / 15s cooldown | 10 | Robots Future, A9 Timer Bomb | Armoured / hidden-weak-point monster | Unique | A microscope reveals a world too small for the eye, so players know it finds the small detail that matters. |
| D136 | Equation Notebook | Atheism / Science | Calculate the monster's next node with certainty — a true prediction, once per haunt. | 1 | Instant / — | 15 | Lovecraft, A4 Possessor | Roaming monster | Unique — the certain prediction; Tarot D126 is the gamble version with 3 uses | Written equations model how the world works, so players trust a worked-out answer over a guess. |
| D137 | DNA Helix | Atheism / Science | Reveal spell: the helix shows one player's true identity, exposing a traitor or a copy. | 1 | Instant / — | 15 | Any, A7 Hidden Traitor | Traitor / mimic | Unique | DNA is the code of life, so players know it is the thing that proves who someone really is. |
| D138 | Rocket Token | Atheism / Science | Escape: break a grab or hold and move to a neighbouring node in one burst — the monster cannot follow that move. Also a weapon (weapons master): 30 damage on a direct hit, knockback one node, splash 10 to supporting monsters at the same node; 10 rockets, one rocket spent either way. **USER-LOCKED 2026-11-10 (§3E).** | 1 | Instant / — | 15 | Slasher Killer, A1 Powerful Roamer | Grab / chase | Unique | Rockets carry people beyond Earth through engineering, so players know a rocket means a fast escape. |
| D139 | Skeptic's Magnifier | Atheism / Science | Demand evidence: cancel one taunt or whisper outright — the monster's taunt fails and deals no sanity damage. | 3 | Instant / 15s cooldown | 10 | Ghost Curse, A4 Possessor | Taunt / whisper | Unique | Skepticism demands evidence before belief, so players know the magnifier is for refusing a claim without proof. |
| D140 | Big Bang Token | Atheism / Science | Detonate a flash of light that reveals all hidden players and monsters in the room for 10s. | 1 | 10s / — | 15 | Alien / Lovecraft, A12 Hive Mind | Hidden / hive monster | Unique | The Big Bang is the universe expanding from a flash of light, so players know it lights up everything at once. |
| D141 | E-Meter Cans | Scientology | Hold both cans and the Director must answer one question truthfully — but the holder cannot move while holding them. **Preserved from C4 §2.2 defining item (D151* corrected to D141).** | 2 | Answer immediate, holder still while asking / 20s cooldown | 15 | Lovecraft, A6 Ritual/Banish/Proof | Hidden truth | Unique — the still truth-ask; Whistleblower File D157 is the mobile 1-use version | Auditing with cans is how a person is questioned about past experiences, so players know holding them means a truthful answer. |
| D142 | Auditing Notebook | Scientology | Replay: force the Director to repeat its last statement word for word, revealing whether it changed — a lie detector for one statement. | 2 | Instant / 15s cooldown | 10 | Any, A7 Hidden Traitor | Lying spirit / traitor | Unique | Auditing sessions record questions and responses, so players know the notebook is the record you check a story against. |
| D143 | ARC Triangle | Scientology | Link three players for one phase: damage dealt to one of them is split evenly between all three. | 1 | 1 phase / — | 15 | Any — teamwork haunts, A3 Swarm | Heavy single-target damage | Unique | Affinity, Reality, and Communication form a triangle of understanding, so players know the triangle links people together. |
| D144 | Bridge Chart — **DROPPED 2026-11-10** | Scientology | Read the map ahead: reveal how many rounds remain and what the next round's boss is. | 1 | Instant / — | 15 | Any | Unknown boss / next round | Unique | The Bridge maps levels toward spiritual freedom, so players know the chart shows the path and what comes next. |
| D145 | Dianetics Book | Scientology | Read a passage and clear one affliction from the holder. | 1 | Instant / — | 10 | Ghost Curse / Demon, A6 Ritual/Banish/Proof | Affliction / curse | Unique | Dianetics is the foundational text about clearing engrams that cause illness, so players know reading it clears something wrong. |
| D146 | Sea Org Uniform Token | Scientology | Wear the uniform and hold formation: the wearer cannot be panicked for one phase. | 2 | 1 phase / 15s cooldown | 10 | Zombies, A3 Swarm | Panic / sanity drain | Unique | A naval-style uniform marks a disciplined religious order, so players know it means holding your ground. |
| D147 | Clear Bracelet | Scientology | The bracelet blocks one mind effect on the wearer — one possession attempt, whisper, or taunt — then the use is spent. | 2 | Passive until used / — | 10 | Ghost Curse, A4 Possessor | Possession / whisper | Related to Scientology Cross D150, NOT a reskin: the bracelet blocks any one mind effect, the Cross blocks one possession attempt and burns out | Clear means free from the reactive mind, so players know the bracelet is what keeps your mind your own. |
| D148 | Thetan Token — **DROPPED 2026-11-10** | Scientology | The immortal spirit persists: while downed, the player may whisper one clue to a teammate. | 1 | While downed / — | 0 (not a spell) | Any | Downed silence | Unique | A thetan is the immortal spirit, so players know the spirit can still speak even when the body is down. |
| D149 | Purification Sauna Token | Scientology | Purge: clear one poison, infection, or rot from the holder. | 2 | Instant / 20s cooldown | 10 | Zombies, A3 Swarm | Rot / infection | Unique | The Purification Rundown uses sauna and vitamins to purge the body, so players know it cleans something out of you. |
| D150 | Scientology Cross | Scientology | Ward: the cross blocks one possession attempt, then burns out and is discarded. | 1 | Passive until used / — | 10 | Ghost Curse / Demon, A4 Possessor | Possession | Related to Clear Bracelet D147, NOT a reskin (see D147) | The eight-pointed cross symbolizes the eight dynamics of existence, so players know it is the protective symbol of the belief. |
| D151 | Tinfoil Hat | Conspiracy Theorist | The hat blocks one mind-read or whisper — but the wearer is louder and easier for the monster to spot while wearing it. | 2 | Passive until used / — | 10 | Alien / Ghost Curse, A12 Hive Mind | Mind-read / whisper | Unique | A foil hat is the famous joke image for blocking mind control, so players know it stops rays getting into their head. |
| D152 | Red String Board | Conspiracy Theorist | Pin the board at a table anchor and it shows which rooms the monster has already visited. | 2 | Instant / 15s cooldown | 10 | Lovecraft, A11 Living House | Hidden monster path | Unique | A board linking photos with red string maps a hidden conspiracy, so players know it shows the pattern of where something has been. |
| D153 | Black Helicopter Token | Conspiracy Theorist | Call in the helicopter: see the monster's current node from above, from anywhere in the house, for 8s. | 2 | Reveal 8s / 15s cooldown | 10 | Slasher Killer, A1 Powerful Roamer | Roaming monster | Unique | Black helicopters mean secret government surveillance from above, so players know it watches from the sky. |
| D154 | Hidden Camera Token | Conspiracy Theorist | Place the camera at an anchor: if the monster passes it, the whole group sees its true form and gets a ping. | 2 | Until triggered or round ends / 15s cooldown | 10 | Slasher Killer, A2 Returning Killer | Returning killer | Unique | A hidden camera catches what is supposedly hidden, so players know it is set to catch the monster passing by. |
| D155 | Coded Message Decoder | Conspiracy Theorist | Decode one Director message: reveal whether a clue or taunt is true or a plant. | 3 | Instant / 15s cooldown | 10 | Any, A7 Hidden Traitor | False clue | Unique — tests a MESSAGE; Periodic Table D132 tests an object or claim in the room | Secret codes are read into ordinary messages, so players know the decoder is for checking whether a message means what it says. |
| D156 | Underground Bunker Key | Conspiracy Theorist | Lock one whole room as a bunker for 30s — the monster cannot enter, and players inside recover +10 sanity. | 1 | 30s / — | 15 | Zombies, A3 Swarm | Swarm wave | Related to House Token D129, NOT a reskin: Bunker Key locks a whole room for 1 use, House Token wards one anchor for 2 uses | A bunker key means preparation for a hidden catastrophe, so players know it is the lock-the-door-and-wait item. |
| D157 | Whistleblower File | Conspiracy Theorist | Show the leaked file and the Director must answer one question truthfully — and the holder can keep moving. | 1 | Answer immediate / — | 15 | Lovecraft, A6 Ritual/Banish/Proof | Hidden truth | Unique — the mobile truth-ask; E-Meter Cans D141 are the still version with 2 uses | Leaked files are prized as proof, so players know showing the file forces the truth out. |
| D158 | Chemtrail Sample | Conspiracy Theorist | Throw the sample at a monster to reveal whether it is real or a Director fake, once per haunt. **Preserved from C4 §2.2 defining item (D168* corrected to D158).** | 1 | Instant / — | 10 | Alien, A12 Hive Mind | Fake / hive mimic | Unique | A chemtrail sample is supposed residue of secret spraying, so players know throwing it tests what the thing really is. |
| D159 | Deep State Badge | Conspiracy Theorist | Flash the badge: one supporting monster or servant stands down and does nothing for 10s. | 2 | 10s / 20s cooldown | 15 | Any, A7 Hidden Traitor | Supporting monster / traitor's servant | Unique | A shadow government is supposed to give orders from behind the scenes, so players know flashing the badge pulls rank. |
| D160 | Truth Frequency Radio | Conspiracy Theorist | Broadcast: every player hears the same true clue at once, defeating asymmetric fake views for that one clue. | 2 | Instant / 20s cooldown | 15 | Lovecraft / Ghost Curse, A4 Possessor | Fake views / asymmetric lies | Unique | Alternative radio spreads explanations outside the mainstream, so players know the broadcast is the one message everyone hears together. |
| D161 | Baal Idol Statue | BAAL-lance | Bargain (Lure): place the idol at an anchor — the monster is drawn to that anchor for 1 phase, and leaves your room alone. | 2 | 1 phase / 30s cooldown | 20 | Demon / A7 Hidden Traitor | Powerful Roamer hunting your room | Unique | Everyone knows an idol is an offering left out to draw a god's attention to itself instead of to you. |
| D162 | Golden Calf Token | BAAL-lance | Bargain (Greed): hold the calf up and take one extra item from the room, but the monster gets +1 speed tier for 1 phase — wealth at a price. | 2 | 1 phase speed rise / 30s cooldown | 20 | Demon / A8 Race/Treasure | Any monster, while looting | Unique | Everyone knows the golden calf story: worshipping wealth gets you the gold and gets you punished for it. |
| D163 | Baal Altar Token | BAAL-lance | Ward: set the altar at a door/mirror/window anchor — no monster can pass that anchor for 1 phase. | 2 | 1 phase / 10s cooldown | 10 | Demon / A5 Curse/Environment | Threshold monster | Unique | Everyone knows an altar marks a sacred spot nothing unholy crosses. |
| D164 | Storm Lightning Token | BAAL-lance | Strike: call one bolt of lightning at a monster in camera view — 30 damage and a 6s stun, and the bolt silences the monster's noise sense. **USER-LOCKED 2026-11-10 (§3E):** 6s + silence inherited from E07 Zeus Thunderbolt via the reskin claim (rated v2 L356) — the 6s is E07's value, not D164's own. History: was 25 damage + 2s stun. **Uses lock (USER-LOCKED 2026-11-10): base uses 2 stands (L0 2 / L1 3 / L2 4 / L3 5); the weapons master's 10 bolts is durability, a different quantity — both stand.** | 2 | Instant / 25s cooldown | 0 (weapon, not a spell) | Demon / A1 Powerful Roamer | God/demon boss | Reskin of E07 Zeus Lightning — same effect, same uses; build E07 first | Everyone knows Baal the storm god threw lightning, so a storm token throws lightning. |
| D165 | Mammon Coin | BAAL-lance | Bargain: flip the coin to buy a 30s ceasefire — the monster will not enter your room for 30s. | 2 | 30s / 30s cooldown | 20 | Demon / A1 Powerful Roamer | Any roamer | Canonical for D13 Coin-fortune group (Lakshmi Coin D17, Sadaqah Coin D30, I Ching Coins D85 — same job, different visual) | Everyone knows Mammon is wealth as a master you can pay off, and a coin buys a little peace. |
| D166 | Balanced Ledger | BAAL-lance | Bless (Balance): the next damage or sanity hit to one player is split evenly across the whole party for 1 phase. | 2 | 1 phase / 15s cooldown | 10 | Any / A1 Powerful Roamer | Heavy-hit boss | Unique | Everyone knows a balanced ledger spreads the numbers so no single line takes the whole loss. |
| D167 | Profit Scale | BAAL-lance | Reveal (Truth test): weigh the monster in view — the scale tips to show whether it is real or a Director fake. | 2 | Instant reveal / 15s cooldown | 10 | Ghost Curse / A4 Possessor | Fake monster / fake view | Unique | Everyone knows scales weigh what is real against what is not, so a profit scale weighs a monster the same way. |
| D168 | Quarterly Earnings Report | BAAL-lance | Reveal (Forecast): read the report to predict the monster's next node, shown in AR for 10s. | 2 | 10s / 15s cooldown | 10 | Ghost Curse / A4 Possessor | Hidden monster | Same job as Tarot D138 (Reveal), different visual — build Tarot first | Everyone knows an earnings report is a forecast of where things are heading, so it forecasts where the monster is heading. |
| D169 | Spreadsheet Token | BAAL-lance | Bless (Balance): set every player's Sanity to the party average — the books balance across the group. | 2 | Instant / 20s cooldown | 10 | Lovecraft / A5 Curse/Environment | Sanity-drain haunt | Unique | Everyone knows a spreadsheet evens out the columns, so it evens out the group's sanity. |
| D170 | Stock Ticker Tape | BAAL-lance | Reveal: the tape shows who the monster is currently hunting, visible to the whole party for 10s. | 2 | 10s / 15s cooldown | 10 | Slasher Killer / A2 Returning Killer | Returning killer, hidden target | Unique | Everyone knows a ticker tells you what the market is chasing, so it tells you who the monster is chasing. |
| D171 | Red Campaign Cap | MAGA | Taunt (Rally point): wear the cap and the monster targets YOU instead of the weakest teammate for 1 phase. | 2 | 1 phase / 20s cooldown | 10 | Slasher Killer / A1 Powerful Roamer | Roamer targeting a weak player | Unique | Everyone knows the red cap is the most visible thing in a crowd, so wearing it makes you the thing the monster sees first. |
| D172 | Rally Flag | MAGA | Bless (Rally): plant the flag at an anchor — every player at that anchor recovers +20 Sanity. | 2 | Instant / 15s cooldown | 10 | Ghost Curse / A5 Curse/Environment | Sanity drain | Unique | Everyone knows a rally flag is where the crowd gathers and steadies itself, so planting it steadies the group. |
| D173 | Golden Tower Token | MAGA | Bargain: offer the tower token and the monster leaves your room for 1 phase — you bought safe passage. | 2 | 1 phase / 30s cooldown | 20 | Demon / A8 Race/Treasure | Roamer in your room | Unique | Everyone knows a gold tower is wealth used to buy your way out of trouble. |
| D174 | America First Banner | MAGA | Ward: hang the banner at an anchor — that room becomes a safe rally point for 1 phase, visible to all players through walls. | 2 | 1 phase / 10s cooldown | 10 | Ghost Curse / A5 Curse/Environment | Threshold monster | Unique | Everyone knows a banner marks home ground, so hanging it marks a room as ours and safe. |
| D175 | Border Wall Brick | MAGA | Ward: raise a wall at a door anchor — no monster can pass that door for 1 phase. | 2 | 1 phase / 10s cooldown | 10 | Historical / A5 Curse/Environment | Threshold monster / charger | Unique | Everyone knows a wall brick is for keeping something out, so a wall brick keeps the monster out. |
| D176 | Patriot Eagle Token | MAGA | Rally: the eagle screeches — every player is called to your anchor, and the monster is stunned 10s. **USER-LOCKED 2026-11-10 (§3E).** History: was 2s stun. **Uses lock (USER-LOCKED 2026-11-10): base uses 2 stands (L0 2 / L1 3 / L2 4 / L3 5); the weapons master's 10 throws is durability, a different quantity — both stand.** | 2 | Instant, stun 10s / 20s cooldown | 15 | Slasher Killer / A1 Powerful Roamer | Scattered party vs roamer | Unique | Everyone knows the eagle's screech is a call that gathers Americans, so it gathers the party and startles the monster. |
| D177 | Rally Air Horn | MAGA | Lure (Decoy): blast the horn at a far anchor — the monster investigates the horn's node, not you; whole-house noise. | 2 | Instant / 20s cooldown | 15 | Slasher Killer / A2 Returning Killer | Returning killer | Unique | Everyone knows an air horn is the loudest thing at a rally, so blasting it pulls every eye — and the monster — to the noise. |
| D178 | Fake News Stamp | MAGA | Reveal: stamp one AR view as fake — the true view shows for 10s, countering a fake monster or fake wall. | 2 | 10s / 15s cooldown | 10 | Lovecraft / A4 Possessor | Fake view / fake wall | Unique | Everyone knows "fake news" means calling out something false, so the stamp calls out a false view. |
| D179 | Drain the Swamp Bucket | MAGA | Cleanse: drain the room you are in — clear one curse/affliction from that room. | 2 | Instant / 20s cooldown | 10 | Ghost Curse / A5 Curse/Environment | Cursed room | Unique | Everyone knows draining the swamp means clearing out what is rotten, so the bucket clears what is rotten from a room. |
| D180 | Tax Cut Document | MAGA | Bless (Cut): present the document — the next spell cast by a teammate costs 0 Sanity. | 2 | Next cast / 15s cooldown | 0 (the buff itself costs nothing; the cut is the point) | Any / A6 Ritual/Banish/Proof | Sanity-drain pressure | Unique | Everyone knows a tax cut means you pay less, so the document means your teammate pays less sanity. |
| D181 | Rainbow Flag | LGBTQ+ | Ward: plant the flag at an anchor — no player in that room is targeted by the monster for 1 phase. | 2 | 1 phase / 10s cooldown | 10 | Ghost Curse / A5 Curse/Environment | Roamer | Unique (shares the pride-safety family with D187, different effect — see open locks) | Everyone knows the rainbow flag marks a place where you are safe to be yourself, so planting it marks a room the monster leaves alone. |
| D182 | Pride Pin | LGBTQ+ | Reveal (Visibility): pin it on — your symbol is visible to all teammates through walls for 1 phase, so nobody loses you. | 3 | 1 phase / 15s cooldown | 10 | Ghost Curse / A4 Possessor | Separation / hidden player | Unique | Everyone knows a pride pin is worn to be seen, so it makes you seen by your team through walls. |
| D183 | Chosen Family Photo | LGBTQ+ | Heal: show the photo to a teammate in view — they recover +20 Sanity, steadied by chosen family. | 2 | Instant / 20s cooldown | 10 | Ghost Curse / A6 Ritual/Banish/Proof | Panicked teammate | Unique | Everyone knows chosen family is who steadies you when blood family does not, so the photo steadies a teammate. |
| D184 | Ally Ribbon | LGBTQ+ | Bless: tie the ribbon on a teammate — they gain +1 Might for 1 phase, because an ally has their back. | 2 | 1 phase / 15s cooldown | 10 | Any / A1 Powerful Roamer | Weak teammate vs boss | Unique | Everyone knows an ally ribbon means someone outside the community stands with you, so it lends a teammate strength. |
| D185 | Stonewall Brick Token | LGBTQ+ | Reveal (Truth test): throw the brick at a monster or view — it reveals whether it is real or a Director fake. | 2 | Instant / 15s cooldown | 10 | Lovecraft / A4 Possessor | Fake monster / fake view | Unique | Everyone knows the Stonewall brick was thrown back at what was attacking the community, so throwing it tests what is really attacking you. |
| D186 | Equality Ring | LGBTQ+ | Bless (Bond): the ring binds two players — damage or sanity hits to one are split between the pair for 1 phase. | 2 | 1 phase / 15s cooldown | 10 | Any / A1 Powerful Roamer | Heavy-hit boss | Same job family as Balanced Ledger D166 (split damage), pair version not group version — build D166 first | Everyone knows a ring binds two people together, so it binds two players so neither takes a hit alone. |
| D187 | Safe Space Sign | LGBTQ+ | Ward: hang the sign on a door — that room is a safe room, and Sanity recovers +2 per 10s for everyone inside for 1 phase. | 2 | 1 phase / 10s cooldown | 10 | Lovecraft / A5 Curse/Environment | Sanity drain | Unique (shares the pride-safety family with D181, different effect — see open locks) | Everyone knows a safe space sign means you can breathe here without judgment, so the room lets sanity come back. |
| D188 | Drag Crown | LGBTQ+ | Lure (Disguise): the crown transforms your AR appearance — a sight-hunting monster mistakes you for another player for 1 phase. | 2 | 1 phase / 20s cooldown | 15 | Alien / A1 Powerful Roamer | Sight-hunting monster | Unique | Everyone knows drag is transformation and performance, so the crown transforms how the monster sees you. |
| D189 | Coming Out Letter | LGBTQ+ | Reveal: read the letter aloud — the hidden traitor's mark is shown to you alone for 10s. | 1 | 10s / 15s cooldown | 10 | Ghost Curse / A7 Hidden Traitor | Hidden traitor | Unique | Everyone knows coming out is telling a hidden truth out loud, so the letter tells a hidden truth out loud. |
| D190 | Community Center Key | LGBTQ+ | Tool: unlock one locked door or blocked path free, no key or ritual needed. | 2 | Instant / 15s cooldown | 10 | Monster/Leviathan / A8 Race/Treasure | Locked door / labyrinth block | Overlap with Ganesh Statue D11 (clears a locked door free) — see open locks | Everyone knows a community center key opens the door to somewhere you belong, so it opens a locked door. |
| D191 | Protein Shaker | Gymbro | Bless (Stamina): shake and drink — your next crossing makes no noise, a silent run once. | 3 | Next crossing / 15s cooldown | 0 (drink, not a spell) | Slasher Killer / A2 Returning Killer | Noise-hunting monster | Unique | Everyone knows a protein shake is the post-workout refuel, so drinking it refuels you for one quiet, steady run. |
| D192 | Pre-Workout Scoop | Gymbro | Bless (Burst): take the scoop — your next channel completes instantly, then crash: your channels take 50% longer for the next phase. | 2 | Next channel instant, 1 phase crash / 20s cooldown | 0 (drink, not a spell) | Zombies / A3 Swarm | Swarm chase | Unique | Everyone knows pre-workout gives you a burst and then a crash, so the scoop gives a burst and then a crash. |
| D193 | Lifting Belt | Gymbro | Support: while worn, carry a downed teammate to the Hall or a safe room with no channel-time penalty — each carry is one use. | 2 | Per carry / 15s cooldown | 0 (worn gear, not a spell) | Zombies / A3 Swarm | Downed teammate | Unique | Everyone knows a lifting belt is what lets you carry heavy weight, so it lets you carry a teammate and keep using your hands. |
| D194 | Gym Bag Token | Gymbro | Tool: the packed bag holds one extra item — +1 equipment slot for 1 phase. | 2 | 1 phase / 15s cooldown | 0 (gear, not a spell) | Any / A8 Race/Treasure | Inventory pressure | Unique | Everyone knows a gym bag is the extra pocket you pack for the stuff that does not fit, so it holds one extra item. |
| D195 | Mirror Selfie Token | Gymbro | Reveal: take the selfie at a mirror anchor — the true reflection shows for 10s. | 2 | 10s / 15s cooldown | 10 | Lovecraft / A4 Possessor | Mirror monster | Partial overlap with Bagua Mirror D81 (reveal true reflection, no deflect) — see open locks | Everyone knows a mirror selfie is how you check how you really look, so it checks how the mirror really looks. |
| D196 | PR Plate | Gymbro | Weapon: throw the plate — 15 damage and the monster staggers 3s, but it is loud (whole-house noise). | 2 | Instant, stagger 3s / 20s cooldown | 0 (weapon, not a spell) | Slasher Killer / A1 Powerful Roamer | Charging monster | Unique | Everyone knows a PR plate is the heaviest thing you have ever lifted, so throwing it hits the hardest and makes the most noise. |
| D197 | Chalk Hands | Gymbro | Tool (Grip): chalk your hands — your held item cannot be knocked or stolen from your hand for 1 phase. | 2 | 1 phase / 15s cooldown | 0 (gear, not a spell) | Zombies / A3 Swarm | Goblin steal / disarming monster | Unique | Everyone knows chalk is for grip, so chalked hands do not drop what they are holding. |
| D198 | Meal Prep Box | Gymbro | Heal: eat a prepped meal — restore +30 Health. | 2 | Instant / 20s cooldown | 0 (food, not a spell) | Any / A6 Ritual/Banish/Proof | Low Health / downed teammate | Generic-food form of the heal job — same numbers as the blessing-liquid heal half, food visual | Everyone knows a meal prep box is planned food for recovery, so eating it recovers you. |
| D199 | Spotter Handshake | Gymbro | Bless (Catch): shake a teammate's hand — the next time that teammate would go down, they stay up at 10 Health instead, once. | 1 | Until triggered or 1 phase / 30s cooldown | 10 | Monster/Leviathan / A1 Powerful Roamer | Boss heavy hit | Unique | Everyone knows a spotter is there to catch a failed lift, so the handshake catches a teammate's failed moment. |
| D200 | Pump Token | Gymbro | Bless: the pump — gain +1 Might for 1 phase. | 2 | 1 phase / 15s cooldown | 10 | Demon / A1 Powerful Roamer | Damage race vs boss | Unique | Everyone knows the pump is blood rushing to the muscle and feeling stronger, so the token makes you stronger for a phase. |
| D294 | Spicy Pocket Sand | Sikh | Thrown powder (cayenne + paprika + salt + sand) — shotgun spread across up to 3 monsters in camera view (10 damage on the hit) + damage over time (10/tick, 3 ticks over 30s; 40 total per target). **USER-LOCKED 2026-11-10:** the Sikh projectile, acting like the Pocket Fent (D292). Numbers DRAFT, mirroring D292. | 3 (+1/level) | DoT 30s / 15s cooldown | 10 | Any / A1 Powerful Roamer | Grouped monsters | Unique — Pocket Fent (D292) mechanics, Sikh spice reskin | Everyone knows pocket sand — a handful of grit in the eyes — and a langar kitchen is full of spice. |

## Open locks (consolidated from the five parts — user to lock)
- **Genuine guesses:** buffs built from the significance sentence alone, no v2 row or haunt source — Part 1: D05, D08, D10, D26 (numbers/drawback); Part 2: D42, D43, D45, D48, D49, D51, D52, D53, D55, D56, D59, D60, D74, D77, D80 (D43, D49, D59, D60, D80 in this list are DROPPED 2026-11-10 — see their rows); Part 3: D84, D86, D87, D89, D90, D103, D106–D110, D112, D114, D116, D120; Part 4: 24 items with no rated-v2 row; Part 5: D167, D169, D170, D178, D180, D182, D184, D186, D194, D197, D199.
- **Overlap / reskin calls:** coin-fortune family D17/D30/D165 — full reskins or distinct bargains? (D175 removed: D175 is Border Wall Brick, not a coin — USER-LOCKED 2026-11-10.) Counting beads D14/D21, bell-call D09/D39, endless light D03/D65, Hamsa D66/Star of David D62 vs Mezuzah, Prayer Flag D75 (Mezuzah reskin vs room blessing), give-to-gain D47/D17/D30, Tarot D126 vs Equation (gamble vs certain), E-Meter vs Whistleblower File, House Token vs Bunker Key, Clear Bracelet vs Scientology Cross, D181 vs D187 pride-safety split, D190 vs Ganesh D11 (both unlock a door free), D195 vs Bagua D81, D186 vs D166, D168 vs Tarot D126, D161 vs D162 (two Bargain idols in one belief), Storm Lightning D164 vs Zeus Lightning E07, Flat Earther six Reveal items (D101–D110 pile-up), divination overlap D85/D94/D97/D115/D119.
- **Respect / framing:** D29 Hijab Veil buff framing; D39 Gurdwara Bell — v2 suggests swapping for a nagara drum; D97 "Mask Token" vs "Ceremonial Mask", D99 "Root Charm" vs "High John Root", D115 "Book of Rebellion" vs "Satanic Bible" (class names used).
- **Mechanics:** affinity rounding (2 uses +10% = 2.2 — supersedes the old +30%/2.6 note); necklace-form items D83/D117 — castable buff vs C4 standard necklace effect, do both coexist? Liquid-form D104/D118 — item buff vs C4 blessing-liquid standard effect; D111 double edge (sigil strengthens a monster already inside the claimed room); Moon Phase Token's undefined power shift; Comet Token needs a C3 Director-side rule; Thetan Token bends the downed-silence rule (D148 DROPPED 2026-11-10 — moot); two 0-Sanity passive items (Lab Coat D133, Thetan D148 — D148 DROPPED 2026-11-10) — does every item need to cost Sanity? D88 glow downside kept (without it the peach is the strongest heal in the game).
- **Assets:** D193 Lifting Belt still has no free 3D model (gap-fill open).
- **What this table does NOT do:** it does not lock any final ability (user locks), does not change the 24 starter-table buffs, does not touch professions/passives, does not touch the 30 pantheon items (E01–E30) or the 20 generic items (F01–F20) — those need the same treatment if the user wants it.

---

# Part 2 — Profession Passives Master (full source text)

# Profession Passives Master — Tier 1–3 Proposals, All 100 Professions

**Status: USER-LOCKED 2026-11-10 — all 300 passives APPROVED, conditional on NO movement/player-speed buffs (see verification note in the open locks, lock 38).**
**Merged:** 2026-11-09, from `hidden_files/build/profession-passives/part-a-01-25.md` (Professions 1–25), `part-b-26-50.md` (26–50), `part-c-51-75.md` (51–75), `part-d-76-100.md` (76–100).
**Counts verified:** 100 professions, 300 passives (3 tiers each), each profession exactly once. All 300 passives USER-LOCKED 2026-11-10 (approved, conditional on no movement/player-speed buffs — verified, see lock 38).

## Rules locked (user)

- **What a profession passive is:** a permanent passive with 3 tiers that improve as layers level up. The class file (`class-system-beliefs-professions-haunt-math.md` Part 2) gives 3 stereotypical traits per profession + an obvious passive direction. This file turns each direction into a Tier 1 / Tier 2 / Tier 3 mechanic. **The user locks the final passives** — everything here is a proposal.
- **Karen's purse passive (USER-LOCKED):** always carrying a purse, so 2 inventory slots → 4, but hoarder: cannot put items down once picked up. Karen's Tier 1 IS that locked passive. Tiers 2–3 scale it, never replace it. (Karen is Profession #1 — renamed from Mother 2026-11-09; the class file now reads Karen.)
- **CEO's money passive (REDEFINED 2026-11-10, user direction):** "CEO should just eat from all other professions" (user's words, verbatim). This REPLACES the salary-list version (gain every minute / take every third minute from sub-$50k professions, 10/20/30 coins) — the sub-$50k list no longer blocks it, because the mechanic it gated is gone. The concrete mechanic was NOT specified — exact mechanic OPEN (how much, how often, from whom exactly — user to specify; do not invent one).
- **Lawyer #59 (NOT locked):** the assistant-example tier set (Objection / Loophole / Cross-Examine) was KEPT and adapted — Objection and Loophole are now door mechanics with ×10 timers, Cross-Examine keeps the true yes/no Director question. The user may replace it.
- **Every passive must DO something in play.** Inventory, healing, Sanity, noise radius, monster detection, item-use speed (channels complete faster), door/board-up, light, money/coins, item finding, revive, trap sense, or similar. No pure flavour. Where a trait had no obvious mechanic, it was converted into one and the conversion is stated in the row.
- **×10 rule (USER-LOCKED):** all base magnitudes are multiples of 10 — damage/healing/sanity/coins 10/20/30, durations 10s/20s/30s, percentages 10%/20%/30%.
- **AFFINITY ROUNDING RULE — USER-LOCKED 2026-11-09 ("the number change is fine"):** affinity percentages MAY produce non-×10 numbers (e.g. 20 damage at L1 +10% = 22). Computed values are used exact, no rounding. (Profession passives are NOT affinity items — the ladder does not apply here; this rule is recorded so the numbers in this file are read the same way as the rest of the game.)
- **Tiers strictly improve:** T1 → T2 → T3 is the SAME mechanic growing, not three unrelated powers. T2/T3 may add a small rider on top of the same mechanic, never replace it.
- **Learning-curve rule:** the passive name/effect must be instantly relatable from the profession — a player who knows the job understands the benefit with no lore.
- **Downsides:** the hoarder downside stays ONLY on Karen, because the class file already has it there. No new downsides were invented for any other profession.
- **Professions #4–#6 REPLACED 2026-11-09 (user-directed removal; replacements PROPOSED):** Stay-at-Home Daughter, Single Dad, and Single Mom are out. They are now Locksmith (#4), Tattoo Artist (#5), Mortician (#6) — IDs, haunt-math y values, and C6 tiers unchanged. Belief 26 Single Parent is a belief, not a profession, and is unchanged. The three replacement jobs are proposals — user to lock.
- **Sources:** `class-system-beliefs-professions-haunt-math.md` Part 2 (professions 1–100: traits + passive direction); `haunts-combat-stats-rules-20261109.md` (Health/Sanity/Might/Agility/Knowledge, noise radii, hold actions, board-up, revive, capture/Proof, batteries); `noise-detection-monster-ai-spec-20261106.md` (noise pings = last-known-position, never live GPS; fake noise).

---

## Mechanics glossary (from the combat file, for reference)

- **Health 100 / Sanity 100.** Downed at 0 Health (revive = Hold 3s, restores 50 Health, 0 Sanity). Panicked at 0 Sanity (loud, cannot hide, false views; panic ends at 20+ Sanity).
- **Noise:** whisper ~3m, talk ~6m, walking normal ~4m, running ~10m, gunshot whole house. Inside the radius, the monster gets a last-known-position ping, not live GPS.
- **Hold actions:** reload 2s, revive 3s, ritual 5s, barricade 2s (lasts 1 phase), scry 2s, heal 3s (20 Health or 20 Sanity), grapple 1s.
- **Light:** Sanity drains in darkness, recovers in light. Flashlight batteries drain by time + use.
- **Shop:** TV merchant between rounds, in-night currency only.

---

---

## 1. Karen

Base passive (USER-LOCKED): always carrying a purse — 2 inventory slots → 4. Hoarder downside: cannot put items down once picked up. Tiers scale the purse.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **1. Karen** | **The Purse** — 4 inventory slots instead of 2. Cannot put items down once picked up (hoarder, locked). | **The Big Purse** — 5 inventory slots. Items pulled out of the purse equip instantly (no 1s equip time). Hoarder downside stays. | **The Bottomless Purse** — 6 inventory slots. Once per haunt, the purse itself absorbs one monster hit (up to 30 damage) — she blocks with the bag. Hoarder downside stays. | She carries the whole party's kit. More slots = more belief items, food, batteries and bullets in play at once, and at T3 the bag is a shield. |

## 2. Basement Boy (stay-at-home son over 30)

Traits: lives in parents' basement; up all night gaming; knows every Wi-Fi password. Direction: night vision / late-night stamina, home-base bonus.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **2. Basement Boy** | **Night Owl Eyes** — Sanity drain in darkness is 10% slower, and you can see item anchors in the dark within 10m without a flashlight. | **Night Owl Eyes** — Sanity drain in darkness is 20% slower, and you can see item anchors in the dark within 20m without a flashlight. | **Night Owl Eyes** — Sanity drain in darkness is 30% slower, you can see item anchors in the dark within 30m without a flashlight, and the house map shows every anchor location (he knows every Wi-Fi password — the house network is his map). | He does not need light to find things, so he saves batteries for the team and does not lose Sanity in the dark rooms everyone else fears. |

## 3. Absent Father

Traits: always at work or gone; sends birthday cards late; good at disappearing. Direction: can vanish / avoid detection.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **3. Absent Father** | **Not Home** — once per haunt, vanish: the monster loses your last-known-position ping and cannot track you for 10s. You are simply not there. | **Not Home** — twice per haunt, vanish for 20s each time. | **Not Home** — three times per haunt, vanish for 30s each time, and while vanished your noise radius is halved. | He breaks a chase on demand. When the monster is coming for him, he is gone — no ping, no trail, no target. |

## 4. Locksmith — "Fast Hands" [PROPOSED]

Traits: picks locks for fun; carries a pick set everywhere; never met a door he couldn't open. Direction: faster timed interactions (Hold actions), lockpicking.

| Tier | Name | Effect |
|---|---|---|
| T1 | Fast Hands | All Hold actions (pick up, open doors, barricade, revive) complete 10% faster. |
| T2 | Fast Hands | All Hold actions complete 20% faster. |
| T3 | Fast Hands | All Hold actions complete 30% faster, and you can pick a locked door without a key item (you still do the Hold). |

How it helps: everything timed in the game gets quicker in his hands — doors, pickups, barricades, revives. At T3 no locked door ever stops him. Distinct from Janitor: Janitor opens locked doors free (no Hold, count-limited); Locksmith still does the Hold, just faster.

## 5. Tattoo Artist — "Thick Skin" [PROPOSED]

Traits: covered in ink; sits still for hours; needles don't scare him. Direction: pain tolerance, damage absorbed by ink.

| Tier | Name | Effect |
|---|---|---|
| T1 | Thick Skin | The first 10 damage you take in a haunt is absorbed by your ink. |
| T2 | Thick Skin | The first 20 damage you take in a haunt is absorbed by your ink. |
| T3 | Thick Skin | The first 30 damage you take in a haunt is absorbed by your ink, and your tattoos glow when the monster is within one node (warning). |

How it helps: a free damage pool every haunt — needles taught him pain is just ink drying — and at T3 the ink warns him before the monster arrives. Distinct from Karen T3: Karen's purse absorbs ONE hit up to 30; Thick Skin absorbs a POOL of 10/20/30 across hits.

## 6. Mortician — "Seen Worse" [PROPOSED]

Traits: handles the dead daily; calm around corpses; knows how things died. Direction: unbothered by death, scare / Sanity damage reduced.

| Tier | Name | Effect |
|---|---|---|
| T1 | Seen Worse | Scare / Sanity damage you take is reduced by 10 (flat, per scare). |
| T2 | Seen Worse | Scare / Sanity damage you take is reduced by 20 (flat, per scare). |
| T3 | Seen Worse | Scare / Sanity damage you take is reduced by 30 (flat, per scare). |

How it helps: he handles the dead for a living — a ghost screaming in his face is just Tuesday, so every scare lands softer. Distinct from Emo's Numb belief passive (different layer: Emo starts at 50 Sanity with −50% both ways; Mortician just takes less scare damage).

## 7. Grandmother

Traits: feeds everyone; knows home remedies; scolds ghosts like grandchildren. Direction: healing food, scold / repel weak haunts.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **7. Grandmother** | **Feed Everyone** — food you share heals +10 Health. **Scold the Ghost** — once per haunt, scold a swarm weakling and drive it back one node. | **Feed Everyone** — food you share heals +20 Health. **Scold the Ghost** — twice per haunt, scold a normal monster and drive it back one node. | **Feed Everyone** — food you share heals +30 Health. **Scold the Ghost** — three times per haunt, drive a monster back one node, and everyone in the room recovers 10 Sanity ("sit down and eat"). | She is the party's food supply and a walking repel — she feeds the team and tells the monster to behave, and it listens. |

## 8. Grandfather

Traits: tells war stories; fixes everything with old tools; naps anywhere. Direction: old-tool repairs, story / calm bonus.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **8. Grandfather** | **War Story Rest** — sit and rest for 10s (hold still, no attack): recover 10 Sanity. | **War Story Rest** — sit and rest for 10s: recover 20 Sanity for yourself and 10 Sanity for everyone in the room. | **War Story Rest** — sit and rest for 10s: recover 30 Sanity for yourself and 20 Sanity for everyone in the room. | He is a portable breather. In a safe room between scares, the whole party's Sanity comes back because grandpa is telling a story. |

## 9. Teenager

Traits: phone always in hand; knows every meme; sleeps through alarms. Direction: phone / social speed, low sleep need.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **9. Teenager** | **Look At This Meme** — once per haunt, show the monster your phone: it stops and stares for 10s (distracted, does not chase). | **Look At This Meme** — twice per haunt, the monster stares for 20s each time. | **Look At This Meme** — three times per haunt, the monster stares for 30s, then investigates your phone's node (lured away from the team). | A free 10–30s pause in a chase, on demand. At T3 it is also a lure — the monster walks toward the meme and away from everyone else. |

## 10. College Student

Traits: broke; lives on ramen; pulls all-nighters. Direction: cheap items work better, all-nighter stamina.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **10. College Student** | **Ramen Budget** — generic items (food, medicine, batteries) heal or restore +10 more when you use them. | **Ramen Budget** — generic items heal or restore +20 more when you use them. | **Ramen Budget** — generic items heal or restore +30 more when you use them, and once per haunt you can eat ramen to recover 30 Sanity on the spot. | The cheapest items in the game become real healing in his hands. He stretches the same food and medicine further than anyone. |

## 11. Retiree

Traits: early bird; knows neighborhood gossip; collects coupons. Direction: early / daylight bonus, gossip / info bonus.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **11. Retiree** | **Neighborhood Gossip** — once per haunt, the Director tells you one true thing about the house (the monster's next node, or where the next objective is). | **Neighborhood Gossip** — twice per haunt, one true thing each time. | **Neighborhood Gossip** — three times per haunt, one true thing each time, and your coupon book takes 10 coins off every shop purchase. | Gossip is information, and information is the win condition in Scavenger Hunt and ritual haunts. At T3 he is also the party's discount. |

## 12. Foster Parent

Traits: takes in strays; paperwork expert; big heart, big house. Direction: rescue / carry other players, paperwork / key bonus.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **12. Foster Parent** | **Nobody Gets Left Behind** — reviving a downed teammate restores 50 Health + 10 Sanity (base revive is 50 Health, 0 Sanity). | **Nobody Gets Left Behind** — reviving restores 50 Health + 20 Sanity, and you can carry a downed teammate with no extra channel time while carrying (carrying normally adds 50% to channel times — see combat file §6.5). | **Nobody Gets Left Behind** — reviving restores 50 Health + 30 Sanity, you can carry a downed teammate, and once per haunt a downed teammate within 10m stands up with 30 Health without a Hold. | Downed players normally wake up panicked (0 Sanity). His revives bring them back calm, and at T3 he can rescue from across the room. |

## 13. Barista

Traits: remembers complex orders; up at dawn; latte art expert. Direction: item-use speed / caffeine stamina, order memory.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **13. Barista** | **Caffeine Rush** — after using any drink or food item, your channels complete 10% faster for 10s. | **Caffeine Rush** — after using any drink or food item, your channels complete 20% faster for 20s. | **Caffeine Rush** — after using any drink or food item, your channels complete 30% faster for 30s, and the rush also gives you 10 Sanity. | Quick hands are survival when the monster is chasing and you need the next door open or the next item out. Every coffee or snack makes your next interactions quicker. |

## 14. Bud Tender

Traits: knows every strain; chill vibe; explains effects calmly. Direction: calm / sanity recovery, plant knowledge.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **14. Bud Tender** | **Chill Vibe** — Sanity damage is 10% lower for everyone in your room. | **Chill Vibe** — Sanity damage is 20% lower for everyone in your room. | **Chill Vibe** — Sanity damage is 30% lower for everyone in your room, and once per haunt you can explain the monster's effect: the Director tells you the monster's weakness in one word. | Standing near him makes the whole room braver. At T3 he also names the weakness, which is the R1-taught weakness rule made personal. |

## 15. Bar Tender

Traits: listens to problems; pours perfectly; knows regulars' drinks. Direction: social / info gathering, drink buffs.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **15. Bar Tender** | **Tell Me Your Problems** — once per haunt, ask the Director one yes/no question about another player (are they the traitor? are they possessed?) and get a true answer. | **Tell Me Your Problems** — twice per haunt, one true yes/no answer about another player each time. | **Tell Me Your Problems** — three times per haunt, one true yes/no answer each time, and any drink item heals +10 more when you serve it. | In Mafia / Hidden Traitor haunts, one true answer about a teammate is the whole game. He listens, and the Director talks back. |

## 16. Waiter / Waitress

Traits: balances trays; remembers tables; smiles through chaos. Direction: balance / carry, table / room memory.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **16. Waiter / Waitress** | **Remembers Every Table** — rooms you have already searched are marked on your map, so you never re-search an empty room. | **Remembers Every Table** — searched rooms are marked, and anchors where you already found an item are marked too. | **Remembers Every Table** — searched rooms and found-item anchors are marked, and the monster's last-known-position ping stays visible on your map for 30s instead of fading. | Scavenger Hunt and proof haunts are a race against the monster. She never wastes a minute searching a room that is already empty. |

## 17. Cashier

Traits: scans fast; small talk expert; counts change instantly. Direction: fast transactions, change / coin bonus.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **17. Cashier** | **Exact Change** — whenever you sell an item to the TV merchant, you get +10 coins on top of the price. | **Exact Change** — whenever you sell an item to the merchant, you get +20 coins on top. | **Exact Change** — whenever you sell an item to the merchant, you get +30 coins on top, and once per haunt you can scan a monster to reveal its Health number. | The in-night economy runs on coins. He makes every sale worth more, so the party can afford the good items between rounds. |

## 18. Mailman

Traits: walks every route; knows every house; rain or shine. Direction: route / map knowledge, weather-proof movement.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **18. Mailman** | **Knows Every Route** — your channels complete 10% faster in rooms you have already visited. | **Knows Every Route** — your channels complete 20% faster in rooms you have already visited. | **Knows Every Route** — your channels complete 30% faster in rooms you have already visited, and house events add no extra channel time for you. | His hands get faster as the haunt goes on, because he learns the house. At T3 the house itself barely delays him. |

## 19. Delivery Driver

Traits: knows shortcuts; always in a hurry; GPS dependent. Direction: shortcut / speed, map reveal.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **19. Delivery Driver** | **Shortcut** — once per haunt, move instantly to any adjacent room (no walking, no noise ping for the move). | **Shortcut** — twice per haunt, move instantly to any adjacent room. | **Shortcut** — three times per haunt, move instantly to any adjacent room, and your map shows the fastest route to the nearest objective. | A free silent escape from a room the monster just entered, or a free silent jump to the ritual anchor. At T3 he also always knows the fastest way there. |

## 20. Hairdresser

Traits: gossips while cutting; knows trends; steady hands. Direction: gossip / info, steady-hand precision.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **20. Hairdresser** | **Steady Hands** — hit chance +10% on all attacks. | **Steady Hands** — hit chance +20% on all attacks. | **Steady Hands** — hit chance +30% on all attacks, and once per haunt the Director tells you one true thing about the haunt (gossip, while cutting). | Hit chance is the difference between a stun and a miss in front of a charging monster. She simply does not miss. |

## 21. Chef

Traits: tastes everything; sharp knives; yells in kitchen. Direction: food healing stronger, knife / tool bonus.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **21. Chef** | **Tastes Everything** — food heals +10 Health when you eat it. | **Tastes Everything** — food heals +20 Health when you eat it. | **Tastes Everything** — food heals +30 Health when you eat it, and your melee attacks deal +10 damage (sharp knives). | Food is the most common healing in the game. In his hands it heals a third more, and at T3 his knife is a real weapon. |

## 22. Baker

Traits: up at 3am; flour everywhere; warm bread heals souls. Direction: early bonus, bread healing.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **22. Baker** | **Warm Bread** — once per haunt, share warm bread with a teammate: heal them +10 Health. | **Warm Bread** — twice per haunt, heal a teammate +20 Health each time. | **Warm Bread** — three times per haunt, heal a teammate +30 Health each time, and you start each haunt with +10 Sanity (fresh bread, 3am calm). | He is a second healer who does not need medicine — just bread. At T3 he also starts every haunt calmer than everyone else. |

## 23. Butcher

Traits: strong arms; knows cuts; cold room calm. Direction: strength, cold / meat knowledge.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **23. Butcher** | **Knows the Cuts** — melee damage +10. | **Knows the Cuts** — melee damage +20. | **Knows the Cuts** — melee damage +30, and the first scare each haunt deals you 10 less Sanity damage (cold room calm). | The hardest melee hitter of this group. He turns every sword, axe, and knife into a bigger number, and at T3 he shrugs off the first scare. |

## 24. Florist

Traits: arranges beauty; knows flower meanings; calm hands. Direction: calm / beauty buff, flower meanings as clues.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **24. Florist** | **Flower Meanings** — once per haunt, the Director tells you which room the next objective is in (a flower points the way). | **Flower Meanings** — twice per haunt, one room-clue each time. | **Flower Meanings** — three times per haunt, one room-clue each time, and arranging flowers in a room gives everyone in it +10 Sanity. | In Scavenger Hunt and ritual haunts, knowing which room to go to next is the whole race. At T3 she also makes that room calm. |

## 25. Librarian

Traits: shushes loudly; knows where every book is; loves order. Direction: clue / book finding, silence bonus.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| **25. Librarian** | **Shush** — once per haunt, silence all noise in your room for 10s: the monster gets no ping from your room while it lasts. | **Shush** — twice per haunt, silence your room for 20s each time. | **Shush** — three times per haunt, silence your room for 30s each time, and once per haunt the Director tells you where the nearest unfound item is. | Silence is the counterplay to noise. She can hide a whole room from the monster for half a minute, and at T3 she also finds the next item. |

---

---

## 26. Retail Worker — "Back Room"
Traits: folds perfectly; deals with Karens; knows stockroom. Direction: folding / inventory, stockroom / hidden item find.
Conversion: "knows the stockroom" = knows where the unclaimed items are.

| Tier | Name | Effect |
|---|---|---|
| T1 | Back Room | Once per round, the Director tells you which room holds the nearest unclaimed item. |
| T2 | Back Room | Twice per round, the Director tells you the room AND the anchor type of the nearest unclaimed item. |
| T3 | Back Room | Three times per round, the Director tells you the room, the anchor type, and every other item in that room. |
| **How it helps** | You never wander blind — you always know which room is worth walking into. | |

## 27. Security Guard — "Watch the Monitors"
Traits: watches monitors; walks rounds; loves a flashlight. Direction: watch / patrol, flashlight bonus.
Conversion: "watches monitors" = the monster's last-known-position ping stays visible to you longer.

| Tier | Name | Effect |
|---|---|---|
| T1 | Watch the Monitors | A monster noise ping stays on your phone's map 10s after it fades for everyone else. |
| T2 | Watch the Monitors | The ping stays 20s longer, and shows the monster's speed (walking / running). |
| T3 | Watch the Monitors | The ping stays 30s longer, shows speed, and shows which direction the monster left in. |
| **How it helps** | You track the monster after everyone else has lost it. | |

## 28. Janitor — "Keys to Everything"
Traits: has keys to everything; cleans up messes; sees everything at night. Direction: master keys, night cleaning / trap clearing.

| Tier | Name | Effect |
|---|---|---|
| T1 | Keys to Everything | Open 1 locked door per haunt for free — no key item needed. The door stays open. |
| T2 | Keys to Everything | Open 2 locked doors per haunt for free. |
| T3 | Keys to Everything | Open 3 locked doors per haunt for free, and each door you open cannot be locked again by the haunt. |
| **How it helps** | Locked doors never stop your team — you are the key. | |

## 29. House Cleaner — "Finds Lost Things"
Traits: finds lost things; organizes chaos; strong spray arm. Direction: find hidden items, clean / curse clearing.
Conversion: "finds lost things" = searching a drawer/table anchor reveals an extra hidden item.

| Tier | Name | Effect |
|---|---|---|
| T1 | Finds Lost Things | Once per haunt, when you search a drawer or table anchor, the Director reveals 1 extra hidden item there. |
| T2 | Finds Lost Things | Twice per haunt, searching a drawer or table reveals 1 extra hidden item each time. |
| T3 | Finds Lost Things | Three times per haunt, searching a drawer or table reveals 1 extra hidden item each time, and the item is always a belief or pantheon item (never generic). |
| **How it helps** | Your team gets more items per haunt than any other team — you find what the house hid. | |

## 30. Pet Sitter — "Treats in the Pocket"
Traits: animals love them; calm with chaos; carries treats. Direction: animal / follower bonus, treat healing.
Conversion: supporting monsters (goblins, little aliens, ghost-shadows) are the game's "animals" — treats tame one into a decoy.

| Tier | Name | Effect |
|---|---|---|
| T1 | Treats in the Pocket | Once per round, feed a supporting monster a treat: it follows you and makes noise at a node you pick for 10s, drawing the main monster there. |
| T2 | Treats in the Pocket | The decoy lasts 20s, and the supporting monster will not attack anyone while it is your decoy. |
| T3 | Treats in the Pocket | The decoy lasts 30s, will not attack anyone, and carries 1 item for you while it follows. |
| **How it helps** | You turn the small monsters into a remote-control noise trap. | |

## 31. Plumber — "Through the Pipes"
Traits: fixes leaks; carries wrench; knows pipes behind walls. Direction: pipe / hidden path, wrench tool.
Conversion: "knows pipes behind walls" = vent/pipe anchors are a silent travel route for you.

| Tier | Name | Effect |
|---|---|---|
| T1 | Through the Pipes | Once per haunt, use a vent anchor to move to a connected room's node silently — no noise ping. |
| T2 | Through the Pipes | Twice per haunt, silent vent travel. |
| T3 | Through the Pipes | Three times per haunt, silent vent travel, and you may bring 1 teammate with you. |
| **How it helps** | You cross the house without the monster ever hearing you move. | |

## 32. Electrician — "Rewire"
Traits: wires everything; fears water; loves a good circuit. Direction: power / light repair, circuit puzzles.
Conversion: "wires everything" = your batteries last longer — light is a resource, and you make it stretch.

| Tier | Name | Effect |
|---|---|---|
| T1 | Rewire | Every battery you swap in lasts 10s longer than a normal battery. |
| T2 | Rewire | Every battery you swap in lasts 20s longer. |
| T3 | Rewire | Every battery you swap in lasts 30s longer, and a dead battery you swap out still gives 10s of dim light while you change it. |
| **How it helps** | Your team stays in the light — and in Sanity — longer than anyone else. | |

## 33. Carpenter — "Measure Twice"
Traits: measures twice; saws straight; builds shelters. Direction: build / barricade, measure / trap sense.

| Tier | Name | Effect |
|---|---|---|
| T1 | Measure Twice | Barricades you build have +10 HP (60 total instead of 50). |
| T2 | Measure Twice | Barricades you build have +20 HP (70 total). |
| T3 | Measure Twice | Barricades you build have +30 HP (80 total), and a monster breaking one makes whole-house noise for 10s, warning the team. |
| **How it helps** | Your board-ups actually hold — the zombie wave breaks on your door, not through it. | |

## 34. Mechanic — "Engine Trouble"
Traits: hears engine problems; greasy hands; fixes cars fast. Direction: machine repair, engine / vehicle bonus.
Conversion: "hears engine problems" = you know how machines fail — your hits make robot/mechanical monsters stall.

| Tier | Name | Effect |
|---|---|---|
| T1 | Engine Trouble | When you hit a robot or mechanical monster, its next move is delayed 10s. |
| T2 | Engine Trouble | The delay is 20s, and its next attack deals 10 less damage. |
| T3 | Engine Trouble | The delay is 30s, its next attack deals 10 less damage, and it cannot use its special power on its next move. |
| **How it helps** | Robots are the scariest thing in the house — you turn them off for a while. | |

## 35. Welder — "Seal It Shut"
Traits: sparks fly; strong mask; joins metal. Direction: join / seal doors, spark light.

| Tier | Name | Effect |
|---|---|---|
| T1 | Seal It Shut | Once per haunt, seal a door shut for 10s — no monster can pass it, and it cannot be opened from the other side. |
| T2 | Seal It Shut | Twice per haunt, seal a door for 20s each. |
| T3 | Seal It Shut | Three times per haunt, seal a door for 30s each, and sealing a door makes a spark flash that lights the room for the duration. |
| **How it helps** | You delete a door from the monster's map — it has to walk around. | |

## 36. Roofer — "Steady on the Roof"
Traits: works high up; not afraid of heights; strong balance. Direction: height / balance, roof / attic bonus.
Conversion: "strong balance" = you do not flinch — your dodge is better when you hold your ground.

| Tier | Name | Effect |
|---|---|---|
| T1 | Steady on the Roof | While you stand still, your dodge chance is +10. |
| T2 | Steady on the Roof | While you stand still, your dodge chance is +20. |
| T3 | Steady on the Roof | While you stand still, your dodge chance is +30, and the first hit that would land on you while still misses outright. |
| **How it helps** | The monster swings at you and hits air — because you did not move. | |

## 37. Farmer — "Home Grown"
Traits: up with sun; grows food; knows weather by smell. Direction: food growing, weather sense.

| Tier | Name | Effect |
|---|---|---|
| T1 | Home Grown | Food you eat heals +10 extra Health. |
| T2 | Home Grown | Food you eat heals +20 extra Health, and food you hand to a teammate heals +10 extra for them. |
| T3 | Home Grown | Food you eat heals +30 extra Health, food you hand to a teammate heals +20 extra, and food never spoils in your inventory. |
| **How it helps** | Every meal in the house is worth more in your hands. | |

## 38. Fisherman — "Patience"
Traits: patient; knows water; tells big fish stories. Direction: patience / waiting bonus, water knowledge.
Conversion: "patient" = standing still and quiet restores your Sanity — waiting is your heal.

| Tier | Name | Effect |
|---|---|---|
| T1 | Patience | Stand still and quiet for 10s: restore 10 Sanity. (Once per round.) |
| T2 | Patience | Stand still and quiet for 10s: restore 20 Sanity. (Once per round.) |
| T3 | Patience | Stand still and quiet for 10s: restore 30 Sanity, and the monster cannot hear your heartbeat while you wait. (Once per round.) |
| **How it helps** | You heal Sanity for free — by doing nothing, in the dark, while the monster walks past. | |

## 39. Hunter — "Track It"
Traits: quiet in woods; tracks animals; patient shot. Direction: tracking, quiet movement.
Conversion: "tracks animals" = you read the monster's trail — its last node stays marked for you.

| Tier | Name | Effect |
|---|---|---|
| T1 | Track It | The monster's last node stays marked on your phone for 10s after it leaves. |
| T2 | Track It | The mark lasts 20s and shows which node it came from. |
| T3 | Track It | The mark lasts 30s, shows where it came from, and shows whether it is walking, running, or hunting. |
| **How it helps** | You always know where the monster just was — and where it is going. | |

## 40. Truck Driver — "Breaker, Breaker"
Traits: drives all night; knows highways; CB radio slang. Direction: long-drive stamina, radio / communication.
Conversion: "CB radio" = you can talk to teammates across the house without making a noise ping.

| Tier | Name | Effect |
|---|---|---|
| T1 | Breaker, Breaker | Once per round, speak to your teammates over the radio — they hear you at any distance, and the monster hears nothing. |
| T2 | Breaker, Breaker | Twice per round, radio call with no noise ping. |
| T3 | Breaker, Breaker | Three times per round, radio call with no noise ping, and teammates who hear it gain 10 Sanity (someone is out there). |
| **How it helps** | Your team can plan out loud while the monster hears silence. | |

## 41. Bus Driver — "Route Map"
Traits: knows routes; deals with crowds; on time. Direction: route / crowd control, schedule bonus.
Conversion: "knows routes" = the Director shows you the monster-free path to the next room.

| Tier | Name | Effect |
|---|---|---|
| T1 | Route Map | Once per haunt, the Director shows you the monster-free path to any room you pick. |
| T2 | Route Map | Twice per haunt, the Director shows you the monster-free path to any room. |
| T3 | Route Map | Three times per haunt, and the path also shows the nearest unclaimed item on the way. |
| **How it helps** | You never walk into the monster by accident — you take the safe road. | |

## 42. Pilot — "Calm in Crisis"
Traits: calm in crisis; checklists; loves altitude. Direction: checklist / calm, altitude / map view.
Conversion: "calm in crisis" = your revives bring people back stronger — you run the checklist while everyone else panics.

| Tier | Name | Effect |
|---|---|---|
| T1 | Calm in Crisis | When you revive a downed teammate, they wake with +10 extra Health (60 total instead of 50). |
| T2 | Calm in Crisis | Your revives restore +20 extra Health (70 total). |
| T3 | Calm in Crisis | Your revives restore +30 extra Health (80 total), and the revived player cannot be downed again for 10s. |
| **How it helps** | Your teammates get up and stay up — your revive is a real second chance. | |

## 43. Sailor — "Weather Eye"
Traits: knots expert; sea legs; weather watcher. Direction: knots / tying, sea / storm sense.
Conversion: "weather watcher" = you see the storm coming — the Director warns you before a House Event hits your room.
(Note: the knots trait was NOT used for a door-tying passive — Welder already seals doors. Weather sense is the mechanic that adds something new.)

| Tier | Name | Effect |
|---|---|---|
| T1 | Weather Eye | The Director warns you 10s before a House Event (flood / fire / freeze) hits the room you are in. |
| T2 | Weather Eye | The warning comes 20s early, and tells you which room the event will hit. |
| T3 | Weather Eye | The warning comes 30s early, names the room, and names what the event will do (flood / fire / freeze). |
| **How it helps** | The house never surprises you — you are out of the room before the water rises. | |

## 44. Firefighter — "Carry Them Out"
Traits: runs toward danger; carries people; hose expert. Direction: rescue / carry, fire / heat resistance.

| Tier | Name | Effect |
|---|---|---|
| T1 | Carry Them Out | Once per haunt, pick up a downed teammate and carry them 1 node to a safer room (they stay downed, but out of the monster's room). |
| T2 | Carry Them Out | Twice per haunt, carry a downed teammate 1 node. |
| T3 | Carry Them Out | Three times per haunt, carry a downed teammate 2 nodes, and while you carry them the monster cannot target either of you. |
| **How it helps** | A downed teammate in the monster's room is dead — you move them before the monster finishes the job. | |

## 45. Police Officer — "Detective's Eye"
Traits: patrols; writes reports; knows law. Direction: patrol / detection, law / order bonus.
Conversion: "writes reports" = you check the record — the Director confirms whether the last noise you heard was real or fake.

| Tier | Name | Effect |
|---|---|---|
| T1 | Detective's Eye | Once per round, ask the Director: was the last noise you heard real or fake? You get a true answer. |
| T2 | Detective's Eye | Twice per round, real-or-fake check on the last noise. |
| T3 | Detective's Eye | Three times per round, and the check also tells you which node the fake noise was trying to lure you to. |
| **How it helps** | Fake noises are the Director's best trap — you never fall for one. | |

## 46. Doctor — "Doctor's Orders"
Traits: diagnoses fast; calm under blood; long shifts. Direction: healing stronger, diagnosis / clue.

| Tier | Name | Effect |
|---|---|---|
| T1 | Doctor's Orders | Healing items you use on another player heal +10 extra Health. |
| T2 | Doctor's Orders | Healing items you use on another player heal +20 extra Health. |
| T3 | Doctor's Orders | Healing items you use on another player heal +30 extra Health, and you can diagnose once per haunt: the Director tells you the monster's weakness in one word. |
| **How it helps** | Your healing is the best in the house — and at T3 you name the thing that kills it. | |

## 47. Nurse — "Night Shift"
Traits: cares for everyone; night shifts; chart expert. Direction: healing / sanity care, night shift stamina.
Conversion: "cares for everyone" = Sanity healing you give is stronger; "night shifts" = you work while everyone else is scared.

| Tier | Name | Effect |
|---|---|---|
| T1 | Night Shift | Sanity healing you give (medicine, prayer, beads) restores +10 extra Sanity. |
| T2 | Night Shift | Sanity healing you give restores +20 extra Sanity. |
| T3 | Night Shift | Sanity healing you give restores +30 extra Sanity, and a panicked teammate you calm recovers 10s faster. |
| **How it helps** | Panic is what loses haunts — you are the one who brings people back from it. | |

## 48. Paramedic — "First on Scene"
Traits: first on scene; fast decisions; ambulance driver. Direction: fast rescue, first-aid speed.
Conversion: "first on scene" = your revives wake people up less scared — they come back with Sanity, not just Health.

| Tier | Name | Effect |
|---|---|---|
| T1 | First on Scene | When you revive a downed teammate, they also wake with 10 Sanity (normally 0). |
| T2 | First on Scene | Your revives restore 20 Sanity as well as 50 Health. |
| T3 | First on Scene | Your revives restore 30 Sanity as well as 50 Health, and the revived player can act immediately (no 10s groggy window). |
| **How it helps** | Normal revives wake people up panicked — yours wake them up ready to fight. | |

## 49. Dentist — "Steady Hands"
Traits: small tools; steady hands; hates sugar. Direction: precision, small-tool puzzles.
Conversion: "steady hands" = your aim does not shake — your hit chance on a monster's weak point is higher.

| Tier | Name | Effect |
|---|---|---|
| T1 | Steady Hands | Your hit chance on a monster's weak point is +10. |
| T2 | Steady Hands | Your hit chance on a monster's weak point is +20. |
| T3 | Steady Hands | Your hit chance on a monster's weak point is +30, and a weak-point hit deals +10 damage. |
| **How it helps** | Weak points are how bosses die — you are the one who actually hits them. | |

## 50. Veterinarian — "Animal Calm"
Traits: calms animals; surgery steady; loves pets. Direction: animal healing, calm animals / followers.
Conversion: supporting monsters (goblins, little aliens, ghost-shadows) are the game's "animals" — they leave you alone.

| Tier | Name | Effect |
|---|---|---|
| T1 | Animal Calm | Supporting monsters ignore you for 10s per round — they walk past you to another player. |
| T2 | Animal Calm | Supporting monsters ignore you for 20s per round. |
| T3 | Animal Calm | Supporting monsters ignore you for 30s per round, and one per haunt will follow you instead of hunting (a tame follower). |
| **How it helps** | The swarm never touches you — you walk through the small monsters like they are not there. | |

---

---

## 51. Therapist — Listens deeply; asks how that feels; calm voice

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Therapist | **Talk It Through** — At the start of each breather, every player in your room recovers +10 Sanity. | **Talk It Through** — +20 Sanity to every player in your room at each breather. | **Talk It Through** — +30 Sanity to every player in your room at each breather, and one Panicked player in your room is calmed (Sanity set to 20) instead of waiting for light or medicine. | A therapist calms people down after a scare — the breather is the therapy session, and the whole room leaves it steadier. |

## 52. Pharmacist — Counts pills; knows interactions; white coat calm

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Pharmacist | **Right Dose** — Any medicine or food you use (on yourself or a teammate) heals +10 extra Health or Sanity. | **Right Dose** — Medicine or food you use heals +20 extra. | **Right Dose** — Medicine or food you use heals +20 extra, and the first medicine you use each haunt also clears one curse or affliction. | A pharmacist knows the dose — the same pill works better in their hands, so the party's limited medicine stretches further. |

## 53. Physical Therapist — Stretches people; knows muscles; patient coach

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Physical Therapist | **Loosened Up** — Your dodge chance is +10 (you move like someone who stretches). | **Loosened Up** — Your dodge chance is +20. | **Loosened Up** — Your dodge chance is +20, and once per haunt you break a monster's grapple or grab automatically, no Might check, no Health cost. | A physical therapist knows how bodies move — you dodge the hit and slip the grab, because that is literally the job. |

## 54. Scientist — Tests hypotheses; loves data; lab notebook

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Scientist | **Control Group** — Once per haunt, test one clue, item, or noise: the Director tells you true or false (real or fake). | **Control Group** — Twice per haunt, test one clue, item, or noise: true or false. | **Control Group** — Three times per haunt, and one test per haunt also reveals the monster's weakness in one word. | A scientist tests before trusting — one true/false answer per test stops the party chasing a fake noise or a fake clue. |

## 55. Engineer — Builds to spec; math brain; fixes with calculations

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Engineer | **Built to Spec** — Barricades you build (hold on a door, 2s) have +10 HP (60 instead of 50). | **Built to Spec** — Your barricades have +20 HP (70 instead of 50). | **Built to Spec** — Your barricades have +30 HP (80 instead of 50), and your barricade hold takes 1s instead of 2s. | An engineer builds things properly — the door you board up actually holds, so the monster has to spend longer breaking in. |

## 56. Programmer — Types fast; debugs at night; coffee powered

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Programmer | **Night Shift** — Your Sanity drain in darkness is reduced by 10%. | **Night Shift** — Your Sanity drain in darkness is reduced by 20%. | **Night Shift** — Your Sanity drain in darkness is reduced by 30%, and your flashlight battery lasts 10s longer per battery. | A programmer is used to being up all night in the dark — the dark costs you less Sanity, and your light lasts longer. |

## 57. Data Analyst — Spreadsheets; finds patterns; loves charts

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Data Analyst | **Spot the Pattern** — Once per round, the Director shows you the monster's last-known node on the TV map (the same ping the monster got from noise, shown to you). | **Spot the Pattern** — Once per round, the Director shows you the monster's last-known node, and once per haunt it also shows you one hidden item's anchor. | **Spot the Pattern** — Once per round the last-known node, once per haunt a hidden item's anchor, and once per haunt the monster's next node (where it is going, not where it was). | A data analyst reads the pattern — you see where the monster has been and where it is going, instead of guessing. |

## 58. Lab Technician — Precise samples; gloves on; follows protocol

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Lab Technician | **Follow Protocol** — Traps and curse grabs deal 10 less damage to you (Sanity or Health, whichever the trap hits). | **Follow Protocol** — Traps and curse grabs deal 20 less damage to you. | **Follow Protocol** — Traps and curse grabs deal 20 less damage to you, and once per haunt you can disarm one trap by holding on it for 10s (it never fires). | A lab tech follows protocol so nothing blows up in their face — traps hurt you less, and at T3 you can safely disarm one. |

## 59. Lawyer — Argues everything; knows loopholes; objections on point

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Lawyer | **Objection** — Once per haunt, object to a locked or closed door: it reopens and the monster cannot re-lock it for 10s. | **Loophole** — Twice per haunt, object to a locked or closed door (reopens, cannot re-lock for 20s), and one objection per haunt also opens a barricaded door. | **Cross-Examine** — Three objections per haunt (reopens, cannot re-lock for 30s, one opens a barricaded door), and once per haunt you may ask the Director one yes/no question about the haunt and get a true answer. | A lawyer argues with the house itself — a door that should be shut gets reopened, and at T3 you cross-examine the Director for one true answer. |

*Note: kept the assistant-example tier set (Objection / Loophole / Cross-Examine) and adapted it — Objection and Loophole are now door mechanics with ×10 timers, Cross-Examine keeps the true yes/no question. Still NOT user-locked; the user may replace it.*

## 60. Judge — Decides fairly; gavel; reads fine print

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Judge | **Order in the Court** — Once per haunt, bang the gavel (hold 2s): a monster in your room is stunned for 10s. | **Order in the Court** — Twice per haunt, gavel-stun a monster in your room for 10s. | **Order in the Court** — Three times per haunt, gavel-stun for 10s, and the stunned monster is also driven one node away when the stun ends. | A judge brings order — the gavel stops the monster mid-charge, and at T3 it also sends it to another room. |

## 61. CEO — Delegates everything; talks vision; corner office

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| CEO | **Eats From All Other Professions** — USER-LOCKED 2026-11-11 (user's words, verbatim: "CEO steals a single money denomination per minute automatically from others and makes 20% interest on their own money"). This supersedes the Executive Cut proposal (gap-lane-17 §1) and the sim/ceo-steal behaviour (takes ALL money other living players hold). OPEN DETAILS (proposed, not locked): denomination = 10 coins; steal one denomination per minute from EACH other living player; 20% interest per minute on the CEO's own held money. | **Eats From All Other Professions** — same mechanic as T1; tier scaling OPEN (the user's line does not say whether T1/T2/T3 scale the denomination and interest — user to specify; do not invent it). | **Eats From All Other Professions** — same mechanic as T1; tier scaling OPEN (see T2). | The CEO eats from all other professions. The old salary-list version (gain every minute / take every third minute from sub-$50k professions, 10/20/30 coins) is SUPERSEDED 2026-11-10 and no longer stands. |

*Note — REDEFINED 2026-11-10, MECHANIC LOCKED 2026-11-11: the salary-list structure (gain every minute / take every third minute from sub-$50k professions) is SUPERSEDED and no longer stands. The CEO passive is the user's words, verbatim: "CEO should just eat from all other professions." The concrete mechanic is now USER-LOCKED 2026-11-11: "CEO steals a single money denomination per minute automatically from others and makes 20% interest on their own money." This supersedes the Executive Cut proposal (gap-lane-17 §1) and the sim/ceo-steal behaviour (takes ALL money other living players hold). OPEN DETAILS (proposed, not locked): denomination = 10 coins; steal from EACH other living player per minute; 20% interest per minute on the CEO's own held money; tier scaling OPEN. The sub-$50k profession list is no longer needed (open lock 12 is closed as moot).*

## 62. Non-Profit CEO — Mission driven; grant writer; does more with less

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Non-Profit CEO | **Do More With Less** — When you give a healing item (food or medicine) to a teammate, it heals +10 extra. | **Do More With Less** — Healing items you give a teammate heal +20 extra. | **Do More With Less** — Healing items you give a teammate heal +20 extra, and the teammate also recovers +10 Sanity from the gift. | A non-profit CEO stretches every resource — the same food or medicine does more when you hand it to someone else, because the mission is the team. |

## 63. Manager — Schedules meetings; motivates team; spreadsheet boss

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Manager | **Quiet Coordination** — While you are in a room with at least one teammate, everyone's noise radius is 10% smaller (you move as a coordinated team). | **Quiet Coordination** — Noise radius 20% smaller while you are grouped with a teammate. | **Quiet Coordination** — Noise radius 30% smaller while grouped, and once per haunt you may open or close one door silently (no door noise ping). | A manager coordinates the team — grouped players move quieter together, so the monster gets fewer pings from the party. |

## 64. Accountant — Balances books; tax season stress; calculator brain

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Accountant | **Balanced Books** — Shop prices are 10 coins cheaper for you, one item per round. | **Balanced Books** — Shop prices are 20 coins cheaper for you, one item per round. | **Balanced Books** — Shop prices are 20 coins cheaper for you, one item per round, and you start each party night with +10 coins. | An accountant finds the money — the merchant's prices come down for you, so the party's coins buy more. |

## 65. Banker — Suits; loans; risk assessment

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Banker | **Line of Credit** — Once per round, borrow 10 coins from the TV merchant. Repay by the end of the round or take 10 Sanity damage. | **Line of Credit** — Borrow 20 coins per round, same repayment rule. | **Line of Credit** — Borrow 30 coins per round, same repayment rule, and if you repay on time you gain +10 coins (interest paid to you). | A banker borrows — you can buy the item you need right now and pay for it later, which is exactly what a loan is for. |

## 66. Real Estate Agent — Knows every house; staged rooms; open house smile

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Real Estate Agent | **Open House** — At Haunt start, the Director reveals one hidden anchor (a door, mirror, vent, or corner the house has but the party has not scanned yet) on the TV map. | **Open House** — At Haunt start, two hidden anchors are revealed on the TV map. | **Open House** — At Haunt start, three hidden anchors are revealed, and one hidden item's location is also revealed. | A real estate agent knows every house — you start the haunt already knowing where the rooms and hiding places are. |

## 67. Insurance Agent — Calculates risk; paperwork; calm claims

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Insurance Agent | **Full Coverage** — Once per haunt, a hit that would down you (Health to 0) instead leaves you at 10 Health. | **Full Coverage** — Twice per haunt, a would-be downing hit leaves you at 10 Health. | **Full Coverage** — Three times per haunt, a would-be downing hit leaves you at 10 Health. | An insurance agent is covered — the hit that should have put you down doesn't, once per tier level, because you filed the claim in advance. |

## 68. Salesperson — Talks fast; closes deals; always smiling

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Salesperson | **Close the Deal** — Once per haunt, talk a roamer in your room down: it returns to Patrol for 10s (it stops chasing and goes back to its loop). | **Close the Deal** — Twice per haunt, talk a roamer back to Patrol for 20s. | **Close the Deal** — Three times per haunt, talk a roamer back to Patrol for 30s, and it also drops its current target (it forgets who it was chasing). | A salesperson can talk anyone into anything — including a monster, which goes back to patrolling instead of chasing you. |

## 69. Entrepreneur — Risk taker; pitches ideas; hustles 24/7

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Entrepreneur | **Hustle** — Every time you find an item at an anchor, gain +10 coins (you monetize the find). | **Hustle** — +20 coins per item found. | **Hustle** — +30 coins per item found. | An entrepreneur turns everything into money — every item you pick up also pays, so searching the house funds the shop. |

## 70. Investor — Watches markets; patient money; diversification

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Investor | **Dividends** — At the start of each round, gain +10 coins, passively. | **Dividends** — At the start of each round, gain +20 coins. | **Dividends** — At the start of each round, gain +30 coins. | An investor's money makes money — coins arrive every round without you doing anything, so you can afford the shop between rounds. |

## 71. HR Manager — Hires/fires; mediates conflicts; knows policies

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| HR Manager | **Conflict Resolution** — Once per haunt, calm a Panicked teammate instantly (their Sanity is set to 20, panic ends). | **Conflict Resolution** — Twice per haunt, calm a Panicked teammate instantly. | **Conflict Resolution** — Three times per haunt, calm a Panicked teammate instantly, and their false view (the fake monster / fake door the Director showed them) is also cleared. | HR mediates conflicts — a panicked teammate is a workplace incident, and you resolve it on the spot instead of waiting for light or medicine. |

## 72. Consultant — Slides; frameworks; bills by hour

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Consultant | **Outside Perspective** — Once per haunt, ask the Director which of your two equipped items is more useful for this haunt (it answers truthfully). | **Outside Perspective** — Twice per haunt, and the Director also tells you the best room to search next. | **Outside Perspective** — Three times per haunt, and the Director also reveals one hidden item's anchor. | A consultant is the outside expert — you ask which tool fits the job and where to look next, instead of guessing. |

## 73. Influencer Under 10k Followers — Posts daily; small loyal audience; brand deals tiny

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Influencer Under 10k | **Loyal Followers** — Once per haunt, your followers warn you: the Director tells you the monster's node 10s before it enters your room. | **Loyal Followers** — Twice per haunt, and your followers also warn you when a teammate is about to be targeted. | **Loyal Followers** — Three times per haunt, and once per haunt your post also distracts the monster to a decoy node for 10s. | A small audience is a loyal audience — your followers watch the house for you and warn you before the monster walks in. |

## 74. Influencer Over 100k Followers — Big audience; sponsorships; always filming

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Influencer Over 100k | **Going Live** — Once per haunt, go live: your audience noise draws the monster to a decoy node 10s away from the party. | **Going Live** — Twice per haunt, the monster is drawn to a decoy node for 20s. | **Going Live** — Three times per haunt, the monster is drawn to a decoy node for 30s, and it loses the party's trail (returns to Patrol). | A big audience is a big distraction — a hundred thousand people shouting at once pulls the monster somewhere that isn't you. |

## 75. Streamer — Live chat; reacts loudly; never sleeps

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| Streamer | **Content Creator** — The first time you take Sanity damage each round, gain +10 coins (your scare is content, and content pays). | **Content Creator** — +20 coins the first time you take Sanity damage each round. | **Content Creator** — +30 coins the first time you take Sanity damage each round. | A streamer monetizes getting scared — the monster hurting you literally pays, so taking a scare is never a total loss. |

---

---

## 76. YouTuber

Traits: edits videos; thumbnail face; algorithm brain. Direction: edit / record bonus, thumbnail / attention.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 76. YouTuber | **Thumbnail Reaction** — every time you Capture (Volume DOWN) a monster, you gain +10 Sanity (the clip is that good). | **Thumbnail Reaction** — every Capture gains +20 Sanity for everyone in your room. | **Thumbnail Reaction** — every Capture gains +30 Sanity for everyone in your room, and the captured monster's node is marked for 10s. | Turns the Capture button into a Sanity engine: the YouTuber films the scare instead of just surviving it. |

## 77. Podcaster

Traits: talks for hours; mic voice; interview skills. Direction: talk / interview, audio clue.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 77. Podcaster | **Talk It Out** — whispers and taunts deal 10 less Sanity damage to you (you narrate over them). | **Talk It Out** — whispers and taunts deal 20 less Sanity damage to you, and you gain +10 Sanity when a whisper ends. | **Talk It Out** — whispers and taunts deal 0 Sanity damage to you, and each whisper reveals the monster's current node for 10s (you interview the ghost). | Converts the game's audio attacks into information: the Podcaster is the one player whispers can't hurt. |

## 78. Journalist

Traits: asks questions; chases stories; deadline pressure. Direction: question / info, story / clue.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 78. Journalist | **Deadline Question** — once per round, ask the Director one yes/no question and get a true answer. | **Deadline Question** — once per round, ask the Director one question and get a true one-word answer (a node name, an item name, a monster name). | **Deadline Question** — once per round, ask the Director one question and get a true full-sentence clue. | Buys certainty in a game built on asymmetric info: the Journalist can fact-check the haunt itself. |

## 79. Photographer

Traits: sees light; frames shots; darkroom patience. Direction: light / photo, frame / evidence.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 79. Photographer | **Framed Shot** — every Capture (Volume DOWN) shows whether the monster in frame is real or a fake, for 10s. | **Framed Shot** — every Capture shows real vs fake for 20s, and your room gains +10 Sanity. | **Framed Shot** — every Capture shows real vs fake for 30s, your room gains +10 Sanity, and the Capture counts as one piece of Proof for ritual/banish haunts. | Turns the camera into a truth test: the Photographer is the counter to fake monsters and fake views. |

## 80. Filmmaker

Traits: directs scenes; camera angles; storyboards. Direction: camera / scene, storyboard / plan.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 80. Filmmaker | **Storyboard the Haunt** — at Haunt start, the Director shows you the anchor types in all 3 rooms (your shot list). | **Storyboard the Haunt** — at Haunt start you see the rooms' anchors, and the monster's next patrol node is shown to you 10s before it moves there. | **Storyboard the Haunt** — at Haunt start you see the rooms' anchors and the monster's next patrol node 10s ahead, and the haunt's win-condition steps are listed on your phone. | Gives the party a plan before the scare starts: the Filmmaker knows the set before anyone else does. |

## 81. Musician

Traits: plays by ear; performs live; tour life. Direction: music / sound, performance buff.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 81. Musician | **Encore** — any sound instrument you use (bell, horn, drum, whistle) lasts 10s longer. | **Encore** — any sound instrument you use lasts 20s longer. | **Encore** — any sound instrument you use lasts 30s longer, and your room gains +10 Sanity when you play one. | Makes the shop's sound slot — the one item every belief carries — hit harder and longer. |

## 82. Actor

Traits: becomes characters; memorizes lines; dramatic entrances. Direction: disguise / acting, line / persuasion.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 82. Actor | **Method Acting** — once per haunt, play a prop: the monster ignores you completely for 10s. | **Method Acting** — once per haunt, the monster ignores you for 20s, and your channels cannot be interrupted by the monster while ignored. | **Method Acting** — once per haunt, the monster ignores you for 30s, your channels complete 30% faster while ignored, and the monster investigates a different player's node instead. | A get-out-of-chase-free card: the Actor hides in plain sight by becoming part of the set. |

## 83. Writer

Traits: plots stories; coffee and notebooks; deadline dread. Direction: story / clue, plot / plan.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 83. Writer | **Plot Twist** — you spot one false view, fake noise, or fake clue per round (the Director marks it "draft" for you). | **Plot Twist** — you spot two false views, fake noises, or fake clues per round. | **Plot Twist** — you spot three per round, and the Director also reveals one true clue per round. | Counters the Director's lies directly: the Writer reads the haunt like a draft and sees what's been rewritten. |

## 84. Artist

Traits: sees color; messy studio; sells feelings. Direction: color / symbol clue, art / disguise.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 84. Artist | **Color Code** — fake anchors (fake doors, fake walls, fake mirrors) show a red outline to you. | **Color Code** — fake anchors show red to you, and real items glow for 10s when you enter a room. | **Color Code** — fake anchors show red, real items glow for 10s, and the monster's weak point is marked in gold for your whole party. | Turns visual information into a mechanic: the Artist sees what is real and what is painted on. |

## 85. Graphic Designer

Traits: kerning eye; Adobe brain; client revisions. Direction: symbol / design clue, revision / retry.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 85. Graphic Designer | **Client Revisions** — once per haunt, re-roll one failed attack or hold (same target, new roll). | **Client Revisions** — twice per haunt, re-roll one failed attack or hold. | **Client Revisions** — three times per haunt, re-roll one failed attack or hold. | Erases the worst miss of the haunt: the Designer gets a revision pass on bad luck. |

## 86. Comedian

Traits: jokes in crisis; timing perfect; roasts everyone. Direction: joke / calm, timing / distraction.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 86. Comedian | **Punchline** — after any scare in your room, everyone in the room recovers +10 Sanity (you crack the joke that breaks the tension). | **Punchline** — after any scare in your room, everyone recovers +20 Sanity. | **Punchline** — after any scare in your room, everyone recovers +30 Sanity, and the monster's next taunt fails outright. | Turns every scare into a partial refund: the Comedian is the party's Sanity recovery system. |

## 87. Magician

Traits: sleight of hand; misdirection; showmanship. Direction: misdirection / disguise, hand trick / steal.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 87. Magician | **Misdirection** — once per round, send a fake noise ping to a distant node (the monster investigates the wrong room). | **Misdirection** — twice per round, send a fake noise ping to a distant node. | **Misdirection** — three times per round, send a fake noise ping to a distant node. | Gives the party a decoy on demand: the Magician moves the monster with a trick instead of a fight. |

## 88. DJ

Traits: reads crowd; beat drops; night owl. Direction: crowd / music, beat / timing.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 88. DJ | **Tempo** — your spell, sound-instrument, and catchphrase cooldowns are 10s shorter (never below 10s). | **Tempo** — your spell, sound-instrument, and catchphrase cooldowns are 20s shorter (never below 10s). | **Tempo** — your spell, sound-instrument, and catchphrase cooldowns are 30s shorter (never below 10s). | Lets the DJ use the party's best abilities more often: the beat keeps the cooldowns short. |

## 89. Teacher

Traits: explains clearly; grades papers; classroom control. Direction: explain / teach team, classroom / order.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 89. Teacher | **Class Is In Session** — every time you complete a ritual or proof step, every teammate in your room gains +10 Sanity (they learned something). | **Class Is In Session** — every ritual or proof step you complete gives every teammate in your room +20 Sanity. | **Class Is In Session** — every ritual or proof step you complete gives every teammate in your room +30 Sanity and +10 Health. | Rewards doing the haunt's objective: the Teacher turns progress into healing for the whole class. |

## 90. Professor

Traits: lectures long; research deep; office hours. Direction: research / clue, lecture / calm.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 90. Professor | **Office Hours** — once per haunt, the Director gives you one true hint (a weakness, a node, a step). | **Office Hours** — twice per haunt, the Director gives you one true hint each time. | **Office Hours** — three times per haunt, the Director gives you one true hint each time. | Free, true information on tap: the Professor's research is a hint the party doesn't have to earn. |

## 91. Pastor / Priest / Rabbi / Imam (faith leader, generic)

Traits: leads services; counsels; knows scripture. Direction: counsel / sanity, service / community buff.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 91. Faith Leader | **Pastoral Care** — hold on a teammate for 3s to restore +10 Sanity to them (you counsel them through the fear). | **Pastoral Care** — hold on a teammate for 3s to restore +20 Sanity to them. | **Pastoral Care** — hold on a teammate for 3s to restore +30 Sanity and clear one fear or curse on them. | A Sanity healer with hands, not items: the Faith Leader is the party's walking medicine cabinet for fear. |

## 92. Social Worker

Traits: helps families; paperwork mountain; big empathy. Direction: help / rescue, empathy / calm.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 92. Social Worker | **Safety Net** — any downed teammate in your room recovers +10 Health every 10s until revived. | **Safety Net** — any downed teammate in your room recovers +20 Health every 10s until revived. | **Safety Net** — any downed teammate in your room recovers +30 Health every 10s until revived, and wakes with +10 Sanity. | Keeps downed players alive long enough to be revived: the Social Worker makes a downed teammate a waiting patient, not a lost one. |

## 93. Soldier / Veteran

Traits: discipline; drills; follows orders. Direction: discipline / stamina, drill / team order.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 93. Soldier / Veteran | **Stand Your Ground** — any barricade you hold lasts 10s longer. | **Stand Your Ground** — any barricade you hold lasts 20s longer. | **Stand Your Ground** — any barricade you hold lasts 30s longer, and the first monster that breaks it takes 10 damage. | Makes the zombie/board-up game survivable: the Soldier's door holds when everyone else's gives way. |

## 94. Coach

Traits: motivates team; whistles; practice drills. Direction: motivate / stamina, drill / team buff.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 94. Coach | **Halftime Speech** — once per round, rally everyone in your room: +10 Health each. | **Halftime Speech** — once per round, rally everyone in your room: +20 Health each. | **Halftime Speech** — once per round, rally everyone in your room: +30 Health and +10 Sanity each. | A room-wide heal on a whistle: the Coach is the party's second wind between fights. |

## 95. Personal Trainer

Traits: counts reps; form check; protein advice. Direction: strength / stamina, form / movement.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 95. Personal Trainer | **Personal Best** — your melee damage is +10 (good form, every rep counts). | **Personal Best** — your melee damage is +20. | **Personal Best** — your melee damage is +30, and you cannot be grabbed (your form is too solid to hold). | The straightforward strength passive: the Trainer hits harder than anyone, every swing. |

## 96. Gamer (pro / hardcore)

Traits: knows metas; fast reflexes; all-night sessions. Direction: meta / game knowledge, reflex speed.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 96. Gamer | **Quick Time** — your dodge chance is +10% (fast reflexes, you saw the telegraph). | **Quick Time** — your dodge chance is +20%. | **Quick Time** — your dodge chance is +30%, and the first monster attack that would hit you each haunt misses outright. | The reflex passive: the Gamer dodges what everyone else has to tank. |

## 97. Student Athlete

Traits: trains and studies; team spirit; early practice. Direction: team / stamina, practice / speed.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 97. Student Athlete | **Second Wind** — once per haunt, when your Health drops below 30, you recover +10 Health. | **Second Wind** — once per haunt, when your Health drops below 30, you recover +20 Health. | **Second Wind** — once per haunt, when your Health drops below 30, you recover +30 Health and +10 Sanity. | A comeback heal at the exact moment a player would go down: the Athlete gets up when the game says stay down. |

## 98. Unemployed

Traits: free time; job hunting; resourceful. Direction: free time / exploration, resourceful / scavenge.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 98. Unemployed | **Free Time** — every room you search gives you +10 coins (you had time to look properly). | **Free Time** — every room you search gives you +20 coins. | **Free Time** — every room you search gives you +30 coins, and one extra item spawns for you per haunt. | Turns spare time into the party's economy: the Unemployed funds the shop for everyone else. |

## 99. Retired Teacher

Traits: stories; patience; red pen. Direction: patience / story clue, red pen / mark.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 99. Retired Teacher | **Red Pen** — once per haunt, mark one monster: it takes +10 damage from every hit while marked. | **Red Pen** — once per haunt, mark one monster: it takes +20 damage from every hit while marked. | **Red Pen** — once per haunt, mark one monster: it takes +30 damage from every hit while marked, and its weak point is shown to the whole party. | A team-wide damage amplifier on the scariest thing in the room: the Teacher grades the monster, and everyone hits harder. |

## 100. Stay-at-Home Parent (general)

Traits: runs household; schedules; multitasks. Direction: household / inventory, schedule / coordination.

| Profession | Tier 1 | Tier 2 | Tier 3 | How it helps |
|---|---|---|---|---|
| 100. Stay-at-Home Parent | **Household Manager** — +1 inventory slot (everything has its place). | **Household Manager** — +2 inventory slots. | **Household Manager** — +2 inventory slots, and equipping an item is instant (no 1s equip time). | Pure carrying capacity with no downside: the Parent holds the party's spare gear so nobody has to choose what to drop. |

---

---

## Open locks (user to lock — consolidated from all four part files)

1. **Professions #4–#6 replaced 2026-11-09 (RESOLVED):** Stay-at-Home Daughter, Single Dad, and Single Mom are out, replaced by Locksmith (#4), Tattoo Artist (#5), Mortician (#6) — IDs, haunt-math y values, and C6 tiers unchanged. Belief 26 Single Parent is a belief, not a profession, and is unchanged. The three replacement jobs are PROPOSED — user to lock.
2. **Purse / pepper-spray weapon ownership — RESOLVED 2026-11-10:** professions and Karen do NOT get weapon sets — the profession-weapons idea was a mistake. Karen keeps her purse-slot PASSIVE (inventory slots, #1) — that is a passive, not a weapon set. The KAREN-M purse melee is stripped from the weapons master. The pepper spray belongs to Belief 26 Single Parent as 26P (a belief weapon, not a profession weapon), and the diaper bag melee belongs to Belief 26 as 26M.
3. **Info-giving overlap (the "one true thing" family):** Retiree (house truths), Bar Tender (player truths), Florist (room clues), Librarian T3 (nearest item), Bud Tender T3 (weakness in one word), Hairdresser T3 (one haunt truth), Scientist (true/false test), Consultant (which item / best room), Data Analyst (last-known node / hidden item / next node), Journalist (yes/no → one-word → full sentence), Professor (free hints), Doctor T3 (weakness in one word), Police Officer (real-or-fake noise check), Writer (spot fakes), Artist (fake anchors). The flavours differ (house vs player vs room vs item vs weakness vs fake), but the Director-side rule for "one true thing" needs one shared definition — what counts as a truth, and whether the same truth can be asked twice. User to lock the shared rule, or re-scope the closest dupes (Scientist vs Consultant vs Data Analyst; Journalist vs Professor; Writer vs Artist).
4. **Food-healing stacking:** Grandmother, Chef, Baker, College Student, Farmer, Pharmacist, Non-Profit CEO, and Doctor all boost food/medicine healing, with different targets (shared / generic / self). (Single Mom's Budget Stretch left with the profession when #6 was replaced 2026-11-09.) If several are in one party, healing stacks need a cap rule — user to lock whether food-heal bonuses stack or only the largest applies.
5. **Revive stacking:** Foster Parent (+Sanity on revive), Pilot (+Health on revive), Paramedic (+Sanity on revive), Nurse (+Sanity healing), Social Worker (downed teammates regen), and Firefighter (carry downed teammates) all touch the same revive. One profession per player, so no single player stacks them — but a team with several of these reviving the same player would stack. C4 owns whether revive bonuses stack. Foster Parent T3's revive-from-distance (a downed teammate within 10m stands up without a Hold) breaks the Hold-3s revive rule — user to confirm the exception is wanted, or replace it with a faster Hold.
6. **Barricade-repair overlap (RESOLVED by the #4–#6 replacement):** Single Dad's duct-tape repair left with the profession when #5 was replaced 2026-11-09. Grandfather's old-tool direction no longer collides with a duct-tape passive — if the user wants Grandfather's old tools as a mechanic, the slot is now free. Carpenter and Engineer also add barricade HP (+10/+20/+30 each) — user to lock whether barricade-HP bonuses stack.
7. **Security Guard vs Hunter overlap:** both are monster-tracking passives (Guard = the ping itself lingers, Hunter = the trail/origin). They feel different in play, but the user may want one re-scoped. Flagged, not merged.
8. **YouTuber vs Photographer overlap:** both pay off on Capture (Volume DOWN). YouTuber = Sanity from reactions, Photographer = real-vs-fake truth + Proof. If that feels like two Capture passives, say which one should move off Capture — or keep both, since they pay different rewards.
9. **Salesperson vs Judge stun overlap:** both stop a monster in the room (talk-down to Patrol vs gavel stun). Different mechanics (Patrol return vs stun + drive away), but both are "monster stops attacking you" — user to confirm both stay.
10. **Actor vs Magician hide overlap:** both hide the player from the monster (Actor = monster ignores you, Magician = monster investigates a fake ping). Confirm both are wanted — they solve the same problem two ways.
11. **Pet Sitter vs Veterinarian:** both touch supporting monsters (Sitter tames one into a decoy, Vet is ignored by them). Different mechanics, same target — user to confirm both stay.
12. **CEO sub-$50k profession list — CLOSED AS MOOT 2026-11-10.** The CEO passive was REDEFINED ("CEO should just eat from all other professions") and the salary-list version it gated is SUPERSEDED — no sub-$50k list is needed any more. The new mechanic itself is OPEN (exact mechanic unspecified — user to specify; do not invent one).
13. **Merchant credit rules (Banker #65).** The Line of Credit borrows from the TV merchant and repays by round end — the merchant's lending, debt, and Sanity-penalty rules are not defined in C4/C6. User to lock whether the merchant can lend, and what happens to unpaid debt between rounds.
14. **Shop discount stacking (Accountant #64).** If an Accountant and a Hacker discount (or a Sarcastic-item discount) apply to the same purchase, do they stack? User to lock.
15. **"Once per round" vs "once per haunt" counts.** Several passives use per-round triggers (Therapist breather heal, Data Analyst node reveal, Banker borrow, Influencer warnings) and per-haunt limits (Actor, Graphic Designer, Professor, Red Pen, Second Wind). The round structure is R1/R2/R3 + breathers — the trigger points are DRAFT and need the C5 loop file to confirm what counts as a round boundary, and the per-haunt limits need a per-haunt reset rule confirmed (they reset each haunt, not each round).
16. **Absent Father's "weak team support":** the class-file direction hints at a team-support weakness. Per the brief, no downside was invented — the passive is vanish-only. User to confirm the weakness is dropped, or define it.
17. **Unused trait directions:** Sailor's knots trait (weather warning chosen — Welder already seals doors); Fisherman's "knows water" (Patience uses patience only); Firefighter's heat resistance (rescue chosen). (Single Dad's "stamina drain slower when alone" left with the profession when #5 was replaced 2026-11-09.) Each remaining one is still available as an alternative or a T3 rider. User to pick, or leave unused.
18. **Delivery Driver "GPS dependent":** the class-file trait implies the GPS can fail. No failure state was invented. If GPS can cut out (dark rooms, Lovecraft geometry), the shortcut/map rules need a failure clause — user to say. The Shortcut is also defined as silent (no noise ping for the move) — an exception to "every movement makes noise". User to confirm silent movement is allowed, or give the shortcut a noise radius.
19. **Teenager meme vs Director fake-noise rules:** "Look At This Meme" pauses the monster by showing it a phone. The Director's fake-noise rules (pre-briefed, logged, on cooldown) do not cover a player-initiated monster pause. Needs a C3 Director-side rule: does the meme count as a taunt, a lure, or a scripted pause?
20. **Karen T3 purse-block:** "absorbs one monster hit up to 30 damage" — needs a ruling on whether it blocks a Thanatos-style aerial drop (standing-still attack) or only a normal hit. User to lock.
21. **Truck Driver radio:** "talk with no noise ping" needs a C1 host rule for a radio/whisper channel (voice vs text, who hears it, whether the Director hears it). Mic is not in Phase 0/1 — the radio is a design-only mechanic until then.
22. **Plumber vent travel:** needs the anchor graph to define which vent anchors connect to which rooms. If a house has no vent, the passive does nothing — needs a fallback (walk to the nearest door anchor silently) or a "no vent, no travel" rule.
23. **Roofer dodge-when-still:** the dodge formula adds Agility × 3% — a flat +10/+20/+30 dodge while still is a new modifier. C4 owns whether dodge modifiers stack or cap (all %s clamp 5–95%). Same question for Physical Therapist (+10/+20 dodge), Gamer (+10%/+20%/+30% dodge), Hairdresser (+10%/+20%/+30% hit), Dentist (+10/+20/+30 weak-point hit).
24. **Dentist weak-point hit:** weak points are revealed by belief items / clues (Tarot, Bagua Mirror). If no weak point is revealed in a haunt, the passive does nothing — needs a fallback (e.g. +10 hit on any monster at T1) or accept it as a situational passive.
25. **Doctor T3 diagnose:** "the Director tells you the monster's weakness in one word" overlaps the R1 weakness-teaching rule (every haunt teaches its weakness in R1). The diagnose may be redundant in R1 and strong in R2/R3 — user to say whether it stays.
26. **Influencer warnings vs monster knowledge.** Influencer Under 10k (#73) gets a 10s advance warning of the monster entering a room — the Director must know the monster's path 10s ahead, which the noise spec does not guarantee (monsters react to pings). If the monster's path is not predictable, the warning becomes a guess. Flag for C1/C3. Same question for Filmmaker T2/T3 (next patrol node shown 10s ahead).
27. **Lawyer #59 door rules.** "The monster cannot re-lock it" assumes monsters can lock doors — no file currently gives monsters a door-locking action. If monsters cannot lock doors, the clause is dead text. User to lock whether monsters lock doors.
28. **Programmer #56 battery extension.** "Flashlight battery lasts 10s longer" assumes a per-battery duration number, which is not set anywhere (batteries drain by time + use, no seconds given). User to lock battery duration first, or cut that clause.
29. **DJ Tempo floor:** cooldowns are reduced 10/20/30s but never below 10s. Most spell/sound cooldowns are 10–30s, so at T3 many hit the floor — confirm the floor is wanted, or let T3 cut to 0s for one ability.
30. **Personal Trainer +30 melee at T3:** stacks on top of Might-based damage and belief weapons. Confirm a flat +30 is acceptable, or cap it against the C4 damage table.
31. **Gamer T3 guaranteed miss:** "first attack that would hit you misses outright" is a scripted beat, not a %. Confirm it is acceptable, or replace with +30% dodge only.
32. **Unemployed T3 extra item spawn:** an extra item per haunt changes the spawn count (players × 3 + 2). Confirm the spawn pool can absorb +1, or change T3 to coins only.
33. **Stay-at-Home Parent vs Karen (#1):** the general Parent gets +1/+2 slots with no downside; Karen gets purse 2 → 4 WITH the hoarder downside. Confirm the two are meant to feel different this way — one is "organized," the other is "carries everything, can't put it down."
34. **Faith Leader generic label:** #91 covers Pastor / Priest / Rabbi / Imam as one generic profession. Confirm one shared passive is right, or split it by faith (would need 4 separate passives).
35. **"Search a room" (Unemployed):** no formal search action exists in the combat file yet — rooms are explored by entering them. Define "search" as entering a room and spending 10s in it, or add a search hold action. User to lock.
36. **Stat interaction:** the combat file proposes starting stats as base 4 + Profession +2 / Belief +1 / Profession −1. These passives do NOT set starting stats — they are separate permanent abilities. If the user wants passives to also move starting stats, that is a second pass.
37. **All 300 passives USER-LOCKED 2026-11-10 (approved, conditional on no movement/player-speed buffs — verified, see lock 38).** Karen's base purse passive was already user-locked. The CEO structure is REPLACED (see §61 note 2026-11-10) — the old salary-list version no longer stands.
38. **Movement-speed ban conversions (2026-11-09, user-locked):** Barista, Mailman, Actor, Foster Parent converted to item-use speed — see combat file §14 conversion table. Delivery Driver Shortcut reviewed and kept (a node jump, not a speed buff); its silent-move question stays open (see lock 18). Base channel times, interrupt rules, and use-speed stacking are DRAFT in combat file §6.5. **VERIFICATION 2026-11-10 (approval condition checked):** grep across all 300 passives for move/speed/sprint/walk/faster/slower/quick found NO passive that buffs movement or player speed. Delivery Driver Shortcut and Plumber vent travel are node jumps (instant relocation), not speed buffs — already reviewed and kept (combat §14). Basement Boy "Sanity drain slower" is a Sanity-drain rate; Nurse "recovers faster" is a recovery rate; dodge bonuses (Physical Therapist, Gamer, Roofer) are dodge chance, not movement. No conversions were needed — the condition is met.

## What the user still needs to lock (short list)
- Lock the three replacement professions (Locksmith #4, Tattoo Artist #5, Mortician #6 — PROPOSED 2026-11-09).
- The CEO passive mechanic is OPEN (redefined 2026-11-10 — "CEO should just eat from all other professions"; exact mechanic unspecified, user to specify).
- Whether info-giving bonuses stack / share one Director "true thing" rule, and whether food-heal bonuses stack.
- The C1/C3 Director-side rules (radio channel, meme pause, vent-travel fallback, monster-waits, fake-noise checks).
- All 300 passive numbers — APPROVED, USER-LOCKED 2026-11-10 (conditional on no movement/player-speed buffs — verified, see lock 38).
- Movement-speed ban is locked; base channel times, interrupt rules, and use-speed stacking are DRAFT (combat file §6.5).
