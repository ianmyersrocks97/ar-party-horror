using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using ARPartyHorror.Haunt.Bodycam;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>One monster the server says is standing in the room.</summary>
    public readonly struct MonsterSighting
    {
        public readonly string id, key, nodeId;
        public readonly bool stunned, alert;

        public MonsterSighting(string id, string key, string nodeId, bool stunned, bool alert)
        {
            this.id = id; this.key = key; this.nodeId = nodeId; this.stunned = stunned; this.alert = alert;
        }
    }

    public static class HauntMonstersLogic
    {
        /// <summary>
        /// Bosses drawn from the snapshot. Bosses that have a floating marker are drawn by their own presenter (MonsterBody.Under),
        /// and the Minotaur by MinotaurArWorldPresenter.
        /// </summary>
        private static readonly Dictionary<string, string> Bosses = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["H6-01.dracula"] = "dracula", ["H3-01.the-queen"] = "queen", ["H10-01.talos"] = "talos", ["H8-01.golem-wipe"] = "golem",
            ["H4-03.drowned-seal"] = "drowned", ["H0-03.humming-clown"] = "clown", ["H6-03.werewolf-restraint"] = "werewolf",
            ["H5-03.cerberus-gate"] = "cerberus", ["H9-02.fairy-vote"] = "fairy", ["H5-01.demon-banish"] = "demon",
            ["H9-03.troll-toll"] = "troll", ["H7-03.guardian-wakes"] = "guardian", ["H1-02.lay-them-to-rest"] = "brute",
        };

        private static readonly Dictionary<string, string> Kinds = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["thrall"] = "m-thrall", ["bat-swarm"] = "m-bat", ["bat"] = "m-bat", ["crow"] = "m-bat",
            ["spiderling"] = "m-spider", ["broodling"] = "m-spider", ["spider"] = "m-spider",
            ["scout-drone"] = "m-drone", ["spark"] = "m-drone", ["shock-drone"] = "m-spiderbot",
            ["clay-sentinel"] = "m-zombie", ["stone-warden"] = "m-zombie",
            ["tide-wraith"] = "m-wraith", ["undertow-shade"] = "m-shade", ["swarm"] = "m-wraith", ["flood-spawn"] = "m-wraith",
            ["jack-in-box-stalker"] = "m-stalker", ["carnival-mimic"] = "m-stalker", ["feral-hound"] = "m-hound", ["pack-stalker"] = "m-wolf",
            ["cerberus-pup"] = "m-hound", ["gate-hound"] = "m-hound", ["hellhound"] = "m-hound",
            ["glamour-wisp"] = "m-wisp", ["wisp"] = "m-wisp", ["bramble-sprite"] = "m-root",
            ["demon-imp"] = "m-imp", ["imp"] = "m-imp", ["gnome"] = "m-gnome", ["mummy"] = "m-mummy",
            ["greyling"] = "m-grey", ["shadow"] = "m-shade", ["husk"] = "m-cultist",
        };

        /// <summary>For haunts that send enemies without a kind, or share a kind that should look different here.</summary>
        private static readonly Dictionary<string, string> ByHaunt = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["H3-02.no-more-hiding"] = "m-grey", ["H7-02.kraken-head"] = "m-cultist", ["finale:H10-03"] = "m-spiderbot",
            ["H0-02.lay-him-right"] = "m-zombie",
        };

        public static string EnemyKey(string scenario, string kind)
        {
            if (scenario != null && ByHaunt.TryGetValue(scenario, out string key)) return key;
            return kind != null && Kinds.TryGetValue(kind, out key) ? key : "m-zombie";
        }

        public static void Read(JObject snapshot, string phase, List<MonsterSighting> into)
        {
            into.Clear();
            if (!(snapshot?["haunt"] is JObject haunt)) return;
            string scenario = Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId");
            if (scenario == null) return;

            if (phase == "R3" && Bosses.TryGetValue(scenario, out string bossKey))
            {
                JObject boss = haunt["boss"] as JObject ?? haunt[bossKey] as JObject;
                string node = Str(boss, "nodeId") ?? Str(snapshot["creature"] as JObject, "nodeId");
                if (node != null && !Is(boss, "present", false))
                    into.Add(new MonsterSighting("boss", bossKey, node, Is(boss, "suppressed", true) || Is(boss, "fallen", true) ||
                        Is(boss, "silverStunned", true) || Is(boss, "empShutdown", true) || boss?["fall"] is JObject, false));
            }

            if (!(haunt["enemies"] is JArray enemies)) return;
            HashSet<string> targets = SupportCreatureLogic.ParseStrikeTargets(haunt);
            foreach (JToken token in enemies)
            {
                if (into.Count >= HauntMonsters.MaxMonsters) break;
                if (!(token is JObject e)) continue;
                string id = Str(e, "id"), node = Str(e, "nodeId");
                if (id == null || node == null || Is(e, "alive", false)) continue;
                bool stunned = e["stunnedMs"] is JValue ms && (ms.Type == JTokenType.Integer || ms.Type == JTokenType.Float) && (double)ms > 0;
                into.Add(new MonsterSighting(id, EnemyKey(scenario, Str(e, "kind")), node, stunned, targets.Contains(id)));
            }
        }

        private static string Str(JObject o, string name) =>
            o?[name] is JValue v && v.Type == JTokenType.String && ((string)v).Length > 0 ? (string)v : null;

        private static bool Is(JObject o, string name, bool wanted) =>
            o?[name] is JValue v && v.Type == JTokenType.Boolean && (bool)v == wanted;
    }

    /// <summary>Draws the small enemies of every haunt, the bosses that have no presenter marker, and the objects lying about, on their server nodes.</summary>
    public sealed class HauntMonsters : MonoBehaviour
    {
        public const int MaxMonsters = 12;

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;

        private sealed class Slot
        {
            public string id;
            public MonsterBody body;
            public GameObject owner;
        }

        private readonly List<MonsterSighting> seen = new List<MonsterSighting>();
        private readonly List<Slot> slots = new List<Slot>();
        private readonly Dictionary<string, int> crowd = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly List<PropSighting> props = new List<PropSighting>();
        private readonly Dictionary<string, ThingBody> propBodies = new Dictionary<string, ThingBody>(StringComparer.Ordinal);
        private readonly HauntBoxes boxes = new HauntBoxes();
        private readonly List<string> gone = new List<string>();
        private object readFrom;
        private HiveGoreBridge gore;
        private Vector3 middle;

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if(client)
            {
                gore=new HiveGoreBridge(client);
                client.ActionSent += NoticeAction;
            }
            HauntStyle.Changed += MonsterBody.Restyle;
        }

        private void NoticeAction(string type, string target)
        {
            var camera = tracker ? tracker.TrackedCamera : null;
            if (camera && client && !client.ActionsPaused && Located())
                MonsterReactions.Command(type, target, camera.transform.position);
        }

        private void OnDisable()
        {
            if (client) client.ActionSent -= NoticeAction;
            HauntStyle.Changed -= MonsterBody.Restyle;
            HauntStyle.SnapRipple();   // nobody ticks it now, and half a change must not stay on the screen
            StyleDebris.Clear();
            gore?.Dispose();
            gore=null;
            readFrom=null;
            foreach (Slot slot in slots) Hide(slot);
            HideProps();
            boxes.Hide();
        }

        private void LateUpdate()
        {
            MinotaurView view = client != null ? client.View : null;
            var prior=readFrom as MinotaurView;
            MonsterBody.Paused = client != null && (client.Stopped || client.HostPaused);
            HauntStyle.LowPower = tracker != null && tracker.DirectorTier < 2;
            HauntStyle.Tick(Time.unscaledDeltaTime, MonsterBody.Paused);
            if (!ReferenceEquals(readFrom, view))
            {
                readFrom = view;
                // ALL-STOP freezes what is there; it does not clear the room.
                if (view == null || view.phase != "STOPPED")
                {
                    HauntMonstersLogic.Read(view?.raw, view?.phase, seen);
                    HauntPropsLogic.Read(view?.raw, view?.phase, props);
                    boxes.Read(view != null && BagController.ShowsIn(view.phase) ? BagState.Read(view.raw) : null);
                }
            }

            Camera camera = tracker != null ? tracker.TrackedCamera : null;
            bool show = camera != null && Located();
            gore?.Tick(view,tracker,camera,show);
            if(show && gore!=null && prior!=null && view!=null && !ReferenceEquals(prior,view) &&
               prior.joinGeneration==view.joinGeneration && prior.raw?["goreWindow"] is JValue epoch &&
               epoch.Type==JTokenType.String && JToken.DeepEquals(epoch,view.raw?["goreWindow"]) &&
               prior.raw?["haunt"]?["enemies"] is JArray before && view.raw?["haunt"]?["enemies"] is JArray after)
            {
                foreach(Slot s in slots)
                {
                    if(s.id==null || !s.body || !s.owner.activeSelf) continue;
                    var hit=HiveGoreBridge.Transition(FindEnemy(before,s.id),FindEnemy(after,s.id));
                    if(hit!=null) gore.Hit(s.body,hit);
                }
            }
            // A styled hit needs only the health the host confirmed, not a gore window. Before a beaten monster is hidden.
            if (show && prior != null && view != null && !ReferenceEquals(prior, view) && prior.joinGeneration == view.joinGeneration &&
                prior.raw?["haunt"]?["enemies"] is JArray hadHealth && view.raw?["haunt"]?["enemies"] is JArray hasHealth)
                foreach (Slot s in slots)
                    if (s.id != null && s.body && s.owner.activeSelf)
                        MonsterReactions.Burst(s.body, HiveGoreBridge.Transition(FindEnemy(hadHealth, s.id), FindEnemy(hasHealth, s.id)), camera.transform.position);
            foreach (Slot slot in slots)
                if (!show || !Seen(slot.id)) { Hide(slot); slot.id = null; }
            if (!show) { HideProps(); boxes.Hide(); PlaySpace.Hide(); return; }
            FindSpace();
            FindMiddle();
            PlaceProps();
            boxes.Place(transform, client, camera, crowd, TryLocate, (floor, n) => Beside(floor, n, 0.9f, WallCabinet.Half.x));

            crowd.Clear();
            foreach (MonsterSighting m in seen)
            {
                Slot slot = SlotFor(m.id);
                if (!TryLocate(m.nodeId, out Vector3 floor)) { Hide(slot); continue; }
                crowd.TryGetValue(m.nodeId, out int n);
                crowd[m.nodeId] = n + 1;
                if (n > 0) floor = Beside(floor, n, 0.45f + 0.12f * n, 0.3f); // spread a crowd out
                if (slot.owner == null)
                {
                    slot.owner = new GameObject("Haunt Monster");
                    slot.owner.transform.SetParent(transform, false);
                }
                slot.body = MonsterBody.Ensure(slot.owner, m.key);
                if (slot.body == null) continue;
                slot.body.StreamId = m.id;
                if (!slot.owner.activeSelf) slot.owner.SetActive(true);
                slot.body.Stunned = m.stunned;
                slot.body.Alert = m.alert;
                slot.body.Haunt(floor, camera.transform.position, camera.transform.forward);
            }
            if (view != null && !ReferenceEquals(prior, view) && !client.ActionsPaused)
            {
                var priorHaunt = prior != null && prior.joinGeneration == view.joinGeneration && prior.phase == view.phase
                    ? prior.raw?["haunt"] as JObject : null;
                MonsterReactions.Snapshot(priorHaunt, view.raw?["haunt"] as JObject, camera.transform.position);
            }
        }

        static JObject FindEnemy(JArray list,string id)
        {
            foreach(var enemy in list) if(enemy is JObject obj && (string)obj["id"]==id) return obj;
            return null;
        }
        private string askedFrame;
        private float nextAsk;

        /// <summary>The PC measured the floor that was walked: gets its places once per scan and keeps them where the room is.</summary>
        private void FindSpace()
        {
            RoomPackageV2 package = poseSource.ActivePackage;
            if (PlaySpace.Frame == package.frameId)
            {
                PlaySpace.Follow((Vector3 room, out Vector3 world) =>
                {
                    world = default;
                    return package.TryCanonicalRoomPointToUnityRoom(room, out Vector3 local, tracker.LastFrameConvention) && tracker.GameLocation.TryRoomToWorldPosition(local, out world);
                });
                return;
            }
            PlaySpace.Hide();
            if (askedFrame == package.frameId && Time.unscaledTime < nextAsk) return;
            askedFrame = package.frameId;
            nextAsk = Time.unscaledTime + 5f;
            client.GetPlaySpace((code, json) =>
            {
                if (code == 200) PlaySpace.Read(json, askedFrame);
                else if (code == 404) nextAsk = float.MaxValue;   // nobody measured this room
            });
        }

        private void PlaceProps()
        {
            crowd.Clear();
            foreach (PropSighting prop in props)
            {
                if (!TryLocate(prop.nodeId, out Vector3 floor))
                {
                    if (propBodies.TryGetValue(prop.id, out var stale) && stale) stale.gameObject.SetActive(false);
                    continue;
                }
                crowd.TryGetValue(prop.nodeId, out int n);
                crowd[prop.nodeId] = n + 1;
                if (!propBodies.TryGetValue(prop.id, out ThingBody body))
                {
                    propBodies[prop.id] = body = new GameObject("Haunt Prop").AddComponent<ThingBody>();
                    body.transform.SetParent(transform, false);
                }
                if (!body.gameObject.activeSelf) body.gameObject.SetActive(true);
                body.Show(prop.slug);
                // In the wall next to the place; without one, a big step aside so no boss stands on it.
                body.Place(floor, Beside(floor, n, 0.9f, WallCabinet.Half.x));
            }
            // Somebody took it: the cabinet goes, the others stay where they hang.
            gone.Clear();
            foreach (string id in propBodies.Keys) if (!props.Exists(p => p.id == id)) gone.Add(id);
            foreach (string id in gone) { Things.Kill(propBodies[id].gameObject); propBodies.Remove(id); }
        }

        /// <summary>
        /// Next to a place, fanned out towards the middle of the room and never in a known wall. The place itself is floor somebody
        /// walked on, so it tells which side of a wall is inside.
        /// </summary>
        private Vector3 Beside(Vector3 floor, int n, float away, float extent)
        {
            Vector3 at = floor + Fan(middle - floor, n) * away;
            return MonsterBody.Walls != null ? WallGuard.Pull(MonsterBody.Walls, floor, at, extent) : at;
        }

        public static Vector3 Fan(Vector3 inwards, int n)
        {
            inwards.y = 0f;
            if (inwards.sqrMagnitude < 0.04f) return Quaternion.Euler(0f, 60f + n * 137.5f, 0f) * Vector3.forward;   // in the middle: all round
            float turn = (n + 1) / 2 % 3 * 40f * (n % 2 == 0 ? 1f : -1f);
            return Quaternion.Euler(0f, turn, 0f) * inwards.normalized;
        }

        private void FindMiddle()
        {
            Vector3 sum = Vector3.zero;
            int count = 0;
            foreach (RoomNodeBindingV2 node in poseSource.ActivePackage.nodeBindings)
                if (node != null && !node.forbidden && TryLocate(node.nodeId, out Vector3 at)) { sum += at; count++; }
            middle = count > 0 ? sum / count : Vector3.zero;
        }

        private void HideProps()
        {
            foreach (ThingBody body in propBodies.Values)
                if (body != null && body.gameObject.activeSelf) body.gameObject.SetActive(false);
        }

        private bool Seen(string id)
        {
            if (id != null)
                foreach (MonsterSighting m in seen)
                    if (m.id == id) return true;
            return false;
        }

        private Slot SlotFor(string id)
        {
            Slot free = null;
            foreach (Slot slot in slots)
            {
                if (slot.id == id) return slot;
                if (slot.id == null && free == null) free = slot;
            }
            if (free == null) slots.Add(free = new Slot());
            free.id = id;
            return free;
        }

        private static void Hide(Slot slot)
        {
            if (slot.owner != null && slot.owner.activeSelf) slot.owner.SetActive(false);
        }

        private bool Located()
        {
            RoomGameLocation room = tracker.GameLocation;
            RoomPackageV2 package = poseSource != null ? poseSource.ActivePackage : null;
            return client != null && client.IsJoined && client.LocalTracking != HauntTracking.Lost && tracker.IsActive && tracker.HasAlignment &&
                   room != null && room.IsRoomLocationValid && package?.nodeBindings != null &&
                   string.Equals(package.frameId, room.RoomFrameId, StringComparison.Ordinal);
        }

        private bool TryLocate(string id, out Vector3 position)
        {
            RoomPackageV2 package = poseSource.ActivePackage;
            foreach (RoomNodeBindingV2 node in package.nodeBindings)
                if (node != null && node.nodeId == id)
                    return tracker.GameLocation.TryRoomToWorldPosition(node.GetUnityRoomPosition(package, tracker.LastFrameConvention), out position);
            position = default;
            return false;
        }
    }
}
