using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ARPartyHorror.Haunt
{
    public enum FootstepSurface { Wood, Tile, Carpet, Concrete }

    /// <summary>
    /// B2-19 audio layer. Mirrors the 12 lanes of sim/ambient-lanes/index.js (ids, genreIndependent) and its SAFETY + KID
    /// flags. Sound is the monster before the reveal: spatial lanes with wall-occlusion low-pass, close-mic breathing,
    /// surface footsteps, scare muffle/deafen ducking. There is deliberately NO music lane and music sources are
    /// stopped on scene load (strictly zero background music during gameplay).
    /// Never opens the Microphone (SAFETY.secretRecording=false) and never uses GPS (liveGps=false).
    /// </summary>
    public sealed class AmbientLaneMixer : MonoBehaviour
    {
        // ---- mirror of sim/ambient-lanes/index.js -------------------------------------------------------------
        public static readonly string[] LaneIds =
        {
            "grain", "fog", "light", "footsteps", "whispers", "rumble", "silence", "mirrors", "house", "haptics", "tv", "front-camera",
        };

        /// <summary>SAFETY: all false in the sim and enforced here. Audio-relevant: no infrasound, no rapid strobe cues.</summary>
        public static class Safety
        {
            public const bool RealFog = false, Infrasound = false, RapidStrobe = false, LiveGps = false, SecretRecording = false;
            /// <summary>No sound energy below this (Hz). Real infrasound is &lt; 20 Hz; we cut well above it.</summary>
            public const float HighPassHz = 35f;
            /// <summary>Scare cues never repeat faster than 3 Hz (photosensitive/startle limit; also no rapid pulse trains).</summary>
            public const float MinScareIntervalSeconds = 0.34f;
        }

        [Serializable]
        public sealed class Lane
        {
            public string id;
            [Tooltip("Looping bed or one-shot pool for this lane.")] public AudioClip[] clips;
            [Tooltip("Extra clips that speak the player's name. Muted when KID.nameCalling=false (KID mode).")] public AudioClip[] namedClips;
            [Range(0f, 1f)] public float baseVolume = 0.5f;
            [Tooltip("true = 3D source placed in the world; false = head-locked 2D.")] public bool spatial;
            public bool loop = true;
            [Tooltip("Mirrors genreIndependent in ambient-lanes: false = only plays when its genre lane is enabled.")] public bool genreIndependent = true;
            [Range(0f, 1f)] public float level = 0f;      // runtime intensity set by gameplay
            [NonSerialized] public AudioSource source;
            [NonSerialized] public AudioLowPassFilter lowPass;
            [NonSerialized] public float currentVolume;
            [NonSerialized] public float occlusion;       // 0 open .. 1 behind wall
        }

        [Header("Lanes (clips assigned in the inspector; empty lane = silent, still safe)")]
        [SerializeField] Lane[] lanes;

        [Header("Close-mic breathing (head-locked)")]
        [SerializeField] AudioClip breathingLoop;
        [SerializeField, Range(0f, 1f)] float breathingVolume = 0.35f;

        [Header("Footsteps")]
        [SerializeField] AudioClip[] stepWood, stepTile, stepCarpet, stepConcrete;
        [SerializeField] float strideMeters = 0.7f;
        [SerializeField] LayerMask floorMask = ~0;
        [SerializeField] FootstepSurface defaultSurface = FootstepSurface.Wood;
        [SerializeField, Range(0f, 1f)] float footstepVolume = 0.5f;

        [Header("Occlusion")]
        [SerializeField, Tooltip("Collision layers of walls/room mesh (raycast listener -> source).")] LayerMask wallMask = 0;
        [SerializeField] float occludedCutoffHz = 900f;
        [SerializeField] float openCutoffHz = 22000f;
        [SerializeField] float occlusionVolumeScale = 0.6f;

        [Header("Scare ducking")]
        [SerializeField] AudioClip deafenRing;                       // optional soft ring, never in KID mode
        [SerializeField] float scareMuffleCutoffHz = 700f;

        [Header("Mode flags (ambient-lanes KID)")]
        [SerializeField] bool kidMode;
        [SerializeField] MinotaurClient client;                      // optional: ALL-STOP quiets everything
        [SerializeField] Transform listener;                         // defaults to Camera.main

        // KID flags from the sim, mirrored. grain 'light', dimming 'slow-soft', haptics 'gentle', screamPunishment/nameCalling false.
        const float KidGrainScale = 0.4f;
        const float KidMinFadeSeconds = 2f;
        const float KidScareScale = 0.5f;

        // ---- runtime ----
        const int SpatialOneShotPoolSize = 6;
        struct SpatialOneShotVoice
        {
            public AudioSource Source;
            public AudioLowPassFilter LowPass;
            public bool Spatial;
        }

        readonly Dictionary<string, Lane> _byId = new Dictionary<string, Lane>();
        readonly HashSet<string> _genreLanes = new HashSet<string>();
        SpatialOneShotVoice[] _spatialOneShotPool;
        int _spatialOneShotCursor;
        AudioSource _breath, _step, _ring, _oneShot, _behindEar;
        AudioLowPassFilter _listenerLowPass;
        Vector3 _lastStepPos;
        float _stepAccum;
        // Phantom Follower ("Extra Footstep") state: delayed echo behind the player + 1 extra step after stopping!
        bool _phantomFollower, _phantomExtraArmed;
        float _phantomIntensity, _phantomStepAt = -1f, _phantomExtraAt = -1f, _phantomStoppedFor;
        AudioClip _phantomClip;
        float _behindEarAge = -1f, _behindEarDuration = 1.8f;
        int _behindEarSide = 1;
        float _lastScareAt = -99f;
        float _scareDuck;          // 0 none .. 1 full duck/muffle
        float _scareDuckTarget;
        float _scareHoldUntil;
        float _stress;             // 0 calm .. 1 panicked
        float _silence;            // 0 ambient .. 1 dropped out
        float _silenceTarget;
        float _stopMute;           // ALL-STOP quiet
        float _stopMuteTarget;
        float _nextOcclusionAt;
        int _occlusionCursor;
        FootstepSurface _surface;
        bool _frontCamera;
        float _lastHapticAt = -99f;
        readonly System.Random _rng = new System.Random();

        public bool KidMode
        {
            get => kidMode;
            set
            {
                kidMode = value;
                BodycamDarknessSettings.KidMode = value;
            }
        }
        public const bool HasMusicLane = false;

        // Environmental loops have their own low priority voices, never competing
        // for a private cue's one-shot slot. Hush and STOP take effect immediately.
        internal float CaseGain => !isActiveAndEnabled || kidMode || _stopMuteTarget > 0f || _silenceTarget > 0f
            ? 0f : (1f - _stopMute) * (1f - _silence) * (1f - _scareDuck);

        internal AudioSource CaseVoice(string label)
        {
            var source = MakeSource(label, true, 0f);
            source.priority = 240;
            source.volume = 0f;
            return source;
        }

        public void BindClient(MinotaurClient targetClient)
        {
            if (client == targetClient) return;
            if (client != null)
            {
                client.AllStopped -= OnAllStop;
                client.Resumed -= OnResumed;
            }
            client = targetClient;
            if (client != null && isActiveAndEnabled)
            {
                client.AllStopped += OnAllStop;
                client.Resumed += OnResumed;
                _stopMuteTarget = client.Stopped ? 1f : 0f;
            }
        }

        void Reset() { lanes = DefaultLanes(); }

        void Awake()
        {
            if (lanes == null || lanes.Length == 0) lanes = DefaultLanes();
            if (listener == null && Camera.main != null) listener = Camera.main.transform;
            _surface = defaultSurface;

            // The listener's low-pass is the master muffle for scares; the high-pass is the infrasound guard.
            var al = FindObjectOfType<AudioListener>();
            var host = al != null ? al.gameObject : gameObject;
            _listenerLowPass = host.GetComponent<AudioLowPassFilter>();
            if (_listenerLowPass == null) _listenerLowPass = host.AddComponent<AudioLowPassFilter>();
            _listenerLowPass.cutoffFrequency = openCutoffHz;
            var hp = host.GetComponent<AudioHighPassFilter>();
            if (hp == null) hp = host.AddComponent<AudioHighPassFilter>();
            hp.cutoffFrequency = Safety.HighPassHz; // SAFETY.infrasound=false: nothing below 35 Hz reaches the speaker

            foreach (var lane in lanes)
            {
                if (lane == null || string.IsNullOrEmpty(lane.id)) continue;
                _byId[lane.id] = lane;
                var go = new GameObject("Lane_" + lane.id);
                go.transform.SetParent(transform, false);
                lane.source = go.AddComponent<AudioSource>();
                lane.source.playOnAwake = false;
                lane.source.loop = lane.loop;
                lane.source.spatialBlend = lane.spatial ? 1f : 0f;
                lane.source.rolloffMode = AudioRolloffMode.Logarithmic;
                lane.source.minDistance = 1f; lane.source.maxDistance = 14f;
                lane.source.volume = 0f;
                if (lane.spatial) lane.lowPass = go.AddComponent<AudioLowPassFilter>();
                if (lane.lowPass != null) lane.lowPass.cutoffFrequency = openCutoffHz;
            }

            _breath = MakeSource("CloseMicBreath", true, 0f);
            _breath.clip = breathingLoop;
            _step = MakeSource("Footsteps", false, 0f);
            _ring = MakeSource("DeafenRing", false, 0f);
            _oneShot = MakeSource("OneShots", false, 0f);
            _behindEar = MakeSource("BehindEarWhisper", false, 0f);
            _behindEar.spatialBlend = 1f;
            _behindEar.minDistance = 0.25f;
            _behindEar.maxDistance = 4f;
            EnsureSpatialOneShotPool();
            BodycamDarknessSettings.KidMode = kidMode;

            EnforceNoMusic();
            SceneManager.sceneLoaded += OnSceneLoaded;
            if (listener != null) _lastStepPos = listener.position;
        }

        void OnEnable()
        {
            if (client != null)
            {
                client.AllStopped -= OnAllStop;
                client.Resumed -= OnResumed;
                client.AllStopped += OnAllStop;
                client.Resumed += OnResumed;
                _stopMuteTarget = client.Stopped ? 1f : 0f;
            }
            foreach (var lane in lanes) if (lane?.source != null && lane.loop && lane.source.clip != null && !lane.source.isPlaying) lane.source.Play();
            if (_breath != null && breathingLoop != null && !_breath.isPlaying) _breath.Play();
        }

        void OnDisable()
        {
            if (client != null) { client.AllStopped -= OnAllStop; client.Resumed -= OnResumed; }
        }

        void OnDestroy() { SceneManager.sceneLoaded -= OnSceneLoaded; }

        // =================================================================== public API (gameplay drives these)

        public void SetListener(Transform listenerTransform)
        {
            listener = listenerTransform;
            if (listener == null) return;
            _lastStepPos = listener.position;

            // The ears are on the phone, or directions mean nothing: every other listener is switched off.
            var al = listener.GetComponent<AudioListener>();
            if (al == null) al = listener.gameObject.AddComponent<AudioListener>();
            foreach (var other in FindObjectsOfType<AudioListener>()) other.enabled = other == al;
            al.enabled = true;
            var host = al.gameObject;
            _listenerLowPass = host.GetComponent<AudioLowPassFilter>();
            if (_listenerLowPass == null) _listenerLowPass = host.AddComponent<AudioLowPassFilter>();
            _listenerLowPass.cutoffFrequency = openCutoffHz;
            var hp = host.GetComponent<AudioHighPassFilter>();
            if (hp == null) hp = host.AddComponent<AudioHighPassFilter>();
            hp.cutoffFrequency = Safety.HighPassHz;
        }

        /// <summary>Lanes with genreIndependent=false (the sim's "tv") only play after this is switched on for their genre.</summary>
        public void EnableGenreLane(string laneId, bool on) { if (on) _genreLanes.Add(laneId); else _genreLanes.Remove(laneId); }
        public void SetFrontCameraActive(bool active) { _frontCamera = active; }
        public void SetSurface(FootstepSurface s) { _surface = s; }
        public void SetStress(float s01) { _stress = Mathf.Clamp01(s01); }
        public void SetWallMask(LayerMask mask) { wallMask = mask; }
        public void SetPhantomFollower(bool on, float intensity = 0.65f)
        {
            _phantomFollower = on && !kidMode;
            _phantomIntensity = Mathf.Clamp01(intensity);
            if (!_phantomFollower) { _phantomStepAt = _phantomExtraAt = -1f; _phantomExtraArmed = false; }
        }

        /// <summary>Orbits a close-field whisper 0.32m around the back of the player's head (left ear -> nape -> right ear).</summary>
        public void PlayBehindEar(AudioClip clip, float volume = 0.75f, float durationSeconds = 1.8f)
        {
            if (clip == null || _behindEar == null || kidMode || _stopMuteTarget > 0.5f) return;
            _behindEar.Stop();
            _behindEar.clip = clip;
            _behindEar.volume = Mathf.Clamp01(volume) * (1f - _stopMute);
            _behindEarSide = _rng.Next(2) == 0 ? 1 : -1;
            _behindEarDuration = Mathf.Max(0.5f, durationSeconds);
            _behindEarAge = 0f;
            UpdateBehindEar(0f);
            HauntSounds.MarkSpoke();
            _behindEar.Play();
        }

        /// <summary>Intensity 0..1 for a lane's bed. Unknown ids are ignored.</summary>
        public void SetLaneLevel(string laneId, float level)
        {
            if (_byId.TryGetValue(laneId, out var lane)) lane.level = Mathf.Clamp01(level);
        }

        /// <summary>"silence" lane: drop every other bed out (the hush before a reveal). KID: slow fade.</summary>
        public void SetSilence(bool on) { _silenceTarget = on ? 1f : 0f; }

        /// <summary>Instantly lifts silence before a strike/punishment cue so the scare sound is never muted by the hush fade.</summary>
        public void BreakSilence() { _silence = _silenceTarget = 0f; }

        /// <summary>Gives a lane a sound when no recording was assigned to it.</summary>
        public void FillEmptyLane(string laneId, params AudioClip[] clips)
        {
            if (_byId.TryGetValue(laneId, out var lane) && (lane.clips == null || lane.clips.Length == 0)) lane.clips = clips;
        }

        /// <summary>A bed: a lane's loop and how loud it is at level 1.</summary>
        public void SetBed(string laneId, AudioClip loop, float volume)
        {
            FillEmptyLane(laneId, loop);
            if (_byId.TryGetValue(laneId, out var lane)) lane.baseVolume = volume;
        }

        public void SetSteps(AudioClip[] wood) { if (stepWood == null || stepWood.Length == 0) stepWood = wood; }

        /// <summary>Null: no breathing and no own footsteps, outside a round.</summary>
        public void SetBreathing(AudioClip loop)
        {
            if (breathingLoop == loop || _breath == null) return;
            breathingLoop = loop;
            _breath.Stop();
            _breath.clip = loop;
            if (loop != null) _breath.Play();
        }

        /// <summary>Head-locked one-shot.</summary>
        public void PlayFlat(AudioClip clip, float volume)
        {
            if (clip != null && _oneShot != null) { _oneShot.volume = 1f - _stopMute; _oneShot.PlayOneShot(clip, volume); }
        }

        /// <summary>One-shot at a world position on a spatial lane with wall-occlusion low-pass filtering.</summary>
        public void PlayAt(string laneId, Vector3 worldPos, float volume = 1f)
        {
            if (!LaneAllowed(laneId) || !_byId.TryGetValue(laneId, out var lane)) return;
            PlayFrom(PickClip(lane), worldPos, volume * lane.baseVolume * (kidMode && laneId == "grain" ? KidGrainScale : 1f), lane.spatial);
        }

        bool WallBlocks(Vector3 from, Vector3 to)
        {
            if (wallMask.value == 0) return false;
            Vector3 way = to - from;
            float dist = way.magnitude;
            if (dist <= 0.25f) return false;
            // End 0.15m before the source so sounds placed directly on the front face of a wall aren't self-occluded.
            return Physics.Linecast(from, from + way * ((dist - 0.15f) / dist), wallMask, QueryTriggerInteraction.Ignore);
        }

        /// <summary>One clip from a place in the room.</summary>
        public void PlayFrom(AudioClip clip, Vector3 worldPos, float volume, bool spatial = true)
        {
            if (clip == null) return;
            if (listener == null && Camera.main != null) listener = Camera.main.transform;
            bool blocked = spatial && listener != null && WallBlocks(listener.position, worldPos);

            float vol = Mathf.Clamp01(volume) * (1f - _silence) * (1f - _stopMute) *
                (blocked ? occlusionVolumeScale : 1f);

            EnsureSpatialOneShotPool();
            int idx = _spatialOneShotCursor;
            _spatialOneShotCursor = (_spatialOneShotCursor + 1) % _spatialOneShotPool.Length;
            ref SpatialOneShotVoice voice = ref _spatialOneShotPool[idx];
            if (voice.Source == null) return;

            voice.Spatial = spatial;
            voice.Source.transform.position = worldPos;
            voice.Source.spatialBlend = spatial ? 1f : 0f;
            voice.Source.volume = vol;
            if (voice.LowPass != null)
            {
                voice.LowPass.cutoffFrequency = blocked ? occludedCutoffHz : openCutoffHz;
            }
            voice.Source.Stop();
            voice.Source.clip = clip;
            voice.Source.Play();
        }

        /// <summary>
        /// Scare: muffle (low-pass) + volume duck ("deafen"), recovering over seconds. Rate-limited to &lt;= 3 Hz and
        /// halved in KID mode. Returns false when suppressed (rapidStrobe guard or ALL-STOP active).
        /// </summary>
        public bool Scare(float intensity01, float holdSeconds = 1.2f)
        {
            if (_stopMuteTarget > 0.5f) return false;
            float now = Time.unscaledTime;
            if (now - _lastScareAt < Safety.MinScareIntervalSeconds) return false;
            _lastScareAt = now;
            float k = Mathf.Clamp01(intensity01) * (kidMode ? KidScareScale : 1f);
            _scareDuckTarget = Mathf.Max(_scareDuckTarget, k);
            _scareHoldUntil = now + Mathf.Clamp(holdSeconds, 0.2f, 4f);
            if (!kidMode && deafenRing != null && k > 0.6f)
            {
                _ring.clip = deafenRing; _ring.volume = 0.15f * k; _ring.Play(); // soft, short; screamPunishment stays off
            }
            return true;
        }

        /// <summary>Gentle haptic: short, never twice in a row, and not while a scare still rings. KID=gentle means rarer.</summary>
        public void HapticPulse(long milliseconds = 60)
        {
            float gap = kidMode ? 2.5f : 0.6f;
            if (Time.unscaledTime - _lastHapticAt < gap || _scareDuck > 0.2f) return;
            if (!LaneAllowed("haptics")) return;
            _lastHapticAt = Time.unscaledTime;
            BadgeEditor.Buzz(milliseconds);
        }

        // =================================================================== update

        void Update()
        {
            if (AudioListener.pause) return; // a paused loop looks stopped and would start over
            float dt = Time.unscaledDeltaTime;
            float fade = kidMode ? Mathf.Max(KidMinFadeSeconds, 0.001f) : 0.6f; // KID dimming: slow-soft

            // scare envelope: instant attack, slow release
            if (Time.unscaledTime > _scareHoldUntil) _scareDuckTarget = 0f;
            _scareDuck = Mathf.MoveTowards(_scareDuck, _scareDuckTarget, dt * (_scareDuckTarget > _scareDuck ? 8f : 0.5f));
            _silence = Mathf.MoveTowards(_silence, _silenceTarget, dt / fade);
            _stopMute = Mathf.MoveTowards(_stopMute, _stopMuteTarget, dt / 0.35f);

            float master = (1f - 0.75f * _scareDuck) * (1f - _silence * 0.9f) * (1f - _stopMute * 0.85f);
            if (_listenerLowPass != null)
                _listenerLowPass.cutoffFrequency = Mathf.Lerp(openCutoffHz, scareMuffleCutoffHz, _scareDuck);

            if (Time.unscaledTime >= _nextOcclusionAt)
            {
                _nextOcclusionAt = Time.unscaledTime + 0.05f; // one spatial lane re-tested per 50 ms tick
                UpdateOcclusion();
            }

            for (int i = 0; i < lanes.Length; i++)
            {
                var lane = lanes[i];
                if (lane?.source == null) continue;
                bool allowed = LaneAllowed(lane.id);
                float target = allowed ? lane.level * lane.baseVolume : 0f;
                if (kidMode && lane.id == "grain") target *= KidGrainScale;   // KID grain 'light'
                if (lane.spatial) target *= Mathf.Lerp(1f, occlusionVolumeScale, lane.occlusion);
                lane.currentVolume = Mathf.MoveTowards(lane.currentVolume, target * master, dt / fade);
                lane.source.volume = lane.currentVolume;
                if (lane.loop && lane.source.clip == null && lane.clips != null && lane.clips.Length > 0) lane.source.clip = lane.clips[0];
                if (lane.loop && lane.source.clip != null && !lane.source.isPlaying && lane.currentVolume > 0.001f) lane.source.Play();
                if (lane.lowPass != null)
                {
                    float want = Mathf.Lerp(openCutoffHz, occludedCutoffHz, lane.occlusion);
                    lane.lowPass.cutoffFrequency = Mathf.Lerp(lane.lowPass.cutoffFrequency, want, dt * 8f);
                }
            }

            UpdateBreathing(master, dt);
            UpdateFootsteps(master);
            UpdateBehindEar(dt);
        }

        void UpdateBehindEar(float dt)
        {
            if (_behindEar == null || _behindEarAge < 0f) return;
            _behindEarAge += dt;
            if (listener != null)
            {
                float u = Mathf.Clamp01(_behindEarAge / _behindEarDuration);
                float angle = Mathf.Lerp(-85f, 85f, u) * _behindEarSide;
                Vector3 back = Quaternion.Euler(0f, angle, 0f) * (-listener.forward);
                back.y = -0.05f;
                _behindEar.transform.position = listener.position + back.normalized * 0.32f;
            }
            if (_behindEarAge >= _behindEarDuration || !_behindEar.isPlaying) _behindEarAge = -1f;
        }

        bool LaneAllowed(string id)
        {
            if (_byId.TryGetValue(id, out var lane) && !lane.genreIndependent && !_genreLanes.Contains(id)) return false;
            if (id == "front-camera" && !_frontCamera) return false; // opt-in only
            return true;
        }

        void UpdateOcclusion()
        {
            if (listener == null || wallMask.value == 0 || lanes.Length == 0) return;

            if (_spatialOneShotPool != null)
            {
                for (int i = 0; i < _spatialOneShotPool.Length; i++)
                {
                    var voice = _spatialOneShotPool[i];
                    if (voice.Source == null || !voice.Spatial || !voice.Source.isPlaying || voice.LowPass == null) continue;
                    bool blocked = WallBlocks(listener.position, voice.Source.transform.position);
                    float wantCutoff = blocked ? occludedCutoffHz : openCutoffHz;
                    voice.LowPass.cutoffFrequency = Mathf.Lerp(voice.LowPass.cutoffFrequency, wantCutoff, 0.5f);
                }
            }

            for (int n = 0; n < lanes.Length; n++)
            {
                _occlusionCursor = (_occlusionCursor + 1) % lanes.Length;
                var lane = lanes[_occlusionCursor];
                if (lane?.source == null || !lane.spatial) continue;
                bool blocked = WallBlocks(listener.position, lane.source.transform.position);
                lane.occlusion = Mathf.MoveTowards(lane.occlusion, blocked ? 1f : 0f, 0.5f);
                return;
            }
        }

        void UpdateBreathing(float master, float dt)
        {
            if (_breath == null || breathingLoop == null) return;
            // calm: faint & slow; stressed: louder & faster. Close-mic = 2D, head-locked.
            float v = breathingVolume * Mathf.Lerp(0.35f, 1f, _stress) * master;
            _breath.volume = Mathf.MoveTowards(_breath.volume, v, dt * 0.5f);
            _breath.pitch = Mathf.Lerp(0.92f, 1.25f, _stress);
            if (!_breath.isPlaying) _breath.Play();
        }

        void UpdateFootsteps(float master)
        {
            if (listener == null) return;
            float now = Time.unscaledTime;
            var p = listener.position;
            var flat = new Vector3(p.x - _lastStepPos.x, 0f, p.z - _lastStepPos.z);
            _lastStepPos = p;
            if (flat.magnitude > 1f) { _stepAccum = 0f; _phantomExtraArmed = false; return; } // teleport / relocalise jump: no footstep burst

            // Fire any scheduled phantom echo step or the uncanny "one extra step after you stop".
            if (_phantomFollower && !kidMode && _phantomClip != null && _stopMute < 0.5f)
            {
                if (_phantomStepAt > 0f && now >= _phantomStepAt)
                {
                    _phantomStepAt = -1f;
                    Vector3 behind = p - Vector3.ProjectOnPlane(listener.forward, Vector3.up).normalized * 1.25f;
                    PlayFrom(_phantomClip, behind + Vector3.down * 1.1f, footstepVolume * _phantomIntensity * 0.65f, true);
                }
                if (_phantomExtraAt > 0f && now >= _phantomExtraAt)
                {
                    _phantomExtraAt = -1f;
                    _phantomExtraArmed = false;
                    Vector3 closeBehind = p - Vector3.ProjectOnPlane(listener.forward, Vector3.up).normalized * 0.85f;
                    PlayFrom(_phantomClip, closeBehind + Vector3.down * 1.1f, footstepVolume * _phantomIntensity * 0.85f, true);
                }
            }

            bool moving = breathingLoop != null && flat.magnitude >= 0.25f * Time.unscaledDeltaTime;
            if (!moving)
            {
                _phantomStoppedFor += Time.unscaledDeltaTime;
                if (_phantomFollower && _phantomExtraArmed && _phantomExtraAt < 0f && _phantomStoppedFor >= 0.22f)
                    _phantomExtraAt = now + 0.28f;
                return; // a hand that trembles does not walk
            }
            _phantomStoppedFor = 0f;
            _phantomExtraAt = -1f;
            _stepAccum += flat.magnitude;
            if (_stepAccum < strideMeters) return;
            _stepAccum -= strideMeters;
            if (!LaneAllowed("footsteps")) return;

            var surface = ProbeSurface(p);
            var set = surface == FootstepSurface.Tile ? stepTile : surface == FootstepSurface.Carpet ? stepCarpet
                    : surface == FootstepSurface.Concrete ? stepConcrete : stepWood;
            if (set == null || set.Length == 0) return;
            var clip = set[_rng.Next(set.Length)];
            _step.pitch = 0.94f + (float)_rng.NextDouble() * 0.12f;
            _step.PlayOneShot(clip, footstepVolume * master);
            if (_phantomFollower && !kidMode)
            {
                _phantomClip = clip;
                _phantomStepAt = now + 0.18f;
                _phantomExtraArmed = true;
            }
        }

        FootstepSurface ProbeSurface(Vector3 from)
        {
            if (Physics.Raycast(from, Vector3.down, out var hit, 2.5f, floorMask, QueryTriggerInteraction.Ignore))
            {
                string n = (hit.collider.sharedMaterial != null ? hit.collider.sharedMaterial.name : hit.collider.name).ToLowerInvariant();
                if (n.Contains("tile")) return FootstepSurface.Tile;
                if (n.Contains("carpet") || n.Contains("rug")) return FootstepSurface.Carpet;
                if (n.Contains("concrete") || n.Contains("stone")) return FootstepSurface.Concrete;
                if (n.Contains("wood") || n.Contains("floor")) return FootstepSurface.Wood;
            }
            return _surface; // AR floors have no collider: gameplay sets the surface per room via SetSurface
        }

        AudioClip PickClip(Lane lane)
        {
            bool named = !kidMode && lane.namedClips != null && lane.namedClips.Length > 0 && _rng.NextDouble() < 0.25; // KID.nameCalling=false
            var pool = named ? lane.namedClips : lane.clips;
            return pool != null && pool.Length > 0 ? pool[_rng.Next(pool.Length)] : null;
        }

        // =================================================================== ALL-STOP + music guard

        void OnAllStop(MinotaurAllStopEvent e) { _stopMuteTarget = 1f; _scareDuckTarget = 0f; }
        void OnResumed(MinotaurResumedEvent e) { _stopMuteTarget = 0f; }

        void OnSceneLoaded(Scene s, LoadSceneMode m) { EnforceNoMusic(); }

        /// <summary>Strictly zero music during gameplay: stop any source that is clearly music (name or mixer group).</summary>
        public void EnforceNoMusic()
        {
            foreach (var src in FindObjectsOfType<AudioSource>(true))
            {
                if (src == null || src.transform.IsChildOf(transform)) continue;
                string n = src.name.ToLowerInvariant();
                string g = src.outputAudioMixerGroup != null ? src.outputAudioMixerGroup.name.ToLowerInvariant() : "";
                string c = src.clip != null ? src.clip.name.ToLowerInvariant() : "";
                if (n.Contains("music") || g.Contains("music") || c.Contains("music") || c.Contains("bgm"))
                {
                    src.Stop(); src.playOnAwake = false; src.enabled = false;
                }
            }
        }

        void EnsureSpatialOneShotPool()
        {
            if (_spatialOneShotPool != null && _spatialOneShotPool.Length == SpatialOneShotPoolSize) return;
            _spatialOneShotPool = new SpatialOneShotVoice[SpatialOneShotPoolSize];
            for (int i = 0; i < SpatialOneShotPoolSize; i++)
            {
                var go = new GameObject("SpatialOneShot_" + i);
                go.transform.SetParent(transform, false);
                var src = go.AddComponent<AudioSource>();
                src.playOnAwake = false;
                src.loop = false;
                src.spatialBlend = 1f;
                src.rolloffMode = AudioRolloffMode.Logarithmic;
                src.minDistance = 1f;
                src.maxDistance = 14f;
                src.volume = 0f;
                var lp = go.AddComponent<AudioLowPassFilter>();
                lp.cutoffFrequency = openCutoffHz;
                _spatialOneShotPool[i] = new SpatialOneShotVoice { Source = src, LowPass = lp, Spatial = true };
            }
        }

        AudioSource MakeSource(string name, bool loop, float vol)
        {
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            var s = go.AddComponent<AudioSource>();
            s.playOnAwake = false; s.loop = loop; s.spatialBlend = 0f; s.volume = vol;
            return s;
        }

        // =================================================================== defaults (ids + genreIndependent mirror the sim)

        static Lane[] DefaultLanes()
        {
            // spatial = placed in the world; bed = looping head-locked; others are event-driven one-shots.
            Lane L(string id, bool spatial, bool loop, float vol, bool genreIndependent = true)
                => new Lane { id = id, spatial = spatial, loop = loop, baseVolume = vol, genreIndependent = genreIndependent };
            return new[]
            {
                L("grain", false, true, 0.25f),          // tape-hiss bed (bodycam "sensor" noise)
                L("fog", false, true, 0.30f),            // air/room tone bed (virtual fog only: SAFETY.realFog=false)
                L("light", true, true, 0.20f),           // electrical buzz that flickers with the light
                L("footsteps", false, false, 0.50f),     // driven by UpdateFootsteps (surface sets), not a bed
                L("whispers", true, false, 0.45f),       // spatial one-shots; named variants muted in KID
                L("rumble", false, true, 0.35f),         // low bed, always behind the 35 Hz high-pass (no infrasound)
                L("silence", false, false, 0.00f),       // the drop-out itself: see SetSilence
                L("mirrors", true, false, 0.30f),        // shimmer one-shots at mirror landmarks
                L("house", true, false, 0.40f),          // creaks/settling at room nodes
                L("haptics", false, false, 0.00f),       // no audio: HapticPulse()
                L("tv", true, true, 0.35f, false),       // genreIndependent:false -> needs EnableGenreLane("tv")
                L("front-camera", false, false, 0.30f),  // opt-in self-view cue; SAFETY.secretRecording=false (no mic, ever)
            };
        }
    }
}
