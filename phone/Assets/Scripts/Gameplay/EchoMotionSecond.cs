using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// The second half of the apparition repertoire. Sample directly by normalized time:
    /// no mutable state, so late snapshots and pauses can seek to the same performance.
    /// Coordinates are hip-relative in metres; the positive X side is the figure's left.
    /// </summary>
    public static class EchoMotionSecond
    {
        public static bool Sample(int id, float t, ref EchoPose p)
        {
            t = Mathf.Clamp01(t);
            if (id < 226 || id > 500) return false;
            if (id < 251) return Horror(id, t, ref p);
            if (id < 276) return Impact(id, t, ref p);
            if (id < 326) return Fate(id, t, ref p);
            if (id < 362) return Object(id, t, ref p);
            if (id < 376) return Stealth(id, t, ref p);
            if (id < 401) return Emotion(id, t, ref p);
            if (id < 431) return Affliction(id, t, ref p);
            if (id < 452) return Unnatural(id, t, ref p);
            if (id < 476) return Ritual(id, t, ref p);
            return Transition(id, t, ref p);
        }

        static Vector3 V(float x, float y, float z) => new Vector3(x, y, z);
        static float Wave(float turns) => Mathf.Sin(2 * Mathf.PI * turns);
        static float Step(float t, float a, float b) => Mathf.SmoothStep(0, 1, (t - a) / (b - a));
        static float Pulse(float t, float a, float peak, float b) => Step(t, a, peak) - Step(t, peak, b);
        static float Lift(float x) => Mathf.Max(0, x);
        static float Arc(float x) => 4 * x * (1 - x);

        static void Hands(ref EchoPose p, float width, float y, float z, float blend = 1)
        {
            p.lHand = Vector3.Lerp(p.lHand, V(width, y, z), blend);
            p.rHand = Vector3.Lerp(p.rHand, V(-width, y, z), blend);
        }

        // Hip drop is countered at planted feet, leaving knee bend for the IK pass.
        static void Sink(ref EchoPose p, float drop, float spread = 0)
        {
            p.root.y -= drop;
            p.lFoot += V(spread, drop, 0);
            p.rFoot += V(-spread, drop, 0);
        }

        static void Stride(ref EchoPose p, float cycles, float length, float rise, float swing)
        {
            float s = Wave(cycles), c = Wave(cycles + .25f);
            p.lFoot += V(0, rise * Lift(c), length * s);
            p.rFoot += V(0, rise * Lift(-c), -length * s);
            p.lHand.z -= swing * s;
            p.rHand.z += swing * s;
            p.spine.y -= 10 * s;
            p.root.x += .048f * c;
        }

        static void Collapse(ref EchoPose p, float k, float pitch)
        {
            p.root.y = -.76f * k * k;
            p.turn.x = pitch * k;
            p.head.x = -pitch * .21f * Arc(k);
            Hands(ref p, .52f, .23f, 0, k);
            p.lFoot.z *= 1 - k;
            p.rFoot.z *= 1 - k;
        }

        static void Curl(ref EchoPose p, float k)
        {
            p.spine.x = 42 * k;
            p.head.x = 35 * k;
            Hands(ref p, .18f, .1f, .46f, k);
            p.lFoot = Vector3.Lerp(p.lFoot, V(.16f, -.26f, .21f), k);
            p.rFoot = Vector3.Lerp(p.rFoot, V(-.16f, -.22f, .16f), k);
        }

        static void Crawl(ref EchoPose p, float t, float k)
        {
            float s = Wave(t), c = Wave(t + .25f);
            p.root.y = -.69f * k;
            p.turn.x = 78 * k;
            p.head.x = -54 * k;
            p.lHand = Vector3.Lerp(p.lHand, V(.29f, .62f - .18f*s, .34f - .09f*Lift(-c)), k);
            p.rHand = Vector3.Lerp(p.rHand, V(-.29f, .62f + .18f*s, .34f - .09f*Lift(c)), k);
            p.lFoot = Vector3.Lerp(p.lFoot, V(.19f, -.62f + .17f*s, .075f), k);
            p.rFoot = Vector3.Lerp(p.rFoot, V(-.19f, -.62f - .17f*s, .075f), k);
        }

        static bool Horror(int id, float t, ref EchoPose p)
        {
            float k = Step(t, .06f, .73f), s = Wave(t), j = Wave(9*t);
            switch (id)
            {
                case 226: // horr_head_tilt_slow
                    p.head.z = 51 * k;
                    p.head.y = -18 * k;
                    break;
                case 227: // horr_head_snap_180
                    p.head.y = -16 * Step(t, 0, .33f) + 196 * Step(t, .36f, .43f);
                    p.head.z = 14 * Pulse(t, .36f, .44f, .6f);
                    break;
                case 228: // horr_head_twitch_loop
                    p.head = V(9 * Wave(6*t), 26 * j * Lift(Wave(3*t)), 12 * Wave(13*t));
                    break;
                case 229: // horr_body_convulse_jitter
                    p.spine = V(12 + 17 * j, 11 * Wave(7*t), 13 * Wave(14*t));
                    p.head.x = -26 * Wave(11*t);
                    Hands(ref p, .4f + .16f*j, .16f + .25f*Wave(8*t), .24f);
                    Sink(ref p, .13f + .08f * j);
                    break;
                case 233: // horr_freeze_statue_pose
                    k = Step(t, 0, .24f);
                    p.spine.y = -38 * k;
                    p.head.y = 34 * k;
                    Hands(ref p, .42f, .72f, .33f, k);
                    p.lHand.y -= .36f * k;
                    break;
                case 235: // horr_roar_intimidate
                    k = Pulse(t, .16f, .38f, .95f);
                    p.spine.x = 26 * k - 17 * Pulse(t, 0, .14f, .24f);
                    p.head.x = -42 * k;
                    Hands(ref p, .65f, .24f, .15f, k);
                    Sink(ref p, .12f * k, .1f * k);
                    break;
                case 236: // horr_laugh_manic
                    p.spine.x = -15 + 10 * Wave(6*t);
                    p.head.x = -23 - 11*j;
                    Hands(ref p, .16f, .23f, .14f);
                    p.root.y = .033f * Wave(6*t);
                    break;
                case 237: // horr_cry_cover_face
                    k = Step(t, 0, .3f);
                    p.head.x = 21 * k;
                    p.spine.x = (18 + 3*Wave(5*t)) * k;
                    Hands(ref p, .075f, .64f, .39f, k);
                    break;
                case 238: // horr_scratch_walls_or_self
                    p.lHand = V(.29f, .61f, .55f);
                    p.rHand = V(-.15f + .12f*s, .57f + .26f*Wave(3*t), .57f);
                    p.spine.x = 12;
                    p.head.z = -16 * s;
                    break;
                case 239: // horr_sniff_air_track
                    p.head = V(-22 + 7 * Wave(5*t), 60 * s, 0);
                    p.spine.y = 19 * s;
                    p.spine.x = 13;
                    break;
                case 240: // horr_listen_ear_tilt
                    p.head = V(0, -29*k, -27*k);
                    p.lHand = Vector3.Lerp(p.lHand, V(.19f, .76f, .045f), k);
                    p.spine.z = -12*k;
                    break;
                case 241: // horr_point_accusing_slow
                    p.rHand = Vector3.Lerp(p.rHand, V(-.14f, .66f, .69f), k);
                    p.spine.y = 16*k;
                    p.head.y = -16*k;
                    break;
                case 242: // horr_beckon_come_here
                    p.rHand = V(-.18f, .59f + .13f*Wave(3*t), .46f + .16f*Wave(3*t+.25f));
                    p.head.z = 16;
                    break;
                case 243: // horr_shush_finger_lips
                    p.rHand = Vector3.Lerp(p.rHand, V(-.01f, .73f, .16f), Step(t, .05f, .43f));
                    p.head.x = 8 * Pulse(t, .38f, .55f, .9f);
                    break;
                case 244: // horr_crab_walk_inverted
                    p.turn.x = -85;
                    p.root = V(.72f*(t-.5f), -.55f + .035f*Wave(4*t), 0);
                    p.head.x = 57;
                    Hands(ref p, .4f, .54f, -.42f);
                    p.lHand.x += .12f*Wave(2*t);
                    p.rHand.x -= .12f*Wave(2*t);
                    p.lFoot = V(.32f - .14f*Wave(2*t), -.49f, -.32f);
                    p.rFoot = V(-.32f + .14f*Wave(2*t), -.49f, -.32f);
                    break;
                case 245: // horr_bridge_backbend_rise
                    p.turn.x = -90 + 35*k;
                    p.root.y = -.74f + .49f*k;
                    p.spine.x = -67*k;
                    p.head.x = -28*k;
                    Hands(ref p, .32f, .54f, -.16f - .34f*k);
                    p.lFoot = V(.18f, -.63f, -.16f - .14f*k);
                    p.rFoot = V(-.18f, -.63f, -.16f - .14f*k);
                    break;
                case 246: // horr_joint_pop_contort
                    p.spine.z = 36*Step(t, .07f, .17f) - 62*Step(t, .6f, .71f);
                    p.head.z = -65*Step(t, .27f, .34f);
                    p.rHand = V(-.35f, -.1f + .91f*Step(t, .42f, .5f), -.33f);
                    break;
                case 247: // horr_hang_limp_puppet
                    p.root = V(.09f*s, .29f + .04f*Wave(2*t), 0);
                    p.turn.z = 9*s;
                    p.head.x = 43;
                    p.lHand.y = -.18f;
                    p.rFoot.y += .11f;
                    break;
                case 248: // horr_stare_unblinking_lean
                    p.spine.x = 29*k;
                    p.head.x = -25*k;
                    p.root.z = .13f*k;
                    break;
                case 250: // horr_vanish_step_back_dark
                    p.root.z = -.59f*k;
                    p.lFoot.z += .19f*s;
                    p.rFoot.z -= .19f*s;
                    p.alpha = 1 - Step(t, .37f, .95f);
                    break;
                default: return false;
            }
            return true;
        }

        static bool Impact(int id, float t, ref EchoPose p)
        {
            float hit = Pulse(t, .07f, .16f, .62f), k = Step(t, .12f, .59f);
            float s = Wave(2*t), j = Wave(11*t);
            switch (id)
            {
                case 251: // hit_flinch_head
                    p.head = V(-38*hit, 35*hit, 8*hit);
                    p.spine.x = -9*hit;
                    break;
                case 252: // hit_flinch_chest
                    p.spine.x = -24*hit;
                    p.rHand = Vector3.Lerp(p.rHand, V(.09f,.44f,.11f), k);
                    break;
                case 253: // hit_flinch_gut
                    p.spine.x = 46*hit;
                    p.head.x = 14*hit;
                    Hands(ref p, .08f, .19f, .31f, hit);
                    Sink(ref p, .19f*hit);
                    break;
                case 254: // hit_flinch_left_arm
                case 255: // hit_flinch_right_arm
                    float side = id == 254 ? 1 : -1;
                    p.spine.y = 28*side*hit;
                    p.head.y = 31*side*hit;
                    if (side > 0) p.lHand += V(.29f,.45f,-.34f)*hit;
                    else p.rHand += V(-.29f,.45f,-.34f)*hit;
                    break;
                case 256: // hit_flinch_legs
                    Sink(ref p, .35f*hit);
                    p.lFoot += V(.13f,.28f,-.29f)*hit;
                    p.spine.z = 18*hit;
                    Hands(ref p, .68f, .38f, .14f, hit);
                    break;
                case 257: // hit_stagger_back_light
                case 258: // hit_stagger_back_heavy
                    bool heavy = id == 258;
                    p.root.z = -(heavy ? .68f : .31f)*k;
                    p.spine.x = -(heavy ? 31 : 14)*hit;
                    Stride(ref p, (heavy ? 2 : 1)*k, -.19f, .12f*Arc(k), .22f);
                    p.head.x = 17*Pulse(t,.19f,.34f,.69f);
                    break;
                case 259: // hit_stagger_side_left
                case 260: // hit_stagger_side_right
                    float sign = id == 259 ? 1 : -1;
                    p.root.x = .48f*sign*k;
                    p.spine.z = -26*sign*hit;
                    p.lFoot.x += sign > 0 ? .23f*hit : -.14f*hit;
                    p.rFoot.x += sign < 0 ? -.23f*hit : .14f*hit;
                    p.head.z = 14*sign*Pulse(t,.15f,.34f,.82f);
                    break;
                case 261: // hit_spin_around_impact
                    p.turn.y = 360*k;
                    p.spine.z = 21*hit;
                    Hands(ref p, .75f,.4f,.1f,Arc(k));
                    break;
                case 262: // hit_knockback_slide
                    p.root.z = -.84f*k;
                    Sink(ref p, .26f*k);
                    p.lFoot.z += .34f*k;
                    p.rFoot.z -= .33f*k;
                    p.spine.x = -16*hit;
                    break;
                case 263: // hit_knockdown_back
                case 264: // hit_knockdown_front
                    Collapse(ref p, k, id == 263 ? -90 : 90);
                    p.root.z = (id == 263 ? -.49f : .49f)*k;
                    p.root.y += .13f*Pulse(t,.58f,.67f,.79f);
                    p.head.z = -18*k;
                    break;
                case 265: // hit_launch_airborne_up
                    p.root.y = .79f*Arc(k);
                    p.turn.x = -41*Arc(k);
                    Hands(ref p, .58f,.2f,.08f, Arc(k));
                    p.rFoot.y += .27f*Arc(k);
                    break;
                case 267: // hit_bounce_ground
                    p.turn.x = -90;
                    p.root.y = -.74f + .42f*Arc(Step(t,0,.49f)) + .17f*Arc(Step(t,.49f,.79f)) + .05f*Arc(Step(t,.79f,1));
                    p.spine.x = 17*Wave(3*t);
                    Hands(ref p,.43f,.04f,.08f);
                    break;
                case 268: // hit_stun_dazed_loop
                    p.root.x = .11f*s;
                    p.spine.z = -12*s;
                    p.head = V(18*Wave(2*t+.25f), 15*s, 23*Wave(3*t));
                    break;
                case 269: // hit_blind_rub_eyes
                    Hands(ref p,.065f,.78f,.15f);
                    p.lHand.y += .045f*Wave(6*t);
                    p.rHand.y -= .045f*Wave(6*t);
                    p.head.x = 8;
                    break;
                case 270: // hit_deafen_cover_ears
                    Hands(ref p,.15f,.74f,.07f,Step(t,0,.2f));
                    p.head.x = 14*k;
                    Sink(ref p,.16f*k);
                    break;
                case 271: // hit_electrocute_shake_loop
                    Hands(ref p,.62f+.08f*j,.75f+.15f*Wave(16*t),.23f);
                    p.spine = V(-13 + 6*j, 13*Wave(16*t), 7*j);
                    p.head.x = -27+13*j;
                    break;
                case 272: // hit_burn_flail_loop
                    p.lHand = V(.47f + .2f*Wave(4*t), .49f+.53f*Wave(4*t+.25f), .25f);
                    p.rHand = V(-.43f-.22f*Wave(5*t), .49f+.53f*Wave(5*t+.25f), .23f);
                    p.turn.y = 47*s;
                    Stride(ref p, 3*t,.13f,.2f,.07f);
                    break;
                case 273: // hit_freeze_shiver_lock
                    j *= 1-Step(t,.44f,.61f);
                    p.spine.y = 11*j;
                    p.head.z = 8*j;
                    Hands(ref p,.37f,.56f+.07f*j,.44f);
                    break;
                case 274: // hit_poison_cough_hunch
                    float cough = Pulse(t,.04f,.16f,.36f) + Pulse(t,.37f,.46f,.87f);
                    p.spine.x = 36*cough;
                    p.head.x = 22*cough;
                    p.rHand = V(0,.65f-.17f*cough,.24f+.34f*cough);
                    p.lHand = V(.06f,.15f,.27f);
                    break;
                case 275: // hit_getup_from_back
                    Collapse(ref p, 1-Step(t,.16f,.93f),-90);
                    p.spine.x = 43*Pulse(t,.1f,.5f,.97f);
                    p.lFoot.z += .34f*Arc(k);
                    p.rHand.z -= .3f*Arc(k);
                    break;
                default: return false;
            }
            return true;
        }

        static bool Fate(int id, float t, ref EchoPose p)
        {
            float k = Step(t,.09f,.8f), s = Wave(t), fall = Step(t,.14f,.62f);
            switch (id)
            {
                case 276: // death_collapse_knees
                    Sink(ref p,.49f*fall,.06f*fall);
                    p.lFoot.z -= .44f*fall;
                    p.rFoot.z -= .44f*fall;
                    p.spine.x = 42*Step(t,.41f,.79f);
                    p.head.x = 31*fall;
                    break;
                case 277: // death_fall_backward
                case 278: // death_fall_forward
                    Collapse(ref p, fall, id == 277 ? -90 : 90);
                    p.root.z = (id == 277 ? -.72f : .72f)*fall;
                    p.lHand.y += .38f*Pulse(t,.12f,.36f,.64f);
                    break;
                case 279: // death_fly_back_blast
                    Collapse(ref p, fall, -93);
                    p.root.z = -.91f*fall;
                    p.root.y += .38f*Arc(fall);
                    Hands(ref p,.74f,.48f,.11f,Arc(fall));
                    break;
                case 281: // death_clutch_throat_drop
                    Hands(ref p,.075f,.63f,.18f,Step(t,0,.18f));
                    p.head.x = -26*fall;
                    Sink(ref p,.55f*Step(t,.4f,.82f));
                    p.turn.z = 32*Step(t,.66f,1);
                    break;
                case 283: // death_curl_and_still
                    Curl(ref p,fall);
                    p.turn.z = 90*fall;
                    p.root.y = -.7f*fall*fall;
                    break;
                case 284: // death_airborne_plummet
                    p.root.y = .7f - 1.47f*Step(t,.09f,.44f);
                    p.turn.x = 90*Step(t,.04f,.41f);
                    Hands(ref p,.62f,.79f,.09f,fall);
                    break;
                case 285: // death_crawl_final_reach
                    Crawl(ref p,.24f*fall,1);
                    p.lHand.y += .52f*k;
                    p.root.z = .27f*k;
                    p.head.x += 47*Step(t,.51f,.82f);
                    p.spine.z = -13*fall;
                    break;
                case 286: // revive_sit_up_stiff
                    p.root.y = -.77f;
                    p.turn.x = -90;
                    p.spine.x = 90*Step(t,.31f,.52f);
                    Hands(ref p,.24f,.81f,.52f,k);
                    break;
                case 287: // revive_push_up_floor
                    Crawl(ref p,0,1-k);
                    Sink(ref p,.28f*Arc(k));
                    p.rFoot.z += .37f*Arc(k);
                    break;
                case 288: // revive_snap_limbs_straight
                    Curl(ref p,1-Step(t,.33f,.44f));
                    p.root.y = -.51f + .56f*Step(t,.29f,.5f);
                    Hands(ref p,.76f,.58f,0,Pulse(t,.39f,.49f,.83f));
                    p.head.x -= 23*Pulse(t,.42f,.56f,.9f);
                    break;
                case 289: // revive_levitate_rise
                    p.root.y = -.74f + 1.05f*k;
                    p.turn.x = -90*(1-Step(t,.35f,.91f));
                    Hands(ref p,.51f,.05f,.04f,k);
                    p.head.x = -31*Arc(k);
                    break;
                case 294: // mut_grow_scale_roar
                    p.scale = 1 + .35f*k;
                    p.root.y = .33f*k;
                    p.head.x = -43*Pulse(t,.3f,.72f,.99f);
                    Hands(ref p,.72f,.56f,.14f,k);
                    break;
                case 295: // mut_shrink_hunch_compact
                    p.scale = 1-.4f*k;
                    p.root.y = -.42f*k;
                    p.spine.x = 39*k;
                    Hands(ref p,.11f,.34f,.36f,k);
                    break;
                case 299: // mut_merge_absorb_pose
                    Hands(ref p,.66f-.59f*k,.51f,.32f-.13f*k);
                    p.spine.x = 13*s;
                    p.prop = EchoProp.Orb;
                    p.propOffset = V(.66f-.59f*k,0,.36f*(1-k));
                    p.scale = 1 + .13f*Step(t,.64f,.8f);
                    break;
                default: return false;
            }
            return true;
        }

        static bool Object(int id, float t, ref EchoPose p)
        {
            float k = Step(t,.09f,.68f), s = Wave(t), c = Wave(t+.25f), ring = Wave(4*t);
            switch (id)
            {
                case 326: // obj_hold_lantern_high
                    p.prop = EchoProp.Lantern;
                    p.rHand = V(-.38f+.12f*s,.47f+.53f*k,.35f);
                    p.propAngles.z = 11*Wave(2*t);
                    p.head = V(-15*k, -34+14*s, 0);
                    break;
                case 327: // obj_hold_candle_shield_flame
                    p.prop = EchoProp.Candle;
                    p.rHand = V(-.11f,.36f+.03f*s,.36f);
                    p.lHand = V(.03f,.55f+.03f*s,.42f+.07f*c);
                    p.head.x = 24;
                    break;
                case 328: // obj_hold_flashlight_sweep
                    p.prop = EchoProp.Light;
                    p.rHand = V(-.21f+.38f*s,.46f+.11f*c,.46f);
                    p.propAngles = V(90-19*c, 54*s,0);
                    p.head.y = 49*s;
                    break;
                case 329: // obj_hold_phone_record
                    p.prop = EchoProp.Phone;
                    p.rHand = V(-.18f+.22f*s,.65f,.49f);
                    p.head.y = 26*s;
                    p.propAngles.y = 29*s;
                    p.spine.y = 8*s;
                    break;
                case 330: // obj_hold_book_read_loop
                    p.prop = EchoProp.Book;
                    p.rHand = V(-.07f,.34f,.32f);
                    p.lHand = V(.15f-.17f*Pulse(t,.55f,.69f,.88f),.39f+.11f*Arc(k),.34f);
                    p.head = V(31,-10*c,0);
                    p.propAngles.x = 31;
                    break;
                case 337: // obj_bell_ring_hand
                    p.prop = EchoProp.Bell;
                    p.rHand = V(-.4f,.52f+.15f*ring,.41f);
                    p.propAngles.x = 43*ring;
                    break;
                case 338: // obj_incense_wave_smoke
                    p.prop = EchoProp.Incense;
                    p.rHand = V(-.18f+.29f*s,.53f+.13f*Wave(2*t),.42f);
                    p.propAngles.z = -36*s;
                    p.head.y = 19*s;
                    break;
                case 339: // obj_salt_pour_line
                    p.prop = EchoProp.Salt;
                    p.rHand = V(-.56f+.87f*k,.1f+.03f*ring,.49f);
                    p.propAngles.z = -139*Pulse(t,.02f,.25f,1);
                    p.head.x = 27;
                    p.spine.x = 18;
                    break;
                case 342: // obj_bottle_uncork_drink
                    float sip = Pulse(t,.28f,.66f,.98f);
                    p.prop = EchoProp.Bottle;
                    p.rHand = V(-.06f,.29f+.46f*sip,.23f+.12f*sip);
                    p.lHand = V(.05f+.24f*k,.47f+.16f*Pulse(t,.11f,.26f,.52f),.25f);
                    p.head.x = 23-48*sip;
                    p.propAngles.x = -112*sip;
                    break;
                case 343: // obj_bottle_pour_out
                    p.prop = EchoProp.Bottle;
                    p.rHand = V(-.53f,.33f-.19f*k,.34f);
                    p.propAngles.z = 127*k;
                    p.head = V(29,-29,0);
                    break;
                case 344: // obj_relic_raise_ward
                    p.prop = EchoProp.Relic;
                    p.rHand = V(-.06f,.27f+.61f*k,.2f+.25f*k);
                    p.lHand = p.rHand + V(.11f,-.13f,0);
                    p.spine.x = -8*Arc(k);
                    break;
                case 346: // obj_inspect_close_rotate
                    p.prop = EchoProp.Stone;
                    p.rHand = V(-.13f,.57f+.09f*c,.37f);
                    p.propAngles = V(44*s,320*t,0);
                    p.head = V(19,-17,15*s);
                    break;
                case 347: // obj_pocket_stow_item
                case 348: // obj_pocket_pull_item
                    if (id == 347) k = 1-k;
                    p.rHand = V(-.19f-.15f*Arc(k),-.03f+.45f*k,.09f+.31f*k);
                    if (k > .08f) p.prop = EchoProp.Relic;
                    p.head = V(34-11*k,-23,0);
                    break;
                case 350: // obj_drop_clatter_shock
                    p.prop = EchoProp.Stone;
                    p.rHand = V(-.26f,.42f+.19f*k,.37f);
                    float drop = Mathf.Clamp01((t-.17f)/.39f);
                    p.propOffset = V(-.23f*drop,-1.45f*drop*drop+.14f*Pulse(t,.56f,.63f,.76f),.07f*drop);
                    p.propAngles.x = 410*drop;
                    p.head.x = 39*k;
                    p.spine.x = -14*Pulse(t,.54f,.62f,.91f);
                    break;
                default: return false;
            }
            return true;
        }

        static bool Stealth(int id, float t, ref EchoPose p)
        {
            float k = Step(t,.04f,.61f);
            switch (id)
            {
                case 362: // stl_hold_breath_still
                    float inhale = Step(t,.02f,.22f)-Step(t,.77f,1);
                    p.spine.x = -9*inhale;
                    p.root.y = .04f*inhale;
                    Hands(ref p,.14f,.36f,.16f);
                    break;
                case 363: // stl_cover_mouth_quiet
                    p.rHand = Vector3.Lerp(p.rHand,V(.06f,.71f,.19f),k);
                    p.head.y = 29*Wave(t);
                    Sink(ref p,.09f*k);
                    break;
                case 364: // stl_tiptoe_forward_slow
                case 365: // stl_tiptoe_backward_slow
                    float d = id == 364 ? 1 : -1;
                    Sink(ref p,.07f);
                    Hands(ref p,.38f,.33f,.32f);
                    Stride(ref p,1.35f*t,.18f*d,.12f,.16f);
                    p.root.z = d*.51f*t;
                    p.spine.x = 15;
                    break;
                case 366: // stl_freeze_mid_step
                    k = Mathf.Min(t,.32f);
                    Stride(ref p,1.7f*k,.3f,.21f,.31f);
                    p.root.z = .72f*k;
                    p.head.y = -42*Step(t,.22f,.32f);
                    break;
                case 367: // stl_look_over_shoulder
                    p.spine.y = 47*k;
                    p.head.y = 79*k;
                    p.head.z = 12*k;
                    break;
                case 369: // stl_ear_press_floor
                    Crawl(ref p,0,1);
                    p.head = V(-7,85*k,0);
                    p.spine.x = 24*k;
                    p.root.y -= .06f*k;
                    break;
                case 370: // stl_crawl_silent_low
                    Crawl(ref p,1.65f*t,1);
                    p.root.z = .57f*t;
                    p.root.x = .064f*Wave(1.65f*t);
                    break;
                case 371: // stl_blend_shadow_hunch
                    Sink(ref p,.36f*k);
                    p.spine.x = 46*k;
                    p.turn.y = -62*k;
                    p.alpha = 1-.78f*k;
                    break;
                case 374: // stl_signal_stop_hand
                    p.lHand = Vector3.Lerp(p.lHand,V(.3f,.78f,.51f),Step(t,.12f,.31f));
                    p.spine.y = -18*k;
                    p.head.y = 18*k;
                    break;
                case 375: // stl_signal_follow_wave
                    p.turn.y = -107;
                    p.head.y = 73;
                    p.lHand = V(.56f,.64f+.21f*Wave(2*t),.29f*Wave(2*t+.25f));
                    break;
                default: return false;
            }
            return true;
        }

        static bool Emotion(int id, float t, ref EchoPose p)
        {
            float k = Step(t,.05f,.69f), s = Wave(t), w = Wave(3*t), j = Wave(10*t);
            switch (id)
            {
                case 376: // emo_fear_step_back
                    p.root.z = -.38f*k;
                    p.rFoot.z -= .29f*Arc(k);
                    p.spine.x = -19*k;
                    Hands(ref p,.22f,.56f,.29f,k);
                    break;
                case 377: // emo_fear_shiver_arms
                    p.spine.x = 16;
                    p.head.z = 8*j;
                    Hands(ref p,-.14f,.32f+.02f*j,.27f);
                    break;
                case 378: // emo_fear_hands_up_plead
                    Hands(ref p,.37f,.93f+.12f*w,.34f,k);
                    Sink(ref p,.23f*k);
                    p.head.x = -22*k;
                    break;
                case 379: // emo_fear_glance_frantic
                    p.head.y = 68*Mathf.Clamp(2*w,-1,1);
                    p.spine.y = 24*Wave(3*t-.08f);
                    Sink(ref p,.08f);
                    break;
                case 380: // emo_panic_hyperventilate
                    p.spine.x = 18+6*Wave(6*t);
                    p.head.x = -11;
                    Hands(ref p,.11f,.43f+.04f*Wave(6*t),.27f);
                    break;
                case 381: // emo_panic_clutch_head
                    Hands(ref p,.14f,.83f,.19f,Step(t,.06f,.27f));
                    p.turn.y = 29*w;
                    p.spine.x = 9*k;
                    break;
                case 383: // emo_disgust_recoil_turn
                    p.spine = V(-17*k,38*k,9*k);
                    p.head.y = 41*k;
                    p.rHand += V(-.07f,.69f,.46f)*k;
                    break;
                case 384: // emo_anger_clench_fists
                    Hands(ref p,.39f-.18f*k,.04f+.25f*k,.24f);
                    p.head.x = 21*k;
                    p.spine.z = 2*j*k;
                    break;
                case 385: // emo_anger_stomp_foot
                    p.lFoot.y += .39f*Pulse(t,.08f,.38f,.45f);
                    Sink(ref p,.16f*Pulse(t,.4f,.49f,.81f));
                    p.spine.z = 14*s;
                    p.lHand.y += .65f*Arc(k);
                    break;
                case 387: // emo_taunt_throat_slash
                    p.rHand = V(.22f-.47f*k,.61f,.17f);
                    p.head.x = -17;
                    break;
                case 388: // emo_taunt_slow_clap
                    Hands(ref p,.045f+.39f*Mathf.Abs(Wave(1.5f*t+.25f)),.41f,.39f);
                    break;
                case 389: // emo_taunt_arms_wide_mock
                    Hands(ref p,.22f+.64f*k,.28f+.29f*k,.16f);
                    p.head.z = 22*k;
                    p.spine.x = -14*k;
                    break;
                case 390: // emo_curious_lean_in
                    p.spine.x = 22*k;
                    p.head = V(-16*k,14*s,27*k);
                    Hands(ref p,.22f,.02f,-.18f,k);
                    break;
                case 391: // emo_confused_scratch_head
                    p.lHand = V(.15f,.82f+.06f*Wave(5*t),-.03f);
                    p.head.z = 12*s;
                    break;
                case 392: // emo_nod_yes_slow
                    p.head.x = 12-22*Wave(1.5f*t+.25f);
                    break;
                case 393: // emo_shake_head_no
                    p.head.y = 44*Wave(1.7f*t);
                    break;
                case 394: // emo_shrug_shoulders
                    float shrug = Pulse(t,.08f,.43f,.89f);
                    Hands(ref p,.58f,.49f,.29f,shrug);
                    p.spine.x = -9*shrug;
                    p.head.z = 15*shrug;
                    break;
                case 395: // emo_wave_greeting_eerie
                    p.lHand = V(.4f+.23f*Wave(2*t),.94f+.05f*w,.16f);
                    p.head.z = -17;
                    break;
                case 396: // emo_bow_formal_mock
                    float bow = Pulse(t,.06f,.51f,.99f);
                    p.spine.x = 54*bow;
                    p.rHand = V(.13f,.39f-.19f*bow,.18f+.24f*bow);
                    p.lHand = V(.23f,.07f,-.21f);
                    break;
                case 397: // emo_salute_stiff
                    p.rHand = Vector3.Lerp(p.rHand,V(-.105f,.84f,.15f),Step(t,.08f,.24f)-Step(t,.77f,.94f));
                    p.head.y = -15*k;
                    break;
                case 398: // emo_sigh_slump_relief
                    p.spine.x = 17-23*Pulse(t,0,.34f,.89f);
                    p.head.x = 19*k;
                    p.root.y = -.075f*k;
                    break;
                case 399: // emo_wipe_sweat_brow
                    p.rHand = V(.17f-.42f*k,.82f,.17f);
                    p.head.z = -14*s;
                    break;
                case 400: // emo_pray_clasp_hands
                    Hands(ref p,.036f,.52f,.32f,k);
                    p.head.x = 27*k;
                    break;
                default: return false;
            }
            return true;
        }

        static bool Affliction(int id, float t, ref EchoPose p)
        {
            float k = Step(t,.07f,.72f), s = Wave(t), w = Wave(3*t), j = Wave(9*t);
            switch (id)
            {
                case 401: // stat_cold_rub_arms
                    Hands(ref p,-.18f,.38f,.21f);
                    p.lHand.y += .09f*w;
                    p.rHand.y -= .09f*w;
                    p.spine.x = 8;
                    break;
                case 402: // stat_cold_breath_huddle
                    Hands(ref p,.06f,.64f+.035f*Wave(2*t),.29f);
                    p.spine.x = 14;
                    p.head.x = 12+8*Wave(2*t);
                    Sink(ref p,.11f);
                    break;
                case 403: // stat_heat_fan_face
                    p.lHand = V(.18f,.56f+.18f*Wave(5*t),.32f+.08f*w);
                    p.head.x = -18;
                    break;
                case 404: // stat_smoke_cough_wave
                    p.spine.x = 14+17*Lift(w);
                    p.head.x = 17*Lift(w);
                    p.lHand = V(.27f+.31f*Wave(2*t),.61f,.52f);
                    p.rHand = V(0,.19f,.29f);
                    break;
                case 405: // stat_smoke_cover_nose
                    p.spine.y = -22*k;
                    p.lHand = V(-.02f,.75f,.17f);
                    p.head.z = 11*s;
                    p.rHand = V(-.56f,.28f,.44f);
                    break;
                case 406: // stat_light_blind_shield
                    p.head.y = 32*k;
                    p.head.x = -15*k;
                    p.rHand = Vector3.Lerp(p.rHand,V(.08f,.89f,.23f),Step(t,.05f,.24f));
                    p.spine.x = -16*k;
                    break;
                case 407: // stat_dark_grope_forward
                    Hands(ref p,.29f,.55f,.46f);
                    p.lHand.z += .19f*s;
                    p.rHand.z -= .19f*s;
                    Stride(ref p, t,.16f,.1f,.02f);
                    p.root.z = .33f*t;
                    break;
                case 408: // stat_heavy_slow_trudge
                    Stride(ref p,1.24f*t,.19f,.08f,.18f);
                    p.root.z = .45f*t;
                    p.spine.x = 31;
                    p.head.x = 13;
                    Sink(ref p,.18f+.052f*Wave(2.48f*t));
                    break;
                case 409: // stat_slip_lose_balance
                    float slip = Pulse(t,.09f,.36f,.91f);
                    Sink(ref p,.33f*slip);
                    p.lFoot.z += .52f*slip;
                    p.spine.x = -26*slip;
                    Hands(ref p,.69f,.77f,.13f,slip);
                    break;
                case 412: // stat_wind_lean_against
                    p.turn.z = 16+6*w;
                    p.root.x = -.26f-.08f*w;
                    p.lHand = V(.41f,.83f,.29f);
                    p.lFoot.y -= .04f;
                    p.rFoot.y += .08f;
                    p.head.z = -11;
                    break;
                case 413: // stat_quake_wide_stance
                    Sink(ref p,.2f+.05f*j,.23f);
                    Hands(ref p,.73f,.43f+.09f*j,.12f);
                    p.root.x = .06f*Wave(7*t);
                    p.head.z = 9*j;
                    break;
                case 414: // stat_dizzy_sway_loop
                    p.spine = V(17*Wave(t+.25f),0,25*s);
                    p.head.z = 27*Wave(t+.14f);
                    Hands(ref p,.53f,.19f,.27f);
                    break;
                case 415: // stat_nausea_hunch_gag
                    p.spine.x = 15+37*k;
                    p.head.x = 11*w;
                    p.rHand = V(0,.49f-.13f*k,.4f+.26f*k);
                    p.lHand = V(.02f,.09f,.21f);
                    break;
                case 416: // stat_bleed_clutch_wound
                    p.spine.z = -22*k;
                    p.rHand = Vector3.Lerp(p.rHand,V(.19f,.21f,.16f),k);
                    p.head.x = 24*k;
                    Sink(ref p,.12f*k);
                    break;
                case 417: // stat_limp_severe_drag
                    Stride(ref p,1.6f*t,.18f,.13f,.14f);
                    p.rFoot = V(-.23f,-.78f,-.22f+.1f*Wave(1.6f*t));
                    p.root.z = .32f*t;
                    p.spine.z = 22+12*Wave(1.6f*t);
                    Sink(ref p,.14f);
                    break;
                case 418: // stat_exhaust_hands_knees
                    Sink(ref p,.12f);
                    Hands(ref p,.19f,-.27f,.31f);
                    p.spine.x = 57+4*w;
                    p.head.x = 19;
                    break;
                case 419: // stat_sleep_slump_nod
                    p.spine.x = 19*k;
                    p.head.x = 43*Pulse(t,0,.68f,.76f) + 21*Step(t,.8f,1);
                    p.head.z = 14*k;
                    break;
                case 420: // stat_possess_arch_back
                    p.spine.x = -58*k;
                    p.head.x = -49*k;
                    Hands(ref p,.48f,.2f,-.37f,k);
                    p.root.y = .1f*k;
                    break;
                case 421: // stat_possess_twitch_walk
                    Stride(ref p,1.8f*t,.25f,.15f,.08f);
                    p.root.z = .64f*t;
                    p.head.z = 31+22*j*Lift(w);
                    p.rHand.y += .74f*Step(t,.3f,.36f);
                    break;
                case 422: // stat_petrify_lock_pose
                    k = Mathf.Floor(Step(t,0,.53f)*7)/7;
                    Hands(ref p,.51f,.84f,.27f,k);
                    p.head.x = -29*k;
                    p.spine.y = -21*k;
                    break;
                case 423: // stat_gravity_float_helpless
                    p.root.y = .31f+.11f*s;
                    p.turn.z = 18*s;
                    p.spine.x = -19;
                    p.lFoot += V(.09f,.21f,.19f);
                    p.rFoot += V(0,.11f,-.14f);
                    Hands(ref p,.43f,.18f+.09f*w,.14f);
                    break;
                case 425: // stat_curse_stagger_whisper
                    p.rHand = V(-.11f,.73f,.17f);
                    p.head.z = -19+6*j;
                    p.root.x = -.29f*k;
                    p.lFoot.z += .22f*s;
                    p.spine.z = 21*s;
                    break;
                default: return false;
            }
            return true;
        }

        static bool Unnatural(int id, float t, ref EchoPose p)
        {
            float k = Step(t,.14f,.75f), s = Wave(t);
            switch (id)
            {
                case 431: // non_float_upside_down
                    p.turn = V(0,48*s,180);
                    p.root.y = .18f+.12f*s;
                    Hands(ref p,.32f,.92f,.11f);
                    break;
                case 432: // non_float_tpose_glide
                    Hands(ref p,.86f,.55f,0);
                    p.root = V(.6f*s,.23f+.07f*Wave(2*t),.39f*t);
                    p.turn.z = 7*s;
                    break;
                case 433: // non_float_fetal_spin
                    Curl(ref p,1);
                    p.turn = V(0,540*t,28);
                    p.root.y = .13f*s;
                    break;
                case 434: // non_hop_erratic_twitch
                    p.root.y = .32f*Arc(Step(t,0,.35f))+.17f*Arc(Step(t,.41f,.62f))+.45f*Arc(Step(t,.65f,1));
                    p.root.x = .24f*Wave(1.5f*t);
                    p.head.y = 36*Wave(8*t);
                    break;
                case 436: // non_pounce_crouch_coil
                    Sink(ref p,.51f*k,.14f*k);
                    p.spine.x = 64*k;
                    p.head.x = -51*k;
                    Hands(ref p,.31f,-.32f,.47f,k);
                    p.root.z = -.23f*k;
                    break;
                case 437: // non_pounce_spring_air
                    float air = Arc(k);
                    p.root = V(0,-.31f+.83f*air,-.51f+1.16f*k);
                    p.turn.x = 49*air;
                    p.spine.x = 44*(1-air);
                    p.head.x = -39;
                    Hands(ref p,.39f,-.44f+1.23f*air,.44f);
                    p.lFoot.y += .35f;
                    p.rFoot.y += .29f;
                    break;
                case 438: // non_roll_ball_tumble
                    Curl(ref p,1);
                    p.turn.x = 360*k;
                    p.root = V(0,-.33f+.19f*Wave(2*k),-.55f+1.1f*k);
                    break;
                case 441: // non_marionette_jerk_walk
                    k = Mathf.Floor(t*22)/22;
                    Hands(ref p,.42f,.69f,.12f);
                    Stride(ref p,1.9f*k,.26f,.31f,.28f);
                    p.root.z = .51f*k;
                    p.head.z = 24*Wave(1.9f*k);
                    break;
                case 442: // non_marionette_drop_strings
                    k = Step(t,.24f,.56f);
                    p.root.y = .19f-.75f*k;
                    Hands(ref p,.36f,1.05f-1.31f*k,.24f);
                    p.head.x = 53*k;
                    p.spine.x = 53*k;
                    p.lFoot += V(.12f,.57f,.32f)*k;
                    p.rFoot += V(-.11f,.57f,-.3f)*k;
                    break;
                default: return false;
            }
            return true;
        }

        static bool Ritual(int id, float t, ref EchoPose p)
        {
            float k = Step(t,.1f,.76f), s = Wave(t), c = Wave(t+.25f);
            switch (id)
            {
                case 452: // rit_draw_sigil_air
                    p.rHand = V(-.09f+.24f*Wave(2*t),.5f+.28f*s,.51f);
                    p.head.y = 21*Wave(2*t);
                    break;
                case 456: // rit_extinguish_snuff_hand
                    p.prop = EchoProp.Candle;
                    p.rHand = V(-.1f,.37f,.32f);
                    p.lHand = V(.3f-.39f*k,.7f-.14f*k,.32f);
                    p.head.x = 19*k;
                    break;
                case 457: // rit_sprinkle_water_arc
                    p.prop = EchoProp.Bottle;
                    p.rHand = V(-.52f+.82f*k,.46f+.23f*Arc(k),.46f);
                    p.propAngles.z = -97*Arc(k)+17*Wave(6*t);
                    break;
                case 458: // rit_scatter_ash_toss
                    p.rHand = V(-.39f+.41f*k,.11f+.66f*k,.21f+.28f*k);
                    p.lHand = V(.16f,.19f,.26f);
                    p.head.x = 22-54*k;
                    p.prop = EchoProp.Salt;
                    p.propAngles.x = 110*k;
                    break;
                case 460: // rit_ring_chime_circle
                    p.prop = EchoProp.Bell;
                    p.rHand = V(-.11f+.29f*s,.55f+.29f*c,.43f);
                    p.propAngles.z = -33*s;
                    p.head = V(-18*c,21*s,0);
                    break;
                case 461: // rit_chant_sway_loop
                    p.spine.z = 17*Wave(2*t);
                    Hands(ref p,.06f,.45f,.32f);
                    p.lHand.x -= .12f*Wave(2*t);
                    p.rHand.x -= .12f*Wave(2*t);
                    p.head.x = 14 + 9*Wave(4*t);
                    break;
                case 462: // rit_chant_arms_raised
                    Hands(ref p,.53f,1+.1f*s,.16f);
                    p.head.x = -36+9*Wave(3*t);
                    p.root.y = .08f*k;
                    break;
                case 466: // rit_absorb_darkness_inhale
                    Hands(ref p,.71f-.63f*k,.39f+.17f*Arc(k),.27f-.1f*k);
                    p.spine.x = -26*k;
                    p.head.x = -17*k;
                    p.root.y = .17f*k;
                    break;
                case 467: // rit_banish_thrust_palm
                    k = Step(t,.34f,.5f);
                    p.rHand = V(-.11f,.38f+.17f*k,.18f+.61f*k);
                    p.lHand = V(.13f,.41f,.19f);
                    p.spine.x = 14*k;
                    p.lFoot.z += .23f*k;
                    break;
                case 468: // rit_summon_slam_staff
                    p.prop = EchoProp.Staff;
                    p.rHand = V(-.46f,.03f+.74f*Pulse(t,0,.39f,.53f),.27f);
                    p.lHand = V(.37f,.26f,.18f);
                    Sink(ref p,.18f*Pulse(t,.4f,.55f,.91f));
                    p.spine.x = 21*Step(t,.44f,.56f);
                    break;
                default: return false;
            }
            return true;
        }

        static bool Transition(int id, float t, ref EchoPose p)
        {
            float k = Step(t,.09f,.84f), s = Wave(t);
            switch (id)
            {
                case 476: // trn_stand_to_crouch
                case 477: // trn_crouch_to_stand
                    if (id == 477) k = 1-k;
                    Sink(ref p,.39f*k,.07f*k);
                    p.spine.x = 25*k;
                    p.head.x = -17*k;
                    Hands(ref p,.24f,.16f,.41f,k);
                    break;
                case 478: // trn_crouch_to_prone
                case 479: // trn_prone_to_crouch
                    if (id == 479) k = 1-k;
                    Crawl(ref p,0,k);
                    Sink(ref p,.39f*(1-k),.07f*(1-k));
                    p.spine.x = 25*(1-k);
                    p.head.x -= 17*(1-k);
                    Hands(ref p,.24f,.16f,.41f,1-k);
                    break;
                case 480: // trn_idle_to_combat
                case 481: // trn_combat_to_idle
                    if (id == 481) k = 1-k;
                    Sink(ref p,.13f*k,.09f*k);
                    Hands(ref p,.18f,.55f,.37f,k);
                    p.lHand.z += .18f*k;
                    p.turn.y = -31*k;
                    p.head.y = 31*k;
                    p.lFoot.z += .2f*k;
                    p.rFoot.z -= .2f*k;
                    break;
                case 482: // trn_walk_to_stop_left
                case 483: // trn_walk_to_stop_right
                    float side = id == 482 ? 1 : -1;
                    Stride(ref p,1.25f*k,.23f*side*(1-k),.12f*(1-k),.21f*side*(1-k));
                    p.root.z = .43f*k;
                    p.root.x += .06f*side*k;
                    p.spine.y *= 1-k;
                    p.lFoot.z += .09f*side*k;
                    p.rFoot.z -= .09f*side*k;
                    break;
                case 484: // trn_run_to_stop_skid
                    p.root.z = .71f*k;
                    Sink(ref p,.21f*k,.1f*k);
                    p.spine.x = 24-41*k;
                    p.lFoot.z += .31f*k;
                    p.rFoot.z -= .33f*k;
                    Hands(ref p,.56f,.32f,.11f,k);
                    break;
                case 485: // trn_turn_90_left
                case 486: // trn_turn_90_right
                    p.turn.y = (id == 485 ? 90 : -90)*k;
                    p.head.y = (id == 485 ? 27 : -27)*Arc(k);
                    p.lFoot.y += .09f*Lift(s);
                    p.rFoot.y += .09f*Lift(-s);
                    break;
                case 487: // trn_weight_shift_idle
                    p.root.x = .09f*s;
                    p.lFoot.x -= p.root.x;
                    p.rFoot.x -= p.root.x;
                    p.spine.z = 7*s;
                    break;
                case 488: // trn_head_look_up
                case 489: // trn_head_look_down
                    p.head.x = (id == 488 ? -47 : 41)*k;
                    p.spine.x = .19f*p.head.x;
                    break;
                case 490: // trn_head_look_left
                case 491: // trn_head_look_right
                    p.head.y = (id == 490 ? 66 : -66)*k;
                    p.spine.y = .14f*p.head.y;
                    break;
                case 493: // trn_fidget_neck_roll
                    p.head = V(27*Wave(t+.25f),18*s,32*s);
                    break;
                case 494: // trn_fidget_check_hands
                    Hands(ref p,.23f,.49f,.38f,k);
                    p.head = V(24*k,29*s,0);
                    p.lHand.y += .13f*s;
                    p.rHand.y -= .13f*s;
                    break;
                case 497: // trn_freeze_frame_hold
                    float f = Mathf.Min(t,.27f) + Lift(t-.8f);
                    Stride(ref p,1.4f*f,.29f,.22f,.31f);
                    p.turn.y = 72*f;
                    p.root.z = .65f*f;
                    break;
                case 498: // trn_stutter_rewind_glitch
                    float rewind = t - .19f*Step(t,.38f,.43f) - .22f*Step(t,.62f,.68f);
                    Stride(ref p,2.2f*rewind,.32f,.17f,.27f);
                    p.root.z = .81f*rewind;
                    break;
                case 499: // trn_scale_pulse_breathe
                    p.scale = 1+.067f*Wave(2*t);
                    p.root.y = .93f*(p.scale-1);
                    p.spine.x = -7*Wave(2*t);
                    break;
                case 500: // trn_despawn_fade_bow
                    p.spine.x = 62*k;
                    p.head.x = 23*k;
                    Hands(ref p,.16f,.03f,.28f,k);
                    p.alpha = 1-Step(t,.48f,.95f);
                    break;
                default: return false;
            }
            return true;
        }
    }
}
