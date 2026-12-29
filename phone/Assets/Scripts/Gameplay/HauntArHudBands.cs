using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>One screen-space band in normalized (0..1, bottom-up) canvas coordinates.</summary>
    public struct HudBand
    {
        public float xMin, yMin, xMax, yMax;
        public bool visible;

        public HudBand(float xMin, float yMin, float xMax, float yMax, bool visible = true)
        {
            this.xMin = xMin; this.yMin = yMin; this.xMax = xMax; this.yMax = yMax; this.visible = visible;
        }

        public bool Intersects(HudBand o)
        {
            return xMin < o.xMax && o.xMin < xMax && yMin < o.yMax && o.yMin < yMax;
        }
    }

    /// <summary>
    /// Pure band map shared by the Demon and Troll HUDs (all values are fractions of the 1080x1920 reference canvas).
    /// <code>
    /// OCCUPIED BY OTHER HUDS                                  y range              x range     owner / sortingOrder
    ///   REC row (REC, NIGHT, BAT), inside Screen.safeArea     safeTop-0.046..safeTop  full     RecHudOverlay 500
    ///   Game-type strip                                       0.87 .. 0.93         0.03..0.97  GameTypeArOverlayPresenter 458
    ///   Shared status line                                    0.80 .. 0.85         0.05..0.95  OfferingInteractionController 450
    ///   REC safety banner (ALL-STOP / TRACKING / HOST PAUSED) safeBottom + 0.78*(safeTop-safeBottom) +-0.0495, x 0.08..0.92
    ///                                                         (it lives under the safe-area root, so it moves with a notch)  RecHudOverlay 500
    ///   Lobby profession panel (LOBBY only)                   0.16 .. 0.84         0.05..0.95  BreatherShopController 460
    ///   Breather panel (BREATHER_1 / BREATHER_2 only)         0.44 .. 0.86         0.05..0.95  BreatherShopController 460
    ///   Spotter badge ("SPOTTER ARMED")                       0.402 .. 0.436       0.64..0.97  BreatherShopController 460
    ///   Shop quick-use bar                                    0.325 .. 0.395       0.03..0.97  BreatherShopController 460
    ///   Offering controls + ALL-STOP + timecode               0.015 .. 0.31        full        Offering 450 / RecHudOverlay 500 (Minotaur only; elsewhere REVIVE alone, x 0.67..0.97)
    ///
    /// ONE BAG (hosts with bagVersion 1; BagController 445, its opening ring and inside 491)
    ///   Bag handle                                            0 .. 0.085           0.32..0.63  between the timecode and ALL-STOP
    ///   Tag of the held item with USE                         0.262 .. 0.322       0.36..0.97  right of CANCEL, over PICK UP / DELIVER / REVIVE
    ///   Bag SHOUT / POWER papers (rounds only)               0.170..0.253/0.082..0.165  0.645..0.97  SHOUT hides while REVIVE shows
    ///   Bag CALL FOR HELP (only while downed)                 0.095 .. 0.25        0.05..0.95  in place of both papers
    ///   The held item itself (a picture, takes no touch)      0 .. 0.325           0..0.62     behind everything else
    ///   Notes and effects                                     the quick-use bar's band (0.325 or 0.43, 0.07 high), which is hidden then
    ///
    /// THE NIGHT (hosts with night.version 1; NightController 458, 482 for a ghost, 493 for the papers on top, 440 for the cold)
    ///   Lobby card (READY, level, coins)                      0.17 .. 0.385        0.05..0.95  LOBBY only
    ///   Prep strip                                            0.735 .. 0.795       0.03..0.97  PREP only, gone while a REC safety banner shows
    ///   Mom's slip / the reveal                               0.505 .. 0.60        take no touch
    ///   Ghost page                                            0.503 .. 0.662       0.03..0.97  over the haunt HUDs, while downed
    ///   Report / its small button                             0.10 .. 0.925 / 0.40 .. 0.45     from COMPLETE or FAILED to the next begin
    ///   Hack paper and shop counter (BagController)           0.262 .. 0.322       0.03..0.345 CANCEL's place, gone while a channel runs
    ///   Shop in a round (BreatherShopController at 484)       0.33 .. 0.86         0.05..0.95
    ///
    /// DEMON / TROLL HUD (463 / 461)
    ///   Action + hold bar          0.2055 .. 0.2575 x 0.03..0.63   top row of the dock, hidden in the lobby
    ///   Status banner (top)        0.932 .. safeTop-0.046  full    when that gap is &gt;= 0.02 (flat screens); one line, best-fit text
    ///   Status banner (mid)        0.665 .. 0.725   x 0.05..0.95   notched screens (top gap closed); HIDDEN during a breather, the lobby
    ///                                                              (profession panel) and while a REC safety banner is showing
    ///   Private whisper strip      0.50  .. 0.60    x 0.05..0.95   hidden during a breather and the lobby
    ///   Troll riddle fallback      0.445 .. 0.655   x 0.05..0.95   R3 only (no breather / lobby panel then)
    ///
    /// EVERY HAUNT WITH ITS OWN VERBS (464 .. 482): the dock, x 0.03..0.63, in the reach of the left thumb
    ///   Hold / ritual                      0.2055 .. 0.2575  x 0.03..0.3225     Sidestep              x 0.3375..0.63
    ///   Boss / second hold                 0.149  .. 0.2015  x 0.03..0.3225     Strike                x 0.3375..0.63
    ///   Revive                             0.0925 .. 0.145   x 0.03..0.3225     Item, card or room    x 0.3375..0.63 (halved for two)
    ///   Key of a private panel             0.44 .. 0.482     x 0.785..0.97      My role, My notebook
    ///   Panels to read and choose from     0.442 .. 0.63     x 0.03..0.97       words, votes, role text. The lens closes while one is open
    ///
    /// THE LENS (RoomScares, 30) and the names in the room (RoomLabels, 35), under every HUD
    ///   Lens with its rim                  0.40 .. 0.66      centred
    ///   Its caption                        0.80 .. 0.862     0.73 .. 0.795 in the Minotaur's haunt
    ///   Names in the room                  0.42 .. 0.60      x 0.04..0.96, moved apart; at the edge for what is out of sight
    /// </code>
    /// </summary>
    public static class HauntArHudBands
    {
        public const float RecRowHeight = 0.046f;
        public const float TopBannerMinY = 0.932f;
        public const float MinTopBannerHeight = 0.02f;
        public const float RecSafetyBannerCenter = 0.78f;
        public const float RecSafetyBannerHalfHeight = 0.0495f;

        /// <summary>The thumb's own corner: three rows of two, 8 mm high on a phone, left of the SHOUT / POWER papers and clear of the lens.</summary>
        public static readonly HudBand DockBand = new HudBand(0.03f, 0.0925f, 0.63f, 0.2575f);
        /// <summary>Low right of the dock, where a haunt keeps its two item buttons in play.</summary>
        public static readonly HudBand DockItemBand = new HudBand(0.3375f, 0.0925f, 0.63f, 0.145f);
        /// <summary>The key that opens a private panel. Beside the lens, where its rim curves away.</summary>
        public static readonly HudBand CornerBand = new HudBand(0.785f, 0.44f, 0.97f, 0.482f);
        /// <summary>Kept free for looking: the warding lens lives between these heights.</summary>
        public const float LensTop = 0.66f, LensBottom = 0.40f;

        public static readonly HudBand ActionBand = new HudBand(0.03f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand MidBannerBand = new HudBand(0.05f, 0.665f, 0.95f, 0.725f);
        // Reserve the narrow strip above the live status while reading an outcome.
        // Minotaur's lens already lives there, so its outcome uses the vacant middle band.
        public static readonly HudBand CaseOutcomeBand = new HudBand(0.075f, 0.73f, 0.925f, 0.795f);
        public static HudBand EncounterBanner(float safeTop)
        {
            var band = MidBannerBand;
            band.yMin = 0.64f;
            band.yMax = Mathf.Min(InvestigationPanel.OutcomeVisible ? MidBannerBand.yMax : 0.79f,
                safeTop - RecRowHeight);
            band.visible = band.yMax >= MidBannerBand.yMax;
            return band;
        }
        public static readonly HudBand PrivateStripBand = new HudBand(0.05f, 0.50f, 0.95f, 0.60f);
        public static readonly HudBand RiddleFallbackBand = new HudBand(0.05f, 0.445f, 0.95f, 0.655f);

        // La Llorona touch row (Wave 14). Disjoint from every band in OccupiedByOthers and from each other.
        public static readonly HudBand LloronaRitualBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand LloronaHoldBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand LloronaRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand LloronaStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand LloronaDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);

        // Leviathan touch row (Wave 14). Same grid as La Llorona and the Sage; there is no item row.
        public static readonly HudBand LeviathanSealBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand LeviathanClearBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand LeviathanRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand LeviathanStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand LeviathanDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);

        // Hunter touch row (Wave 14). The mirror band is shared with the tag / strike-the-hunter button.
        public static readonly HudBand HunterMirrorBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand HunterThawBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand HunterRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand HunterStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand HunterDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand HunterPickupBand = new HudBand(0.3375f, 0.0925f, 0.4765f, 0.145f);
        public static readonly HudBand HunterThrowBand = new HudBand(0.4905f, 0.0925f, 0.63f, 0.145f);

        // Darkness touch row (Wave 14). Same grid; there is one hold and no item row.
        public static readonly HudBand DarknessBurnBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand DarknessRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand DarknessStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand DarknessDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);

        // Pharaoh touch row (Wave 14).
        public static readonly HudBand PharaohHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand PharaohBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand PharaohRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand PharaohStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand PharaohDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand PharaohPickupBand = new HudBand(0.3375f, 0.0925f, 0.4765f, 0.145f);
        public static readonly HudBand PharaohDropBand = new HudBand(0.4905f, 0.0925f, 0.63f, 0.145f);

        // The Mech role panel: opened by its holder, it replaces the touch grid while shown.
        public static readonly HudBand MechRoleTextBand = new HudBand(0.05f, 0.555f, 0.95f, 0.63f);
        public static readonly HudBand MechSabotageCoreBand = new HudBand(0.03f, 0.485f, 0.49f, 0.55f);
        public static readonly HudBand MechSabotageAnchorBand = new HudBand(0.51f, 0.485f, 0.97f, 0.55f);

        // Mech touch row (Wave 14).
        public static readonly HudBand MechHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand MechBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand MechRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand MechStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand MechDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand MechWatchBand = new HudBand(0.3375f, 0.0925f, 0.4765f, 0.145f);
        public static readonly HudBand MechRoleBand = CornerBand;

        // Hanged touch row (Wave 14).
        public static readonly HudBand HangedLightBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand HangedCutBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand HangedRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand HangedStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand HangedDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand HangedTapBand = new HudBand(0.3375f, 0.0925f, 0.4765f, 0.145f);
        public static readonly HudBand HangedCureBand = new HudBand(0.4905f, 0.0925f, 0.63f, 0.145f);

        // The Kraken role panel: opened by its holder, it replaces the touch grid while shown.
        public static readonly HudBand KrakenRoleTextBand = new HudBand(0.05f, 0.555f, 0.95f, 0.63f);
        public static readonly HudBand KrakenDimBand = new HudBand(0.03f, 0.485f, 0.49f, 0.55f);
        public static readonly HudBand KrakenNextBand = new HudBand(0.51f, 0.485f, 0.97f, 0.55f);

        // Kraken touch row (Wave 14).
        public static readonly HudBand KrakenHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand KrakenBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand KrakenRescueBand = new HudBand(0.03f, 0.0925f, 0.2015f, 0.145f);
        public static readonly HudBand KrakenStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand KrakenDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand KrakenWaterBand = new HudBand(0.3375f, 0.0925f, 0.4765f, 0.145f);
        public static readonly HudBand KrakenPickupBand = new HudBand(0.4905f, 0.0925f, 0.63f, 0.145f);
        public static readonly HudBand KrakenRoleBand = CornerBand;

        // Shoggoth touch row (Wave 14).
        public static readonly HudBand ShoggothHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand ShoggothBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand ShoggothRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand ShoggothStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand ShoggothDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand ShoggothSpeakBand = new HudBand(0.3375f, 0.0925f, 0.63f, 0.145f);

        // Moult touch row (Wave 14).
        public static readonly HudBand MoultHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand MoultBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand MoultRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand MoultStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand MoultDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand MoultThawBand = new HudBand(0.3375f, 0.0925f, 0.4765f, 0.145f);
        public static readonly HudBand MoultRoleBand = CornerBand;
        public static readonly HudBand MoultVoteBand = new HudBand(0.03f, 0.442f, 0.35f, 0.482f);
        public static readonly HudBand MoultNextBand = new HudBand(0.37f, 0.442f, 0.49f, 0.482f);
        public static readonly HudBand MoultRoleTextBand = new HudBand(0.05f, 0.485f, 0.95f, 0.63f);

        // Camazotz touch row (Wave 14).
        public static readonly HudBand CamazotzHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand CamazotzBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand CamazotzRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand CamazotzStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand CamazotzDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand CamazotzMicBand = new HudBand(0.3375f, 0.0925f, 0.63f, 0.145f);
        // Camazotz lobby microphone check (LOBBY and PREP, when the touch grid is empty; clear of Begin and Start Round).
        public static readonly HudBand CamazotzMicTestBand = new HudBand(0.03f, 0.40f, 0.62f, 0.48f);
        public static readonly HudBand CamazotzMicTextBand = new HudBand(0.05f, 0.49f, 0.95f, 0.60f);

        // Star-spawn touch row (Wave 15).
        public static readonly HudBand StarSpawnHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand StarSpawnBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand StarSpawnRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand StarSpawnStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand StarSpawnDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand StarSpawnCardBand = new HudBand(0.3375f, 0.0925f, 0.63f, 0.145f);

        // Lamp touch row (Wave 15).
        public static readonly HudBand LampHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand LampDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand LampOfferBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand LampStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand LampRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand LampNotebookBand = CornerBand;
        public static readonly HudBand LampWord1Band = new HudBand(0.03f, 0.498f, 0.49f, 0.548f);
        public static readonly HudBand LampWord2Band = new HudBand(0.51f, 0.498f, 0.97f, 0.548f);
        public static readonly HudBand LampWord3Band = new HudBand(0.03f, 0.442f, 0.49f, 0.492f);
        public static readonly HudBand LampWord4Band = new HudBand(0.51f, 0.442f, 0.775f, 0.492f);
        public static readonly HudBand LampEndingBand = new HudBand(0.32f, 0.398f, 0.62f, 0.438f);

        // Deep One touch row (Wave 15).
        public static readonly HudBand DeepOneHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand DeepOneBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand DeepOneRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand DeepOneStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand DeepOneDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand DeepOneCardBand = new HudBand(0.3375f, 0.0925f, 0.63f, 0.145f);

        // Android Mimic touch row (Wave 15).
        public static readonly HudBand MimicHoldBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand MimicBossBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand MimicRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand MimicStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand MimicDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);

        // Spitter (no holds) touch row (Wave 15).
        public static readonly HudBand SpitterBaitBand = new HudBand(0.03f, 0.2055f, 0.3225f, 0.2575f);
        public static readonly HudBand SpitterBellBand = new HudBand(0.03f, 0.149f, 0.3225f, 0.2015f);
        public static readonly HudBand SpitterRescueBand = new HudBand(0.03f, 0.0925f, 0.3225f, 0.145f);
        public static readonly HudBand SpitterStrikeBand = new HudBand(0.3375f, 0.149f, 0.63f, 0.2015f);
        public static readonly HudBand SpitterDodgeBand = new HudBand(0.3375f, 0.2055f, 0.63f, 0.2575f);
        public static readonly HudBand SpitterRoomBand = new HudBand(0.3375f, 0.0925f, 0.63f, 0.145f);

        /// <summary>Safe-area top as a fraction of the screen height (1 when there is no cutout).</summary>
        public static float NormalizedSafeTop(Rect safeArea, float screenHeight)
        {
            if (screenHeight <= 0f) return 1f;
            return Mathf.Clamp01(safeArea.yMax / screenHeight);
        }

        /// <summary>Safe-area bottom as a fraction of the screen height (0 when there is no home bar inset).</summary>
        public static float NormalizedSafeBottom(Rect safeArea, float screenHeight)
        {
            if (screenHeight <= 0f) return 0f;
            return Mathf.Clamp01(safeArea.yMin / screenHeight);
        }

        /// <summary>Mirrors RecHudOverlay.RefreshBanner: ALL-STOP, TRACKING PAUSED and HOST PAUSED each show the safety banner.</summary>
        public static bool IsSafetyOverlayShowing(bool stopped, bool trackingPaused, bool hostPaused)
        {
            return stopped || trackingPaused || hostPaused;
        }

        /// <summary>Where the REC safety banner really sits: it is anchored at 0.78 of the safe-area rect, so a notch / home bar moves it.</summary>
        public static HudBand RecSafetyBanner(float safeBottom, float safeTop)
        {
            float c = safeBottom + RecSafetyBannerCenter * (safeTop - safeBottom);
            return new HudBand(0.08f, c - RecSafetyBannerHalfHeight, 0.92f, c + RecSafetyBannerHalfHeight);
        }

        public static HudBand ResolveAction(bool lobby)
        {
            HudBand b = ActionBand;
            b.visible = !lobby;
            return b;
        }

        /// <summary>Banner band: top strip when the gap between the game-type strip and the REC row is big enough, otherwise the mid band (hidden in a breather, the lobby, or under a safety banner).</summary>
        public static HudBand ResolveBanner(float safeTop, bool breather, bool lobby = false, bool safetyOverlay = false)
        {
            float topMax = Mathf.Min(0.995f, safeTop - RecRowHeight);
            if (topMax - TopBannerMinY >= MinTopBannerHeight) return new HudBand(0.03f, TopBannerMinY, 0.97f, topMax);
            if (!breather && !lobby && !safetyOverlay) return MidBannerBand;
            return new HudBand(0f, 0f, 0f, 0f, visible: false);
        }

        /// <summary>These four encounters have no lobby profession panel. Retain guidance in the mid band on a notched screen.</summary>
        public static HudBand ResolveWave13Banner(float safeTop, bool breather, bool safetyOverlay)
        {
            return ResolveBanner(safeTop, breather, false, safetyOverlay);
        }

        /// <summary>The Demon private whisper strip never shows while the breather / lobby panel owns the middle of the screen.</summary>
        public static HudBand ResolvePrivateStrip(bool breather, bool lobby = false)
        {
            HudBand b = PrivateStripBand;
            b.visible = !breather && !lobby;
            return b;
        }

        /// <summary>Every band other HUDs occupy for the given state (used by the tests to prove the map is disjoint).</summary>
        public static HudBand[] OccupiedByOthers(float safeBottom, float safeTop, bool breather, bool lobby = false, bool safetyOverlay = false)
        {
            var list = new System.Collections.Generic.List<HudBand>
            {
                new HudBand(0f, safeTop - RecRowHeight, 1f, safeTop),
                new HudBand(0.03f, 0.87f, 0.97f, 0.93f),
                new HudBand(0.05f, 0.80f, 0.95f, 0.85f),
                new HudBand(0.64f, 0.402f, 0.97f, 0.436f),
                new HudBand(0.03f, 0.325f, 0.97f, 0.395f),
                new HudBand(0f, 0.015f, 1f, 0.085f),          // timecode, bag handle, ALL-STOP
                new HudBand(0.645f, 0.082f, 0.97f, 0.253f),   // SHOUT and POWER, or REVIVE
                new HudBand(0.03f, 0.262f, 0.97f, 0.322f),    // hack or CANCEL, tag of the held item
            };
            if (safetyOverlay) list.Add(RecSafetyBanner(safeBottom, safeTop));
            if (breather) list.Add(new HudBand(0.05f, 0.44f, 0.95f, 0.86f));
            if (lobby) list.Add(new HudBand(0.05f, 0.16f, 0.95f, 0.84f));
            return list.ToArray();
        }
    }
}
