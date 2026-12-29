using System;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Two quiet, non-directional layers. Never use a real tell, a voice, or a rhythmic pulse.</summary>
    public sealed class CaseSoundscape : IDisposable
    {
        // All clips are original noise textures. Use different lengths in each
        // pair so the composite takes several minutes to repeat at normal speed.
        public static (string bed, string detail) Layers(string scenario)
        {
            switch (scenario)
            {
                case "minotaur": return ("stone","draught");
                case "H6-01.dracula": return ("draught","rain");
                case "H3-01.the-queen": return ("duct","husk");
                case "H10-01.talos": return ("relay","stone");
                case "H8-01.golem-wipe": return ("stone","husk");
                case "H4-03.drowned-seal": return ("seep","draught");
                case "H0-03.humming-clown": return ("relay","reed");
                case "H6-03.werewolf-restraint": return ("draught","reed");
                case "H5-03.cerberus-gate": return ("kiln","duct");
                case "H9-02.fairy-vote": return ("reed","frost");
                case "H5-01.demon-banish": return ("kiln","draught");
                case "H9-03.troll-toll": return ("stone","rain");
                case "H7-03.guardian-wakes": return ("stone","reed");
                case "H8-03.high-water": return ("seep","rain");
                case "H1-02.lay-them-to-rest": return ("stone","duct");
                case "H9-01.name-and-wards": return ("husk","draught");
                case "H4-01.seance-banish": return ("rain","surf");
                case "H7-01.three-seals": return ("surf","stone");
                case "H3-02.no-more-hiding": return ("reed","husk");
                case "H1-01.burn-the-darkness": return ("draught","duct");
                case "H8-02.pharaoh-burn": return ("husk","kiln");
                case "finale:H10-03": return ("relay","duct");
                case "H4-02.noose-cut": return ("draught","surf");
                case "H7-02.kraken-head": return ("surf","seep");
                case "H2-02.shoggoth-banish": return ("frost","seep");
                case "H6-02.light-ritual": return default; // the room mic is the game
                case "H3-03.the-moult":
                case "H3-03.the-moult.solo-no-traitor": return ("husk","seep");
                case "H2-03.star-spawn-clock": return ("frost","static");
                case "H5-02.lamp-wish": return ("kiln","reed");
                case "H2-01.deep-one-name": return ("surf","frost");
                case "H10-02.third-call": return ("relay","static");
                case "H1-03.own-mess": return ("seep","duct");
                case "H0-02.lay-him-right": return ("husk","rain");
                case "H0-04.dont-look-away": return ("reed","surf");
                default: return default;
            }
        }

        string scenario;
        ResourceRequest bedRequest, detailRequest;
        AudioSource air, flecks;
        AmbientLaneMixer owner;
        float gain, privateUntil;
        bool playing;

        public void Prepare(MinotaurView view)
        {
            if (view == null || view.scenarioId == scenario) return;
            Stop();
            scenario = view.scenarioId;
            var pair = Layers(scenario);
            // Keep just the current pair of requests. A late completion from a
            // replaced scenario has no callback and cannot attach to this mix.
            bedRequest = Load(pair.bed);
            detailRequest = Load(pair.detail);
        }

        static ResourceRequest Load(string id) => id != null ? Resources.LoadAsync<AudioClip>("CaseAudio/" + id) : null;

        static AudioClip Loaded(ResourceRequest request) =>
            request != null && request.isDone ? request.asset as AudioClip : null;

        // Bag cues arrive later in the frame than Tick. Mute immediately and
        // leave a small hole for the cue, even when it has no spatial sound.
        public void DuckPrivate()
        {
            privateUntil = Time.unscaledTime + 1.5f;
            gain = 0f;
            if (air) air.volume = 0f;
            if (flecks) flecks.volume = 0f;
        }

        // Called after CaseDirector.Read validates generation, phase and packet age.
        public static bool Allowed(MinotaurView view, int budget)
        {
            return budget > 0 && view != null && !view.stopped && !view.hostPaused && !view.downed &&
                BreatherShopLogic.IsRoundPhase(view.phase) && !HauntSoundLogic.Quiet(view) &&
                view.raw?["caseDirector"] is JObject plan && plan["beats"] is JArray beats && beats.Count > 0 &&
                Layers(view.scenarioId).bed != null;
        }

        public static float Gain(float previous, AmbientLaneMixer mixer, bool duck, float dt)
        {
            if (!mixer || duck || DreadDirector.MicRunning || AudioListener.pause || AudioListener.volume == 0f)
                return 0f;
            return Mathf.Min(mixer.CaseGain, previous + Mathf.Clamp(dt, 0f, .1f) * .48f);
        }

        public void Tick(MinotaurView view, AmbientLaneMixer mixer, int budget, bool duck, float dt)
        {
            if (!Allowed(view, budget) || !mixer || mixer.KidMode || !mixer.isActiveAndEnabled ||
                AudioListener.pause || AudioListener.volume == 0f)
            {
                Stop();
                return;
            }
            if (owner != mixer || !air || !flecks)
            {
                if (owner || air || flecks) Dispose();
                owner = mixer;
                air = mixer.CaseVoice("Case air");
                flecks = mixer.CaseVoice("Case detail");
            }
            Prepare(view);
            // SpokeAt covers every positional effect. Only duck its attack
            // here. Never mark this continuous ambience as speech: doing so
            // would make the silence challenge deaf to actual players.
            float now = Time.unscaledTime;
            duck |= now < privateUntil || now - HauntSounds.SpokeAt < .25f;
            if (!playing)
            {
                var bed = Loaded(bedRequest);
                var detail = Loaded(detailRequest);
                if (!bed || !detail || bed.loadState != AudioDataLoadState.Loaded ||
                    detail.loadState != AudioDataLoadState.Loaded) return;
                gain = Gain(gain, mixer, duck, dt);
                if (gain <= 0f) return;
                air.clip = bed;
                flecks.clip = detail;
                air.Play();
                flecks.Play();
                playing = true;
            }
            else gain = Gain(gain, mixer, duck, dt);
            air.volume = gain * .17f;
            flecks.volume = gain * (view.phase == "R1" ? .055f : view.phase == "R2" ? .092f : .13f);
        }

        public void Stop()
        {
            if (!playing) return;
            if (air) { air.Stop(); air.volume = 0f; air.clip = null; }
            if (flecks) { flecks.Stop(); flecks.volume = 0f; flecks.clip = null; }
            gain = 0f;
            playing = false;
        }

        public void Dispose()
        {
            Stop();
            if (air) RoomHauntEffects.Release(air.gameObject);
            if (flecks) RoomHauntEffects.Release(flecks.gameObject);
            owner = null;
            scenario = null;
            bedRequest = detailRequest = null;
            privateUntil = 0f;
        }
    }
}
