# Horror Assets — Full List

Every asset the AR party horror game is trying to have, in one place. Pulled from the game's own master files — the class system, item / buff / weapons masters, 3D asset masters, Tripo prompt packs, spells, catchphrases, ambient environments, filter and lighting specs, and the TV / shop system — with locked rules kept separate from drafts and gaps.

**How to read the status tags**

- **LOCKED** — you locked it. It ships as written.
- **DRAFT / PROPOSED** — designed and written up, waiting on your lock.
- **FOUND** — a real free / open-source model was found for it (URL on file in the 3D masters). Found is not downloaded, and downloaded is not in the game.
- **PROMPT READY** — a copy-paste Tripo prompt exists for it.
- **GAP** — wanted, no model / prompt / spec yet.
- **PARKED** — deliberately on hold. Do not build it until you un-park it.
- **DROPPED / REMOVED** — cut on purpose. Listed so nobody re-adds it.

**The headline count**

| Family | Count |
|---|---|
| Beliefs (character half 1) | 26 |
| Belief items, serious — D01–D260 + D289–D294 | 266 |
| Sarcastic items — S01–S130 | 130 |
| Pantheon items, anyone can use — E01–E66 | 66 |
| Common items, anyone can use — COM-01–COM-84 | 84 |
| Professions (character half 2) | 100 core + 5 expansion |
| Profession passives | 300 (100 professions × 3 tiers) |
| Belief weapons, active | 37 for Beliefs 1–20 + pairs for Beliefs 21–26 |
| Catchphrases — Q01–Q26 | 26 phrases, 3 stages each |
| Spells — S-01–S-08 × 26 belief skins | 8 spells, 208 skins / prayers |
| Horror genres / game modes / archetypes | 11 / 11 / 12 |
| Event templates | 50 (EVT-01–EVT-50) |
| Monsters with Tripo prompts | 40 genre monsters (M01–M40) + 11 genre silhouettes |
| Horror-prop 3D assets catalogued | 210, in 8 unlock groups |
| Ambient environment items catalogued | ~134 room items + architectural shell |
| Bag handles / bag interiors | 62 / 26 |
| Player-card head shapes | 69 (reused coach heads) |
| Design styles proposed | 11 (Style 0–10) |
| Filter looks built as references | 8 filters (F2–F8 + clean) × 6 base scenes, plus Combo E |
| AI-generated horror asset lanes researched | 10 — **PARKED** |

That is **546 named playable items** (266 D + 130 S + 66 E + 84 COM) before weapons-as-items, spells, monsters, environments, and presentation assets are counted. With anchor poses, the animation file counts **539 items needing a distinct first-person feel**, built from about 32 base clips.

---

## 1. Characters — beliefs (26)

Character = **Belief + Profession**. Belief gives the starting item, the item pool, the weapon pair, the catchphrase, the spell skins, and the clothes on the player card. Belief is the shirt / jacket area only on the card — never headwear. Uses for belief items: **3 base, +1 per affinity level (L0 3, L1 4, L2 5, L3 6) — LOCKED.** Affinity: L1 +10% LOCKED; L2 +20% / L3 +30% DRAFT.

| # | Belief | Items | Weapon pair (melee / projectile) | Catchphrase |
|---|---|---|---|---|
| 1 | Catholic | D01–D10 | Crucifix / Holy Water Flick | Q01 “The power of Christ compels you” |
| 2 | Hindu | D11–D20 | Blade of Kali / Arrow of Rama | Q02 “Om Namah Shivaya” |
| 3 | Muslim | D21–D30 | Crescent Lantern Swing / Sadaqah Coin Toss | Q03 “A'udhu billah” |
| 4 | Sikh | D31–D40 + D294 | Kirpan / Spicy Pocket Sand (D294) | Q04 “Waheguru” |
| 5 | Mega Church | D41–D50 | Worship Guitar / Communion Wafers (D290, proposed) | Q05 “In Jesus' name!” |
| 6 | Mormon | D51–D60 | Pioneer Handcart Wheel (D57) / Golden Tablets (D291, proposed) | Q06 “Families can be together forever” |
| 7 | Jewish | D61–D70 | Maccabee Hammer (D289) / Dreidel | Q07 “Shema Yisrael” |
| 8 | Buddhist | D71–D80 | Singing Bowl (D72) / Prayer Flag | Q08 “Om” |
| 9 | Taoist | D81–D90 | Jade Knuckle Token / Crane Feather Dart | Q09 “Wu wei” |
| 10 | Witch Doctor / Folk Healer | D91–D100 | Root Charm Club / Bone Dice | Q10 “Ashe” |
| 11 | Flat Earther | D101–D110 | Horizon Ruler / Flat Map Disc | Q11 “Where is the curve?” |
| 12 | Satanism | D111–D120 | Inverted Cross / Serpent Token | Q12 “Hail Satan” |
| 13 | Astrology | D121–D130 | Crystal Ball Flail / Tarot Card Throw | Q13 “Mercury is in retrograde!” |
| 14 | Atheism / Science | D131–D140 | Fossil Bone Club / Rocket Token | Q14 “Show me the evidence!” |
| 15 | Scientology | D141–D150 | E-Meter Cans / ARC Triangle Disc | Q15 “I am Clear.” |
| 16 | Conspiracy Theorist | D151–D160 | Red String Board / Chemtrail Sample | Q16 “Do your own research!” |
| 17 | Corporate Capitalist BAAL-lance Worshiper | D161–D170 | Profit Scale / Storm Lightning Token | Q17 “Buy low, sell high!” |
| 18 | MAGA | D171–D180 | Border Wall Brick / Patriot Eagle Token | Q18 “Drain the swamp!” |
| 19 | LGBTQ+ | D181–D190 | Stanley Water Bottle / Sex Toys from a Handheld Shopping Basket — both LOCKED concepts | Q19 “We're here, we're queer!” |
| 20 | Gymbro | D191–D200 | Lifting Belt (D193) / PR Plate | Q20 “One more rep!” |
| 21 | Cartel / Hood Brotherhood | D201–D210 | Heavy Block Chain (D201) / The Block Glock — LOCKED concept | Q21 “This is my block.” |
| 22 | Homeless / Addict | D211–D220 + D292–D293 | Used Needle (D293) / Pocket Fentanyl (D292) — both LOCKED, you named them | Q22 “Spare change?” |
| 23 | Vegan | D221–D230 | Seitan Steak (D224) / Avocado Pit (D229) | Q23 “Plants only.” |
| 24 | Emo / Depressed / Apathetic | D231–D240 | From the D231–D240 set (pair in the new-beliefs master) | Q24 “Whatever.” |
| 25 | Stoner / Philosophy | D241–D250 | From the D241–D250 set (pair in the new-beliefs master) | Q25 “It's all connected, man.” |
| 26 | Single Parent | D251–D260 | Diaper Bag (melee) / Pepper Spray (26P, projectile) | Q26 “Go to your room!” — phrase + SEND effect LOCKED |

**Removed weapon rows — do not re-add:** Mega Church projectile (old 05P, Coffee Cup Throw), Mormon projectile (old 06P, Deseret Honey Jar), Jewish melee (old 07M, Stale Challah Loaf). Their D-items (D43, D60, D64) were dropped with them. Replacements D289–D291 above fill the gaps.

**Weapon levels — LOCKED:** L1 Basic 100% (nothing attached) · L2 Mythology 130% (myth **or** crime tie, never both) · L3 Belief 150%, 180% on a religion match (belief only, **never** crime-tied). Every belief weapon above is L3. Combo multipliers — LOCKED (Reading A): same-sect 200%, other-sect 170%, myth / crime 150%.

