using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from Demon H5-01 <c>items</c> (<c>bagua-mirror</c>, <c>banish-sigil</c>, <c>circle-chalk</c>).</summary>
    [Serializable]
    public sealed class DemonItemState
    {
        public string id;
        public string typeId;
        public string label;
        public string state;
        public string nodeId;
        public string carriedBy;
        public int uses;
        public bool reusable;
        public bool spent;

        public DemonItemState() { }

        public DemonItemState(string id, string typeId, string label, string state, string nodeId, string carriedBy, int uses, bool spent, bool reusable = false)
        {
            this.id = id;
            this.typeId = typeId;
            this.label = label;
            this.state = state;
            this.nodeId = nodeId;
            this.carriedBy = carriedBy;
            this.uses = uses;
            this.spent = spent;
            this.reusable = reusable;
        }
    }

    /// <summary>Parsed snapshot enemy entry (Imp or Hellhound) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class DemonEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public DemonEnemyState() { }

        public DemonEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Public player summary from <c>players</c>. Deliberately carries NO bargain / signature data (the server never sends any).</summary>
    [Serializable]
    public sealed class DemonPlayerSummary
    {
        public string id;
        public string name;
        public string nodeId;
        public bool downed;
        public bool connected = true;

        public DemonPlayerSummary() { }

        public DemonPlayerSummary(string id, string name = "", string nodeId = "", bool downed = false, bool connected = true)
        {
            this.id = id;
            this.name = name;
            this.nodeId = nodeId;
            this.downed = downed;
            this.connected = connected;
        }
    }

    /// <summary>Parsed active hold channel from <c>you.hold</c> or <c>haunt.holds</c>.</summary>
    [Serializable]
    public sealed class DemonHoldState
    {
        public string id;
        public string kind;
        public string playerId;
        public string itemId;
        public string nodeId;
        public long startedAt;
        public long completeAt;
        public long leaseExpiresAt;
        public int remainingMs;

        public DemonHoldState() { }

        public DemonHoldState(string id, string kind, string playerId, string itemId, string nodeId, long startedAt, long completeAt, long leaseExpiresAt, int remainingMs)
        {
            this.id = id;
            this.kind = kind;
            this.playerId = playerId;
            this.itemId = itemId;
            this.nodeId = nodeId;
            this.startedAt = startedAt;
            this.completeAt = completeAt;
            this.leaseExpiresAt = leaseExpiresAt;
            this.remainingMs = remainingMs;
        }
    }

    /// <summary>Telegraphed attack from <c>haunt.attacks</c> (imp-lunge / hound-lunge / demon-dash).</summary>
    [Serializable]
    public sealed class DemonAttackState
    {
        public string id;
        public string kind;
        public string creatureId;
        public string targetId;
        public int hitInMs;

        public DemonAttackState() { }

        public DemonAttackState(string id, string kind, string creatureId, string targetId, int hitInMs)
        {
            this.id = id;
            this.kind = kind;
            this.creatureId = creatureId;
            this.targetId = targetId;
            this.hitInMs = hitInMs;
        }
    }

    /// <summary>Parsed banish ritual state from <c>haunt.demon.ritual</c> (null when no Caller has started).</summary>
    /// <summary>Active revive channel from <c>haunt.revives[]</c> (<c>reviverId</c>/<c>targetId</c>/<c>remainingMs</c>): a reviver is busy and cannot start another channel.</summary>
    [Serializable]
    public sealed class DemonReviveState
    {
        public string reviverId;
        public string targetId;
        public int remainingMs;

        public DemonReviveState() { }

        public DemonReviveState(string reviverId, string targetId, int remainingMs)
        {
            this.reviverId = reviverId;
            this.targetId = targetId;
            this.remainingMs = remainingMs;
        }
    }

    [Serializable]
    public sealed class DemonRitualState
    {
        public string callerId = "";
        public int progressMs;
        public int durationMs = DemonBanishLogic.RitualDurationMs;
        public bool paused;
        public bool needsReform;
        public bool circleFormed;
        public int breaks;
    }

    /// <summary>
    /// PRIVATE whisper offer parsed ONLY from the viewer's own <c>you.bargain.offer</c>. Never populated from
    /// <c>players[]</c>, <c>haunt.*</c>, <c>creature</c> or <c>director</c>.
    /// </summary>
    [Serializable]
    public sealed class DemonBargainOffer
    {
        public string offerId = "";
        public int round;
        public string textId = "";
        public string text = "";
    }

    /// <summary>Parsed Demon boss &amp; ritual state from <c>haunt.demon</c>.</summary>
    [Serializable]
    public sealed class DemonBossState
    {
        public int hp;
        public int maxHp;
        public bool suppressed;
        public int suppressedRemainingMs;
        public int suppressionWindowDamage;
        public int suppressionThreshold = 50;
        public int noisePings;
        public int noisePingsToDash = DemonBanishLogic.DefaultNoisePingsToDash;
        public bool dashArmed;
        public bool trueNameSpoken;
        public DemonRitualState ritual;
        public string reaperMarkedId = "";
        public int reaperTags;
        public int reaperMaxTags = DemonBanishLogic.DefaultReaperMaxTags;
        public string loopholeNodeId = DemonBanishLogic.DefaultLoopholeNodeId;
        public string circleNodeId = DemonBanishLogic.DefaultCircleNodeId;
        public string banishNodeId = DemonBanishLogic.DefaultBanishNodeId;
        public bool loopholeMirrorRequired = true;
        public bool soloHard;
        public string outcome = "";
    }

    /// <summary>Snapshot-derived pure-C# view of Demon Lord H5-01 Loophole &amp; Banish state.</summary>
    [Serializable]
    public sealed class DemonBanishView
    {
        public string scenarioId = "minotaur";
        public bool IsDemon => string.Equals(scenarioId, DemonBanishLogic.DemonScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public int hp = 100;
        public int sanity = 100;
        public bool shieldUp;
        public int shieldRemainingMs;
        public int shieldReadyInMs;
        /// <summary>Private. Non-null ONLY on the whispered recipient's own phone.</summary>
        public DemonBargainOffer bargainOffer;
        /// <summary>Private. True ONLY on the signer's own phone (<c>you.bargain.signed</c>).</summary>
        public bool bargainSigned;
        public string demonNodeId = "";
        public string demonState = "";
        public DemonBossState demon = new DemonBossState();
        public DemonHoldState activeHold;
        public bool loopholeInProgressByOther;
        public bool banishInProgressByOther;
        public List<DemonHoldState> holds = new List<DemonHoldState>();
        public List<DemonReviveState> revives = new List<DemonReviveState>();
        public List<DemonPlayerSummary> players = new List<DemonPlayerSummary>();
        public List<DemonItemState> items = new List<DemonItemState>();
        public List<string> inventory = new List<string>();
        public List<DemonEnemyState> enemies = new List<DemonEnemyState>();
        public List<DemonAttackState> attacks = new List<DemonAttackState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for Demon H5-01 fallback touch mode.</summary>
    public enum DemonActionKind
    {
        None,
        ContinueHold,
        PickupItem,
        BeginBanish,
        BeginLoophole,
        BeginCircle,
        SpeakTrueName,
        Sidestep,
        RaiseShield,
        StrikeEnemy
    }

    [Serializable]
    public sealed class DemonActionRecommendation
    {
        public DemonActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public bool requiresHold;

        public static DemonActionRecommendation None()
        {
            return new DemonActionRecommendation { kind = DemonActionKind.None, label = "" };
        }
    }

    /// <summary>Compact one-tap quick actions (Poke / Volume Up / fallback pill when no native volume bridge).</summary>
    public enum DemonQuickActionKind
    {
        None,
        SpeakTrueName,
        RefuseBargain,
        RaiseShield
    }

    public enum DemonCombatKind
    {
        None,
        StrikeEnemy
    }

    [Serializable]
    public struct DemonCombatCommand
    {
        public DemonCombatKind kind;
        public string targetId;
    }

    /// <summary>R3/PLAY proximity + gaze ritual target (priority: Banish &gt; Loophole &gt; Circle, loophole first when <c>preferLoophole</c>).</summary>
    public enum DemonRitualTargetKind
    {
        None,
        Loophole,
        Circle,
        Banish
    }

    public enum DemonAutoRitualAction
    {
        None,
        BeginLoophole,
        BeginCircle,
        BeginBanish,
        SendHoldAck,
        ReaffirmCircle,
        ReaffirmBanish,
        FinishLoophole,
        FinishBanish,
        CancelHold
    }

    [Serializable]
    public struct DemonAutoRitualDecision
    {
        public DemonAutoRitualAction action;
        public string holdKind;
        public string itemId;
        public string channelId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, strict per-viewer bargain privacy, loophole / circle / banish gating, authoritative
    /// <c>strikeTargets</c> targeting, Noise Dash telegraph and auto-dwell step machine for Demon Lord H5-01
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class DemonBanishLogic
    {
        public const string DemonScenarioId = "H5-01.demon-banish";
        public const string BanishedOutcomeWon = "DEMON_BANISHED";
        public const string BargainMajorityOutcomeFailed = "DEMON_BARGAIN_MAJORITY";
        public const string ReaperTakenOutcomeFailed = "DEMON_REAPER_TAKEN";
        public const string PartyWipedOutcomeFailed = "PARTY_WIPED";
        public const string DefaultLoopholeNodeId = "spine";
        public const string DefaultCircleNodeId = "hall";
        public const string DefaultBanishNodeId = "spine";
        public const int DefaultNoisePingsToDash = 3;
        public const int DefaultReaperMaxTags = 3;
        public const int RitualDurationMs = 2000;
        public const float LoopholeHoldDurationSeconds = 10.0f;
        public const int LoopholeHoldDurationMs = 10000;
        public const float HoldAckIntervalSeconds = 0.4f;
        public const float BeginRetryBackoffSeconds = 1.0f;
        public const float FinishRetryBackoffSeconds = 0.6f;
        /// <summary>Continuing holds survive a brief gaze wobble this long (a circle break is penalised by the server).</summary>
        public const float GazeLossGraceSeconds = 1.2f;
        /// <summary>After this many consecutive neutral <c>RITUAL_BLOCKED</c> replies the Caller yields to the loophole.</summary>
        public const int BlockedYieldThreshold = 3;
        /// <summary>Minimum gap between one-shot re-form requests (also gated by a fresh snapshot).</summary>
        public const float ReformRetrySeconds = 1.0f;

        public const string HoldKindLoophole = "demon-loophole";
        public const string HoldKindCircle = "demon-circle";
        public const string HoldKindBanish = "demon-banish";

        public const string DemonTargetId = "demon";
        public const string DashKind = "demon-dash";
        public const string SpeakTrueNameFallbackLabel = "SPEAK TRUE NAME";
        public const string ShieldFallbackLabel = "PALM SHIELD";
        public const string SignLabel = "SIGN";
        public const string RefuseLabel = "REFUSE";
        public const string BaguaMirrorTypeId = "BAGUA_MIRROR";
        public const string YataMirrorTypeId = "YATA_MIRROR";
        public const string ObsidianMirrorTypeId = "OBSIDIAN_MIRROR";

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="DemonBanishView"/>. Never throws on null/malformed input.
        /// PRIVACY: the whispered bargain is read exclusively from <c>you.bargain</c>; <c>director</c>, <c>players[]</c>,
        /// <c>haunt.*</c> and <c>creature</c> are never consulted for it.
        /// </summary>
        public static DemonBanishView Parse(JObject snap)
        {
            var view = new DemonBanishView();
            if (snap == null) return view;

            view.serverAtMs = Math.Max(0L, SafeLong(snap["at"], 0L));

            var hauntObj = snap["haunt"] as JObject;
            var roundObj = snap["round"] as JObject;
            var youObj = snap["you"] as JObject;

            string sid = SafeString(snap["scenarioId"]);
            if (string.IsNullOrEmpty(sid) && hauntObj != null) sid = SafeString(hauntObj["scenarioId"]);
            if (string.IsNullOrEmpty(sid) && roundObj != null) sid = SafeString(roundObj["scenarioId"]);
            view.scenarioId = string.IsNullOrEmpty(sid) ? "minotaur" : sid;

            string phase = hauntObj != null ? SafeString(hauntObj["phase"]) : null;
            if (string.IsNullOrEmpty(phase) && roundObj != null) phase = SafeString(roundObj["state"]);
            view.phase = phase ?? "";

            if (youObj != null)
            {
                view.myId = SafeString(youObj["id"]) ?? "";
                view.myNodeId = SafeString(youObj["nodeId"]) ?? "";
                view.downed = SafeBool(youObj["downed"], false);
                view.hp = Math.Max(0, SafeInt(youObj["hp"], 100));
                view.sanity = Math.Max(0, SafeInt(youObj["sanity"], 100));
                ParseStringList(youObj["inventory"] as JArray, view.inventory);

                var shieldObj = youObj["shield"] as JObject;
                if (shieldObj != null)
                {
                    view.shieldUp = SafeBool(shieldObj["up"], false);
                    view.shieldRemainingMs = Math.Max(0, SafeInt(shieldObj["remainingMs"], 0));
                    view.shieldReadyInMs = Math.Max(0, SafeInt(shieldObj["readyInMs"], 0));
                }

                // STRICT PER-VIEWER PRIVACY: private `you.bargain` only.
                var bargainObj = youObj["bargain"] as JObject;
                if (bargainObj != null)
                {
                    view.bargainSigned = SafeBool(bargainObj["signed"], false);
                    var offerObj = bargainObj["offer"] as JObject;
                    if (offerObj != null)
                    {
                        string offerId = SafeString(offerObj["offerId"]);
                        if (!string.IsNullOrEmpty(offerId))
                        {
                            view.bargainOffer = new DemonBargainOffer
                            {
                                offerId = offerId,
                                round = Math.Max(0, SafeInt(offerObj["round"], 0)),
                                textId = SafeString(offerObj["textId"]) ?? "",
                                text = SafeString(offerObj["text"]) ?? ""
                            };
                        }
                    }
                }

                var holdObj = youObj["hold"] as JObject;
                if (holdObj != null)
                {
                    DemonHoldState parsedHold = ParseHold(holdObj, view.myId);
                    if (parsedHold != null) view.activeHold = parsedHold;
                }
            }

            var demonCreature = snap["demon"] as JObject ?? snap["creature"] as JObject;
            if (demonCreature != null)
            {
                view.demonNodeId = SafeString(demonCreature["nodeId"]) ?? "";
                view.demonState = SafeString(demonCreature["state"]) ?? "";
            }

            if (hauntObj != null)
            {
                var dObj = hauntObj["demon"] as JObject ?? hauntObj["boss"] as JObject;
                if (dObj != null)
                {
                    DemonBossState d = view.demon;
                    d.hp = Math.Max(0, SafeInt(dObj["hp"], 0));
                    d.maxHp = Math.Max(0, SafeInt(dObj["maxHp"], 0));
                    d.suppressed = SafeBool(dObj["suppressed"], false);
                    d.suppressedRemainingMs = Math.Max(0, SafeInt(dObj["suppressedRemainingMs"], 0));
                    d.suppressionWindowDamage = Math.Max(0, SafeInt(dObj["suppressionWindowDamage"], 0));
                    int thresh = SafeInt(dObj["suppressionThreshold"], 50);
                    d.suppressionThreshold = thresh > 0 ? thresh : 50;
                    d.noisePings = Math.Max(0, SafeInt(dObj["noisePings"], 0));
                    int pingsToDash = SafeInt(dObj["noisePingsToDash"], DefaultNoisePingsToDash);
                    d.noisePingsToDash = pingsToDash > 0 ? pingsToDash : DefaultNoisePingsToDash;
                    d.dashArmed = SafeBool(dObj["dashArmed"], false);
                    d.trueNameSpoken = SafeBool(dObj["trueNameSpoken"], false);
                    d.soloHard = SafeBool(dObj["soloHard"], false);
                    d.loopholeMirrorRequired = SafeBool(dObj["loopholeMirrorRequired"], true);
                    d.outcome = SafeString(dObj["outcome"]) ?? "";

                    string lNode = SafeString(dObj["loopholeNodeId"]);
                    d.loopholeNodeId = string.IsNullOrEmpty(lNode) ? DefaultLoopholeNodeId : lNode;
                    string cNode = SafeString(dObj["circleNodeId"]);
                    d.circleNodeId = string.IsNullOrEmpty(cNode) ? DefaultCircleNodeId : cNode;
                    string bNode = SafeString(dObj["banishNodeId"]);
                    d.banishNodeId = string.IsNullOrEmpty(bNode) ? DefaultBanishNodeId : bNode;

                    var ritualObj = dObj["ritual"] as JObject;
                    if (ritualObj != null)
                    {
                        int dur = SafeInt(ritualObj["durationMs"], RitualDurationMs);
                        d.ritual = new DemonRitualState
                        {
                            callerId = SafeString(ritualObj["callerId"]) ?? "",
                            progressMs = Math.Max(0, SafeInt(ritualObj["progressMs"], 0)),
                            durationMs = dur > 0 ? dur : RitualDurationMs,
                            paused = SafeBool(ritualObj["paused"], false),
                            needsReform = SafeBool(ritualObj["needsReform"], false),
                            circleFormed = SafeBool(ritualObj["circleFormed"], false),
                            breaks = Math.Max(0, SafeInt(ritualObj["breaks"], 0))
                        };
                    }

                    var reaperObj = dObj["reaper"] as JObject;
                    if (reaperObj != null)
                    {
                        d.reaperMarkedId = SafeString(reaperObj["markedId"]) ?? "";
                        d.reaperTags = Math.Max(0, SafeInt(reaperObj["tags"], 0));
                        int maxTags = SafeInt(reaperObj["maxTags"], DefaultReaperMaxTags);
                        d.reaperMaxTags = maxTags > 0 ? maxTags : DefaultReaperMaxTags;
                    }
                }

                ParseHolds(hauntObj["holds"] as JArray, view.holds);
                for (int i = 0; i < view.holds.Count; i++)
                {
                    DemonHoldState h = view.holds[i];
                    if (h == null || string.Equals(h.playerId, view.myId, StringComparison.Ordinal)) continue;
                    if (string.Equals(h.kind, HoldKindLoophole, StringComparison.OrdinalIgnoreCase)) view.loopholeInProgressByOther = true;
                    else if (string.Equals(h.kind, HoldKindBanish, StringComparison.OrdinalIgnoreCase)) view.banishInProgressByOther = true;
                }

                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseAttacks(hauntObj["attacks"] as JArray, view.attacks);
                ParseRevives(hauntObj["revives"] as JArray, view.revives);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParsePlayers(snap["players"] as JArray, view.players);
            ParseItems(snap["items"] as JArray, view.items);
            return view;
        }

        public static bool IsCompleted(DemonBanishView view)
        {
            if (view == null) return false;
            return string.Equals(view.demon != null ? (view.demon.outcome ?? "") : "", BanishedOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "COMPLETE", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsFailed(DemonBanishView view)
        {
            if (view == null) return false;
            string outcome = view.demon != null ? (view.demon.outcome ?? "") : "";
            return string.Equals(outcome, BargainMajorityOutcomeFailed, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(outcome, ReaperTakenOutcomeFailed, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(outcome, PartyWipedOutcomeFailed, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(view.phase, "FAILED", StringComparison.OrdinalIgnoreCase);
        }

        // =================================================================== private bargain (strict per-viewer privacy)

        /// <summary>True ONLY when the viewer's own <c>you.bargain.offer</c> is open during a play round.</summary>
        public static bool HasPrivateBargainOffer(DemonBanishView view)
        {
            return view != null && view.IsDemon && view.bargainOffer != null &&
                   !string.IsNullOrEmpty(view.bargainOffer.offerId) && IsPlayPhase(view.phase) && !view.downed;
        }

        public static bool CanAnswerBargain(DemonBanishView view, bool actionsGated)
        {
            return !actionsGated && HasPrivateBargainOffer(view) && !IsCompleted(view) && !IsFailed(view);
        }

        /// <summary>
        /// The whispered text for the recipient's low-profile private strip. Returns <c>""</c> for everyone who
        /// does not hold an open offer, so no phone but the recipient's ever renders bargain UI.
        /// </summary>
        public static string FormatPrivateBargainText(DemonBanishView view)
        {
            if (!HasPrivateBargainOffer(view)) return "";
            string text = view.bargainOffer.text;
            return string.IsNullOrWhiteSpace(text) ? "A VOICE WHISPERS A BARGAIN" : text.Trim();
        }

        /// <summary>Own-phone-only reminder after signing (<c>you.bargain.signed</c>); empty while an offer is still open.</summary>
        public static string FormatPrivateSignedCue(DemonBanishView view)
        {
            if (view == null || !view.IsDemon || !view.bargainSigned || HasPrivateBargainOffer(view)) return "";
            return "PACT SIGNED \u00B7 THE LOOPHOLE BREAKS IT";
        }

        public static bool ShouldShowPrivateBargainStrip(DemonBanishView view)
        {
            return HasPrivateBargainOffer(view) || !string.IsNullOrEmpty(FormatPrivateSignedCue(view));
        }

        // =================================================================== quick actions

        public static bool CanSpeakTrueName(DemonBanishView view, bool actionsGated)
        {
            if (view == null || !view.IsDemon || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.demon == null || view.demon.trueNameSpoken) return false;
            string node = GetBanishNodeId(view);
            return !string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, node, StringComparison.Ordinal);
        }

        public static bool CanRaiseShield(DemonBanishView view, bool actionsGated)
        {
            if (view == null || !view.IsDemon || view.downed || actionsGated) return false;
            if (!IsPlayPhase(view.phase) || IsCompleted(view) || IsFailed(view)) return false;
            return !view.shieldUp && view.shieldReadyInMs <= 0;
        }

        /// <summary>Resolves the single quick action for Poke / Volume Up: True Name &gt; (Volume only) refuse bargain &gt; Palm Shield.</summary>
        public static DemonQuickActionKind ResolveQuickAction(DemonBanishView view, bool actionsGated, bool includeBargainRefuse)
        {
            if (CanSpeakTrueName(view, actionsGated)) return DemonQuickActionKind.SpeakTrueName;
            if (includeBargainRefuse && CanAnswerBargain(view, actionsGated)) return DemonQuickActionKind.RefuseBargain;
            if (CanRaiseShield(view, actionsGated)) return DemonQuickActionKind.RaiseShield;
            return DemonQuickActionKind.None;
        }

        /// <summary>
        /// Compact single-tap fallback pill (<c>SPEAK TRUE NAME</c> / <c>PALM SHIELD</c>): shown when eligible and the phone
        /// has no native volume bridge, or touch mode is active. Never the bargain (that uses its own private strip).
        /// </summary>
        public static bool ShouldShowQuickFallbackPill(DemonBanishView view, bool actionsGated, bool handsFreeMode, bool hasNativeVolumeBridge, out DemonQuickActionKind kind)
        {
            kind = DemonQuickActionKind.None;
            if (handsFreeMode && hasNativeVolumeBridge) return false;
            if (CanSpeakTrueName(view, actionsGated)) { kind = DemonQuickActionKind.SpeakTrueName; return true; }
            // The shield pill only appears while a telegraphed hit is aimed at me, so it never clutters the HUD otherwise.
            if (HasIncomingAttack(view, out _) && CanRaiseShield(view, actionsGated)) { kind = DemonQuickActionKind.RaiseShield; return true; }
            return false;
        }

        // =================================================================== telegraphs (Noise Dash / lunges / Reaper)

        public static bool HasIncomingAttack(DemonBanishView view, out DemonAttackState soonest)
        {
            soonest = null;
            if (view == null || string.IsNullOrEmpty(view.myId) || view.attacks == null) return false;
            for (int i = 0; i < view.attacks.Count; i++)
            {
                DemonAttackState a = view.attacks[i];
                if (a == null || !string.Equals(a.targetId, view.myId, StringComparison.Ordinal)) continue;
                if (soonest == null || a.hitInMs < soonest.hitInMs) soonest = a;
            }
            return soonest != null;
        }

        public static bool IsNoiseDash(DemonAttackState attack)
        {
            return attack != null && string.Equals(attack.kind, DashKind, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Finds a telegraphed Noise Dash (aimed at ANYONE) so the lane can be drawn for the whole party.</summary>
        public static bool TryGetNoiseDash(DemonBanishView view, out DemonAttackState dash)
        {
            dash = null;
            if (view == null || view.attacks == null) return false;
            for (int i = 0; i < view.attacks.Count; i++)
            {
                if (IsNoiseDash(view.attacks[i])) { dash = view.attacks[i]; return true; }
            }
            return false;
        }

        public static string GetPlayerNodeId(DemonBanishView view, string playerId)
        {
            if (view == null || view.players == null || string.IsNullOrEmpty(playerId)) return null;
            for (int i = 0; i < view.players.Count; i++)
            {
                DemonPlayerSummary p = view.players[i];
                if (p != null && string.Equals(p.id, playerId, StringComparison.Ordinal)) return p.nodeId;
            }
            return null;
        }

        public static bool IsMarkedByReaper(DemonBanishView view)
        {
            return view != null && view.IsDemon && view.demon != null && !string.IsNullOrEmpty(view.myId) &&
                   string.Equals(view.demon.reaperMarkedId, view.myId, StringComparison.Ordinal);
        }

        /// <summary>Banner text for an aimed telegraph: <c>"SIDESTEP NOW"</c> (dash or lunge) with a seconds countdown.</summary>
        public static string FormatSidestepCue(DemonAttackState attack)
        {
            if (attack == null) return "";
            int tenths = Mathf.CeilToInt(Mathf.Max(0, attack.hitInMs) * 0.01f);
            string what = IsNoiseDash(attack) ? "NOISE DASH" : "LUNGE";
            return string.Format("{0} AT YOU \u2014 SIDESTEP ({1:0.0}s)", what, tenths * 0.1f);
        }

        // =================================================================== ritual targeting

        public static bool IsMirrorTypeId(string typeId)
        {
            return string.Equals(typeId, BaguaMirrorTypeId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(typeId, YataMirrorTypeId, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(typeId, ObsidianMirrorTypeId, StringComparison.OrdinalIgnoreCase);
        }

        public static bool CarriesMirror(DemonBanishView view)
        {
            return FindCarriedUsableMirror(view) != null;
        }

        /// <summary>
        /// Loophole (10 s) at <c>spine</c> in any play round while carrying a mirror (or when the mirror requirement is waived).
        /// Suppressed in R3 until the True Name is spoken, because spine is the name-speaking spot.
        /// </summary>
        public static bool CanAutoLoopholeAtSpine(DemonBanishView view, bool actionsGated, out string itemId)
        {
            itemId = null;
            if (view == null || !view.IsDemon || view.downed || actionsGated) return false;
            if (!IsPlayPhase(view.phase) || IsCompleted(view) || IsFailed(view) || view.loopholeInProgressByOther) return false;
            if (view.demon == null) return false;
            if (string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase) && !view.demon.trueNameSpoken) return false;
            string node = GetLoopholeNodeId(view);
            if (string.IsNullOrEmpty(view.myNodeId) || !string.Equals(view.myNodeId, node, StringComparison.Ordinal)) return false;
            if (!view.demon.loopholeMirrorRequired) return true;
            DemonItemState mirror = FindCarriedUsableMirror(view);
            if (mirror == null) return false;
            itemId = mirror.id;
            return true;
        }

        /// <summary>Caller ritual: 2 s banish hold at <c>spine</c> in R3 after the True Name, when nobody else is already the Caller.</summary>
        public static bool CanAutoBanishAtSpine(DemonBanishView view, bool actionsGated)
        {
            if (view == null || !view.IsDemon || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view) || view.banishInProgressByOther) return false;
            if (view.demon == null || !view.demon.trueNameSpoken) return false;
            string node = GetBanishNodeId(view);
            return !string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, node, StringComparison.Ordinal);
        }

        /// <summary>Circle ritual: every OTHER living connected player holds the circle at <c>hall</c> in R3 after the True Name (waived solo).</summary>
        public static bool CanAutoCircleAtHall(DemonBanishView view, bool actionsGated)
        {
            if (view == null || !view.IsDemon || view.downed || actionsGated) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) return false;
            if (IsCompleted(view) || IsFailed(view)) return false;
            if (view.demon == null || !view.demon.trueNameSpoken) return false;
            if (!HasOtherLivingPlayer(view)) return false;
            string node = GetCircleNodeId(view);
            return !string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, node, StringComparison.Ordinal);
        }

        /// <summary>True when at least one other connected, non-downed player exists (solo hard: the Director witnesses, no circle).</summary>
        public static bool HasOtherLivingPlayer(DemonBanishView view)
        {
            if (view == null || view.players == null) return false;
            for (int i = 0; i < view.players.Count; i++)
            {
                DemonPlayerSummary p = view.players[i];
                if (p == null || !p.connected || p.downed) continue;
                if (!string.Equals(p.id, view.myId, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        public static DemonRitualTargetKind ResolveEligibleRitualTarget(
            DemonBanishView view,
            bool actionsGated,
            bool preferLoophole,
            out string nodeId,
            out string itemId)
        {
            nodeId = null;
            itemId = null;

            // One channel per player (ALREADY_CHANNELLING): a hold or a revive in progress blocks every begin.
            if (HasActiveChannel(view)) return DemonRitualTargetKind.None;

            bool loophole = CanAutoLoopholeAtSpine(view, actionsGated, out string mirrorId);
            if (preferLoophole && loophole)
            {
                nodeId = GetLoopholeNodeId(view);
                itemId = mirrorId;
                return DemonRitualTargetKind.Loophole;
            }

            if (CanAutoBanishAtSpine(view, actionsGated))
            {
                nodeId = GetBanishNodeId(view);
                return DemonRitualTargetKind.Banish;
            }

            if (loophole)
            {
                nodeId = GetLoopholeNodeId(view);
                itemId = mirrorId;
                return DemonRitualTargetKind.Loophole;
            }

            if (CanAutoCircleAtHall(view, actionsGated))
            {
                nodeId = GetCircleNodeId(view);
                return DemonRitualTargetKind.Circle;
            }

            return DemonRitualTargetKind.None;
        }

        /// <summary>True while I hold ANOTHER channel (e.g. a revive): the server rejects a second channel with ALREADY_CHANNELLING, so show busy and never auto-begin.</summary>
        public static bool IsBusyWithForeignChannel(DemonBanishView view)
        {
            if (view == null) return false;
            if (IsReviving(view)) return true;
            return view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.id) && !IsDemonHoldKind(view.activeHold.kind);
        }

        /// <summary>True while I am the reviver of any active revive (<c>haunt.revives[].reviverId</c>); revives are NOT published in <c>you.hold</c>.</summary>
        public static bool IsReviving(DemonBanishView view)
        {
            if (view == null || string.IsNullOrEmpty(view.myId) || view.revives == null) return false;
            for (int i = 0; i < view.revives.Count; i++)
            {
                DemonReviveState r = view.revives[i];
                if (r != null && string.Equals(r.reviverId, view.myId, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        /// <summary>One channel per player: I own a hold (any kind) OR I am a reviver. Every begin (loophole / circle / banish) is gated on this.</summary>
        public static bool HasActiveChannel(DemonBanishView view)
        {
            if (view == null) return false;
            return (view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.id)) || IsReviving(view);
        }

        /// <summary>True when the circle was broken (<c>ritual.needsReform</c>) and this hold must re-send beginCircle / beginBanish to re-affirm it.</summary>
        public static bool NeedsRitualReaffirm(DemonBanishView view, string holdKind)
        {
            if (view == null || !view.IsDemon || view.demon == null || view.demon.ritual == null) return false;
            if (!string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase) || !view.demon.ritual.needsReform) return false;
            return string.Equals(holdKind, HoldKindCircle, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindBanish, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>The one-shot re-form request for a broken circle: a repeat <c>beginCircle</c>/<c>beginBanish</c> from the current holder (None when no re-form is needed).</summary>
        public static DemonAutoRitualAction ResolveReformAction(DemonBanishView view, string holdKind)
        {
            if (!NeedsRitualReaffirm(view, holdKind)) return DemonAutoRitualAction.None;
            return string.Equals(holdKind, HoldKindBanish, StringComparison.OrdinalIgnoreCase)
                ? DemonAutoRitualAction.ReaffirmBanish
                : DemonAutoRitualAction.ReaffirmCircle;
        }

        /// <summary>
        /// Signature of one broken-circle situation: the break count plus the eligible holder membership (connected, standing players on
        /// the circle node). A new break, or someone joining / leaving the circle, is a new signature.
        /// </summary>
        public static string ReformSignature(DemonBanishView view)
        {
            if (view == null || view.demon == null || view.demon.ritual == null) return "";
            string circle = GetCircleNodeId(view);
            var ids = new List<string>();
            for (int i = 0; i < view.players.Count; i++)
            {
                DemonPlayerSummary p = view.players[i];
                if (p == null || !p.connected || p.downed || string.IsNullOrEmpty(p.id)) continue;
                if (string.Equals(p.nodeId, circle, StringComparison.Ordinal)) ids.Add(p.id);
            }
            ids.Sort(StringComparer.Ordinal);
            return view.demon.ritual.breaks + "|" + string.Join(",", ids.ToArray());
        }

        /// <summary>Per-hold bookkeeping of re-form requests (reset whenever a hold starts or ends).</summary>
        public sealed class DemonReformGate
        {
            public string signature = "";
            public int attempts;
            public int lastSerial = -1;
            public float lastSentAt = -1000f;
            /// <summary>When the latest snapshot arrived (NOT reset with a hold: it describes the stream, not the hold).</summary>
            public float lastSnapshotAt = -1000f;

            public void Reset() { signature = ""; attempts = 0; lastSerial = -1; lastSentAt = -1000f; }
        }

        public const int ReformMaxAttemptsPerSignature = 3;
        /// <summary>Slow fallback: re-send even without a fresh snapshot (a stalled stream must not stop recovery), at most once per this many seconds.</summary>
        public const float ReformFallbackSeconds = 3.0f;
        /// <summary>The fallback needs a REAL stream stall: no snapshot for at least this long.</summary>
        public const float ReformStreamStallSeconds = 3.0f;

        public static void NoteSnapshot(DemonReformGate gate, float nowSec) { if (gate != null) gate.lastSnapshotAt = nowSec; }

        /// <summary>
        /// Re-form is a request, never the heartbeat. Allowed when the view still says the circle must reform AND either (a) it is a NEW
        /// situation (different <see cref="ReformSignature"/>), (b) a FRESH snapshot arrived after the retry gap and fewer than
        /// <see cref="ReformMaxAttemptsPerSignature"/> attempts were made for this signature, or (c) the slow timer fired
        /// (<see cref="ReformFallbackSeconds"/>) AND the snapshot stream stalled (<see cref="ReformStreamStallSeconds"/>) - which needs no
        /// fresh snapshot, so recovery is bounded either way, while a live stream can never exceed the cap.
        /// </summary>
        public static bool ShouldRequestReform(DemonBanishView view, string holdKind, DemonReformGate gate, int snapshotSerial, float nowSec)
        {
            if (gate == null || !NeedsRitualReaffirm(view, holdKind)) return false;
            if (!string.Equals(ReformSignature(view), gate.signature, StringComparison.Ordinal)) return true;
            // Slow fallback only while the snapshot stream is really stalled; during a live stream the per-signature cap is the limit.
            if (nowSec - gate.lastSentAt >= ReformFallbackSeconds && nowSec - gate.lastSnapshotAt >= ReformStreamStallSeconds) return true;
            return gate.attempts < ReformMaxAttemptsPerSignature && snapshotSerial > gate.lastSerial && nowSec - gate.lastSentAt >= ReformRetrySeconds;
        }

        public static void MarkReformSent(DemonReformGate gate, DemonBanishView view, int snapshotSerial, float nowSec)
        {
            if (gate == null) return;
            string sig = ReformSignature(view);
            if (!string.Equals(sig, gate.signature, StringComparison.Ordinal)) { gate.signature = sig; gate.attempts = 0; }
            gate.attempts++;
            gate.lastSerial = snapshotSerial;
            gate.lastSentAt = nowSec;
        }

        /// <summary>
        /// <c>finishBanish</c> is only worth sending when the bar is full AND the ritual is actually running: not paused (e.g. after
        /// ALL-STOP the Caller resumes before the circle holders), the circle is formed, and no reform is pending. Otherwise it only
        /// returns RITUAL_BLOCKED.
        /// </summary>
        public static bool CanFinishBanish(DemonBanishView view, string holdKind)
        {
            if (!string.Equals(holdKind, HoldKindBanish, StringComparison.OrdinalIgnoreCase) || !RitualProgressFull(view)) return false;
            DemonRitualState r = view.demon.ritual;
            return !r.paused && r.circleFormed && !r.needsReform;
        }

        /// <summary>A RITUAL_BLOCKED answer only counts toward the loophole-yield streak when the ritual was NOT paused / awaiting a reform.</summary>
        public static bool ShouldCountBlockedAttempt(DemonBanishView view)
        {
            DemonRitualState r = view != null && view.demon != null ? view.demon.ritual : null;
            return r == null || (!r.paused && !r.needsReform);
        }

        /// <summary>
        /// A loophole completion (finishLoophole sent) stays pending across pointer release / hold teardown until a snapshot no longer
        /// shows a loophole hold of mine; only then is the 30 s "prefer the loophole" nudge spent.
        /// </summary>
        public static bool ShouldClearLoopholePreference(bool completionPending, DemonBanishView view)
        {
            if (!completionPending || view == null || !view.IsDemon) return false;
            DemonHoldState h = view.activeHold;
            return h == null || string.IsNullOrEmpty(h.id) || !string.Equals(h.kind, HoldKindLoophole, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// PRIVACY: the snapshot's private <c>you.bargain</c> may only be shown or answered by the seat that owns it. Drops the offer
        /// and the signed flag unless <c>you.id</c> equals the client's own player id (a stale snapshot from a previous seat, or an
        /// unknown id, fails closed).
        /// </summary>
        public static void ScrubForeignPrivateState(DemonBanishView view, string clientPlayerId)
        {
            ScrubForeignPrivateState(view, clientPlayerId, true);
        }

        /// <summary>
        /// The offer id to put on a signBargain / refuseBargain: ALWAYS the id of the offer in the snapshot being answered. Returns false
        /// (nothing is sent) when there is no answerable offer, or the offer on screen (<paramref name="shownOfferId"/>) was superseded
        /// by a newer snapshot, or the server already rejected this id (<paramref name="rejectedOfferId"/>, OFFER_STALE).
        /// </summary>
        public static bool TryGetBargainAnswerId(DemonBanishView view, string shownOfferId, string rejectedOfferId, bool actionsGated, out string offerId)
        {
            offerId = null;
            if (!CanAnswerBargain(view, actionsGated)) return false;
            string current = view.bargainOffer.offerId;
            if (string.IsNullOrEmpty(current)) return false;
            if (!string.IsNullOrEmpty(shownOfferId) && !string.Equals(shownOfferId, current, StringComparison.Ordinal)) return false;
            if (!string.IsNullOrEmpty(rejectedOfferId) && string.Equals(rejectedOfferId, current, StringComparison.Ordinal)) return false;
            offerId = current;
            return true;
        }

        /// <summary>OFFER_STALE means "that offer is gone": the strip must clear and the answer is never retried.</summary>
        public static bool IsOfferStaleCode(string code)
        {
            return string.Equals(code, "OFFER_STALE", StringComparison.Ordinal);
        }

        /// <summary>
        /// A late / uncorrelated OFFER_STALE must never clear or blacklist the CURRENT offer. It acts only when the error echoes the
        /// commandId of my OUTSTANDING bargain answer, and then blacklists exactly the offerId that answer carried.
        /// </summary>
        public static bool TryMatchOfferStale(string code, string errorCommandId, string pendingCommandId, string pendingOfferId, out string rejectedOfferId)
        {
            rejectedOfferId = null;
            if (!IsOfferStaleCode(code)) return false;
            if (string.IsNullOrEmpty(errorCommandId) || string.IsNullOrEmpty(pendingCommandId) || string.IsNullOrEmpty(pendingOfferId)) return false;
            if (!string.Equals(errorCommandId, pendingCommandId, StringComparison.Ordinal)) return false;
            rejectedOfferId = pendingOfferId;
            return true;
        }

        /// <summary>The outstanding answer is spent once the answered offer disappears or a different offer is showing.</summary>
        public static bool ShouldClearPendingAnswer(string pendingOfferId, DemonBanishView view)
        {
            if (string.IsNullOrEmpty(pendingOfferId)) return false;
            return view == null || view.bargainOffer == null || !string.Equals(view.bargainOffer.offerId, pendingOfferId, StringComparison.Ordinal);
        }

        /// <summary>A matched OFFER_STALE invalidates a press only when that press is for the rejected offerId (a press on a newer offer survives).</summary>
        public static BargainPress InvalidatePressForRejected(BargainPress press, string rejectedOfferId)
        {
            if (press.valid && string.Equals(press.offerId, rejectedOfferId, StringComparison.Ordinal)) return default(BargainPress);
            return press;
        }

        /// <summary>A SIGN / REFUSE press, captured on pointer-down: the offer it was aimed at and the join generation it happened in.</summary>
        public struct BargainPress
        {
            public bool valid;
            public bool sign;
            public string offerId;
            public string phase;
            public int joinGeneration;
            public int pointerId;
        }

        public struct BargainChoicePress
        {
            private BargainPress _press;
            private bool _released;
            public bool IsHeld => _press.valid && !_released;

            public void Begin(BargainPress candidate)
            {
                if (IsHeld || !candidate.valid) return;
                _press = candidate;
                _released = false;
            }

            // B4HoldButton raises Released before PointerClicked. Keep the capture for
            // that click, while allowing the next genuine down after a release or exit.
            public void Release(bool sign)
            {
                if (_press.valid && _press.sign == sign) _released = true;
            }

            public void Invalidate(string rejectedOfferId)
            {
                _press = InvalidatePressForRejected(_press, rejectedOfferId);
            }

            public void Revalidate(DemonBanishView view, int joinGeneration)
            {
                _press = RevalidateBargainPress(_press, view, joinGeneration);
            }

            public bool TryClick(DemonBanishView view, int joinGeneration, bool sign,
                string rejectedOfferId, bool actionsGated, int pointerId, out string offerId)
            {
                offerId = null;
                if (!_released || !_press.valid || _press.sign != sign) return false;
                return TryConsumeBargainClick(ref _press, view, joinGeneration, sign,
                    rejectedOfferId, actionsGated, pointerId, out offerId);
            }
        }

        /// <summary>Pointer-down: bind the press to the offer on screen. Returns an invalid press when there is nothing answerable.</summary>
        public static BargainPress BeginBargainPress(DemonBanishView view, string shownOfferId, string rejectedOfferId, bool actionsGated, bool sign, int joinGeneration, int pointerId = 0)
        {
            if (!TryGetBargainAnswerId(view, shownOfferId, rejectedOfferId, actionsGated, out string id)) return default(BargainPress);
            return new BargainPress { valid = true, sign = sign, offerId = id, phase = view.phase, joinGeneration = joinGeneration, pointerId = pointerId };
        }

        /// <summary>Bargain pointer callbacks are primary-button only: left mouse and touch (touch reports Left); right / middle never answer.</summary>
        public static bool IsPrimaryPointerButton(UnityEngine.EventSystems.PointerEventData.InputButton button)
        {
            return button == UnityEngine.EventSystems.PointerEventData.InputButton.Left;
        }

        /// <summary>
        /// A click first checks ownership: a click from a FOREIGN pointer leaves the live press untouched and sends nothing. Only the
        /// owning pointer (or a click with no press at all) consumes the press and goes through the normal release validation.
        /// </summary>
        public static bool TryConsumeBargainClick(ref BargainPress press, DemonBanishView view, int joinGeneration, bool sign, string rejectedOfferId, bool actionsGated, int pointerId, out string offerId)
        {
            offerId = null;
            if (press.valid && press.pointerId != pointerId) return false; // not mine: do not clear the owner's press
            BargainPress mine = press;
            press = default(BargainPress);
            return TryResolveBargainRelease(mine, view, joinGeneration, sign, rejectedOfferId, actionsGated, out offerId, pointerId);
        }

        /// <summary>Keyboard / controller Submit: answers only the offer currently DISPLAYED on the strip, in the live snapshot, via the same validation.</summary>
        public static bool TryGetSubmitAnswerId(DemonBanishView view, string shownOfferId, string rejectedOfferId, bool actionsGated, out string offerId)
        {
            offerId = null;
            if (string.IsNullOrEmpty(shownOfferId)) return false; // strip not showing an offer
            return TryGetBargainAnswerId(view, shownOfferId, rejectedOfferId, actionsGated, out offerId);
        }

        /// <summary>The press dies as soon as the offer changes or disappears, or the session changes.</summary>
        public static BargainPress RevalidateBargainPress(BargainPress press, DemonBanishView view, int joinGeneration)
        {
            if (!press.valid) return press;
            if (press.joinGeneration != joinGeneration || !CanAnswerBargain(view, actionsGated: false) ||
                !string.Equals(view.phase, press.phase, StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(view.bargainOffer.offerId, press.offerId, StringComparison.Ordinal)) return default(BargainPress);
            return press;
        }

        /// <summary>Release: send ONLY when the press is still valid and its offerId exactly matches the live offer; otherwise nothing is sent.</summary>
        public static bool TryResolveBargainRelease(BargainPress press, DemonBanishView view, int joinGeneration, bool sign, string rejectedOfferId, bool actionsGated, out string offerId, int pointerId = 0)
        {
            offerId = null;
            if (!RevalidateBargainPress(press, view, joinGeneration).valid || press.sign != sign) return false;
            if (press.pointerId != pointerId) return false; // another finger released on the (re-used) button
            return TryGetBargainAnswerId(view, press.offerId, rejectedOfferId, actionsGated, out offerId) &&
                   string.Equals(offerId, press.offerId, StringComparison.Ordinal);
        }

        /// <summary>
        /// PRIVACY (session): a restarted host reuses seat ids such as <c>p1</c>, so id equality is not proof. A snapshot may only show or
        /// answer the bargain when it was received in the CURRENT joined session (<paramref name="isCurrentSession"/>, see
        /// <see cref="IsCurrentSession"/>) AND names my seat.
        /// </summary>
        public static void ScrubForeignPrivateState(DemonBanishView view, string clientPlayerId, bool isCurrentSession)
        {
            if (view == null) return;
            if (isCurrentSession && IsOwnSeatView(view, clientPlayerId)) return;
            view.bargainOffer = null;
            view.bargainSigned = false;
        }

        /// <summary>True when a snapshot stamped with <paramref name="viewJoinGeneration"/> belongs to the client's current joined session.</summary>
        public static bool IsCurrentSession(int viewJoinGeneration, int clientJoinGeneration, bool linkJoined)
        {
            return linkJoined && viewJoinGeneration == clientJoinGeneration;
        }

        public static bool IsOwnSeatView(DemonBanishView view, string clientPlayerId)
        {
            return view != null && !string.IsNullOrEmpty(clientPlayerId) && string.Equals(view.myId, clientPlayerId, StringComparison.Ordinal);
        }

        /// <summary>The Caller may yield to the loophole (honours the mirror waiver: no mirror needed when <c>loopholeMirrorRequired</c> is false).</summary>
        public static bool CanYieldToLoophole(DemonBanishView view)
        {
            return CanAutoLoopholeAtSpine(view, false, out _);
        }

        public static bool IsDemonHoldKind(string holdKind)
        {
            return string.Equals(holdKind, HoldKindLoophole, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindCircle, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(holdKind, HoldKindBanish, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// True when the server hold being re-adopted (ALREADY_CHANNELLING / snapshot) is the very channel I already track (same id, or
        /// a locally begun hold with no id yet and the same kind): the ritual timers (elapsed, 10 s loophole, circle/banish progress)
        /// must then be KEPT, never restarted.
        /// </summary>
        public static bool KeepsTrackedHoldTimers(bool holding, string trackedChannelId, string trackedKind, DemonHoldState adopted)
        {
            if (!holding || adopted == null || string.IsNullOrEmpty(adopted.id)) return false;
            if (!string.IsNullOrEmpty(trackedChannelId)) return string.Equals(trackedChannelId, adopted.id, StringComparison.Ordinal);
            return !string.IsNullOrEmpty(trackedKind) && string.Equals(trackedKind, adopted.kind, StringComparison.OrdinalIgnoreCase);
        }

        public static bool CanAdoptServerHold(DemonBanishView view, bool currentlyHolding, string lastCancelledChannelId, out DemonHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsDemon || view.downed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!IsDemonHoldKind(view.activeHold.kind)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>
        /// Server rejection codes for begin/finish hold commands. <c>RITUAL_BLOCKED</c> is the single NEUTRAL code for every
        /// banish-finish failure (paused circle, contract, ...): the client never learns, or shows, which reason applied.
        /// </summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            switch (code)
            {
                case "WRONG_PHASE":
                case "ALREADY_COMPLETED":
                case "ALREADY_CHANNELLING":
                case "WRONG_NODE":
                case "LOOPHOLE_IN_PROGRESS":
                case "BANISH_IN_PROGRESS":
                case "MIRROR_REQUIRED":
                case "TRUE_NAME_REQUIRED":
                case "PLAYER_DOWNED":
                case "STALE_GENERATION":
                case "TRACKING_LOST":
                case "HOST_PAUSED":
                case "STOPPED":
                case "NOT_CONNECTED":
                case "UNKNOWN_PLAYER":
                case "INVALID_COMMAND":
                    return true;
                default:
                    return false;
            }
        }

        public static bool IsRitualBlockedCode(string code)
        {
            return string.Equals(code, "RITUAL_BLOCKED", StringComparison.Ordinal);
        }

        // =================================================================== combat

        /// <summary>
        /// Hands-free IMU Slash targeting strictly from authoritative <c>view.strikeTargets</c>: imps / hellhounds first
        /// (same node first), then <c>"demon"</c> in R2/R3 when listed and not suppressed.
        /// </summary>
        public static bool ResolveHandsFreeCombatAction(DemonBanishView view, bool actionsGated, out DemonCombatCommand command)
        {
            command = default(DemonCombatCommand);
            if (view == null || !view.IsDemon || view.downed || actionsGated) return false;
            if (!IsPlayPhase(view.phase) || IsCompleted(view) || IsFailed(view)) return false;

            string enemyTargetId = SelectNearestStrikeTarget(view, includeDemon: false);
            if (!string.IsNullOrEmpty(enemyTargetId))
            {
                command = new DemonCombatCommand { kind = DemonCombatKind.StrikeEnemy, targetId = enemyTargetId };
                return true;
            }

            if ((string.Equals(view.phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase)) &&
                (view.demon == null || !view.demon.suppressed) &&
                HasStrikeTarget(view, DemonTargetId))
            {
                command = new DemonCombatCommand { kind = DemonCombatKind.StrikeEnemy, targetId = DemonTargetId };
                return true;
            }

            return false;
        }

        // =================================================================== auto-ritual step machine

        /// <summary>
        /// Deterministic step evaluation for proximity + gaze auto-dwell rituals: loophole 10 s (spine, mirror), circle at
        /// hall and banish Caller at spine (R3, after True Name). Emits <c>HoldAck</c> every 0.4 s; a continuing hold cancels
        /// on node exit / gating / downed / invalid window, or after <see cref="GazeLossGraceSeconds"/> of lost gaze.
        /// The circle hold has no finish command: it is held (acked) until the server completes or cancels it.
        /// </summary>
        public static DemonAutoRitualDecision EvaluateAutoRitualStep(
            DemonBanishView view,
            bool actionsGated,
            bool isStopped,
            GazeLockState gaze,
            float gazeLostSeconds,
            bool currentlyHolding,
            string activeHoldKind,
            string activeChannelId,
            float holdElapsedSec,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            float finishRetryAfter = 0f,
            float beginRetryAfter = 0f,
            bool preferLoophole = false,
            bool reformRequestAllowed = true)
        {
            var decision = new DemonAutoRitualDecision
            {
                action = DemonAutoRitualAction.None,
                holdKind = activeHoldKind,
                channelId = activeChannelId
            };

            if (view == null || !view.IsDemon) return decision;

            if (!currentlyHolding)
            {
                if (nowSec < beginRetryAfter) return decision;
                // One channel per player (ALREADY_CHANNELLING): never auto-begin while ANY hold OR a revive (haunt.revives) is active.
                if (HasActiveChannel(view)) return decision;
                if (!gaze.locked) return decision;

                DemonRitualTargetKind target = ResolveEligibleRitualTarget(view, actionsGated, preferLoophole, out _, out string itemId);
                switch (target)
                {
                    case DemonRitualTargetKind.Loophole:
                        decision.action = DemonAutoRitualAction.BeginLoophole;
                        decision.holdKind = HoldKindLoophole;
                        decision.itemId = itemId;
                        break;
                    case DemonRitualTargetKind.Circle:
                        decision.action = DemonAutoRitualAction.BeginCircle;
                        decision.holdKind = HoldKindCircle;
                        break;
                    case DemonRitualTargetKind.Banish:
                        decision.action = DemonAutoRitualAction.BeginBanish;
                        decision.holdKind = HoldKindBanish;
                        break;
                }
                return decision;
            }

            string resolvedKind = !string.IsNullOrEmpty(activeHoldKind)
                ? activeHoldKind
                : (view.activeHold != null ? view.activeHold.kind : "");
            string expectedNode = GetNodeForHoldKind(view, resolvedKind);
            bool atNode = !string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, expectedNode, StringComparison.Ordinal);
            bool windowValid = IsActiveHoldWindowValid(view, resolvedKind);
            bool done = IsCompleted(view);
            bool gazeGone = gazeLostSeconds >= GazeLossGraceSeconds;

            if (actionsGated || view.downed || gazeGone || !atNode || (!windowValid && !done))
            {
                string chan = !string.IsNullOrEmpty(activeChannelId) ? activeChannelId : (view.activeHold != null ? view.activeHold.id : null);
                decision.action = DemonAutoRitualAction.CancelHold;
                decision.holdKind = resolvedKind;
                decision.channelId = chan;
                decision.sendServerCancel = !isStopped && !view.downed && !string.IsNullOrEmpty(chan);
                decision.progress01 = 0f;
                return decision;
            }

            decision.holdKind = resolvedKind;
            decision.progress01 = ComputeHoldProgress01(view, resolvedKind, holdElapsedSec);

            if (!finishSent && nowSec >= finishRetryAfter)
            {
                if (string.Equals(resolvedKind, HoldKindLoophole, StringComparison.OrdinalIgnoreCase))
                {
                    bool ready = holdElapsedSec >= LoopholeHoldDurationSeconds ||
                                 (view.activeHold != null && view.activeHold.completeAt > 0L && view.activeHold.remainingMs <= 0 &&
                                  holdElapsedSec >= LoopholeHoldDurationSeconds * 0.85f);
                    if (ready)
                    {
                        decision.action = DemonAutoRitualAction.FinishLoophole;
                        decision.channelId = activeChannelId;
                        return decision;
                    }
                }
                else if (CanFinishBanish(view, resolvedKind))
                {
                    decision.action = DemonAutoRitualAction.FinishBanish;
                    decision.channelId = activeChannelId;
                    return decision;
                }
            }

            if (string.IsNullOrEmpty(activeChannelId)) return decision;

            // The scheduled holdAck ALWAYS goes first and never depends on a reform: only holdAck extends the lease.
            if (nowSec >= nextAckAt)
            {
                decision.action = DemonAutoRitualAction.SendHoldAck;
                decision.channelId = activeChannelId;
                return decision;
            }

            // A broken circle stays paused until a CURRENT holder re-affirms (repeat beginCircle/beginBanish); sent as a separate one-shot.
            if (reformRequestAllowed)
            {
                DemonAutoRitualAction reform = ResolveReformAction(view, resolvedKind);
                if (reform != DemonAutoRitualAction.None)
                {
                    decision.action = reform;
                    decision.channelId = activeChannelId;
                    return decision;
                }
            }

            return decision;
        }

        public static bool RitualProgressFull(DemonBanishView view)
        {
            if (view == null || view.demon == null || view.demon.ritual == null) return false;
            DemonRitualState r = view.demon.ritual;
            int need = r.durationMs > 0 ? r.durationMs : RitualDurationMs;
            return r.progressMs >= need;
        }

        public static float ComputeRitualProgress01(DemonBanishView view)
        {
            if (view == null || view.demon == null || view.demon.ritual == null) return 0f;
            DemonRitualState r = view.demon.ritual;
            int need = r.durationMs > 0 ? r.durationMs : RitualDurationMs;
            return Mathf.Clamp01(r.progressMs / (float)need);
        }

        public static float ComputeHoldProgress01(DemonBanishView view, string holdKind, float localElapsedSec)
        {
            if (string.Equals(holdKind, HoldKindLoophole, StringComparison.OrdinalIgnoreCase))
            {
                float elapsed = Mathf.Clamp01(Mathf.Max(0f, localElapsedSec) / LoopholeHoldDurationSeconds);
                DemonHoldState h = view != null ? view.activeHold : null;
                if (h != null && h.completeAt > h.startedAt && h.remainingMs >= 0)
                {
                    float totalMs = Mathf.Max(1f, h.completeAt - h.startedAt);
                    return Mathf.Max(elapsed, Mathf.Clamp01(1f - (h.remainingMs / totalMs)));
                }
                return elapsed;
            }
            return ComputeRitualProgress01(view);
        }

        // =================================================================== touch-mode primary action & banner

        public static DemonActionRecommendation ResolvePrimaryAction(DemonBanishView view, bool actionsGated, bool preferLoophole = false)
        {
            if (view == null || !view.IsDemon || view.downed || actionsGated) return DemonActionRecommendation.None();

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return DemonActionRecommendation.None();
            }

            if (IsBusyWithForeignChannel(view)) return DemonActionRecommendation.None();

            if (view.activeHold != null && IsDemonHoldKind(view.activeHold.kind))
            {
                return new DemonActionRecommendation
                {
                    kind = DemonActionKind.ContinueHold,
                    label = GetActiveHoldTouchLabel(view.activeHold.kind),
                    nodeId = string.IsNullOrEmpty(view.activeHold.nodeId) ? GetNodeForHoldKind(view, view.activeHold.kind) : view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = view.activeHold.kind,
                    itemId = view.activeHold.itemId,
                    requiresHold = true
                };
            }

            DemonItemState staged = FindAutoPickupItem(view, actionsGated: false);
            if (staged != null)
            {
                string itemName = !string.IsNullOrEmpty(staged.label) ? staged.label.ToUpperInvariant() : staged.id.ToUpperInvariant();
                return new DemonActionRecommendation
                {
                    kind = DemonActionKind.PickupItem,
                    label = "PICK UP: " + itemName,
                    itemId = staged.id,
                    nodeId = view.myNodeId,
                    requiresHold = false
                };
            }

            DemonRitualTargetKind target = ResolveEligibleRitualTarget(view, false, preferLoophole, out string targetNode, out string itemId);
            if (target == DemonRitualTargetKind.Banish)
            {
                return new DemonActionRecommendation
                {
                    kind = DemonActionKind.BeginBanish,
                    label = "HOLD: BANISH THE DEMON",
                    nodeId = targetNode,
                    holdKind = HoldKindBanish,
                    requiresHold = true
                };
            }
            if (target == DemonRitualTargetKind.Loophole)
            {
                return new DemonActionRecommendation
                {
                    kind = DemonActionKind.BeginLoophole,
                    label = "HOLD 10s: FIND THE LOOPHOLE",
                    itemId = itemId,
                    nodeId = targetNode,
                    holdKind = HoldKindLoophole,
                    requiresHold = true
                };
            }
            if (target == DemonRitualTargetKind.Circle)
            {
                return new DemonActionRecommendation
                {
                    kind = DemonActionKind.BeginCircle,
                    label = "HOLD: KEEP THE CIRCLE",
                    nodeId = targetNode,
                    holdKind = HoldKindCircle,
                    requiresHold = true
                };
            }

            if (CanSpeakTrueName(view, actionsGated: false))
            {
                return new DemonActionRecommendation
                {
                    kind = DemonActionKind.SpeakTrueName,
                    label = SpeakTrueNameFallbackLabel,
                    nodeId = GetBanishNodeId(view),
                    requiresHold = false
                };
            }

            if (HasIncomingAttack(view, out _))
            {
                return new DemonActionRecommendation { kind = DemonActionKind.Sidestep, label = "SIDESTEP", requiresHold = false };
            }

            if (ResolveHandsFreeCombatAction(view, actionsGated: false, out DemonCombatCommand cmd))
            {
                bool isBoss = string.Equals(cmd.targetId, DemonTargetId, StringComparison.OrdinalIgnoreCase);
                return new DemonActionRecommendation
                {
                    kind = DemonActionKind.StrikeEnemy,
                    label = isBoss ? "STRIKE DEMON" : "STRIKE MINION",
                    targetId = cmd.targetId,
                    requiresHold = false
                };
            }

            return DemonActionRecommendation.None();
        }

        /// <summary>Concise HUD banner. Deliberately says NOTHING about bargains or contracts (those live only on the recipient's private strip).</summary>
        public static string FormatStatusBanner(DemonBanishView view)
        {
            if (view == null || !view.IsDemon) return "";

            string phase = view.phase ?? "";
            if (IsCompleted(view)) return "DEMON BANISHED!";
            if (IsFailed(view))
            {
                string outcome = view.demon != null ? (view.demon.outcome ?? "") : "";
                if (string.Equals(outcome, ReaperTakenOutcomeFailed, StringComparison.OrdinalIgnoreCase)) return "HAUNT FAILED \u2014 THE REAPER TOOK ITS MARK";
                if (string.Equals(outcome, BargainMajorityOutcomeFailed, StringComparison.OrdinalIgnoreCase)) return "HAUNT FAILED \u2014 THE HOUSE IS CLAIMED";
                return "HAUNT FAILED \u2014 PARTY WIPED";
            }
            if (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase)) return "ALL-STOP \u2014 PAUSED";
            if (view.downed) return "YOU ARE DOWN \u2014 WAIT FOR REVIVE";
            if (IsBusyWithForeignChannel(view)) return "BUSY \u2014 FINISH YOUR CURRENT HOLD";
            if (string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase)) return "DEMON \u2014 WAITING IN LOBBY";

            bool solo = view.demon != null && view.demon.soloHard;
            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return solo ? "PREP: COLLECT MIRROR, SIGIL & CHALK \u00B7 SOLO: HARD" : "PREP: COLLECT MIRROR, SIGIL & CHALK";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0 ? "R1: BANISH THE IMPS (" + alive + " LEFT)" : "R1: BANISH THE IMPS";
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase)) return "BREATHER 1: REGROUP";
            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase)) return "BREATHER 2: PREPARE THE RITUAL";

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                string noise = view.demon != null ? " | NOISE " + view.demon.noisePings + "/" + view.demon.noisePingsToDash : "";
                return (alive > 0 ? "R2: HELLHOUNDS (" + alive + " LEFT)" : "R2: DODGE THE NOISE DASH") + noise;
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                DemonBossState d = view.demon ?? new DemonBossState();
                string reaper = (d.reaperTags > 0 || !string.IsNullOrEmpty(d.reaperMarkedId))
                    ? " | REAPER " + d.reaperTags + "/" + d.reaperMaxTags
                    : "";
                string noise = " | NOISE " + d.noisePings + "/" + d.noisePingsToDash;
                if (d.suppressed)
                {
                    int sec = Mathf.CeilToInt(Mathf.Max(0, d.suppressedRemainingMs) * 0.001f);
                    return "R3: DEMON STUNNED (" + sec + "s)" + reaper;
                }
                if (!d.trueNameSpoken) return "R3: SPEAK THE TRUE NAME AT THE SPINE" + noise + reaper;
                if (d.ritual != null)
                {
                    float sec = d.ritual.progressMs * 0.001f;
                    string prog = string.Format("RITUAL {0:0.0}/{1:0.0}s", sec, d.ritual.durationMs * 0.001f);
                    if (d.ritual.paused || d.ritual.needsReform) return "R3: " + prog + " PAUSED \u2014 RE-FORM THE CIRCLE" + reaper;
                    return "R3: " + prog + " \u2014 HOLD STEADY" + reaper;
                }
                return (solo ? "R3: CALLER HOLD THE SPINE 2s" : "R3: CALLER AT SPINE \u00B7 OTHERS HOLD THE HALL CIRCLE") + noise + reaper;
            }

            return string.IsNullOrEmpty(phase) ? "" : "DEMON: " + phase.ToUpperInvariant();
        }

        // =================================================================== node / phase helpers

        public static bool IsMovingPhase(string phase)
        {
            return string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsPlayPhase(string phase)
        {
            return string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase);
        }

        public static string GetLoopholeNodeId(DemonBanishView view)
        {
            return (view != null && view.demon != null && !string.IsNullOrEmpty(view.demon.loopholeNodeId)) ? view.demon.loopholeNodeId : DefaultLoopholeNodeId;
        }

        public static string GetCircleNodeId(DemonBanishView view)
        {
            return (view != null && view.demon != null && !string.IsNullOrEmpty(view.demon.circleNodeId)) ? view.demon.circleNodeId : DefaultCircleNodeId;
        }

        public static string GetBanishNodeId(DemonBanishView view)
        {
            return (view != null && view.demon != null && !string.IsNullOrEmpty(view.demon.banishNodeId)) ? view.demon.banishNodeId : DefaultBanishNodeId;
        }

        public static string GetNodeForHoldKind(DemonBanishView view, string holdKind)
        {
            if (string.Equals(holdKind, HoldKindLoophole, StringComparison.OrdinalIgnoreCase)) return GetLoopholeNodeId(view);
            if (string.Equals(holdKind, HoldKindCircle, StringComparison.OrdinalIgnoreCase)) return GetCircleNodeId(view);
            return GetBanishNodeId(view);
        }

        public static DemonItemState FindAutoPickupItem(DemonBanishView view, bool actionsGated)
        {
            if (view == null || !view.IsDemon || view.downed || actionsGated) return null;
            if (!IsMovingPhase(view.phase) || string.IsNullOrEmpty(view.myNodeId)) return null;
            return FindBestStagedItemAtNode(view.items, view.myNodeId);
        }

        private static bool IsActiveHoldWindowValid(DemonBanishView view, string holdKind)
        {
            if (view == null || view.demon == null || IsFailed(view) || IsCompleted(view)) return false;
            if (string.Equals(holdKind, HoldKindLoophole, StringComparison.OrdinalIgnoreCase))
            {
                if (!IsPlayPhase(view.phase)) return false;
                return !view.demon.loopholeMirrorRequired || FindCarriedUsableMirror(view) != null;
            }
            if (string.Equals(holdKind, HoldKindCircle, StringComparison.OrdinalIgnoreCase))
            {
                return string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);
            }
            if (string.Equals(holdKind, HoldKindBanish, StringComparison.OrdinalIgnoreCase))
            {
                return string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase) && view.demon.trueNameSpoken;
            }
            return false;
        }

        private static string GetActiveHoldTouchLabel(string holdKind)
        {
            if (string.Equals(holdKind, HoldKindLoophole, StringComparison.OrdinalIgnoreCase)) return "HOLDING LOOPHOLE...";
            if (string.Equals(holdKind, HoldKindCircle, StringComparison.OrdinalIgnoreCase)) return "HOLDING CIRCLE...";
            return "HOLDING BANISH...";
        }

        private static string SelectNearestStrikeTarget(DemonBanishView view, bool includeDemon)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    if (!includeDemon && string.Equals(id, DemonTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        DemonEnemyState enemy = view.enemies[e];
                        if (enemy != null && enemy.alive &&
                            string.Equals(enemy.id, id, StringComparison.Ordinal) &&
                            string.Equals(enemy.nodeId, view.myNodeId, StringComparison.Ordinal))
                        {
                            return id;
                        }
                    }
                }
            }

            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                string id = view.strikeTargets[i];
                if (string.IsNullOrEmpty(id)) continue;
                if (!includeDemon && string.Equals(id, DemonTargetId, StringComparison.OrdinalIgnoreCase)) continue;
                return id;
            }
            return null;
        }

        private static bool HasStrikeTarget(DemonBanishView view, string targetId)
        {
            if (view == null || view.strikeTargets == null || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < view.strikeTargets.Count; i++)
            {
                if (string.Equals(view.strikeTargets[i], targetId, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static DemonItemState FindBestStagedItemAtNode(List<DemonItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;
            DemonItemState best = null;
            int bestPriority = int.MaxValue;
            for (int i = 0; i < items.Count; i++)
            {
                DemonItemState item = items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.state, "STAGED", StringComparison.OrdinalIgnoreCase)) continue;
                if (!string.Equals(item.nodeId, nodeId, StringComparison.Ordinal)) continue;

                int prio = IsMirrorTypeId(item.typeId) ? 0 : 1;
                if (best == null || prio < bestPriority || (prio == bestPriority && string.CompareOrdinal(item.id, best.id) < 0))
                {
                    best = item;
                    bestPriority = prio;
                }
            }
            return best;
        }

        private static bool IsCarriedByMe(DemonBanishView view, DemonItemState item)
        {
            if (view == null || item == null || string.IsNullOrEmpty(item.id)) return false;
            bool carriedByMe = string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase) &&
                               !string.IsNullOrEmpty(view.myId) && string.Equals(item.carriedBy, view.myId, StringComparison.Ordinal);
            bool inMyInventory = view.inventory != null && ContainsOrdinal(view.inventory, item.id) &&
                                 (string.IsNullOrEmpty(item.state) || string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase));
            return carriedByMe || inMyInventory;
        }

        private static DemonItemState FindCarriedUsableMirror(DemonBanishView view)
        {
            if (view == null || view.items == null) return null;
            for (int i = 0; i < view.items.Count; i++)
            {
                DemonItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id) || !IsMirrorTypeId(item.typeId)) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || (item.uses <= 0 && !item.reusable)) continue;
                return item;
            }
            return null;
        }

        private static int CountAliveEnemies(List<DemonEnemyState> enemies)
        {
            if (enemies == null || enemies.Count == 0) return 0;
            int count = 0;
            for (int i = 0; i < enemies.Count; i++)
            {
                if (enemies[i] != null && enemies[i].alive) count++;
            }
            return count;
        }

        private static bool ContainsOrdinal(List<string> list, string value)
        {
            if (list == null || string.IsNullOrEmpty(value)) return false;
            for (int i = 0; i < list.Count; i++)
            {
                if (string.Equals(list[i], value, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        // =================================================================== tolerant JSON parsing

        private static void ParseStringList(JArray arr, List<string> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                string val = SafeString(arr[i]);
                if (!string.IsNullOrEmpty(val) && seen.Add(val)) dest.Add(val);
            }
        }

        private static DemonHoldState ParseHold(JObject holdObj, string fallbackPlayerId)
        {
            if (holdObj == null) return null;
            string holdId = SafeString(holdObj["id"]);
            string holdKind = SafeString(holdObj["kind"]);
            if (string.IsNullOrEmpty(holdId) && string.IsNullOrEmpty(holdKind)) return null;

            string pid = SafeString(holdObj["playerId"]);
            if (string.IsNullOrEmpty(pid)) pid = fallbackPlayerId ?? "";

            return new DemonHoldState(
                holdId ?? "",
                holdKind ?? "",
                pid,
                SafeString(holdObj["itemId"]) ?? "",
                SafeString(holdObj["nodeId"]) ?? "",
                SafeLong(holdObj["startedAt"], 0L),
                SafeLong(holdObj["completeAt"], 0L),
                SafeLong(holdObj["leaseExpiresAt"], 0L),
                Math.Max(0, SafeInt(holdObj["remainingMs"], 0)));
        }

        private static void ParseHolds(JArray arr, List<DemonHoldState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                DemonHoldState hold = ParseHold(obj, "");
                if (hold != null) dest.Add(hold);
            }
        }

        private static void ParsePlayers(JArray arr, List<DemonPlayerSummary> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;
                string name = SafeString(obj["name"]);
                if (string.IsNullOrWhiteSpace(name)) name = id;
                dest.Add(new DemonPlayerSummary(id, name, SafeString(obj["nodeId"]) ?? "", SafeBool(obj["downed"], false), SafeBool(obj["connected"], true)));
            }
        }

        private static void ParseItems(JArray arr, List<DemonItemState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;
                string label = SafeString(obj["label"]);
                if (string.IsNullOrWhiteSpace(label)) label = id;
                dest.Add(new DemonItemState(
                    id,
                    SafeString(obj["typeId"]) ?? "",
                    label,
                    SafeString(obj["state"]) ?? "",
                    SafeString(obj["nodeId"]) ?? "",
                    SafeString(obj["carriedBy"]) ?? "",
                    Math.Max(0, SafeInt(obj["uses"], 1)),
                    SafeBool(obj["spent"], false),
                    SafeBool(obj["reusable"], false)));
            }
        }

        private static void ParseEnemies(JArray arr, List<DemonEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                dest.Add(new DemonEnemyState(
                    id,
                    SafeString(obj["kind"]) ?? "demon-imp",
                    SafeString(obj["nodeId"]) ?? "",
                    health,
                    SafeBool(obj["alive"], health > 0),
                    Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L))));
            }
        }

        private static void ParseRevives(JArray arr, List<DemonReviveState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string reviverId = SafeString(obj["reviverId"]);
                if (string.IsNullOrEmpty(reviverId)) continue;
                dest.Add(new DemonReviveState(reviverId, SafeString(obj["targetId"]) ?? "", Math.Max(0, SafeInt(obj["remainingMs"], 0))));
            }
        }

        private static void ParseAttacks(JArray arr, List<DemonAttackState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id)) continue;
                dest.Add(new DemonAttackState(
                    id,
                    SafeString(obj["kind"]) ?? "",
                    SafeString(obj["creatureId"]) ?? "",
                    SafeString(obj["targetId"]) ?? "",
                    Math.Max(0, SafeInt(obj["hitInMs"], 0))));
            }
        }

        private static string SafeString(JToken token)
        {
            if (!(token is JValue val) || val.Value == null) return null;
            return val.Type == JTokenType.String ? (string)val.Value : null;
        }

        private static int SafeInt(JToken token, int fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            switch (val.Type)
            {
                case JTokenType.Integer:
                    try
                    {
                        long v = Convert.ToInt64(val.Value);
                        if (v < int.MinValue) return int.MinValue;
                        if (v > int.MaxValue) return int.MaxValue;
                        return (int)v;
                    }
                    catch { return fallback; }
                case JTokenType.Float:
                    try
                    {
                        double d = Convert.ToDouble(val.Value);
                        if (double.IsNaN(d) || double.IsInfinity(d)) return fallback;
                        if (d < int.MinValue) return int.MinValue;
                        if (d > int.MaxValue) return int.MaxValue;
                        return (int)Math.Round(d);
                    }
                    catch { return fallback; }
                default:
                    return fallback;
            }
        }

        private static long SafeLong(JToken token, long fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            switch (val.Type)
            {
                case JTokenType.Integer:
                    try { return Convert.ToInt64(val.Value); } catch { return fallback; }
                case JTokenType.Float:
                    try
                    {
                        double d = Convert.ToDouble(val.Value);
                        return double.IsNaN(d) || double.IsInfinity(d) ? fallback : (long)Math.Round(d);
                    }
                    catch { return fallback; }
                default:
                    return fallback;
            }
        }

        private static bool SafeBool(JToken token, bool fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            return val.Type == JTokenType.Boolean ? (bool)val.Value : fallback;
        }
    }

    /// <summary>
    /// Location-first, minimal-touch hands-free AR presenter for Demon Lord H5-01 (<c>H5-01.demon-banish</c>):
    /// - Hands-free by default: IMU slash strikes authoritative <c>strikeTargets</c>; Poke / Volume Up = True Name (R3 at spine) or
    ///   Palm Shield; Volume Up also REFUSES a whispered bargain (never signs); compact fallback pill when there is no native
    ///   volume bridge; the physical sidestep is sent by <see cref="SpatialArHandsFreeController"/> and this presenter draws the cue.
    /// - Steady-gaze proximity auto-dwell: loophole 10 s at spine (mirror), circle at hall and banish Caller at spine (R3, after the name).
    /// - PRIVACY: the whispered bargain is only ever shown on the recipient's own phone as a tiny dim strip with SIGN / REFUSE;
    ///   nothing about it reaches world-space, the banner, other phones, or server-error text.
    /// - World-space URP Unlit rings (hall circle, spine banish + inner loophole), Noise Dash lane, Reaper mark ring,
    ///   16-slot pooled imp / hellhound markers with lunge windup; zero per-frame allocations.
    /// </summary>
    public sealed class DemonBanishArPresenter : MonoBehaviour
    {
        private const int MaxEnemies = 16;
        private const int RingSegments = 8;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int ColorId = Shader.PropertyToID("_Color");

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;

        [Header("Hands-Free & HUD")]
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private int sortingOrder = 461;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Ritual & Auto-Pickup Tuning")]
        [SerializeField] private float holdAckIntervalSeconds = DemonBanishLogic.HoldAckIntervalSeconds;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float gazeLockRequiredSeconds = 0.75f;
        [SerializeField] private float pickupDwellRequiredSeconds = 0.6f;
        [SerializeField] private float pickupCooldownSeconds = 1.0f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;
        [SerializeField] private float shieldCooldownSeconds = 0.6f;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color circleLockedColor = new Color(0.86f, 0.52f, 0.20f, 0.52f);
        [SerializeField] private Color circleReadyColor = new Color(0.30f, 0.90f, 0.62f, 0.80f);
        [SerializeField] private Color banishLockedColor = new Color(0.62f, 0.30f, 0.80f, 0.52f);
        [SerializeField] private Color banishRunningColor = new Color(0.96f, 0.84f, 0.38f, 0.86f);
        [SerializeField] private Color banishPausedColor = new Color(0.94f, 0.50f, 0.18f, 0.80f);
        [SerializeField] private Color loopholeColor = new Color(0.30f, 0.82f, 0.98f, 0.78f);
        [SerializeField] private Color completedGoldColor = new Color(0.98f, 0.88f, 0.42f, 0.84f);
        [SerializeField] private Color dashLaneColor = new Color(1.00f, 0.22f, 0.20f, 0.70f);
        [SerializeField] private Color reaperColor = new Color(0.62f, 0.06f, 0.14f, 0.80f);
        [SerializeField] private Color impColor = new Color(0.86f, 0.32f, 0.20f, 0.78f);
        [SerializeField] private Color hellhoundColor = new Color(0.60f, 0.16f, 0.40f, 0.82f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.24f, 0.28f, 0.88f);
        [SerializeField] private Color windupColor = new Color(1.00f, 0.62f, 0.12f, 0.92f);

        private static readonly Color BannerBgColor = new Color(0.10f, 0.05f, 0.08f, 0.86f);
        private static readonly Color BannerRitualBgColor = new Color(0.20f, 0.12f, 0.36f, 0.92f);
        private static readonly Color BannerDangerBgColor = new Color(0.40f, 0.08f, 0.08f, 0.94f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.06f, 0.10f, 0.82f);
        private static readonly Color ProgressFillColor = new Color(0.92f, 0.62f, 0.18f, 0.94f);
        private static readonly Color PickupBtnColor = new Color(0.20f, 0.48f, 0.76f, 0.94f);
        private static readonly Color BanishBtnColor = new Color(0.62f, 0.30f, 0.84f, 0.96f);
        private static readonly Color LoopholeBtnColor = new Color(0.20f, 0.62f, 0.88f, 0.96f);
        private static readonly Color CircleBtnColor = new Color(0.14f, 0.70f, 0.44f, 0.96f);
        private static readonly Color TrueNameBtnColor = new Color(0.56f, 0.30f, 0.84f, 0.96f);
        private static readonly Color ShieldBtnColor = new Color(0.22f, 0.66f, 0.80f, 0.96f);
        private static readonly Color SidestepBtnColor = new Color(0.90f, 0.46f, 0.14f, 0.96f);
        private static readonly Color StrikeBtnColor = new Color(0.78f, 0.24f, 0.26f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.18f, 0.78f, 0.50f, 0.96f);
        private static readonly Color PrivateStripBgColor = new Color(0.04f, 0.04f, 0.05f, 0.62f);
        private static readonly Color PrivateTextColor = new Color(0.66f, 0.64f, 0.72f, 0.70f);
        private static readonly Color PrivateSignBtnColor = new Color(0.30f, 0.14f, 0.18f, 0.80f);
        private static readonly Color PrivateRefuseBtnColor = new Color(0.14f, 0.24f, 0.20f, 0.80f);

        private sealed class RingVisual
        {
            public Transform root;
            public Material mat;
            public bool shown;
        }

        private sealed class EnemySlot
        {
            public string id;
            public string kind;
            public string nodeId;
            public int slotIndex;
            public bool active;
            public bool strikable;
            public bool windup;
            public bool shown;
            public float phase;
            public Transform root;
            public Material mat;
        }

        // ---- AR world state (pre-allocated / recycled, zero LateUpdate GC) ----
        private Transform _arRoot;
        private RingVisual _circleRing;
        private RingVisual _banishRing;
        private RingVisual _loopholeRing;
        private RingVisual _reaperRing;
        private RingVisual _dashLane;
        private readonly List<EnemySlot> _enemySlots = new List<EnemySlot>(MaxEnemies);
        private readonly Dictionary<string, EnemySlot> _enemySlotById = new Dictionary<string, EnemySlot>(StringComparer.Ordinal);
        private readonly Dictionary<string, int> _nodeSlotCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly HashSet<string> _aliveEnemyIds = new HashSet<string>(StringComparer.Ordinal);
        private readonly HashSet<string> _strikeTargetSet = new HashSet<string>(StringComparer.Ordinal);
        private readonly HashSet<string> _windupEnemyIds = new HashSet<string>(StringComparer.Ordinal);
        private readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>(StringComparer.Ordinal);
        private readonly List<Material> _materials = new List<Material>();

        private RoomPackageV2 _builtFrom;
        private RoomFrameConvention _builtConvention;
        private RoomGameLocation _location;
        private bool _lastActivePlay;
        private bool _shown;
        private float _animT;
        private int _activeEnemyCount;

        // ---- snapshot & recommendation state ----
        private DemonBanishView _demonView = new DemonBanishView();
        private DemonActionRecommendation _currentRec = DemonActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;
        private bool _lastHasNativeVolumeBridge;
        private int _lastAttackBucket = -2;

        // ---- hands-free gaze & hold state ----
        private GazeDwellTracker _ritualGazeTracker;
        private GazeLockState _lastRitualGaze;
        private string _lastGazeTargetNode;
        private float _gazeLostSeconds;
        private float _pickupDwellSeconds;
        private string _pickupCandidateItemId;
        private float _nextPickupAllowedAt;
        private float _preferLoopholeUntil;
        private int _ritualBlockedStreak;

        private bool _holding;
        private bool _holdViaTouch;
        private bool _touchPointerDown;
        private bool _pendingTouchCancel;
        private bool _pointerDownStartedHold;
        private string _holdChannelId;
        private string _holdKind;
        private string _lastCancelledChannelId;
        private bool _holdServerSeen;
        private bool _finishSent;
        private int _holdReleaseFrame = -1;
        private float _holdStartedAt;
        private float _nextAckAt;
        private float _finishRetryAfter;
        private float _nextBeginRetryAt;
        private float _strikeReadyAt;
        private float _shieldReadyAt;
        private int _lastProgressTenths = -1;
        private bool _lastProgressHolding;
        private bool _lastProgressFinishSent;
        private string _lastProgressHoldKind = "";
        private float _lastRitualFill = -1f;
        private string _lastBannerText = "";
        private string _lastPrivateText = "";
        private string _boundPlayerId;
        private int _boundJoinGeneration = -1;
        private bool _loopholeCompletionPending;
        private string _shownOfferId;      // offer id drawn on the whisper strip (answers must still match the live snapshot)
        private string _pendingAnswerCommandId;  // commandId of my OUTSTANDING bargain answer (OFFER_STALE must echo exactly this)
        private string _pendingAnswerOfferId;    // the offerId that answer carried
        private DemonBanishLogic.BargainChoicePress _choicePress;
        private bool _choiceHasFocus = true;
        private bool _choiceAppPaused;
        private string _rejectedOfferId;   // offer the server called stale: treated as gone, never retried
        private int _snapshotSerial;
        private readonly DemonBanishLogic.DemonReformGate _reformGate = new DemonBanishLogic.DemonReformGate();

        // ---- HUD (sortingOrder = 461; final band map in BuildHud + HauntArHudBands) ----
        private Canvas _canvas;
        private Font _font;
        private GameObject _hudRoot;
        private Image _bannerBg;
        private Text _bannerText;
        private GameObject _ritualProgressRoot;
        private RectTransform _ritualProgressFill;
        private Text _ritualProgressText;
        private Button _actionButton;
        private Image _actionButtonBg;
        private Text _actionButtonLabel;
        private RectTransform _holdBar;
        private GameObject _privateStrip;
        private Text _privateText;
        private Button _signButton;
        private Button _refuseButton;
        private bool _uiAllowed = true;

        public bool HandsFreeMode
        {
            get => handsFreeMode;
            set
            {
                if (handsFreeMode != value)
                {
                    handsFreeMode = value;
                    _touchPointerDown = false;
                    _pendingTouchCancel = false;
                    _pointerDownStartedHold = false;
                    if (_holding) CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
                    _uiDirty = true;
                }
            }
        }

        public bool IsShowing => _shown;
        public bool IsHolding => _holding;
        public int ActiveEnemyCount => _activeEnemyCount;
        public DemonBanishView CurrentView => _demonView;
        public DemonActionRecommendation CurrentRecommendation => _currentRec;
        /// <summary>Test/diagnostic hook: true only while the private bargain strip is visible (recipient's phone).</summary>
        public bool IsPrivateStripVisible => _privateStrip != null && _privateStrip.activeSelf;

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null, SpatialArHandsFreeController handsFree = null)
        {
            Unwire();
            ClearPrivateState();
            client = c;
            tracker = t;
            if (p != null) poseSource = p;
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFree != null) handsFreeController = handsFree;
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            ReplayCachedSnapshot();
            _uiDirty = true;
        }

        /// <summary>Re-parse the client's cached snapshot, but only when it belongs to the current joined session (never across a reconnect / host restart).</summary>
        private void ReplayCachedSnapshot()
        {
            if (client != null && client.IsCurrentSession(client.View)) OnSnapshot(client.View);
        }

        public void SetUiVisible(bool visible)
        {
            _uiAllowed = visible;
            if (!visible) _choicePress = default;
            if (_canvas != null) _canvas.enabled = _uiAllowed && IsDemonActive();
        }

        private void Awake()
        {
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            BuildHud();
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            ReplayCachedSnapshot();
            _uiDirty = true;
        }

        private void OnDisable()
        {
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
            Unwire();
            ClearPrivateState();
            HideAllAr();
            HideHud();
        }

        /// <summary>
        /// PRIVACY: forget every per-seat value (the whispered bargain, signed flag, loophole nudge) so a different seat that joins
        /// before its first snapshot can never see the previous viewer's whisper.
        /// </summary>
        private void ClearPrivateState()
        {
            _demonView = new DemonBanishView();
            _boundPlayerId = null;
            _boundJoinGeneration = -1;
            _shownOfferId = null;
            _pendingAnswerCommandId = null;
            _pendingAnswerOfferId = null;
            _choicePress = default;
            _rejectedOfferId = null;
            _loopholeCompletionPending = false;
            _preferLoopholeUntil = 0f;
            _ritualBlockedStreak = 0;
            _lastPrivateText = "";
            if (_privateStrip != null && _privateStrip.activeSelf) _privateStrip.SetActive(false);
            if (_privateText != null) _privateText.text = "";
            _uiDirty = true;
        }

        private bool IsOwnSeatView()
        {
            // Seat id AND session: the bound generation is only ever set from a snapshot of the current joined session.
            return client != null && client.IsJoined && _boundJoinGeneration == client.JoinGeneration &&
                   DemonBanishLogic.IsOwnSeatView(_demonView, client.PlayerId);
        }

        private void OnDestroy()
        {
            Unwire();
            for (int i = 0; i < _materials.Count; i++)
            {
                if (_materials[i] != null) Destroy(_materials[i]);
            }
            _materials.Clear();
            if (_arRoot != null) Destroy(_arRoot.gameObject);
        }

        private void Wire()
        {
            if (!_wired && client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.RoomPackageReady += OnRoomPackageReady;
                client.ActionsPausedChanged += OnPausedChanged;
                client.AllStopped += OnAllStop;
                client.Resumed += OnResumed;
                client.LinkStateChanged += OnLinkChanged;
                client.ServerError += OnServerError;
                client.ServerErrorWithCommand += OnServerErrorWithCommand;
                _wired = true;
            }

            if (!_handsFreeWired && handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash += OnHandsFreeCombatGesture;
                handsFreeController.OnPhonePoke += OnHandsFreePokeGesture;
                handsFreeController.OnVolumeUpBatterySwap += OnHandsFreeVolumeUp;
                handsFreeController.OnPoseMotionTelemetry += OnMotionTelemetry;
                _handsFreeWired = true;
            }
        }

        private void Unwire()
        {
            if (_wired && client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.RoomPackageReady -= OnRoomPackageReady;
                client.ActionsPausedChanged -= OnPausedChanged;
                client.AllStopped -= OnAllStop;
                client.Resumed -= OnResumed;
                client.LinkStateChanged -= OnLinkChanged;
                client.ServerError -= OnServerError;
                client.ServerErrorWithCommand -= OnServerErrorWithCommand;
            }
            _wired = false;

            if (_handsFreeWired && handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash -= OnHandsFreeCombatGesture;
                handsFreeController.OnPhonePoke -= OnHandsFreePokeGesture;
                handsFreeController.OnVolumeUpBatterySwap -= OnHandsFreeVolumeUp;
                handsFreeController.OnPoseMotionTelemetry -= OnMotionTelemetry;
            }
            _handsFreeWired = false;
        }

        // =================================================================== hands-free gesture events

        private void OnHandsFreePokeGesture(float magnitude)
        {
            if (!handsFreeMode || !IsDemonActive() || IsActionsGated()) return;

            DemonQuickActionKind kind = DemonBanishLogic.ResolveQuickAction(_demonView, actionsGated: false, includeBargainRefuse: false);
            if (kind == DemonQuickActionKind.SpeakTrueName || (kind == DemonQuickActionKind.RaiseShield && HasUrgentIncoming()))
            {
                ExecuteQuickAction(kind);
                return;
            }

            OnHandsFreeCombatGesture(magnitude);
        }

        private void OnHandsFreeCombatGesture(float magnitude)
        {
            if (!handsFreeMode || !IsDemonActive() || IsActionsGated()) return;
            float now = Time.realtimeSinceStartup;
            if (now < _strikeReadyAt) return;

            if (!DemonBanishLogic.ResolveHandsFreeCombatAction(_demonView, actionsGated: false, out DemonCombatCommand cmd)) return;
            if (cmd.kind == DemonCombatKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
            {
                if (client != null && client.Strike(cmd.targetId))
                {
                    _strikeReadyAt = now + Mathf.Max(0.2f, strikeCooldownSeconds);
                    _uiDirty = true;
                }
            }
        }

        private void OnHandsFreeVolumeUp()
        {
            if (!handsFreeMode || !IsDemonActive() || IsActionsGated()) return;
            DemonQuickActionKind kind = DemonBanishLogic.ResolveQuickAction(_demonView, actionsGated: false, includeBargainRefuse: IsOwnSeatView());
            if (kind != DemonQuickActionKind.None) ExecuteQuickAction(kind);
        }

        private bool HasUrgentIncoming()
        {
            return DemonBanishLogic.HasIncomingAttack(_demonView, out DemonAttackState a) && a.hitInMs <= 2500;
        }

        private void ExecuteQuickAction(DemonQuickActionKind kind)
        {
            if (client == null) return;
            float now = Time.realtimeSinceStartup;
            switch (kind)
            {
                case DemonQuickActionKind.SpeakTrueName:
                    if (client.SpeakTrueName()) _uiDirty = true;
                    break;
                case DemonQuickActionKind.RefuseBargain:
                    AnswerLiveBargain(sign: false);
                    break;
                case DemonQuickActionKind.RaiseShield:
                    if (now < _shieldReadyAt) return;
                    if (client.RaiseShield())
                    {
                        _shieldReadyAt = now + Mathf.Max(0.2f, shieldCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void OnMotionTelemetry(SpatialMotionSnapshot motion)
        {
            if (!handsFreeMode || !IsDemonActive() || client == null) return;
            if (_demonView == null || _demonView.downed || !DemonBanishLogic.IsMovingPhase(_demonView.phase) || IsActionsGated()) return;

            string gazeNode = (_lastRitualGaze.inRange && _lastRitualGaze.inCone && !string.IsNullOrEmpty(_lastGazeTargetNode))
                ? _lastGazeTargetNode
                : _demonView.myNodeId;
            int steadyMs = Mathf.RoundToInt(Mathf.Max(0f, motion.StillnessSeconds) * 1000f);
            int gazeDwellMs = Mathf.RoundToInt(Mathf.Max(0f, _lastRitualGaze.dwellSeconds) * 1000f);

            client.ReportMotion(
                motion.SpeedMps,
                motion.LateralImpulseMeters,
                motion.VerticalDipMeters,
                motion.IsStill,
                steadyMs,
                gazeNode,
                _lastRitualGaze.locked,
                gazeDwellMs);
        }

        // =================================================================== client events

        private void OnRoomPackageReady(string json, MinotaurPackageHeader header, bool fromCache)
        {
            _builtFrom = null;
        }

        private void OnApplicationFocus(bool focused)
        {
            _choiceHasFocus = focused;
            if (!focused) _choicePress = default;
        }

        private void OnApplicationPause(bool paused)
        {
            _choiceAppPaused = paused;
            if (paused) _choicePress = default;
        }

        private void OnPausedChanged(bool paused, string reason)
        {
            if (paused)
            {
                _choicePress = default;
                _ritualGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                if (_holding) CancelActiveHold(sendServerCancel: client != null && !client.Stopped);
            }
            _uiDirty = true;
        }

        private void OnAllStop(MinotaurAllStopEvent evt)
        {
            _choicePress = default;
            _ritualGazeTracker.Reset();
            _pickupDwellSeconds = 0f;
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            CancelActiveHold(sendServerCancel: false);
            _uiDirty = true;
        }

        private void OnResumed(MinotaurResumedEvent evt)
        {
            _uiDirty = true;
        }

        private void OnLinkChanged(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined)
            {
                _ritualGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _pointerDownStartedHold = false;
                CancelActiveHold(sendServerCancel: false);
                ClearPrivateState();
            }
            _uiDirty = true;
        }

        /// <summary>
        /// OFFER_STALE is acted on ONLY when it echoes the commandId of my outstanding bargain answer; an error without a commandId (or with
        /// another one) can never clear or blacklist the current offer. Only the exact offerId that answer carried is blacklisted.
        /// </summary>
        private void OnServerErrorWithCommand(string code, string message, string commandId)
        {
            if (!DemonBanishLogic.TryMatchOfferStale(code, commandId, _pendingAnswerCommandId, _pendingAnswerOfferId, out string rejected)) return;
            _rejectedOfferId = rejected;
            _pendingAnswerCommandId = null;
            _pendingAnswerOfferId = null;
            _choicePress.Invalidate(rejected);
            if (_demonView != null && _demonView.bargainOffer != null &&
                string.Equals(_demonView.bargainOffer.offerId, rejected, StringComparison.Ordinal))
            {
                _demonView.bargainOffer = null; // the very offer that was answered is gone; a newer offer stays untouched
                _shownOfferId = null;
                _lastPrivateText = "";
            }
            _uiDirty = true;
        }

        private void OnServerError(string code, string message)
        {
            // PRIVACY: server message text is never displayed; only the code drives local state.
            float now = Time.realtimeSinceStartup;

            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextBeginRetryAt = now + DemonBanishLogic.BeginRetryBackoffSeconds;
                if ((handsFreeMode || _touchPointerDown) &&
                    DemonBanishLogic.CanAdoptServerHold(_demonView, currentlyHolding: false, _lastCancelledChannelId, out DemonHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, now);
                }
                else if (_holding && !_holdServerSeen)
                {
                    ClearHoldState();
                }
                _uiDirty = true;
                return;
            }

            if (DemonBanishLogic.IsRitualBlockedCode(code))
            {
                if (_holding && _finishSent)
                {
                    _finishSent = false;
                    _finishRetryAfter = now + DemonBanishLogic.FinishRetryBackoffSeconds;
                    // A paused / needs-reform ritual (ALL-STOP resume, broken circle) is waiting for the circle, not failing: it must not
                    // push the Caller into an unneeded loophole attempt that throws away retained progress.
                    if (DemonBanishLogic.ShouldCountBlockedAttempt(_demonView)) _ritualBlockedStreak++;
                    if (_ritualBlockedStreak >= DemonBanishLogic.BlockedYieldThreshold &&
                        string.Equals(_holdKind, DemonBanishLogic.HoldKindBanish, StringComparison.OrdinalIgnoreCase) &&
                        DemonBanishLogic.CanYieldToLoophole(_demonView))
                    {
                        // Neutral recovery: yield the spine to a loophole attempt without ever learning why the ritual is blocked.
                        _preferLoopholeUntil = now + 30f;
                        _ritualBlockedStreak = 0;
                        CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
                    }
                }
                _uiDirty = true;
                return;
            }

            if (DemonBanishLogic.IsBeginHoldErrorCode(code))
            {
                if (_pendingTouchCancel)
                {
                    _pendingTouchCancel = false;
                    _touchPointerDown = false;
                }
                if (_holding && !_holdServerSeen && now - _holdStartedAt < 0.75f)
                {
                    _touchPointerDown = false;
                    _pendingTouchCancel = false;
                    ClearHoldState();
                    _nextBeginRetryAt = now + DemonBanishLogic.BeginRetryBackoffSeconds;
                    _uiDirty = true;
                    return;
                }
            }

            if (!_holding) return;

            if (_finishSent && string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal))
            {
                _finishSent = false;
                _finishRetryAfter = now + 0.15f;
                return;
            }

            if (_finishSent &&
                (string.Equals(code, "NO_ACTIVE_HOLD", StringComparison.Ordinal) ||
                 string.Equals(code, "HOLD_INTERRUPTED", StringComparison.Ordinal) ||
                 string.Equals(code, "ALREADY_COMPLETED", StringComparison.Ordinal) ||
                 string.Equals(code, "STALE_CHANNEL", StringComparison.Ordinal) ||
                 string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal)))
            {
                ClearHoldState();
                _uiDirty = true;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsDemonHaunt)
            {
                ResetForInactive();
                return;
            }

            _demonView = DemonBanishLogic.Parse(view.raw);
            if (!_demonView.IsDemon)
            {
                ResetForInactive();
                return;
            }

            // PRIVACY: bargain state is shown/answered only when this snapshot's you.id is MY seat (client.PlayerId); a different
            // seat (rejoin as someone else, stale snapshot) fails closed and drops every per-seat nudge.
            string seatId = client != null ? client.PlayerId : null;
            // SESSION: only a snapshot stamped with the client's current join generation (and a Joined link) may carry the whisper.
            bool currentSession = client != null && DemonBanishLogic.IsCurrentSession(view.joinGeneration, client.JoinGeneration, client.IsJoined);
            DemonBanishLogic.ScrubForeignPrivateState(_demonView, seatId, currentSession);
            if (_demonView.bargainOffer != null && !string.IsNullOrEmpty(_rejectedOfferId) &&
                string.Equals(_demonView.bargainOffer.offerId, _rejectedOfferId, StringComparison.Ordinal))
            {
                _demonView.bargainOffer = null; // OFFER_STALE already rejected this id
            }
            if (currentSession && (!string.Equals(_boundPlayerId, seatId, StringComparison.Ordinal) || _boundJoinGeneration != view.joinGeneration))
            {
                _boundPlayerId = seatId;
                _boundJoinGeneration = view.joinGeneration;
                _preferLoopholeUntil = 0f;
                _ritualBlockedStreak = 0;
                _lastPrivateText = "";
                if (_holding) CancelActiveHold(sendServerCancel: false);
            }

            _inactiveApplied = false;
            _snapshotSerial++;
            DemonBanishLogic.NoteSnapshot(_reformGate, Time.realtimeSinceStartup);
            if (DemonBanishLogic.ShouldClearPendingAnswer(_pendingAnswerOfferId, _demonView))
            {
                _pendingAnswerCommandId = null; // the answered offer is gone or replaced: a late error for it must find nothing to act on
                _pendingAnswerOfferId = null;
            }
            _choicePress.Revalidate(_demonView, client != null ? client.JoinGeneration : -1);
            string phase = _demonView.phase;
            bool isWin = DemonBanishLogic.IsCompleted(_demonView);
            _lastActivePlay = DemonBanishLogic.IsMovingPhase(phase) || isWin ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            if (!_demonView.demon.trueNameSpoken || _demonView.demon.ritual == null) _ritualBlockedStreak = 0;

            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private bool _inactiveApplied;

        private void ResetForInactive()
        {
            if (_inactiveApplied) return; // already reset: unrelated snapshots must not allocate or touch the HUD again
            _inactiveApplied = true;
            _demonView = new DemonBanishView();
            _lastActivePlay = false;
            _nextBeginRetryAt = 0f;
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            _ritualGazeTracker.Reset();
            _lastGazeTargetNode = null;
            _gazeLostSeconds = 0f;
            _pickupDwellSeconds = 0f;
            ClearHoldState();
            HideAllAr();
            HideHud();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            for (int i = 0; i < _demonView.strikeTargets.Count; i++)
            {
                if (!string.IsNullOrEmpty(_demonView.strikeTargets[i])) _strikeTargetSet.Add(_demonView.strikeTargets[i]);
            }

            _windupEnemyIds.Clear();
            for (int i = 0; i < _demonView.attacks.Count; i++)
            {
                DemonAttackState a = _demonView.attacks[i];
                if (a != null && !string.IsNullOrEmpty(a.creatureId)) _windupEnemyIds.Add(a.creatureId);
            }

            _aliveEnemyIds.Clear();
            List<DemonEnemyState> enemies = _demonView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                DemonEnemyState e = enemies[i];
                if (e != null && e.alive && !string.IsNullOrEmpty(e.id) && !string.IsNullOrEmpty(e.nodeId)) _aliveEnemyIds.Add(e.id);
            }

            for (int i = 0; i < _enemySlots.Count; i++)
            {
                _enemySlots[i].active = false;
                _enemySlots[i].strikable = false;
                _enemySlots[i].windup = false;
            }
            _nodeSlotCounts.Clear();

            for (int i = 0; i < enemies.Count; i++)
            {
                DemonEnemyState e = enemies[i];
                if (e == null || !e.alive || string.IsNullOrEmpty(e.id) || string.IsNullOrEmpty(e.nodeId)) continue;

                if (!_enemySlotById.TryGetValue(e.id, out EnemySlot slot))
                {
                    EnemySlot recyclable = null;
                    for (int s = 0; s < _enemySlots.Count; s++)
                    {
                        EnemySlot candidate = _enemySlots[s];
                        if (!candidate.active && (string.IsNullOrEmpty(candidate.id) || !_aliveEnemyIds.Contains(candidate.id)))
                        {
                            recyclable = candidate;
                            break;
                        }
                    }

                    if (recyclable != null)
                    {
                        if (!string.IsNullOrEmpty(recyclable.id)) _enemySlotById.Remove(recyclable.id);
                        recyclable.id = e.id;
                        if (recyclable.root != null) recyclable.root.name = "DemonEnemy_" + e.id;
                        slot = recyclable;
                        _enemySlotById[e.id] = slot;
                    }
                    else
                    {
                        if (_enemySlots.Count >= MaxEnemies) continue;
                        slot = CreateEnemySlot(e.id, _enemySlots.Count);
                        _enemySlotById[e.id] = slot;
                        _enemySlots.Add(slot);
                    }
                }

                _nodeSlotCounts.TryGetValue(e.nodeId, out int countOnNode);
                _nodeSlotCounts[e.nodeId] = countOnNode + 1;

                slot.kind = e.kind;
                slot.nodeId = e.nodeId;
                slot.slotIndex = countOnNode;
                slot.strikable = _strikeTargetSet.Contains(e.id);
                slot.windup = _windupEnemyIds.Contains(e.id);
                slot.active = true;
            }
        }

        private void SyncHoldFromSnapshot()
        {
            if (_demonView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_demonView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            // A finished loophole outlives the hold state (pointer release / ClearHoldState): the nudge is spent only once the
            // snapshot no longer shows my loophole hold.
            if (DemonBanishLogic.ShouldClearLoopholePreference(_loopholeCompletionPending, _demonView))
            {
                _loopholeCompletionPending = false;
                _preferLoopholeUntil = 0f;
                _ritualBlockedStreak = 0;
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_demonView.activeHold != null && DemonBanishLogic.IsDemonHoldKind(_demonView.activeHold.kind) &&
                        !string.IsNullOrEmpty(_demonView.activeHold.id))
                    {
                        string cancelledId = _demonView.activeHold.id;
                        _lastCancelledChannelId = cancelledId;
                        _pendingTouchCancel = false;
                        if (client != null && client.IsJoined && !client.Stopped) client.Cancel(cancelledId);
                        _uiDirty = true;
                    }
                    return;
                }

                if ((handsFreeMode || _touchPointerDown) &&
                    DemonBanishLogic.CanAdoptServerHold(_demonView, currentlyHolding: false, _lastCancelledChannelId, out DemonHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_demonView.downed)
            {
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_demonView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_demonView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_demonView.activeHold.id)) _holdChannelId = _demonView.activeHold.id;
                if (!string.IsNullOrEmpty(_demonView.activeHold.kind)) _holdKind = _demonView.activeHold.kind;
            }
            else if (_holdServerSeen || _finishSent)
            {
                // The loophole finished (hold gone after finishLoophole was sent): the 30 s 'prefer the loophole' nudge is spent, so
                // the Caller goes back to banishing instead of repeating 10 s loopholes.
                if (_finishSent && string.Equals(_holdKind, DemonBanishLogic.HoldKindLoophole, StringComparison.OrdinalIgnoreCase))
                {
                    _preferLoopholeUntil = 0f;
                    _ritualBlockedStreak = 0;
                }
                ClearHoldState();
            }
        }

        // =================================================================== update, hands-free dwell & hold loop

        private void Update()
        {
            if (!IsDemonActive())
            {
                if (_holding) ClearHoldState();
                _ritualGazeTracker.Reset();
                _pickupDwellSeconds = 0f;
                HideHud();
                return;
            }

            float now = Time.realtimeSinceStartup;
            float dt = Time.unscaledDeltaTime;
            bool gated = IsActionsGated();
            if (gated) _choicePress = default;
            bool strikeOnCooldown = now < _strikeReadyAt;
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
            int attackBucket = ComputeAttackBucket();

            if (gated != _lastGated ||
                strikeOnCooldown != _lastStrikeCooldown ||
                handsFreeMode != _lastHandsFreeMode ||
                hasNativeVolumeBridge != _lastHasNativeVolumeBridge ||
                attackBucket != _lastAttackBucket)
            {
                _lastGated = gated;
                _lastStrikeCooldown = strikeOnCooldown;
                _lastHandsFreeMode = handsFreeMode;
                _lastHasNativeVolumeBridge = hasNativeVolumeBridge;
                _lastAttackBucket = attackBucket;
                _uiDirty = true;
            }

            if (handsFreeMode)
            {
                TickHandsFreeAutoPickup(now, dt, gated);
                TickHandsFreeAutoRitual(now, dt, gated);
            }
            else if (_holding)
            {
                TickTouchHold(now, gated);
            }

            ApplyHudBands();
            if (_uiDirty) RefreshHud(now, gated);
        }

        /// <summary>Quantises the incoming-telegraph countdown to 0.1 s so the cue repaints without per-frame allocation.</summary>
        private int ComputeAttackBucket()
        {
            if (!DemonBanishLogic.HasIncomingAttack(_demonView, out DemonAttackState a)) return -1;
            return Mathf.CeilToInt(Mathf.Max(0, a.hitInMs) * 0.01f) + (DemonBanishLogic.IsNoiseDash(a) ? 100000 : 0);
        }

        private void TickHandsFreeAutoPickup(float now, float dt, bool gated)
        {
            if (gated || _holding || now < _nextPickupAllowedAt)
            {
                _pickupDwellSeconds = 0f;
                _pickupCandidateItemId = null;
                return;
            }

            DemonItemState item = DemonBanishLogic.FindAutoPickupItem(_demonView, actionsGated: false);
            if (item == null || string.IsNullOrEmpty(item.id))
            {
                _pickupDwellSeconds = 0f;
                _pickupCandidateItemId = null;
                return;
            }

            bool isStill = handsFreeController == null || handsFreeController.LastMotion.IsStill;
            if (!isStill)
            {
                _pickupDwellSeconds = 0f;
                return;
            }

            if (!string.Equals(_pickupCandidateItemId, item.id, StringComparison.Ordinal))
            {
                _pickupCandidateItemId = item.id;
                _pickupDwellSeconds = 0f;
            }

            _pickupDwellSeconds += dt;
            if (_pickupDwellSeconds >= Mathf.Max(0.15f, pickupDwellRequiredSeconds))
            {
                _pickupDwellSeconds = 0f;
                _pickupCandidateItemId = null;
                if (client != null && client.PickupItem(item.id))
                {
                    _nextPickupAllowedAt = now + Mathf.Max(0.35f, pickupCooldownSeconds);
                    _uiDirty = true;
                }
            }
        }

        private void TickHandsFreeAutoRitual(float now, float dt, bool gated)
        {
            RefreshNodesIfNeeded();
            bool preferLoophole = now < _preferLoopholeUntil;

            string targetNode = null;
            bool ritualEligible = false;

            if (_holding)
            {
                targetNode = DemonBanishLogic.GetNodeForHoldKind(_demonView, _holdKind);
                ritualEligible = !gated && !_demonView.downed && string.Equals(_demonView.myNodeId, targetNode, StringComparison.Ordinal);
            }
            else
            {
                DemonRitualTargetKind eligible = DemonBanishLogic.ResolveEligibleRitualTarget(_demonView, gated, preferLoophole, out string eligibleNode, out _);
                if (eligible != DemonRitualTargetKind.None)
                {
                    targetNode = eligibleNode;
                    ritualEligible = true;
                }
            }

            if (!string.Equals(_lastGazeTargetNode, targetNode, StringComparison.Ordinal))
            {
                _ritualGazeTracker.Reset();
                _lastGazeTargetNode = targetNode;
            }

            GazeLockState gaze;
            if (!ritualEligible || string.IsNullOrEmpty(targetNode))
            {
                bool wasEngaged = _ritualGazeTracker.engaged;
                _ritualGazeTracker.Reset();
                gaze = new GazeLockState { cancelled = wasEngaged };
            }
            else if (handsFreeController != null && _nodeRoom.TryGetValue(targetNode, out Vector3 targetRoomPos))
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                Vector3 camForward = motion.RoomRotation * Vector3.forward;
                gaze = handsFreeController.Detector.EvaluateGazeDwell(
                    ref _ritualGazeTracker,
                    motion.RoomPosition,
                    camForward,
                    targetRoomPos,
                    dt,
                    motion.IsStill,
                    SpatialMotionDetector.DefaultGazeMaxDistanceMeters,
                    SpatialMotionDetector.DefaultGazeMaxAngleDeg,
                    gazeLockRequiredSeconds,
                    requireStillness: !_holding);
            }
            else
            {
                bool isStill = handsFreeController == null || handsFreeController.LastMotion.IsStill;
                if (isStill || _holding)
                {
                    _ritualGazeTracker.engaged = true;
                    _ritualGazeTracker.dwellSeconds += dt;
                    gaze = new GazeLockState
                    {
                        inRange = true,
                        inCone = true,
                        dwellSeconds = _ritualGazeTracker.dwellSeconds,
                        locked = _ritualGazeTracker.dwellSeconds >= Mathf.Max(0.1f, gazeLockRequiredSeconds),
                        cancelled = false
                    };
                }
                else
                {
                    bool wasEngaged = _ritualGazeTracker.engaged;
                    _ritualGazeTracker.Reset();
                    gaze = new GazeLockState { cancelled = wasEngaged };
                }
            }

            _lastRitualGaze = gaze;
            if (_holding && !(gaze.inRange && gaze.inCone)) _gazeLostSeconds += dt;
            else _gazeLostSeconds = 0f;

            float elapsed = _holding ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            bool isStopped = client != null && client.Stopped;
            DemonAutoRitualDecision step = DemonBanishLogic.EvaluateAutoRitualStep(
                _demonView, gated, isStopped, gaze, _gazeLostSeconds, _holding, _holdKind, _holdChannelId,
                elapsed, _nextAckAt, now, _finishSent, _finishRetryAfter, _nextBeginRetryAt, preferLoophole,
                reformRequestAllowed: ReformRequestAllowed(now));

            switch (step.action)
            {
                case DemonAutoRitualAction.BeginLoophole:
                    if (client != null && client.BeginLoophole(step.itemId))
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, DemonBanishLogic.HoldKindLoophole);
                        _uiDirty = true;
                    }
                    break;

                case DemonAutoRitualAction.BeginCircle:
                    if (client != null && client.BeginDemonCircle())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, DemonBanishLogic.HoldKindCircle);
                        _uiDirty = true;
                    }
                    break;

                case DemonAutoRitualAction.BeginBanish:
                    if (client != null && client.BeginDemonBanish())
                    {
                        BeginLocalHold(null, serverSeen: false, viaTouch: false, now, DemonBanishLogic.HoldKindBanish);
                        _uiDirty = true;
                    }
                    break;

                case DemonAutoRitualAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Clamp(holdAckIntervalSeconds, 0.15f, 0.45f);
                    }
                    break;

                case DemonAutoRitualAction.ReaffirmCircle:
                    // One-shot re-form: never replaces the holdAck schedule (_nextAckAt untouched).
                    if (client != null) { client.BeginDemonCircle(); MarkReformSent(now); }
                    break;

                case DemonAutoRitualAction.ReaffirmBanish:
                    if (client != null) { client.BeginDemonBanish(); MarkReformSent(now); }
                    break;

                case DemonAutoRitualAction.FinishLoophole:
                    _finishSent = true;
                    _loopholeCompletionPending = true;
                    if (client != null) client.FinishLoophole(step.channelId);
                    break;

                case DemonAutoRitualAction.FinishBanish:
                    _finishSent = true;
                    if (client != null) client.FinishDemonBanish(step.channelId);
                    break;

                case DemonAutoRitualAction.CancelHold:
                    CancelActiveHold(sendServerCancel: step.sendServerCancel);
                    _uiDirty = true;
                    break;
            }

            if (_holding && !_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
            }

            UpdateHandsFreeRitualBar(step.progress01, gaze);
        }

        /// <summary>True once a fresh snapshot (newer than the one that triggered the last re-form request) has arrived and the retry gap passed.</summary>
        private bool ReformRequestAllowed(float now)
        {
            return _holding && DemonBanishLogic.ShouldRequestReform(_demonView, _holdKind, _reformGate, _snapshotSerial, now);
        }

        private void MarkReformSent(float now)
        {
            DemonBanishLogic.MarkReformSent(_reformGate, _demonView, _snapshotSerial, now);
        }

        private void TickTouchHold(float now, bool gated)
        {
            if (gated || _demonView.downed)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped && !_demonView.downed;
                CancelActiveHold(sendServerCancel: shouldSendCancel);
                _uiDirty = true;
                return;
            }

            float elapsed = Mathf.Max(0f, now - _holdStartedAt);

            if (now >= _nextAckAt && client != null && !string.IsNullOrEmpty(_holdChannelId))
            {
                // The scheduled holdAck never depends on a reform (only holdAck extends the lease).
                if (client.HoldAck(_holdChannelId)) _nextAckAt = now + Mathf.Clamp(holdAckIntervalSeconds, 0.15f, 0.45f);
            }

            // Same one-shot re-form as the hands-free path (separate from the ack, once per fresh snapshot).
            if (client != null && ReformRequestAllowed(now))
            {
                DemonAutoRitualAction reform = DemonBanishLogic.ResolveReformAction(_demonView, _holdKind);
                if (reform == DemonAutoRitualAction.ReaffirmCircle) { client.BeginDemonCircle(); MarkReformSent(now); }
                else if (reform == DemonAutoRitualAction.ReaffirmBanish) { client.BeginDemonBanish(); MarkReformSent(now); }
            }

            float progress = DemonBanishLogic.ComputeHoldProgress01(_demonView, _holdKind, elapsed);

            if (!_finishSent && now >= _finishRetryAfter && client != null)
            {
                if (string.Equals(_holdKind, DemonBanishLogic.HoldKindLoophole, StringComparison.OrdinalIgnoreCase) &&
                    elapsed >= DemonBanishLogic.LoopholeHoldDurationSeconds)
                {
                    _finishSent = true;
                    _loopholeCompletionPending = true;
                    client.FinishLoophole(_holdChannelId);
                }
                else if (DemonBanishLogic.CanFinishBanish(_demonView, _holdKind))
                {
                    _finishSent = true;
                    client.FinishDemonBanish(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            SetHoldBar(progress);

            int tenths = Mathf.RoundToInt(progress * 100f);
            string kindKey = _holdKind ?? "";
            if (_actionButtonLabel != null &&
                (tenths != _lastProgressTenths || _finishSent != _lastProgressFinishSent || !string.Equals(_lastProgressHoldKind, kindKey, StringComparison.Ordinal)))
            {
                _lastProgressTenths = tenths;
                _lastProgressFinishSent = _finishSent;
                _lastProgressHoldKind = kindKey;
                string prefix = GetHoldTitle(kindKey);
                _actionButtonLabel.text = _finishSent ? prefix + " (FINISHING...)" : string.Format("{0} {1}%", prefix, tenths);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsDemonActive())
            {
                HideAllAr();
                return;
            }

            RefreshNodesIfNeeded();
            if (!ComputeShowAr())
            {
                HideAllAr();
                return;
            }

            _shown = true;
            bool frozen = client.Stopped;
            float dt = frozen ? 0f : Time.unscaledDeltaTime;
            _animT += dt;
            float pulse = 0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 1.0f);

            UpdateRitualRings(frozen, pulse);
            UpdateReaperRing(frozen, pulse);
            UpdateDashLane(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & touch fallback handlers

        private bool IsDemonActive()
        {
            return client != null && client.View != null && client.View.IsDemonHaunt &&
                   _demonView != null && _demonView.IsDemon;
        }

        private bool LocalizationLost()
        {
            if (!requireRoomLocalization || tracker == null || !tracker.IsActive) return false;
            RoomGameLocation loc = tracker.GameLocation;
            return loc == null || !loc.IsRoomLocationValid;
        }

        private bool IsActionsGated()
        {
            return client == null || !client.IsJoined || client.ActionsPaused || LocalizationLost();
        }

        private void OnActionPointerDown()
        {
            _touchPointerDown = true;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            if (handsFreeMode || !IsDemonActive() || IsActionsGated() || _holding) return;

            DemonActionRecommendation rec = DemonBanishLogic.ResolvePrimaryAction(_demonView, actionsGated: false, Time.realtimeSinceStartup < _preferLoopholeUntil);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == DemonActionKind.ContinueHold)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) && string.Equals(rec.channelId, _lastCancelledChannelId, StringComparison.Ordinal)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(rec.channelId, serverSeen: true, viaTouch: true, now, rec.holdKind);
                if (!string.IsNullOrEmpty(rec.channelId)) client.HoldAck(rec.channelId);
            }
            else
            {
                if (now < _nextBeginRetryAt) return;
                bool sent = false;
                if (rec.kind == DemonActionKind.BeginBanish) sent = client.BeginDemonBanish();
                else if (rec.kind == DemonActionKind.BeginLoophole) sent = client.BeginLoophole(rec.itemId);
                else if (rec.kind == DemonActionKind.BeginCircle) sent = client.BeginDemonCircle();
                if (!sent) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(null, serverSeen: false, viaTouch: true, now, rec.holdKind);
            }
            _uiDirty = true;
        }

        private void OnActionPointerUp()
        {
            _touchPointerDown = false;
            if (_pointerDownStartedHold)
            {
                _holdReleaseFrame = Time.frameCount;
                _pointerDownStartedHold = false;
            }
            if (!_holding || !_holdViaTouch) return;

            _holdReleaseFrame = Time.frameCount;
            if (!_finishSent)
            {
                if (!_holdServerSeen && string.IsNullOrEmpty(_holdChannelId)) _pendingTouchCancel = true;
                CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
            }
            else
            {
                ClearHoldState();
            }
            _uiDirty = true;
        }

        private void OnActionClicked()
        {
            if (_holding || Time.frameCount == _holdReleaseFrame) return;
            if (!IsDemonActive() || IsActionsGated()) return;

            if (handsFreeMode)
            {
                bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
                if (DemonBanishLogic.ShouldShowQuickFallbackPill(_demonView, false, true, hasNativeVolumeBridge, out DemonQuickActionKind pill))
                {
                    ExecuteQuickAction(pill);
                }
                return;
            }

            DemonActionRecommendation rec = DemonBanishLogic.ResolvePrimaryAction(_demonView, false, Time.realtimeSinceStartup < _preferLoopholeUntil);
            if (rec.requiresHold || rec.kind == DemonActionKind.None) return;

            switch (rec.kind)
            {
                case DemonActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case DemonActionKind.SpeakTrueName:
                    ExecuteQuickAction(DemonQuickActionKind.SpeakTrueName);
                    break;
                case DemonActionKind.Sidestep:
                    if (client.Sidestep()) _uiDirty = true;
                    break;
                case DemonActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        // SIGN / REFUSE are press-bound: pointer-down captures the offerId + join generation, the click (release over the button) may
        // only send that exact offer. The reused button can therefore never sign a NEWER offer than the one that was pressed.
        private bool CanUseBargainButtons()
        {
            return _choiceHasFocus && !_choiceAppPaused && _uiAllowed &&
                   _privateStrip != null && _privateStrip.activeInHierarchy &&
                   !string.IsNullOrEmpty(_shownOfferId) && IsDemonActive() && IsOwnSeatView() &&
                   !IsActionsGated();
        }

        private void OnBargainPressed(bool sign, int pointerId)
        {
            if (!CanUseBargainButtons()) return;
            _choicePress.Begin(DemonBanishLogic.BeginBargainPress(_demonView, _shownOfferId,
                _rejectedOfferId, actionsGated: false, sign, client.JoinGeneration, pointerId));
        }

        private void ReleaseBargain(bool sign, int pointerId)
        {
            if (!CanUseBargainButtons()) return;
            if (!_choicePress.TryClick(_demonView, client.JoinGeneration, sign, _rejectedOfferId,
                actionsGated: false, pointerId, out string offerId))
            {
                _uiDirty = true;
                return;
            }
            SendBargainAnswer(sign, offerId);
        }

        /// <summary>Volume-refuse path (no strip, no press): answers the live offer of the current snapshot.</summary>
        private void AnswerLiveBargain(bool sign)
        {
            if (_choicePress.IsHeld || !_choiceHasFocus || _choiceAppPaused) return;
            if (!IsDemonActive() || client == null || !IsOwnSeatView()) return;
            if (!DemonBanishLogic.TryGetBargainAnswerId(_demonView, null, _rejectedOfferId, IsActionsGated(), out string offerId)) { _uiDirty = true; return; }
            SendBargainAnswer(sign, offerId);
        }

        /// <summary>Submit (keyboard / controller) on a selected SIGN / REFUSE: the displayed offer of the current session only.</summary>
        private void SubmitBargain(bool sign)
        {
            if (_choicePress.IsHeld || !CanUseBargainButtons()) return;
            if (!DemonBanishLogic.TryGetSubmitAnswerId(_demonView, _shownOfferId, _rejectedOfferId, IsActionsGated(), out string offerId)) { _uiDirty = true; return; }
            SendBargainAnswer(sign, offerId);
        }

        private void SendBargainAnswer(bool sign, string offerId)
        {
            string commandId;
            bool sent = sign ? client.SignBargain(offerId, out commandId) : client.RefuseBargain(offerId, out commandId);
            if (!sent) return;
            _pendingAnswerCommandId = commandId;   // only an OFFER_STALE echoing this id may act
            _pendingAnswerOfferId = offerId;
            _uiDirty = true;
        }

        private void BeginLocalHold(string channelId, bool serverSeen, bool viaTouch, float now, string holdKind)
        {
            _holding = true;
            _holdViaTouch = viaTouch;
            _holdChannelId = channelId;
            _holdKind = holdKind;
            _holdServerSeen = serverSeen;
            _finishSent = false;
            _holdStartedAt = now;
            _reformGate.Reset();
            _nextAckAt = now + Mathf.Clamp(holdAckIntervalSeconds, 0.15f, 0.45f);
            _finishRetryAfter = 0f;
            _gazeLostSeconds = 0f;
            _lastProgressTenths = -1;
            _lastProgressHolding = false;
            _lastProgressFinishSent = false;
            _lastProgressHoldKind = "";
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(DemonHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            if (DemonBanishLogic.KeepsTrackedHoldTimers(_holding, _holdChannelId, _holdKind, adopted))
            {
                // Same channel: attach the server id only. Restarting here made the 10 s loophole / circle / banish clocks reset on every
                // ALREADY_CHANNELLING echo, so a stationary holder could never finish.
                _holdChannelId = adopted.id;
                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(adopted.kind)) _holdKind = adopted.kind;
                return;
            }
            BeginLocalHold(adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.kind);
            _nextAckAt = now;
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _demonView != null && _demonView.activeHold != null) channel = _demonView.activeHold.id;

            ClearHoldState();

            if (sendServerCancel && client != null && client.IsJoined && !client.Stopped && !string.IsNullOrEmpty(channel))
            {
                _lastCancelledChannelId = channel;
                client.Cancel(channel);
            }
        }

        private void ClearHoldState()
        {
            _holding = false;
            _holdViaTouch = false;
            _holdChannelId = null;
            _holdKind = null;
            _holdServerSeen = false;
            _finishSent = false;
            _holdStartedAt = 0f;
            _reformGate.Reset();
            _nextAckAt = 0f;
            _finishRetryAfter = 0f;
            _gazeLostSeconds = 0f;
            _lastProgressTenths = -1;
            _lastProgressHolding = false;
            _lastProgressFinishSent = false;
            _lastProgressHoldKind = "";
            _lastRitualFill = -1f;
            SetHoldBar(0f);
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("DemonBanishHudCanvas", sortingOrder, transform);

            // BAND MAP (final; table + owners in HauntArHudBands): action/hold bar y 0.398..0.438 x 0.03..0.49 (clear of quick-use <=0.395,
            // spotter badge x>=0.64, breather >=0.44); status banner = top gap 0.932..safeTop-0.046 (above GameType 0.87..0.93, below the REC
            // row), or the mid band 0.665..0.725 on notched screens (hidden in a breather); private whisper strip 0.50..0.60 (never in a
            // breather). Shared status 0.80..0.85, REC safety banner 0.73..0.83 and Offering <=0.31 are never touched. Root is full-screen;
            // every child is anchored in absolute screen fractions.
            var rootGo = new GameObject("DemonHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0f, 0f, 1f, 1f);
            _hudRoot = rootGo;

            var bannerBgGo = new GameObject("StatusBannerBg");
            bannerBgGo.transform.SetParent(rootGo.transform, false);
            _bannerBg = bannerBgGo.AddComponent<Image>();
            _bannerBg.color = BannerBgColor;
            _bannerBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)bannerBgGo.transform, 0.03f, HauntArHudBands.TopBannerMinY, 0.97f, 0.954f);

            _bannerText = B4Ui.MakeText(bannerBgGo.transform, "StatusBanner", "", 26, _font, TextAnchor.MiddleCenter, Color.white);
            _bannerText.resizeTextForBestFit = true;
            _bannerText.resizeTextMinSize = 14;
            _bannerText.resizeTextMaxSize = 26;
            B4Ui.Anchor(_bannerText.rectTransform, 0.02f, 0f, 0.98f, 1f);

            var progGo = new GameObject("HandsFreeRitualProgress", typeof(RectTransform));
            progGo.transform.SetParent(rootGo.transform, false);
            var progBg = progGo.AddComponent<Image>();
            progBg.color = ProgressTrackColor;
            progBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)progGo.transform, HauntArHudBands.ActionBand.xMin, HauntArHudBands.ActionBand.yMin, HauntArHudBands.ActionBand.xMax, HauntArHudBands.ActionBand.yMax);
            _ritualProgressRoot = progGo;

            var fillGo = new GameObject("Fill", typeof(RectTransform));
            fillGo.transform.SetParent(progGo.transform, false);
            var fillImg = fillGo.AddComponent<Image>();
            fillImg.color = ProgressFillColor;
            fillImg.raycastTarget = false;
            _ritualProgressFill = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_ritualProgressFill, 0f, 0f, 0f, 1f);

            _ritualProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _ritualProgressText.resizeTextForBestFit = true;
            _ritualProgressText.resizeTextMinSize = 15;
            _ritualProgressText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_ritualProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            _actionButton = B4Ui.MakeButton(rootGo.transform, "DemonFallbackActionButton", "", _font, PickupBtnColor, HauntArHudBands.ActionBand.xMin, HauntArHudBands.ActionBand.yMin, HauntArHudBands.ActionBand.xMax, HauntArHudBands.ActionBand.yMax);
            _actionButtonBg = _actionButton.GetComponent<Image>();
            _actionButtonLabel = _actionButton.GetComponentInChildren<Text>(true);
            if (_actionButtonLabel != null)
            {
                _actionButtonLabel.fontSize = 28;
                _actionButtonLabel.resizeTextForBestFit = true;
                _actionButtonLabel.resizeTextMinSize = 16;
                _actionButtonLabel.resizeTextMaxSize = 28;
            }

            _holdBar = B4Ui.AddHoldBar(_actionButton);
            var holdDetector = _actionButton.gameObject.AddComponent<B4HoldButton>();
            holdDetector.Pressed += OnActionPointerDown;
            holdDetector.Released += OnActionPointerUp;
            _actionButton.onClick.AddListener(OnActionClicked);
            _actionButton.gameObject.SetActive(false);

            BuildPrivateStrip();
            HideHud();
        }

        /// <summary>
        /// Dim strip in the mid band (y 0.50..0.60, x 0.05..0.95; never during a breather). Exists only to give the whispered recipient SIGN / REFUSE;
        /// it is hidden for every other player and never mirrors any bargain text into world-space.
        /// </summary>
        private void BuildPrivateStrip()
        {
            var stripGo = new GameObject("PrivateWhisperStrip", typeof(RectTransform));
            stripGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)stripGo.transform, HauntArHudBands.PrivateStripBand.xMin, HauntArHudBands.PrivateStripBand.yMin, HauntArHudBands.PrivateStripBand.xMax, HauntArHudBands.PrivateStripBand.yMax);
            var bg = stripGo.AddComponent<Image>();
            bg.color = PrivateStripBgColor;
            bg.raycastTarget = false;
            _privateStrip = stripGo;

            _privateText = B4Ui.MakeText(stripGo.transform, "WhisperText", "", 22, _font, TextAnchor.MiddleLeft, PrivateTextColor);
            _privateText.resizeTextForBestFit = true;
            _privateText.resizeTextMinSize = 12;
            _privateText.resizeTextMaxSize = 22;
            B4Ui.Anchor(_privateText.rectTransform, 0.02f, 0f, 0.56f, 1f);

            _signButton = B4Ui.MakeButton(stripGo.transform, "WhisperSign", DemonBanishLogic.SignLabel, _font, PrivateSignBtnColor, 0.58f, 0.10f, 0.78f, 0.90f);
            _refuseButton = B4Ui.MakeButton(stripGo.transform, "WhisperRefuse", DemonBanishLogic.RefuseLabel, _font, PrivateRefuseBtnColor, 0.80f, 0.10f, 0.98f, 0.90f);
            Text signLabel = _signButton.GetComponentInChildren<Text>(true);
            Text refuseLabel = _refuseButton.GetComponentInChildren<Text>(true);
            if (signLabel != null) { signLabel.fontSize = 18; signLabel.color = PrivateTextColor; }
            if (refuseLabel != null) { refuseLabel.fontSize = 18; refuseLabel.color = PrivateTextColor; }
            // Press-bound answers with pointer identity: the click must come from the SAME finger that pressed (no Button.onClick here).
            B4HoldButton signPointer = _signButton.gameObject.AddComponent<B4HoldButton>();
            signPointer.PointerPressed += id => OnBargainPressed(true, id);
            signPointer.Released += () => _choicePress.Release(true);
            signPointer.PointerClicked += id => ReleaseBargain(true, id);
            signPointer.Submitted += () => SubmitBargain(true);
            B4HoldButton refusePointer = _refuseButton.gameObject.AddComponent<B4HoldButton>();
            refusePointer.PointerPressed += id => OnBargainPressed(false, id);
            refusePointer.Released += () => _choicePress.Release(false);
            refusePointer.PointerClicked += id => ReleaseBargain(false, id);
            refusePointer.Submitted += () => SubmitBargain(false);
            stripGo.SetActive(false);
        }

        private void HideHud()
        {
            _choicePress = default;
            if (_hudRoot != null && _hudRoot.activeSelf) _hudRoot.SetActive(false);
            if (_privateStrip != null && _privateStrip.activeSelf) _privateStrip.SetActive(false);
            if (_canvas != null && _canvas.enabled) _canvas.enabled = false;
        }

        private void UpdateHandsFreeRitualBar(float ritualProgress01, GazeLockState gaze)
        {
            if (_ritualProgressRoot == null) return;
            bool showBar = handsFreeMode && (_holding || (gaze.inRange && gaze.inCone && gaze.dwellSeconds > 0.05f));
            if (_ritualProgressRoot.activeSelf != showBar) _ritualProgressRoot.SetActive(showBar);
            if (!showBar)
            {
                _lastProgressTenths = -1;
                _lastProgressHolding = false;
                _lastProgressFinishSent = false;
                _lastProgressHoldKind = "";
                _lastRitualFill = -1f;
                return;
            }

            float fill = _holding ? Mathf.Clamp01(ritualProgress01) : Mathf.Clamp01(gaze.dwellSeconds / Mathf.Max(0.1f, gazeLockRequiredSeconds));
            if (_ritualProgressFill != null && Mathf.Abs(fill - _lastRitualFill) > 0.005f)
            {
                _lastRitualFill = fill;
                _ritualProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            int pct = _holding ? (_finishSent ? -1 : Mathf.RoundToInt(Mathf.Clamp01(ritualProgress01) * 100f)) : -2;
            string kindKey = _holdKind ?? "";

            if (_ritualProgressText != null &&
                (pct != _lastProgressTenths || _holding != _lastProgressHolding || _finishSent != _lastProgressFinishSent ||
                 !string.Equals(_lastProgressHoldKind, kindKey, StringComparison.Ordinal)))
            {
                _lastProgressTenths = pct;
                _lastProgressHolding = _holding;
                _lastProgressFinishSent = _finishSent;
                _lastProgressHoldKind = kindKey;
                if (_holding)
                {
                    string title = GetHoldTitle(kindKey);
                    _ritualProgressText.text = _finishSent ? title + ": FINISHING..." : string.Format("{0} {1}% \u2014 KEEP STEADY GAZE", title, pct);
                }
                else
                {
                    _ritualProgressText.text = "LOCKING GAZE \u2014 HOLD STILL";
                }
            }
        }


        // ---- HUD band map (see HauntArHudBands for the full table) ----
        private float _bandSafeTop = -1f;
        private float _bandSafeBottom = -1f;
        private bool _bandBreather;
        private bool _bandLobby;
        private bool _bandSafety;
        private bool _bandsApplied;

        /// <summary>Re-anchor the banner / private strip when the safe area, breather / lobby phase or a REC safety banner changes (cheap: compared every frame).</summary>
        private void ApplyHudBands()
        {
            if (client == null) return;
            string phase = _demonView.phase;
            bool breather = BreatherShopLogic.IsBreatherPhase(phase);
            bool lobby = BreatherShopLogic.IsLobbyPhase(phase);
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking, client.HostPaused);
            float safeTop = HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height);
            float safeBottom = HauntArHudBands.NormalizedSafeBottom(Screen.safeArea, Screen.height);
            if (_bandsApplied && Mathf.Abs(safeTop - _bandSafeTop) < 0.0005f && Mathf.Abs(safeBottom - _bandSafeBottom) < 0.0005f &&
                breather == _bandBreather && lobby == _bandLobby && safety == _bandSafety) return;
            _bandsApplied = true;
            _bandSafeTop = safeTop;
            _bandSafeBottom = safeBottom;
            _bandBreather = breather;
            _bandLobby = lobby;
            _bandSafety = safety;

            HudBand banner = HauntArHudBands.ResolveBanner(safeTop, breather, lobby, safety);
            if (_bannerBg != null)
            {
                if (banner.visible) B4Ui.Anchor((RectTransform)_bannerBg.transform, banner.xMin, banner.yMin, banner.xMax, banner.yMax);
                _bannerBg.gameObject.SetActive(banner.visible);
            }
            if (_privateStrip != null)
            {
                HudBand strip = HauntArHudBands.ResolvePrivateStrip(breather, lobby);
                B4Ui.Anchor((RectTransform)_privateStrip.transform, strip.xMin, strip.yMin, strip.xMax, strip.yMax);
                if (!strip.visible && _privateStrip.activeSelf)
                {
                    _choicePress = default;
                    _privateStrip.SetActive(false);
                }
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsDemonActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            bool incoming = DemonBanishLogic.HasIncomingAttack(_demonView, out DemonAttackState attack);

            if (_bannerBg != null)
            {
                DemonRitualState ritual = _demonView.demon != null ? _demonView.demon.ritual : null;
                if (incoming || DemonBanishLogic.IsMarkedByReaper(_demonView)) _bannerBg.color = BannerDangerBgColor;
                else if (ritual != null) _bannerBg.color = BannerRitualBgColor;
                else _bannerBg.color = BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = DemonBanishLogic.FormatStatusBanner(_demonView);
                if (incoming) banner = DemonBanishLogic.FormatSidestepCue(attack);
                else if (DemonBanishLogic.IsMarkedByReaper(_demonView) && DemonBanishLogic.IsPlayPhase(_demonView.phase))
                {
                    banner = "REAPER MARK " + _demonView.demon.reaperTags + "/" + _demonView.demon.reaperMaxTags + " \u2014 KEEP MOVING | " + banner;
                }
                if (gated && !string.IsNullOrEmpty(client.PauseReason)) banner = client.PauseReason + " | " + banner;
                if (!string.Equals(_lastBannerText, banner, StringComparison.Ordinal))
                {
                    _lastBannerText = banner;
                    _bannerText.text = banner;
                }
            }

            RefreshPrivateStrip(gated);

            _currentRec = DemonBanishLogic.ResolvePrimaryAction(_demonView, gated, now < _preferLoopholeUntil);
            bool hasNativeVolumeBridge = handsFreeController != null && handsFreeController.HasNativeVolumeBridge;
            bool showPill = handsFreeMode && !_holding &&
                DemonBanishLogic.ShouldShowQuickFallbackPill(_demonView, gated, true, hasNativeVolumeBridge, out _);
            DemonQuickActionKind pillKind = DemonQuickActionKind.None;
            if (showPill) DemonBanishLogic.ShouldShowQuickFallbackPill(_demonView, gated, true, hasNativeVolumeBridge, out pillKind);

            if (_actionButton != null)
            {
                bool showButton = showPill || (!handsFreeMode && (_holding || _currentRec.kind != DemonActionKind.None));
                if (_actionButton.gameObject.activeSelf != showButton) _actionButton.gameObject.SetActive(showButton);

                if (showButton)
                {
                    if (showPill)
                    {
                        _actionButton.interactable = !gated;
                        if (_actionButtonBg != null) _actionButtonBg.color = pillKind == DemonQuickActionKind.RaiseShield ? ShieldBtnColor : TrueNameBtnColor;
                        if (_actionButtonLabel != null)
                        {
                            _actionButtonLabel.text = pillKind == DemonQuickActionKind.RaiseShield
                                ? DemonBanishLogic.ShieldFallbackLabel
                                : DemonBanishLogic.SpeakTrueNameFallbackLabel;
                        }
                        SetHoldBar(0f);
                    }
                    else
                    {
                        bool strikeCoolingDown = !_holding && _currentRec.kind == DemonActionKind.StrikeEnemy && now < _strikeReadyAt;
                        _actionButton.interactable = !gated && !strikeCoolingDown;
                        if (_actionButtonBg != null) _actionButtonBg.color = _holding ? HoldActiveBtnColor : ResolveActionColor(_currentRec.kind);
                        if (!_holding && _actionButtonLabel != null)
                        {
                            _actionButtonLabel.text = strikeCoolingDown ? "STRIKE (COOLING...)" : _currentRec.label;
                            SetHoldBar(0f);
                        }
                    }
                }
            }

            if ((!handsFreeMode || showPill) && _ritualProgressRoot != null && _ritualProgressRoot.activeSelf)
            {
                _ritualProgressRoot.SetActive(false);
            }
        }

        private void RefreshPrivateStrip(bool gated)
        {
            if (_privateStrip == null) return;
            bool own = IsOwnSeatView();
            bool offer = own && DemonBanishLogic.HasPrivateBargainOffer(_demonView);
            string signedCue = own ? DemonBanishLogic.FormatPrivateSignedCue(_demonView) : "";
            bool show = _uiAllowed && !_bandBreather && !_bandLobby && (offer || !string.IsNullOrEmpty(signedCue));
            if (!offer || !show || gated) _choicePress = default;
            if (_privateStrip.activeSelf != show) _privateStrip.SetActive(show);
            if (!show)
            {
                _lastPrivateText = "";
                _shownOfferId = null;
                return;
            }

            _shownOfferId = offer ? _demonView.bargainOffer.offerId : null;
            string text = offer ? DemonBanishLogic.FormatPrivateBargainText(_demonView) : signedCue;
            if (_privateText != null && !string.Equals(_lastPrivateText, text, StringComparison.Ordinal))
            {
                _lastPrivateText = text;
                _privateText.text = text;
            }

            if (_signButton != null)
            {
                if (_signButton.gameObject.activeSelf != offer) _signButton.gameObject.SetActive(offer);
                _signButton.interactable = !gated;
            }
            if (_refuseButton != null)
            {
                if (_refuseButton.gameObject.activeSelf != offer) _refuseButton.gameObject.SetActive(offer);
                _refuseButton.interactable = !gated;
            }
        }

        private static string GetHoldTitle(string holdKind)
        {
            if (string.Equals(holdKind, DemonBanishLogic.HoldKindLoophole, StringComparison.OrdinalIgnoreCase)) return "LOOPHOLE";
            if (string.Equals(holdKind, DemonBanishLogic.HoldKindCircle, StringComparison.OrdinalIgnoreCase)) return "CIRCLE";
            return "BANISH";
        }

        private static Color ResolveActionColor(DemonActionKind kind)
        {
            switch (kind)
            {
                case DemonActionKind.ContinueHold: return HoldActiveBtnColor;
                case DemonActionKind.PickupItem: return PickupBtnColor;
                case DemonActionKind.BeginBanish: return BanishBtnColor;
                case DemonActionKind.BeginLoophole: return LoopholeBtnColor;
                case DemonActionKind.BeginCircle: return CircleBtnColor;
                case DemonActionKind.SpeakTrueName: return TrueNameBtnColor;
                case DemonActionKind.RaiseShield: return ShieldBtnColor;
                case DemonActionKind.Sidestep: return SidestepBtnColor;
                case DemonActionKind.StrikeEnemy: return StrikeBtnColor;
                default: return PickupBtnColor;
            }
        }

        private void SetHoldBar(float progress)
        {
            if (_holdBar == null) return;
            _holdBar.anchorMax = new Vector2(Mathf.Clamp01(progress), 1f);
        }

        // =================================================================== AR world rendering (zero LateUpdate GC)

        private bool ComputeShowAr()
        {
            _location = tracker != null ? tracker.GameLocation : null;
            if (client == null || !client.IsJoined || !IsDemonActive()) return false;
            if (_location == null || tracker == null || !tracker.IsActive || !tracker.HasAlignment) return false;
            if (client.LocalTracking == HauntTracking.Lost) return false;
            if (!_location.IsRoomLocationValid) return false;

            RoomPackageV2 pkg = poseSource != null ? poseSource.ActivePackage : null;
            return pkg != null && string.Equals(pkg.frameId, _location.RoomFrameId, StringComparison.Ordinal);
        }

        private void RefreshNodesIfNeeded()
        {
            RoomPackageV2 pkg = poseSource != null ? poseSource.ActivePackage : null;
            RoomFrameConvention conv = tracker != null ? tracker.LastFrameConvention : RoomFrameConvention.OpenCvYDown;
            if (pkg == _builtFrom && conv == _builtConvention) return;

            _builtFrom = pkg;
            _builtConvention = conv;
            _nodeRoom.Clear();

            if (pkg == null || pkg.nodeBindings == null) return;
            for (int i = 0; i < pkg.nodeBindings.Count; i++)
            {
                RoomNodeBindingV2 binding = pkg.nodeBindings[i];
                if (binding == null || string.IsNullOrEmpty(binding.nodeId)) continue;
                _nodeRoom[binding.nodeId] = binding.GetUnityRoomPosition(pkg, conv);
            }
        }

        private bool TryNodeWorld(string nodeId, out Vector3 world)
        {
            world = default(Vector3);
            if (string.IsNullOrEmpty(nodeId) || !_nodeRoom.TryGetValue(nodeId, out Vector3 room)) return false;
            if (_location == null || !_location.TryRoomToWorldPosition(room, out world)) return false;
            world.y += groundYOffset;
            return true;
        }

        private void UpdateRitualRings(bool frozen, float pulse)
        {
            DemonBossState d = _demonView.demon;
            bool isWin = DemonBanishLogic.IsCompleted(_demonView);
            DemonRitualState ritual = d.ritual;
            float breathe = frozen ? 0.5f : pulse;

            // 1. Circle ring at hall: lit while the circle is formed / the ritual runs.
            string circleNode = DemonBanishLogic.GetCircleNodeId(_demonView);
            if (!_lastActivePlay || !TryNodeWorld(circleNode, out Vector3 circlePos))
            {
                SetRingShown(_circleRing, false);
            }
            else
            {
                if (_circleRing == null) _circleRing = CreateOctagonalRing("hall_circle", 0.52f, circleLockedColor);
                _circleRing.root.position = circlePos;
                Color col;
                float alpha;
                if (isWin) { col = completedGoldColor; alpha = Mathf.Clamp(col.a, 0.55f, 0.88f); }
                else if (ritual != null && ritual.circleFormed && !ritual.paused) { col = circleReadyColor; alpha = Mathf.Clamp(0.46f + 0.34f * breathe, 0.30f, 0.86f); }
                else if (d.trueNameSpoken) { col = circleLockedColor; alpha = Mathf.Clamp(0.42f + 0.28f * breathe, 0.28f, 0.76f); }
                else { col = circleLockedColor; alpha = Mathf.Clamp(0.30f + 0.18f * breathe, 0.24f, 0.60f); }
                ApplyColor(_circleRing.mat, col, alpha);
                SetRingShown(_circleRing, true);
            }

            // 2. Caller / banish ring at spine with progress colouring + paused (amber) state.
            string banishNode = DemonBanishLogic.GetBanishNodeId(_demonView);
            Vector3 banishPos = default(Vector3);
            bool banishVisible = _lastActivePlay && TryNodeWorld(banishNode, out banishPos);
            if (!banishVisible)
            {
                SetRingShown(_banishRing, false);
                SetRingShown(_loopholeRing, false);
            }
            else
            {
                if (_banishRing == null) _banishRing = CreateOctagonalRing("spine_banish", 0.46f, banishLockedColor);
                _banishRing.root.position = banishPos;
                Color col;
                float alpha;
                if (isWin) { col = completedGoldColor; alpha = Mathf.Clamp(col.a, 0.55f, 0.88f); }
                else if (ritual != null && (ritual.paused || ritual.needsReform))
                {
                    col = banishPausedColor;
                    alpha = Mathf.Clamp(0.40f + 0.36f * breathe, 0.30f, 0.84f);
                }
                else if (ritual != null)
                {
                    float p = DemonBanishLogic.ComputeRitualProgress01(_demonView);
                    col = Color.Lerp(banishLockedColor, banishRunningColor, p);
                    alpha = Mathf.Clamp(0.46f + 0.30f * p + 0.14f * breathe, 0.30f, 0.90f);
                }
                else if (d.trueNameSpoken) { col = banishRunningColor; alpha = Mathf.Clamp(0.36f + 0.24f * breathe, 0.28f, 0.72f); }
                else { col = banishLockedColor; alpha = Mathf.Clamp(0.32f + 0.22f * breathe, 0.25f, 0.66f); }
                ApplyColor(_banishRing.mat, col, alpha);
                SetRingShown(_banishRing, true);

                // 3. Inner loophole ring at spine: only for a player who can actually use it (mirror carried or hold active).
                bool loopholeRelevant = !isWin && DemonBanishLogic.IsPlayPhase(_demonView.phase) &&
                    (DemonBanishLogic.CarriesMirror(_demonView) || !d.loopholeMirrorRequired ||
                     string.Equals(_holdKind, DemonBanishLogic.HoldKindLoophole, StringComparison.OrdinalIgnoreCase));
                if (!loopholeRelevant)
                {
                    SetRingShown(_loopholeRing, false);
                }
                else
                {
                    if (_loopholeRing == null) _loopholeRing = CreateOctagonalRing("spine_loophole", 0.28f, loopholeColor);
                    _loopholeRing.root.position = banishPos;
                    float lp = string.Equals(_holdKind, DemonBanishLogic.HoldKindLoophole, StringComparison.OrdinalIgnoreCase)
                        ? DemonBanishLogic.ComputeHoldProgress01(_demonView, _holdKind, _holding ? Mathf.Max(0f, Time.realtimeSinceStartup - _holdStartedAt) : 0f)
                        : 0f;
                    ApplyColor(_loopholeRing.mat, loopholeColor, Mathf.Clamp(0.34f + 0.40f * lp + 0.14f * breathe, 0.26f, 0.88f));
                    SetRingShown(_loopholeRing, true);
                }
            }
        }

        private void UpdateReaperRing(bool frozen, float pulse)
        {
            DemonBossState d = _demonView.demon;
            string markedNode = DemonBanishLogic.GetPlayerNodeId(_demonView, d.reaperMarkedId);
            if (!_lastActivePlay || string.IsNullOrEmpty(d.reaperMarkedId) || DemonBanishLogic.IsCompleted(_demonView) ||
                !TryNodeWorld(markedNode, out Vector3 pos))
            {
                SetRingShown(_reaperRing, false);
                return;
            }

            if (_reaperRing == null) _reaperRing = CreateOctagonalRing("reaper_mark", 0.36f, reaperColor);
            _reaperRing.root.position = pos;
            float tagBoost = d.reaperMaxTags > 0 ? Mathf.Clamp01(d.reaperTags / (float)d.reaperMaxTags) : 0f;
            ApplyColor(_reaperRing.mat, reaperColor, Mathf.Clamp(0.46f + 0.26f * tagBoost + 0.22f * (frozen ? 0.5f : pulse), 0.30f, 0.90f));
            SetRingShown(_reaperRing, true);
        }

        private void UpdateDashLane(bool frozen, float pulse)
        {
            if (!_lastActivePlay || !DemonBanishLogic.TryGetNoiseDash(_demonView, out DemonAttackState dash) ||
                !TryNodeWorld(_demonView.demonNodeId, out Vector3 from) ||
                !TryNodeWorld(DemonBanishLogic.GetPlayerNodeId(_demonView, dash.targetId), out Vector3 to))
            {
                SetRingShown(_dashLane, false);
                return;
            }

            if (_dashLane == null) _dashLane = CreateLaneVisual("noise_dash", dashLaneColor);
            Vector3 delta = to - from;
            delta.y = 0f;
            float length = delta.magnitude;
            if (length < 0.05f)
            {
                SetRingShown(_dashLane, false);
                return;
            }

            _dashLane.root.position = (from + to) * 0.5f + new Vector3(0f, 0.04f, 0f);
            _dashLane.root.rotation = Quaternion.LookRotation(delta / length, Vector3.up);
            _dashLane.root.localScale = new Vector3(0.42f, 0.03f, length);
            float urgency = 1f - Mathf.Clamp01(dash.hitInMs / 1500f);
            ApplyColor(_dashLane.mat, dashLaneColor, Mathf.Clamp(0.32f + 0.40f * urgency + 0.16f * (frozen ? 0.5f : pulse), 0.26f, 0.90f));
            SetRingShown(_dashLane, true);
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            bool isWin = DemonBanishLogic.IsCompleted(_demonView);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                EnemySlot slot = _enemySlots[i];
                if (!slot.active || !_lastActivePlay || isWin || !TryNodeWorld(slot.nodeId, out Vector3 worldPos))
                {
                    SetEnemyShown(slot, false);
                    continue;
                }

                bool isHound = string.Equals(slot.kind, "hellhound", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.30f + 0.06f * slot.slotIndex;
                float baseHeight = isHound ? 0.46f : 0.38f;
                float windupLift = slot.windup ? 0.10f : 0f;
                float hover = (isHound ? 0.04f : 0.05f) * Mathf.Sin(_animT * (isHound ? 2.0f : 2.4f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + hover + windupLift, Mathf.Sin(angle) * radius);
                slot.root.localScale = slot.windup ? new Vector3(1.25f, 1.25f, 1.25f) : Vector3.one;

                Color baseCol = slot.windup ? windupColor : (slot.strikable ? strikableColor : (isHound ? hellhoundColor : impColor));
                float targetAlpha = (slot.strikable || slot.windup)
                    ? Mathf.Clamp(0.55f + 0.35f * (frozen ? 0.5f : pulse), 0.28f, 0.92f)
                    : Mathf.Clamp(baseCol.a, 0.28f, 0.85f);
                ApplyColor(slot.mat, baseCol, targetAlpha);
                SetEnemyShown(slot, true);
                visibleCount++;
            }

            _activeEnemyCount = visibleCount;
        }

        // =================================================================== AR primitive builders

        private void EnsureArRoot()
        {
            if (_arRoot == null) _arRoot = new GameObject("HauntDemonArRoot").transform;
        }

        private RingVisual CreateOctagonalRing(string tag, float radius, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("DemonRing_" + tag);
            rootGo.transform.SetParent(_arRoot, false);

            Color initCol = initialColor;
            initCol.a = Mathf.Min(initCol.a, 0.72f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);

            float segLen = 2f * radius * Mathf.Tan(Mathf.PI / RingSegments) * 0.86f;
            for (int s = 0; s < RingSegments; s++)
            {
                float angle = (s * Mathf.PI * 2f) / RingSegments;
                GameObject seg = CreateNoColliderPrimitive(PrimitiveType.Cube, "Seg_" + s, rootGo.transform);
                seg.transform.localPosition = new Vector3(Mathf.Cos(angle) * radius, 0.06f, Mathf.Sin(angle) * radius);
                seg.transform.localRotation = Quaternion.Euler(0f, -angle * Mathf.Rad2Deg, 0f);
                seg.transform.localScale = new Vector3(0.038f, 0.034f, segLen);
                ConfigureRenderer(seg, mat);
            }

            rootGo.SetActive(false);
            return new RingVisual { root = rootGo.transform, mat = mat, shown = false };
        }

        /// <summary>Single flattened cube scaled each frame between two nodes (Noise Dash lane telegraph).</summary>
        private RingVisual CreateLaneVisual(string tag, Color initialColor)
        {
            EnsureArRoot();
            var rootGo = new GameObject("DemonLane_" + tag);
            rootGo.transform.SetParent(_arRoot, false);

            Color initCol = initialColor;
            initCol.a = Mathf.Min(initCol.a, 0.72f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);

            GameObject slab = CreateNoColliderPrimitive(PrimitiveType.Cube, "Slab", rootGo.transform);
            slab.transform.localPosition = Vector3.zero;
            slab.transform.localScale = Vector3.one;
            ConfigureRenderer(slab, mat);

            rootGo.SetActive(false);
            return new RingVisual { root = rootGo.transform, mat = mat, shown = false };
        }

        private EnemySlot CreateEnemySlot(string enemyId, int index)
        {
            EnsureArRoot();
            var rootGo = new GameObject("DemonEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Cube, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.28f, 0.40f, 0.28f);
            mesh.transform.localPosition = Vector3.zero;

            Color initCol = impColor;
            initCol.a = Mathf.Min(initCol.a, 0.78f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);
            ConfigureRenderer(mesh, mat);
            mesh.SetActive(false); // HauntMonsters draws the enemy

            rootGo.SetActive(false);
            return new EnemySlot { id = enemyId, root = rootGo.transform, mat = mat, phase = index * 0.85f };
        }

        private static GameObject CreateNoColliderPrimitive(PrimitiveType type, string name, Transform parent)
        {
            GameObject go = GameObject.CreatePrimitive(type);
            go.name = name;
            Collider col = go.GetComponent<Collider>();
            if (col != null) Destroy(col);
            go.layer = 2; // Ignore Raycast
            go.transform.SetParent(parent, false);
            return go;
        }

        private static void ConfigureRenderer(GameObject go, Material mat)
        {
            if (go == null) return;
            Renderer r = go.GetComponent<Renderer>();
            if (r == null) return;

            if (mat != null)
            {
                r.sharedMaterial = mat;
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = false;
            }
            else
            {
                r.enabled = false;
            }
        }

        private static void ApplyColor(Material mat, Color color, float alpha)
        {
            if (mat == null) return;
            color.a = Mathf.Clamp(alpha, 0.05f, 0.95f);
            mat.SetColor(BaseColorId, color);
            mat.SetColor(ColorId, color);
        }

        private static void SetRingShown(RingVisual ring, bool shown)
        {
            if (ring == null || ring.shown == shown) return;
            ring.shown = shown;
            if (ring.root != null) ring.root.gameObject.SetActive(shown);
        }

        private static void SetEnemyShown(EnemySlot slot, bool shown)
        {
            if (slot == null || slot.shown == shown) return;
            slot.shown = shown;
            if (slot.root != null) slot.root.gameObject.SetActive(shown);
        }

        private void HideAllAr()
        {
            _shown = false;
            _activeEnemyCount = 0;
            SetRingShown(_circleRing, false);
            SetRingShown(_banishRing, false);
            SetRingShown(_loopholeRing, false);
            SetRingShown(_reaperRing, false);
            SetRingShown(_dashLane, false);
            for (int i = 0; i < _enemySlots.Count; i++) SetEnemyShown(_enemySlots[i], false);
        }
    }
}