## 2. Characters — professions (100 + 5)

Profession gives a **permanent passive in 3 tiers** and the facial / below-neck accessories on the player card. Hats and head accessories are allowed for professions only. **Professions get no weapon sets — LOCKED** (the earlier profession-weapons idea was a mistake; Karen's purse is a passive, not a weapon). All 300 passives (100 × 3 tiers) were approved on the condition that **none buffs player movement speed** — verified, none remain.

**Home, Family, Identity (1–12):** 1 Karen · 2 Basement Boy · 3 Absent Father · 4 Locksmith · 5 Tattoo Artist · 6 Mortician · 7 Grandmother · 8 Grandfather · 9 Teenager · 10 College Student · 11 Retiree · 12 Foster Parent

> Profession #1 is **Karen** (renamed from Mother, LOCKED): demands to speak to the manager, knows her rights, purse passive kept verbatim — 2 inventory slots → 4, hoarder, cannot put items down once picked up. #4–#6 (Locksmith / Tattoo Artist / Mortician) replaced Stay-at-Home Daughter / Single Dad / Single Mom so haunt-math values did not shift; those three are PROPOSED, not yet locked.

**Service, Food, Retail (13–30):** 13 Barista · 14 Bud Tender · 15 Bar Tender · 16 Waiter / Waitress · 17 Cashier · 18 Mailman · 19 Delivery Driver · 20 Hairdresser · 21 Chef · 22 Baker · 23 Butcher · 24 Florist · 25 Librarian · 26 Retail Worker · 27 Security Guard · 28 Janitor · 29 House Cleaner · 30 Pet Sitter

**Trades, Transport, Outdoors (31–45):** 31 Plumber · 32 Electrician · 33 Carpenter · 34 Mechanic · 35 Welder · 36 Roofer · 37 Farmer · 38 Fisherman · 39 Hunter · 40 Truck Driver · 41 Bus Driver · 42 Pilot · 43 Sailor · 44 Firefighter · 45 Police Officer

**Medical, Care, Science (46–58):** 46 Doctor · 47 Nurse · 48 Paramedic · 49 Dentist · 50 Veterinarian · 51 Therapist · 52 Pharmacist · 53 Physical Therapist · 54 Scientist · 55 Engineer · 56 Programmer · 57 Data Analyst · 58 Lab Technician

**Law, Business, Money (59–72):** 59 Lawyer · 60 Judge · 61 CEO · 62 Non-Profit CEO · 63 Manager · 64 Accountant · 65 Banker · 66 Real Estate Agent · 67 Insurance Agent · 68 Salesperson · 69 Entrepreneur · 70 Investor · 71 HR Manager · 72 Consultant

> **CEO passive — LOCKED in your words:** “CEO steals a single money denomination per minute automatically from others and makes 20% interest on their own money.” Denomination size, per-player vs one target, and tier scaling are still OPEN.

**Creative, Media, Influence (73–88):** 73 Influencer Under 10k Followers · 74 Influencer Over 100k Followers · 75 Streamer · 76 YouTuber · 77 Podcaster · 78 Journalist · 79 Photographer · 80 Filmmaker · 81 Musician · 82 Actor · 83 Writer · 84 Artist · 85 Graphic Designer · 86 Comedian · 87 Magician · 88 DJ

**Education, Religion, Community, Other (89–100):** 89 Teacher · 90 Professor · 91 Pastor / Priest / Rabbi / Imam · 92 Social Worker · 93 Soldier / Veteran · 94 Coach · 95 Personal Trainer · 96 Gamer · 97 Student Athlete · 98 Unemployed · 99 Retired Teacher · 100 Stay-at-Home Parent

**Expansion set (+5, written 2026-11-11):** five further professions with fit / asset notes, in `profession-expansions-5-20261111.md` and `profession-fit-assets-5-20261111.md` — taking the designed total to **105** if you keep them. Target was 100–200 professions, max ~100 in v1.

## 3. Player-card assets

- **69 head shapes** — the 69 coach models' unique head shapes, reused. Each shape is associated with a different haunt. The player's selfie is stretched over the front of the head shape, or an in-game image is used instead.
- **26 belief busts / outfits** — bust = neck, shoulders, chest, space above the head. Clothes match the belief; tapping the clothes opens the denomination picker, and changing denomination changes the clothes and the belief. Level variations add complexity / standing to the bust (Tripo Section I).
- **100+ profession accessories** — facial accessory plus below-neck accessories (purse strap, necklaces, stethoscope, apron, hair, and similar), overlaying any head shape.
- **Card itself** — full-screen; identifiers and loadout on the front, changeable from the card; the back shows the belief items plus the level / stats of the selected class, Betrayal-style. Personal effects MOM INC allows go on the other side.
- **No CG hands, ever — LOCKED.** No hand model, no hand rig, no first-person arms mesh. The fist is the player's real hand, rear-camera tracked.

## 4. Belief items — the full D-list (266)

Every D-item needs: a 3D model or Tripo build, an icon, a buff / effect, a haunt + archetype assignment (the mapping file runs to **1,512 rows**), a spawn rule, an anchor pose, and a signature flourish if it is in the top 60. Damage / effect numbers follow the ×10 rule; tier follows weapon level (see §1).

### Beliefs 1–10 (D01–D100)

- **Catholic (D01–D10):** D01 Crucifix · D02 Holy Water · D03 Virgin Mary Candle · D04 Rosary · D05 Scapular · D06 St. Christopher Medal · D07 St. Benedict Medal · D08 Confession Stole Token · D09 Cathedral Bell Chime · D10 Communion Wafer Token
- **Hindu (D11–D20):** D11 Ganesh Statue · D12 Blade of Kali · D13 Arrow of Rama · D14 Lotus Mala · D15 Trishul of Shiva · D16 Hanuman Blessing · D17 Lakshmi Coin · D18 Om Pendant · D19 Tulsi Leaf · D20 Durga Sword
- **Muslim (D21–D30):** D21 Misbaha Prayer Beads · D22 Prayer Rug · D23 Zamzam Water · D24 Crescent Lantern · D25 Calligraphy Plaque · D26 Attar Perfume · D27 Date of Breaking Fast · D28 Compass Qibla Token · D29 Hijab Veil Token · D30 Sadaqah Coin
- **Sikh (D31–D40):** D31 Kara Bracelet · D32 Kirpan Token · D33 Kanga Comb · D34 Kesh Hair Token · D35 Kachera Token · D36 Turban Wrap · D37 Langar Bowl · D38 Khanda Emblem · D39 Gurdwara Bell · D40 Seva Apron
- **Mega Church (D41–D50):** D41 Worship Band Guitar Pick · D42 Stadium Seat Cushion · D43 Coffee Cup Blessing — **DROPPED** · D44 Testimony Mic · D45 Life Group Notebook · D46 Baptism Towel · D47 Offering Envelope · D48 Sermon Series Booklet · D49 Volunteer Lanyard — **DROPPED** · D50 Fog Machine Puff
- **Mormon (D51–D60):** D51 Temple Recommend Card · D52 Book of Mormon Token · D53 Missionary Name Tag · D54 Family History Chart · D55 Word of Wisdom Tea Token · D56 Garment Token · D57 Pioneer Handcart Wheel · D58 Sealing Key · D59 Relief Society Basket — **DROPPED** · D60 Deseret Honey Jar — **DROPPED**
- **Jewish (D61–D70):** D61 Mezuzah · D62 Star of David Pendant · D63 Dreidel · D64 Challah Bread — **DROPPED** · D65 Menorah Candle · D66 Hamsa Hand · D67 Kippah · D68 Shofar Horn · D69 Torah Pointer (Yad) · D70 Shabbat Candles
- **Buddhist (D71–D80):** D71 Mala Prayer Beads — **KEPT, still needs its specific haunt assignment (OPEN)** · D72 Singing Bowl · D73 Lotus Flower · D74 Bodhi Leaf · D75 Prayer Flag · D76 Incense Stick · D77 Zen Garden Rake · D78 Buddha Statue Token · D79 Dharma Wheel · D80 Meditation Cushion — **DROPPED**
- **Taoist (D81–D90):** D81 Bagua Mirror · D82 Fu Talisman · D83 Taiji Pendant · D84 Jade Token · D85 I Ching Coins · D86 Dragon Scale · D87 Five Elements Charm · D88 Peach of Immortality · D89 Crane Feather · D90 Alchemy Pill Token
- **Witch Doctor (D91–D100):** D91 Gris-Gris Pouch · D92 Healing Drum · D93 Herbal Bundle · D94 Bone Dice · D95 Ancestor Candle · D96 River Stone · D97 Mask Token · D98 Smoke Bundle · D99 Root Charm · D100 Community Song Token

### Beliefs 11–20 (D101–D200)

- **Flat Earther (D101–D110):** D101 Flat Map · D102 Ice Wall Token · D103 Compass That Spins · D104 Level Water Bottle · D105 Dome Sky Token · D106 Telescope of Doubt · D107 Airline Route Chart · D108 NASA Photo Doubt Stamp · D109 Horizon Ruler · D110 Truth Seeker Notebook
- **Satanism (D111–D120):** D111 Baphomet Sigil · D112 Inverted Cross Token · D113 Black Candle · D114 Leviathan Cross · D115 Book of Rebellion · D116 Goat Horn · D117 Pentagram Pendant · D118 Altar Chalice · D119 Serpent Token · D120 Individualist Creed Card
- **Astrology (D121–D130):** D121 Zodiac Wheel · D122 Birth Chart · D123 Crystal Ball · D124 Moon Phase Token · D125 Mercury Retrograde Charm · D126 Tarot Card Token · D127 Star Map · D128 Amethyst Crystal · D129 House Token · D130 Comet Token
- **Atheism / Science (D131–D140):** D131 Telescope · D132 Periodic Table Card · D133 Lab Coat Token · D134 Fossil Token · D135 Microscope Slide · D136 Equation Notebook · D137 DNA Helix · D138 Rocket Token · D139 Skeptic's Magnifier · D140 Big Bang Token
- **Scientology (D141–D150):** D141 E-Meter Cans · D142 Auditing Notebook · D143 ARC Triangle · D144 Bridge Chart — **DROPPED** · D145 Dianetics Book · D146 Sea Org Uniform Token · D147 Clear Bracelet · D148 Thetan Token — **DROPPED** · D149 Purification Sauna Token · D150 Scientology Cross
- **Conspiracy (D151–D160):** D151 Tinfoil Hat · D152 Red String Board · D153 Black Helicopter Token · D154 Hidden Camera Token · D155 Coded Message Decoder · D156 Underground Bunker Key · D157 Whistleblower File · D158 Chemtrail Sample · D159 Deep State Badge · D160 Truth Frequency Radio
- **BAAL-lance (D161–D170):** D161 Baal Idol Statue · D162 Golden Calf Token · D163 Baal Altar Token · D164 Storm Lightning Token · D165 Mammon Coin · D166 Balanced Ledger · D167 Profit Scale · D168 Quarterly Earnings Report · D169 Spreadsheet Token · D170 Stock Ticker Tape
- **MAGA (D171–D180):** D171 Red Campaign Cap · D172 Rally Flag · D173 Golden Tower Token · D174 America First Banner · D175 Border Wall Brick · D176 Patriot Eagle Token · D177 Rally Air Horn · D178 Fake News Stamp · D179 Drain the Swamp Bucket · D180 Tax Cut Document
- **LGBTQ+ (D181–D190):** D181 Rainbow Flag · D182 Pride Pin · D183 Chosen Family Photo · D184 Ally Ribbon · D185 Stonewall Brick Token · D186 Equality Ring · D187 Safe Space Sign · D188 Drag Crown · D189 Coming Out Letter · D190 Community Center Key
- **Gymbro (D191–D200):** D191 Protein Shaker · D192 Pre-Workout Scoop · D193 Lifting Belt · D194 Gym Bag Token · D195 Mirror Selfie Token · D196 PR Plate · D197 Chalk Hands · D198 Meal Prep Box · D199 Spotter Handshake · D200 Pump Token

**Dropped from D01–D200 (8, history kept, not active):** D43, D49, D59, D60, D64, D80, D144, D148. Active D01–D200 count is therefore **192**, plus D71 Mala kept-but-unassigned.

### Beliefs 21–26 (D201–D260 + D289–D294)

- **Cartel / Hood Brotherhood (D201–D210):** D201 Heavy Block Chain · D202 Loyalty Bandana · D203 Vigil Candle · D204 Burner Phone · D205 The Handshake · D206 Street Sweeper Broom · D207 Old Head's Word · D208 Tag Spray · D209 The Brick · D210 Lookout Whistle — plus The Block Glock (projectile, no D-number in the master; LOCKED as a Level 3 belief gun, never crime-tied)
- **Homeless / Addict (D211–D220):** D211 Cardboard Sign · D212 Shopping Cart · D213 Flashlight with Dying Batteries · D214 Backpack of Everything · D215 Sleeping Bag · D216 Tin Can Alarm · D217 Scavenged Lighter · D218 The Flask · D219 Dumpster Lid Shield · D220 Cracked Mirror Shard — plus **D292 Pocket Fentanyl** (projectile: shotgun spread to up to 3 monsters + the game's first damage-over-time, 10/tick × 3 over 30s, numbers DRAFT) and **D293 Used Needle** (melee: phone-forward punch / stab, dagger-class). **Belief 22 art is made by you, not AI-generated — LOCKED exception to the parked AI wave.**
- **Vegan (D221–D230):** D221 Oat Milk Carton · D222 Firm Tofu Block · D223 Nutritional Yeast (“Nooch”) · D224 Seitan Steak · D225 Cashew Cheese Wheel · D226 Tempeh Slab · D227 Flaxseed Egg · D228 Hummus Pot · D229 Avocado Pit · D230 Reusable Tote Bag
- **Emo / Depressed / Apathetic (D231–D240):** D231 Black Hoodie · D232 Dead Phone (0%, Cracked Screen) · D233 Flat Energy Drink (Warm, Half-Finished) · D234 Earbuds (One Missing, Volume Max) · D235 Weighted Blanket · D236 The Long Sigh · D237 Unfinished Playlist (Same 10 Songs) · D238 Black Eyeliner Pencil · D239 Floor Nap · D240 Torn Journal Page (“Nothing Matters”)
- **Stoner / Philosophy (D241–D250):** ten serious items in the new-beliefs master (D241–D250), with a stoner rework covered in the new-items 3D master (D243, D245, D248 modelled as basic-item forms)
- **Single Parent (D251–D260):** ten serious items in the new-beliefs master (D251–D260); weapons are the Diaper Bag melee and Pepper Spray projectile (26P) — the pepper spray was moved here when the old Mother weapon pair was split
- **Late additions:** D289 Maccabee Hammer (Jewish melee) · D290 Communion Wafers (Mega Church projectile, proposed) · D291 Golden Tablets (Mormon projectile, proposed) · D292 Pocket Fentanyl · D293 Used Needle · **D294 Spicy Pocket Sand (Sikh projectile — LOCKED:** cayenne + paprika + salt + sand, spread to up to 3 + DoT mirroring D292; whether its salt triggers the salt rule is OPEN)

**Still open on D-items:** Beliefs 21–26 have no haunt-math x/z values yet, so they cannot roll a haunt until you assign them; D201–D293 are missing from parts of the buff table (it covers D01–D200 in full); Mala D71's specific assignment; the fire-extinguisher spray split into a separate effect / item (name and effect TBD).

## 5. Sarcastic items — S01–S130 (130)

Five per belief, each with a positive and a negative effect. No shop prices yet; they spawn in rooms like belief items.

- **Catholic S01–S05:** Tithe Box · Altar Boy's Briefs · Hollowed-Out Psalm & Song Book with a Flask · Sealed Letter · Indulgence Voucher (PROPOSED)
- **Hindu S06–S10:** Reincarnation Voucher · Karma Ledger · Sacred Cow (Do Not Touch) · 330-Million-God Speed-Dial · Guru's Enlightenment Tax
- **Muslim S11–S15:** Ramadan Fast · Five Prayers Alarm · Sadaqah Jar · Qibla Compass That Only Points to Snacks · Modesty Curtain
- **Sikh S16–S20:** Langar Free Lunch · Seva Shift · The Five Ks Checklist · Turban of Many Uses · Kara That Rings When You Lie
- **Mega Church S21–S25:** Fog Machine Puff · Coffee Bar Loyalty Card · Testimony Mic (Open Mic Night) · Volunteer Lanyard (Staff Only) · Offering Envelope (The Bigger the Better)
- **Mormon S26–S30:** Borrowed Temple Recommend · Two-Year Missionary Name Tag · Word of Wisdom Energy Drink Ban · Family History Chart (The Whole Tree) · Pioneer Handcart (One Wheel Missing)
- **Jewish S31–S35:** Dreidel, Loaded · Challah (Day-Old, Stale) · Shabbat (You Forgot) · Kippah (Borrowed, Too Small) · Hamsa (Evil Eye, But Make It Fashion)
- **Buddhist S36–S40:** Meditation Cushion (Executive Model) · Zen Garden Rake (Perfectionist) · Prayer Flag (Fast Fashion) · Incense Stick (Discount, Extra Smoke) · Buddha Statue (Souvenir Shop)
- **Taoist S41–S45:** Feng Shui Consultation (Rushed) · Alchemy Pill (Bought Online) · I Ching Coins (You Asked Twice) · Peach of Immortality (Unripe) · Yin-Yang Pendant (Stuck on Yang)
- **Witch Doctor S46–S50:** Gris-Gris Pouch (Store-Bought) · Bone Dice (Loaded) · Ancestor Candle (The Ancestors Are Busy) · Healing Drum (One-Man Band) · Community Song (Solo, Off-Key)
- **Flat Earther S51–S55:** NASA Photo Doubt Stamp · Portable Ice Wall Token · Personal Dome Sky Token · Horizon Ruler · Truth Seeker Notebook
- **Satanism S56–S60:** Baphomet Sigil — Do What Thou Wilt · Altar Chalice — Indulgence Cup · Individualist Creed Card · Book of Rebellion — Homework · Serpent Token — The Apple
- **Astrology S61–S65:** Mercury Retrograde Charm · Birth Chart — It's in Your Stars · Horoscope of the Day · Moon Phase Token — Full Moon Energy · Crystal Ball — Vague on Purpose
- **Atheism / Science S66–S70:** Peer Review Form · Control Group Token · Lab Coat Token — Safety First · Null Hypothesis Card · Grant Application
- **Scientology S71–S75:** E-Meter Cans — Audit Yourself · Bridge Chart — Pay As You Go · Sea Org Uniform Token — Billion-Year Contract · Purification Sauna Token · Thetan Token — Operating Thetan
- **Conspiracy S76–S80:** Tinfoil Hat Liner · Red String Board, Pocket Edition · Black Helicopter Whistle · Bunker Key, Spare · Chemtrail Sample, Extra Strength
- **BAAL-lance S81–S85:** Golden Calf, Miniature · Quarterly Earnings, Cooked · Baal's Storm Umbrella · Spreadsheet of the Damned · Mammon Coin, Counterfeit
- **MAGA S86–S90:** Red Cap, Extra Red · Border Wall Brick, Spare · Fake News Stamp, Self-Inking · Drain the Swamp Bucket, Industrial · Tax Cut Document, Signed in Gold
- **LGBTQ+ S91–S95:** Stanley Water Bottle, Emotional Support Edition · Shopping Basket, Handheld · Safe Space Sign, Extra Safe · Coming Out Letter, Unsent Draft · Drag Crown, Emergency
- **Gymbro S96–S100:** Pre-Workout Scoop, Double · Mirror Selfie, Mid-Haunt · Meal Prep Box, Chicken and Rice · PR Plate, Warm-Up Weight · Lifting Belt, Too Tight
- **Cartel S101–S105:** Snitch's Notebook · The Plug's Package · The OG's Chain · Turf War Tag · No Snitching Vow
- **Homeless / Addict S106–S110:** Spare Change Cup · Someone Else's Prescription Bottle · Cardboard Box House · Free Meal Ticket · The System's Apology Letter
- **Vegan S111–S115:** Vegan Announcement Card · Ingredient Label Scanner · Expired Soy Milk Carton · “Meat Is Murder” Protest Sign · Ultra-Processed Fake Sausage
- **Emo S116–S120:** Participation Trophy (For Showing Up) · Motivational Poster (Hang In There) · Unread Self-Help Book · Group Chat You're Ignoring · The Void (Staring Back)
- **Stoner S121–S125:** Borrowed Lighter · The Last Slice · Deep Thoughts Notebook · Couch of Eternal Comfort · Vibe Check Bell
- **Single Parent S126–S130:** Permission Slip (Signed in Advance) · The School Run (Carpool) · Minivan Quiet (Kids Finally Asleep) · PTA Meeting Minutes · “We Have Food at Home”

## 6. Pantheon items — E01–E66 (66, anyone can use, 1–3 uses)

Mythology tier, 130%. No affinity — no belief owns them.

**Original pool E01–E30:** Sun Stone Token (Aztec) · Obsidian Blade (Aztec) · Jade Mask (Mayan) · Calendar Wheel (Mayan) · Jade Emperor Seal (Chinese) · Dragon Pearl (Chinese) · Zeus Lightning Token (Greek) · Athena Owl (Greek) · Hermes Winged Sandal (Greek) · Jupiter Eagle (Roman) · Mars Sword (Roman — CONFIRMED with-myth) · Ankh (Egyptian) · Eye of Horus (Egyptian) · Scarab (Egyptian) · Enlil Wind Token (Babylonian) · Ishtar Star (Babylonian) · Eagle Feather (Native, generic) · Dreamcatcher (Native, generic) · Garuda Feather (Thai) · Naga Scale (Thai) · Torii Gate Token (Japanese) · Kitsune Mask (Japanese) · Mjolnir Token (Norse) · Odin Eye (Norse) · Valkyrie Wing (Norse) · Demon Horn (Old Demons) · Hellfire Ember (Old Demons) · plus Laurel, Pyramid, and Rune Stone in the rated / Tripo lists. E02 Aztec Obsidian Blade is untied, with no documented case.

**Added pool E31–E66:** E31 Quetzalcoatl — Plume of the Feathered Serpent · E32 Tezcatlipoca — Smoking Mirror · E33 Tlaloc — Rain Jar · E34 Kukulkan — Feathered Serpent Scale · E35 Chaac — Rain Axe · E36 Ix Chel — Moon Medicine · E37 Sun Wukong — Golden Headband · E38 Nezha — Universe Ring · E39 Erlang Shen — Celestial Hound Token · E40 Hades — Helm of Darkness · E41 Apollo — Sun Lyre · E42 Artemis — Silver Bow Token · E43 Venus — Mirror of Venus · E44 Vulcan — Forge Hammer · E45 Diana — Moon Arrow · E46 Ra — Sun Disc · E47 Anubis — Scales of the Heart · E48 Bastet — Cat Charm · E49 Marduk — Tablet of Destinies · E50 Ea — Water Jar of the Apsu · E51 Nergal — Plague Lantern · E52 Coyote — Trickster Tail · E53 Raven — Raven Feather · E54 Thunderbird — Thunderbird Totem · E55 Hanuman — Mace of Hanuman · E56 Rahu — Eclipse Mask · E57 Phra Phrom — Four-Faced Token · E58 Amaterasu — Sun Mirror · E59 Susanoo — Storm Sword Token · E60 Raijin — Thunder Drum · E61 Freyja — Falcon Cloak · E62 Heimdall — Gjallarhorn · E63 Loki — Trickster's Knot · E64 Lilith — Night Owl Token · E65 Asmodeus — Loaded Dice · E66 Beelzebub — Fly Token

## 7. Common items — COM-01–COM-84 (84, anyone can use, no belief needed)

- **Consumables + everyday gear COM-01–COM-20:** COM-01 Water · COM-02 Battery · COM-03 Sweater / Blanket · COM-04 Rice Bowl with Random Meat, No Seasoning · COM-05 Egg · COM-06 Towel · COM-07 First Aid Kit · COM-08 Salt Bag · COM-09 Chalk · COM-10 Rope · COM-11 Lockpick Set · COM-12 House Map · COM-13 Walkie Talkie · COM-14 Camera · COM-15 Mirror Shard · COM-16 Candle · COM-17 Extended Family Birthday Card with Cash · COM-18 Jar of Coins · COM-19 Credit Card · COM-20 Satchel of Gold Coins and Jewels (COM-17–COM-20 are four *different* money mechanics, not one)
- **Historical mythology weapons COM-21–COM-29 (L2, 130%):** COM-21 Khopesh · COM-22 Gladius · COM-23 Katana · COM-24 War Hammer · COM-25 Macuahuitl · COM-26 Kanabo (with-myth: oni) · COM-27 Dory Spear · COM-28 Pilum · COM-29 Trident (with-myth: Poseidon — **not** poison). **Only 5 carry a crime tie — LOCKED:** COM-21, COM-23, COM-24, COM-25, COM-27. A crime tie stays locked until the player completes a full haunt (R1+R2+R3) in any genre, and every tie still needs your approval. COM-22, COM-28, and E02 are untied.
- **Basic guns COM-30–COM-31 (L1, 100%):** COM-30 Regular Glock · COM-31 Basic 5-Shot Revolver — plus The Block Glock, which is a separate L3 belief gun (Belief 21), not a basic.
- **Basic melee COM-32–COM-39:** COM-32 Basic Hammer · COM-33 Baseball Bat · COM-34 Kitchen Knife · COM-35 Crowbar · COM-36 Wrench · COM-37 Frying Pan · COM-38 Wooden Plank · COM-39 Screwdriver
- **Basic useful COM-40–COM-43:** COM-40 Flashlight · COM-41 Glow Stick · COM-42 Notebook & Pen · COM-43 Earplugs
- **New basics COM-44–COM-63 (weapons):** COM-44 Fireplace Poker · COM-45 Rolling Pin · COM-46 Garden Shovel · COM-47 Umbrella · COM-48 Golf Club · COM-49 Tennis Racket · COM-50 Fire Extinguisher (bash only; its spray was split off as a separate effect / item, TBD) · COM-51 Metal Pipe · COM-52 Meat Cleaver · COM-53 Large Shears / Scissors · COM-54 Pool Cue · COM-55 Table Lamp · COM-56 Kettlebell · COM-57 Garden Hoe · COM-58 Walking Cane · COM-59 Hatchet · COM-60 Slingshot · COM-61 BB Gun · COM-62 Nail Gun · COM-63 Broken Glass Bottle
- **New basics COM-64–COM-84 (useful):** COM-64 Binoculars · COM-65 Magnetic Compass · COM-66 Plug-in Nightlight · COM-67 Painkillers · COM-68 Bandage Roll · COM-69 Energy Bar · COM-70 Box of Matches · COM-71 Tripwire String · COM-72 Spray Bottle · COM-73 UV Light · COM-74 Doorstop · COM-75 Baby Monitor · COM-76 Takeaway Coffee · COM-77 Work Gloves · COM-78 Dust Mask · COM-79 Measuring Tape · COM-80 Mop · COM-81 Laser Pointer · COM-82 Bag of Marbles · COM-83 Firecrackers · COM-84 Fire Torch

**Generic props F01–F20** (Tripo prompt IDs, no game effect of their own — the physical-prop layer under the COM list): battery, rope, duct tape, salt, first aid kit, candle, padlock & key, walkie talkie, holy water (generic), coin pouch, and the rest of the 20-prop set in Tripo Section F.

## 8. Crafting, combos, shop, mystery box, and the bag

- **Crafting combos:** weapon combo pass for Beliefs 1–20, Beliefs 21–26, myth / crime weapons (COM-21–COM-29), and pantheon E-weapons; a material-combo table by tag (including the four examples you locked); and **30 goofy basic combos** (random / funny results — LOCKED as a system). Named examples: Blade of Kali D12 special case (3 hits vs 9 via its destroy-a-weak-spirit effect, not a 300% multiplier) · Used Needle D293 + Flask D218 → Steady Hand · Pocket Fentanyl D292 + Cardboard Sign D211 → Unnoticed Dose · Spicy Pocket Sand D294 + Kara D31 → Spiced Steel (name / effect DRAFT). Combining can **fail and break items — LOCKED.**
- **§3E weapon conflicts — all 10 LOCKED as recommended:** D13 Arrow of Rama (20 dmg / returns in 10s / pins 10s) · D24 Crescent Lantern (both melee + Reveal) · D63 Dreidel (10 dmg / spin-mark 10s / damage gamble) · D75 Prayer Flag (both: thrown blind 20s + hung blessing) · D89 Crane Feather (both: lure 10s + calm +20 Sanity) · D94 Bone Dice (reveal 10s / doubles 20s) · D109 Horizon Ruler (both: measure + hold-up expose) · D138 Rocket Token (30 dmg + knockback + splash 10 + full escape) · D164 Storm Lightning Token (30 dmg / 6s stun / silences noise sense) · D176 Patriot Eagle Token (10 dmg / 10s stun / rally). D164 at 6s and D176 at 10s are different on purpose and both stand.
- **Shop — 5 slots, LOCKED structure, prices LOCKED (50 / 30 / 40 / 60 / 20):** necklace 50 · blessing water 30 · sound item 40 · rotating weapon 60 (any weapon in the pool each round; own-religion is **not** guaranteed; off-religion costs 3× — single multiplier, LOCKED) · healing item 20. There is **no light slot** — light is found in the world, not sold. A full loadout costs 200 = 2.5 rounds of earnings. Hacker hack: 1% per second, capped at 30% (max 30s) — LOCKED.
- **Crafting table:** an AR table placed **next to the shop**, extending to its right in an **L-formation — LOCKED.** Combining leaves empty slots; the shop right there refills them. Whether table access follows shop access rules is OPEN.
- **Mystery Box — LOCKED mechanic, numbers PROPOSED:** on the **left** of the shop, completing the TV-room L: mystery box (left), shop (corner), crafting table (right). 40 coins per use (proposed, flat, no 3× off-class rule proposed), random weapon / item from all weapons **except** L3 belief weapons plus useful items except light / spent items, no duplicate weapons, swap (the box takes your old weapon) or fill an empty slot, 3s hold, cycle shown on the phone, the Director picks, the box stays fixed. No teddy bear, no dud.
- **Merchant access during a round is a class ability, not a default — LOCKED:** BAAL-lance Worshiper has it; Hacker / Computer Scientist can hack it — it takes time, leaves them open and vulnerable, and earns a discount.
- **The bag:** 4-slot carried loadout (separate from the 5 shop slots). It opens **only** when the phone is rotated horizontal **AND** the bag handle is dragged up together — either gesture alone does nothing — with a fixed **3s channel, no quick-draw, ever — LOCKED.**
- **Bag handles BH-01–BH-62:** 40 real-world (rolled leather, webbing, rope, macramé, beaded, chain, wooden ring, bamboo, drawstring, Gladstone frame, cast-iron chest, telescopic, briefcase, and the rest) + 22 designed. **Bag interiors BI-01–BI-26:** 19 real-world (central zip divider, tiered pockets, cantilever trays, grid cells, Gladstone flat-open, apothecary rows, MOLLE grid, tool roll, accordion gussets, deep cavern, drawer stack…) + 7 designed (Séance Ring, Salt-Line Grid, Mirror-Lined Walls, Wax-Seal Pockets, Charm-Chain Beads, Shifting Rooms, Helical Ramp Well BI-26). Handles and interiors are **cosmetic only, unlock separately — LOCKED.** 14 handle descriptors still need their closest-matching interior assigned.

## 9. Spells, catchphrases, and voice assets

- **8 spells:** S-01 Ward · S-02 Banish · S-03 Reveal · S-04 Heal / Cleanse · S-05 Lure / Decoy · S-06 Freeze / Hold (**3s duration LOCKED**) · S-07 Bless / Buff · S-08 Bargain / Trickster.
- **208 spell skins / prayers:** every spell skinned for every belief (8 × 26 = 208), written as a recording packet — 208 short prayers, batched belief by belief, each belief with its own delivery tone (Catholic solemn and measured, Mega Church loud stage voice, Buddhist slow and even, Emo flat and bored, Stoner slow and relaxed, and so on). Numbers other than Freeze are PROPOSED.
- **26 catchphrases (Q01–Q26, listed in §1):** one mic phrase per belief, each with a **3-stage effect**, triggered by speaking the phrase. Profession catchphrases were **REMOVED** — do not re-add them.
- **Sound items and stuns:** sound-instrument stun is **3 seconds — LOCKED** (the deliberate exception to the ×10 rule, divisible by 3).
- **Character voices:** Mom (comforting, extremely simple short sentences) shifting into the Waller-like Handler — pre-cached TTS (Kokoro for Mom, Piper for Waller; the Piper licence conflict is flagged to check). Director / player speech runs through Silero VAD-gated Whisper. Mom → Waller is one persona asset with four phases: Mom → Mom Cracks → Handler Slips → Waller Full.
- **Audio scare assets:** fake footsteps, spatial audio (Steam Audio), per-player different sounds, scream meter (front-camera faces at peak volume), and the Director's taunts / escalation lines. Dead players flip to the haunt side.

## 10. Haunts — genres, games, archetypes, events, bosses

**Haunt Math V2 — LOCKED:** G = the sum of all players' x + y + z (Slot 1 item + Profession + Slot 2 item). Genre = G mod 11 · Archetype = (G div 11) mod 12 · Game = (G div 132) mod 11.

- **11 genres (A0–A10):** 0 Slasher Killer · 1 Zombies · 2 Lovecraft · 3 Alien · 4 Ghost Curse · 5 Demon · 6 Vampire / Werewolves · 7 Monster / Leviathan · 8 Historical / Real Events · 9 Fantasy Magic · 10 Robots Future. Every genre must be reachable solo.
- **11 games (B0–B10):** 0 Hide and Seek / Prop Hunt · 1 Sardines · 2 Duck Duck Goose · 3 Freeze Tag · 4 Zombie Tag / Floor is Lava (one combined mode) · 5 Scavenger Hunt · 6 Obstacle Trap · 7 Spreading Gas · 8 Tag · 9 Mafia / Among Us · 10 Red Light Green Light — each with a Best / Works / No fit per genre and player-count gates (Mafia needs 4+, Sardines 3+, Duck Duck Goose 4+, Freeze Tag 3+).
- **12 archetypes (A1–A12):** A1 Powerful Roamer · A2 Returning Killer · A3 Swarm · A4 Possessor / Body Swap · A5 Curse / Environment · A6 Ritual / Banish / Proof · A7 Hidden Traitor / Vote · A8 Race / Treasure · A9 Timer Bomb / Countdown · A10 Transformation · A11 Living House · A12 Hive Mind.
- **50 event templates (EVT-01–EVT-50):** the Director's room events and jump scares. Every haunt is a procedural mashup / remix of many templates, never a single fixed script. Scare assets are authored against **dimensional archetypes** (size / shape classes), so one event fits many house objects.
- **3 rounds per haunt (roguelite):** R1 + R2 roamers, **R3 a boss fight specced per genre (11 boss fights)**, each with phases, simultaneous teamwork roles, a solo rule, and belief-item counters. Boss HP **200, or 100 solo — LOCKED.** A full haunt is R1+R2+R3 back to back — completing one unlocks crime ties and counts for progression.
- **Fully worked haunts on file:** Dracula (Vampire, Hide and Seek, one traitor) · Minotaur (Leviathan, Scavenger Hunt, no traitor — the mythology-anchor test case) · Hive Mind (Alien, Freeze Tag, hidden traitor).
- **Mythology anchoring:** haunts are anchored in religion and ancient myth, not pure fiction — one mythic anchor per genre and per archetype, with a belief-counter link for each mythic monster. Living faiths are player identity and counters, never monsters.
- **Director assets:** the AI Haunt Director itself — different AR views and sounds per player, different messages to people in different rooms, fake footsteps, traitor twist, death zones, seance (multi-stage ritual), taunts while hiding, escalation packs, altars (Blood Altar and Altar of Sacrifice — both DRAFT, neither fully specced), and **12 intensity stems** (DRAFT) that ride under the ambient lanes.
- **Intensity tiers:** kid / family (easiest) through adult (hardest) — built scary first at max, then packaged down. Horror-prop assets carry the same split: Kid 50 / Teen 101 / Adult 59 of the 210.

## 11. Monsters

- **40 genre monsters (M01–M40) — PROMPT READY:** 4 per genre × 10 genres (Historical / Real Events excluded from the monster prompt pack on your call): Slasher Killer ×4 · Zombies ×4 · Lovecraft ×4 · Alien ×4 · Ghost Curse ×4 · Demon ×4 · Vampire / Werewolves ×4 · Monster / Leviathan ×4 · Fantasy Magic ×4 · Robots Future ×4. Full body, silhouette readable in smoke and haze, shown as late as possible.
- **11 genre silhouettes (Tripo Section G):** one silhouette-in-smoke monster per genre, including Historical.
- **Supporting monsters — 22 catalogued 3D assets** (horror master lane 6), plus the mythic monster set that replaces purely fictional monsters where a myth anchor exists.
- **4 finished filter-reference monsters:** demon, ghost, vampire, and Lovecraft creature — each rendered from a real model, composited into a real photo, and graded clean + in its haunt tint (see §14).
- **Monster behaviour assets:** noise-detection monster AI (the monster hears real player noise), roamer vs boss behaviours per genre, and per-monster belief-item counters in every boss spec.
- **Still gapped in the free-model hunt:** M09, M10, M11, M12, M16, M18, M19, M26, M34, M36, M38 had no verified free model in the 3D master pass (M03, M33, M35, M37, M39 were filled in the gap wave). Typhon remains an open gap — the exact museum model is not freely licensed, and game-IP versions are not usable.

## 12. 3D models — the three hunts plus horror props

All 3D assets are **Tripo-built or free-model-sourced, then Blender → glTF / GLB → Unity (glTFast)**. Nothing here is downloaded or in the game yet unless a filter reference says otherwise. High-poly finds carry a Decimate ratio — decimate before import, never import a multi-million-tri scan to a phone.

### a) Main 3D master (Beliefs 1–20, pantheon, generic, monsters, card)

~227 unique model URLs after the gap wave (was ~180), from 252 worker entries. Organised as: Christian (Catholic / Mormon / Mega Church) · Hindu / Muslim / Sikh · Jewish / Buddhist / Taoist · Witch Doctor / Satanism / Astrology / Scientology / Conspiracy / Flat Earther · BAAL-lance / MAGA / LGBTQ+ / Gymbro / Atheism-Science · Greek / Roman · Egyptian / Babylonian / Anunnaki · Norse / Aztec / Mayan / Chinese / Japanese / Thai / Native · generic F01–F20 · monsters M01–M40 · heads / busts / clothes / profession accessories / TV merchant / anchors. **Build-first 16:** Holy Water, Peach of Immortality, Bagua Mirror, Eagle Feather, Crucifix, Ganesh, Trishul, Lakshmi Coin, Mezuzah (verify licence first), Menorah, Ankh, Eye of Horus, Zeus, Mjolnir, Kara, and the top of that order. ~42 rows are **UNKNOWN licence — verify on the model page before any use**; 18 named rows are **NOT USABLE** (CC-BY-NC family or paid).

### b) New-beliefs 3D master (Beliefs 21–26)

**90 of 90 covered** — D201–D260 + S101–S130 each with a found model or a named fallback, plus D193 Lifting Belt filled in the gap wave. Same UNKNOWN / NOT USABLE discipline, with a decimate-first list for the heaviest rows.

### c) New-items 3D master (guns, basics, bag)

**133 of 148 items have a model; 15 are honest gaps / Blender builds.** Covers The Block Glock, COM-30, COM-31 (with pack alternates), basic melee COM-32–COM-39, basic items + stoner rework COM-40–COM-43 / D243 / D245 / D248 / Skateboard / Shell Necklace, new basics COM-44–COM-83, and the bag handles + bag insides.

### d) Horror-prop master — 210 assets, 8 unlock groups

| Unlock group | Assets | Still gapped |
|---|---|---|
| Human anatomy | 32 | 5 |
| Bones / gore | 29 | 7 |
| Killer weapons | 20 | 5 |
| Seance / ritual / occult | 30 | 5 |
| Horror house / creepy props | 19 | 4 |
| Supporting monsters | 22 | 5 |
| Horror effects / ambient props | 28 | 5 |
| Killer / hunter outfits | 30 | 7 |

After the gap-fill fold: **14 still gapped + 3 unnamed + 3 partly filled** (was 43 gaps; 21 fully filled). 44 rows UNKNOWN licence, 60 entries NOT USABLE, 10 rows URL-not-refound (no URL invented for them). No real human remains — those scans were excluded on purpose and must not be re-added. Two effects are **not models at all**: film grain (a shader) and pre-animated flicker (done in code).

### e) Tripo prompt pack — PROMPT READY, copy-paste

Section A: **69 head shapes** · B: **20 belief busts** (26 beliefs is the design target; the original pack was written for 20) · C: **100 profession accessories** · D: **200 belief items** · E: **30 pantheon items** · F: **20 generic items** · G: **11 genre monsters** · H: **12 TV merchant + anchor assets** · I: **level variations** for the busts. Plus the separate **40-monster variety pack** (§11). Tripo text-to-3D needs no reference image; every prompt carries the same style suffix (stylized realistic, low-poly, clean topology, dark horror atmosphere, film grain texture).

## 13. Environments — the scanned house, dressed

There are **no physical items, cards, or kits — LOCKED.** Everything is digital AR over the player's own scanned house: the host films the house, the game builds the boundary + object recognition, scanned items “come to life,” and relics are AR-only objects on scanned anchors.

- **Room sets (ambient environments master, 2026-11-12):** Starting Hall · Living Room · Kitchen · Dining Room · Bedroom · Bathroom · Basement · Attic · Garage — plus two dressing sets that can take over any room: **Abandoned Institution** (hospital / asylum / prison: ward, treatment room, corridor) and **Graveyard / Crypt / Outdoor**.
- **Per-lane coverage:** living / hallway ~33 new model rows · kitchen + dining 20/20 items found · bedroom + bathroom 19/19 covered · basement / attic / garage 15/15 addressed (1 gap: water heater) · scary dressing 17 items · institution 13 items (10/13 with a clean-licence model) · graveyard / outdoor 13/13 found · architectural shell + lighting 17/17 covered (70 models + 8 CC0 texture sources).
- **Scary dressing (any room):** cracked mirror (gap now closed via a parts route), cobwebs, candles, dust, debris, and the rest of the 17-item dressing set — the layer that pulls a normal room into theme.
- **Architectural shell:** doors, windows, stairs, fireplace, panelling, and lighting fixtures that re-skin a real room — including one-way-mirror-style surfaces where the design calls for them.
- **Anchors:** 5 anchors per room is the Phase 1 bar (relocalize in the dark, ≤10cm, ≥30fps); relics, altars, the TV-room L (shop / table / mystery box), and event triggers all sit on scanned anchors.
- **Ambient horror, always on:** the living-house layer that runs before and between haunts — hallway, kitchen, bedroom, basement, institution, and graveyard ambient lanes, plus the MOM INC pre-haunt tutorial jump scares.
- **Remaining environment gaps:** water heater (no clean-licence model), the full fireplace-tools set (a single poker fills it partly), and the soft gaps where a second variant is wanted but not blocking — full list in the ambient master's §16.

## 14. Look — filters, styles, lighting, animation

- **Camera + filter direction — LOCKED:** rear camera, widest-angle lens, vertical / portrait, flashlight beam emanating from the camera back (the viewer's position, shining forward), fisheye filling the **full frame** with no circular crop or letterbox, strong vignette from flashlight falloff, strong tints (clearly visible grade, not monochrome). **Combo E is the current direction.**
- **Filter formula — code, not generation:** `apply_filters.py` in a fixed order — fisheye → fog → tint → grade → beam + vignette → grain + static → HUD. Four strong tints are built (green, red, blue, amber), mapped to haunt types as a proposal. The gap draft adds chromatic aberration, macroblocking, blown exposure, and VHS tracking as opt-in, default-off layers; the in-game target is **F4**, with chromatic aberration kept low.
- **Filter reference sets built:** 6 base scenes (B1–B6) × F2–F8 + clean · B1 models-in-scene set (Combos A–E, tints, and 5 art-style tests) · real-pipeline B1 and B2 sets (real models rendered in Blender, composited into real photos, filter applied as code) · real-photo B2 set · B2 monsters set (4 monsters × clean + tint). **Image generation is rejected for this work — LOCKED:** real models, Blender renders, real photos, code filters only.
- **11 design styles (Style 0 is yours, verbatim; 1–10 PROPOSED, ranked):** 0 Retro · 1 VHS / Found-Footage · 2 Silhouette / Shadow-Play · 3 Fog-and-Lantern · 4 Noir · 5 Infrared · 6 Stained-Glass · 7 Flat Low-Poly · 8 Cel-Shaded · 9 Woodcut · 10 Paper-Craft / Claymation. No art direction is locked until you pick.
- **Lighting + shadows — APPROVED build model (design only):** your own flashlight is the **one** real shadow light (one shadow map per view, spot at your camera); other players' flashlights are illumination only; a blob contact shadow on **every** virtual object, always on; shadow catchers on detected floor / wall planes; weaker phones fall back to blob shadows only; shadows are a Director scare tool (shadow before the monster, shadow with no monster, wrong-shape shadow, different per player); the torch follows the locked battery mechanic (**Volume Up = battery swap, Volume Down = capture — LOCKED**).
- **Animation assets:** ~32 base first-person clips covering the gesture families (fist grip, poke / thrust — **poke = phone forward, no shake, LOCKED** — punch, tap in real space, palm-up shield, holds and channels), varied per item by timing / VFX / sound so **539 items** each feel distinct; **top-60 signature flourishes** (ambient inspections) with full anchor-pose templates; the remaining ~479 anchor poses follow the same template as follow-up work. Equipped items are framed with the **bottom 25% cut off, max 50% of screen height — LOCKED** (bottle shows its top 75%, sword shows no handle, magnifying glass loses the bottom half of its handle; a drinking bottle grows large as it comes closer).

## 15. TV, recording, and the between-rounds loop

- **TV web app:** one central screen, in one of the 3 rooms or the starting hall — **LOCKED.** Three jobs: playback reel, merchant shelf, and Director / Mom warnings (including the Mom → Waller turn on TV).
- **The TV-room L — LOCKED:** Mystery Box (left) · Shop (corner) · Crafting Table (right), three AR anchors around the TV.
- **MyR5 alien merchant:** the TV shelf is empty until a phone is held over it; items float via QR / ArUco / screen code, tap to buy. A plain-list fallback covers shop-without-AR. This is the bridge to the future physical MyR5 vending machines.
- **Recording assets:** the app records deaths + event triggers; front-camera faces at peak volume (scream meter); playback between rounds like Content Warning, side-by-side verticals on the TV. Front-camera recording is **opt-in at the lobby, with an opt-out (blurred / audio only) — LOCKED.** Currency persists **only within that party night — LOCKED.**
- **Post-game assets:** round-end stats, XP awards, unlock reveals, night summary, and the locked-history debrief (mandatory at max intensity tier, available at every tier).

## 16. Progression and economy assets

- **XP / unlock system:** Rainbow Six Siege-style XP + earned-currency unlocks (packs are **CANCELLED** — unlock groups only). XP scale C6, gates at **player Level 5 and Level 10 — LOCKED.** Performance cap 200 XP / haunt, traitor cap 50 / haunt.
- **Currency:** coins earned per round (a 200-coin loadout = 2.5 rounds); EC tiers 500 / 1,500 / 3,000; pawn formula (50% ↓10 + spent 10 flat + gold +10). The currency **name is still OPEN** (“Nightmares” is a recommendation only).
- **Roguelite persistence:** persistent characters / stats across runs, cross-run items that are mostly **memories and scares**, room shuffling, boss buildup, XP from performance including traitor XP for evil haunts. Jackbox-style one-shot party mode sits alongside it.
- **Stats:** Health 100 · Sanity 100 — LOCKED. Might / Agility / Knowledge on the class sheet, Betrayal-style.

## 17. Parked — AI-generated horror assets (10 research lanes, do not build)

Researched 2026-11-10 because a roguelite needs endless replayability, then **PARKED by you (“park the ai slop horror until we have a good use”)**. Nothing here is to be generated, bought, or bundled until you un-park it:

1. AI image generators · 2. AI video generators · 3. Monsters in 2D · 4. Environments · 5. Items / cards art · 6. TV / post-game · 7. Jump scares / stingers · 8. Textures / overlays · 9. Licensing + cost · 10. Pipeline / performance

**One exception — LOCKED:** Belief 22 art (Used Needle D293 + Pocket Fentanyl D292 icons) is made by you, not AI-generated.

## 18. What is still missing — the honest gap list

- **Item gaps:** Beliefs 21–26 haunt-math values (blocks them rolling haunts) · D201–D293 rows missing from parts of the buff table · Mala D71's specific assignment · extinguisher spray name / effect · Hacker discount on off-class prices (open) · blessing-water vs healing-item reading (open) · 5 weapons-master rows still pointing at dropped items · shop weapon slot for Belief 22 (D219 vs D292 vs D293).
- **3D gaps:** 15 of 148 new items with no model · 14 horror-prop gaps + 3 unnamed + 3 partly filled · 11 monster IDs with no verified free model (M09–M12, M16, M18, M19, M26, M34, M36, M38) · Typhon · water heater · full fireplace-tools set · ~42 + 44 UNKNOWN-licence rows across the masters to verify before any use.
- **Design gaps:** altars (Blood Altar, Altar of Sacrifice) and intensity stems are DRAFT, not specced to build · spell numbers (except Freeze 3s) PROPOSED · L2 / L3 affinity percentages (+20% / +30%) DRAFT · CEO tier scaling · crafting-table access rule · starting stats DEFERRED · shop prices are locked, but kid / family pricing, haunts-per-night, coin split, solo premium, and traitor-steal numbers are open.
- **Build status — read this before counting anything as done:** Phase 0 (lobby + QR + ALL-STOP, 4 phones in <30s) and Phase 1 (one room, 5 anchors) are the only build scope approved, on baseline commit 4e9c21f, with the live Phase 1 PASS still outstanding and the APK build blocked on the Unity toolchain on the host PC. **ALL-STOP must be a top-level transition from every state that also stops outbound broadcasts — LOCKED as the gate.** Everything in §§1–16 above is design, catalogues, prompts, and found-model lists — not shipped game assets — until that pass is witnessed.

## Source files

Class system + haunt math · item buff table (D01–D200) · new-beliefs master (D201–D260) · sarcastic items master (S01–S130) · common items catalogue (E31–E66, COM-01–COM-84) · weapons master · profession passives master · catchphrases master (Q01–Q26) · spells list + spells fleshed (208 skins) · item combining / crafting · mystery box · bag handles (BH-01–BH-62) + bag insides (BI-01–BI-26) · genre → game pipeline · boss fights R3 · haunts / combat / stats · Tripo prompt packs (all assets + monster variety) · 3D masters (main, horror, new beliefs, new items) · ambient environments master · design styles · player card · TV app + post-game · visual style / recording / TV vending · filter reference settings + lighting & shadows build model · decisions log (all user locks) — all under the AR party horror game goal.
