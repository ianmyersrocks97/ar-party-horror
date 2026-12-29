using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Local-space motion targets for the first 178 apparition cues.
    /// The sampler is stateless: scrubbing and late joins evaluate exactly the same pose.</summary>
    public static class EchoMotionFirst
    {
        static Vector3 V(float x, float y, float z) => new Vector3(x, y, z);
        static float S(float phase) => Mathf.Sin(phase * (2f * Mathf.PI));
        static float Lift(float x) => Mathf.Max(0, x);
        static float Ramp(float t, float a, float b) => Mathf.SmoothStep(0, 1, Mathf.InverseLerp(a, b, t));
        static float Pulse(float t, float a, float b, float c) => Ramp(t, a, b) - Ramp(t, b, c);
        static float Arc(float x) => 4 * x * (1 - x);
        static Vector3 Mix(Vector3 a, Vector3 b, float w) => Vector3.Lerp(a, b, w);
        static void Hands(ref EchoPose p, float halfSpan, float y, float z)
        {
            p.lHand = V(halfSpan, y, z);
            p.rHand = V(-halfSpan, y, z);
        }

        static void Lower(ref EchoPose p, float depth)
        {
            p.root.y -= depth;
            p.lFoot.y += depth;
            p.rFoot.y += depth;
        }

        static void Guard(ref EchoPose p, float breath)
        {
            Lower(ref p, .1f + .018f * breath);
            p.lFoot += V(.07f, 0, .24f);
            p.rFoot -= V(.09f, 0, .22f);
            p.spine = V(12, -18, 0);
            p.head = V(-6, 18, 0);
            p.lHand = V(.15f, .61f + .025f * breath, .46f);
            p.rHand = V(-.13f, .55f - .022f * breath, .31f);
        }

        public static bool Sample(int id, float t, ref EchoPose p)
        {
            t = Mathf.Clamp01(t);
            if (id >= 1 && id <= 25) Walk(id, t, ref p);
            else if (id >= 26 && id <= 40) Air(id, t, ref p);
            else if (id >= 51 && id <= 75) Evade(id, t, ref p);
            else if (id >= 76 && id <= 99) Melee(id, t, ref p);
            else if ((id >= 101 && id <= 116) || (id >= 119 && id <= 125)) Weapon(id, t, ref p);
            else if ((id >= 126 && id <= 134) || (id >= 136 && id <= 140) || id == 143 || id == 148)
                Projectile(id, t, ref p);
            else if (id >= 153 && id <= 175) Cast(id, t, ref p);
            else if (id >= 176 && id <= 203 && id != 184) Defend(id, t, ref p);
            else return false;
            return true;
        }

        // Map the longest 2.3 m sprint onto the [-.65, .32] stage before
        // calculating steps. The planted half cancels root travel exactly.
        const float TravelScale = .41f, StageCenter = -.165f;
        static float Stride(float beat)
        {
            float phase = Mathf.Repeat(beat, 1);
            return Mathf.SmoothStep(0, 1, phase * 2) - phase - .25f;
        }

        static void Gait(ref EchoPose p, float t, float strides, float distance, float height, float arm, float side = 0)
        {
            float beat = t * strides, swing = S(beat), step = -S(beat + .25f);
            var travel = V(side, 0, distance * TravelScale);
            var sway = V(.042f * swing, .018f * S(beat * 2), 0);
            p.root += travel * (t - .5f) + sway;
            if (distance != 0) p.root.z += StageCenter;
            p.lFoot += travel * (Stride(beat) / strides) - sway + Vector3.up * (Lift(swing) * height);
            p.rFoot += travel * (Stride(beat + .5f) / strides) - sway + Vector3.up * (Lift(-swing) * height);
            p.spine.y = 13 * step;
            p.head.y = -9 * step;
            p.lHand += V(.04f, arm * (.55f - step * .4f), -step * arm);
            p.rHand += V(-.04f, arm * (.55f + step * .4f), step * arm);
        }

        static void Low(ref EchoPose p, float progress, float stride, float arm)
        {
            Lower(ref p, .69f * progress);
            p.spine.x = 78 * progress;
            p.head.x = -48 * progress;
            p.lHand = Mix(p.lHand, V(.32f, -.18f + .13f * Lift(arm), .72f - stride), progress);
            p.rHand = Mix(p.rHand, V(-.32f, -.18f + .13f * Lift(-arm), .72f + stride), progress);
            p.lFoot = Mix(p.lFoot, V(.18f, -.19f, -.72f + stride), progress);
            p.rFoot = Mix(p.rFoot, V(-.18f, -.19f, -.72f - stride), progress);
        }

        static void Walk(int id, float t, ref EchoPose p)
        {
            float s = S(t), f = S(2 * t), u = t - .5f;
            switch (id)
            {
                case 1: /* loco_idle_neutral */ // idle_neutral
                    p.spine.z = 3 * s; p.head.y = 12 * S(t * .75f); Hands(ref p, .34f, -.1f + .013f * s, .06f); break;
                case 2: /* loco_idle_combat */ Guard(ref p, f); p.root.x = .07f * s; break; // idle_combat
                case 3: /* loco_idle_breathing_heavy */ // breathing_heavy
                    p.spine.x = 24 + 11 * f; p.head.x = 8 - 13 * f;
                    Hands(ref p, .36f, -.09f + .065f * f, .21f); Lower(ref p, .1f + .06f * f); break;
                case 4: /* loco_walk_forward */ Gait(ref p, t, 2, 1.48f, .16f, .28f); break;
                case 5: /* loco_walk_backward */ Gait(ref p, t, 2, -1.2f, .12f, .19f); p.spine.x = -8; p.head.y += 57 * Lift(s); break;
                case 6: /* loco_walk_strafe_left */ case 7: /* loco_walk_strafe_right */ // strafe left / right
                    float side = id == 6 ? 1 : -1;
                    Guard(ref p, f); Gait(ref p, t, 2, 0, .13f, .07f, side * 1.3f);
                    p.head.y += side * 33; break;
                case 8: /* loco_jog_forward */ case 9: /* loco_run_forward */ case 10: /* loco_sprint_forward */ // jog / run / sprint
                    float speed = id == 8 ? 0 : id == 9 ? .5f : 1;
                    Hands(ref p, .29f, .13f, .12f);
                    Gait(ref p, t, 2.5f + speed * 1.5f, 1.7f + .6f * speed, .28f + .2f * speed, .27f + .24f * speed);
                    p.spine.x = 12 + 28 * speed; p.head.x = -p.spine.x * .75f;
                    p.root.y += .08f * speed * Mathf.Abs(S(t * (2.5f + speed * 1.5f))); break;
                case 11: /* loco_crouch_idle */ case 12: /* loco_crouch_walk */ // crouch idle / walk
                    Lower(ref p, .38f + .02f * f); Hands(ref p, .32f, .05f, .41f);
                    p.spine.x = 38; p.head.x = -27;
                    if (id == 12) Gait(ref p, t, 2, 1, .11f, .14f);
                    else p.head.y = 36 * s; break;
                case 13: /* loco_prone_idle */ Low(ref p, 1, 0, 0); p.head.y = 29 * s; p.spine.x += 3 * f; break; // prone
                case 14: /* loco_crawl_forward */ case 15: /* loco_crawl_backward */ case 16: /* loco_crawl_fast_quadruped */
                    float rate = id == 16 ? 4 : 2, sign = id == 15 ? -1 : 1;
                    float crawl = sign * TravelScale * (id == 16 ? 2.1f : 1.15f);
                    float left = Stride(rate*t) * crawl / rate, right = Stride(rate*t+.5f) * crawl / rate;
                    Low(ref p, 1, 0, -S(rate*t));
                    p.root.z = StageCenter + crawl * u;
                    p.lFoot.z += left; p.rFoot.z += right;
                    p.lHand.z += right; p.rHand.z += left;
                    p.lFoot.y += .12f * Lift(S(rate*t)); p.rFoot.y += .12f * Lift(-S(rate*t));
                    p.spine.z = 11 * S(rate*t);
                    if (id == 16) { Lower(ref p,-.14f); p.spine.x -= 17; p.lFoot.z += .35f; p.rFoot.z += .35f;
                        p.lHand.y -= .14f; p.rHand.y -= .14f; }
                    break;
                case 17: /* loco_limp_left_leg */ case 18: /* loco_limp_right_leg */ // asymmetric limp
                    float bad = id == 17 ? 1 : -1;
                    Gait(ref p, t, 1.7f, .97f, .15f, .16f);
                    if (bad > 0) p.lFoot = V(.14f, -.8f, -.22f + .07f * s);
                    else p.rFoot = V(-.14f, -.8f, -.22f + .07f * s);
                    p.spine.z = bad * (14 + 10 * f); Lower(ref p, .11f * Lift(f)); break;
                case 19: /* loco_drag_body_arms_only */ // pull forward on both palms while dragging feet
                    Low(ref p, 1, 0, 0); Hands(ref p, .28f, -.17f + .08f * Lift(-f), .82f + .4f * Stride(2*t+.5f));
                    p.root.z = StageCenter + .8f * u; p.head.x += 16 * f; break;
                case 20: /* loco_stalk_slow_hunched */ Gait(ref p, t, 1, .92f, .23f, .2f); Lower(ref p, .21f);
                    p.spine.x = 49; p.head.x = -45; p.rHand.z += .4f; break;
                case 21: /* loco_shuffle_zombie */ Gait(ref p, t, 1.5f, .77f, .045f, 0); Hands(ref p, .24f, .45f + .08f * s, .73f);
                    p.head.z = 32; p.rHand.y -= .19f; break;
                case 22: /* loco_scuttle_low */ Low(ref p, 1, .13f * S(t*5), S(t*5+.25f)); p.root.x = 1.55f * u;
                    p.turn.y = 44; p.head.y = -34; break;
                case 23: /* loco_turn_in_place_left */ case 24: /* loco_turn_in_place_right */ case 25: /* loco_pivot_180_sharp */
                    float angle = id == 25 ? 180 : id == 23 ? 90 : -90;
                    p.turn.y = angle * Ramp(t, .16f, id == 25 ? .51f : .82f);
                    p.head.y = angle * .29f * Pulse(t, .06f, .23f, .65f);
                    p.lFoot.y += .18f * Pulse(t, .14f, .28f, .46f);
                    p.rFoot.y += .16f * Pulse(t, .38f, .53f, .69f); break;
            }
        }

        static void Tuck(ref EchoPose p, float x)
        {
            p.spine.x = 44 * x; p.head.x = 31 * x;
            p.lFoot = Mix(p.lFoot, V(.19f, -.19f, .19f), x);
            p.rFoot = Mix(p.rFoot, V(-.19f, -.23f, .22f), x);
            p.lHand = Mix(p.lHand, V(.25f, .16f, .44f), x);
            p.rHand = Mix(p.rHand, V(-.25f, .16f, .44f), x);
        }

        static void Air(int id, float t, ref EchoPose p)
        {
            float s = S(t), u = t - .5f, flight = Mathf.InverseLerp(.2f, .8f, t);
            float jump = Arc(flight), fall = Mathf.Clamp01(1 - t * t * 1.18f);
            switch (id)
            {
                case 26: /* air_jump_vertical */ case 27: /* air_jump_running_leap */ case 28: /* air_jump_double_flip */
                    Lower(ref p, .26f * (Pulse(t, 0,.14f,.2f) + Pulse(t,.8f,.87f,1)));
                    p.root.y += jump * (id == 28 ? .85f : .61f);
                    Hands(ref p, .39f, -.08f + jump * 1.17f, .18f);
                    if (id == 27)
                    {
                        p.root.z = 1.8f * u; p.spine.x = 21; p.lFoot += V(0,.5f,.38f)*jump;
                        p.rFoot += V(0,.43f,-.52f)*jump; p.rHand.y -= jump;
                    }
                    if (id == 28) { Tuck(ref p, jump); p.turn.x = 720 * Ramp(t,.2f,.8f); }
                    break;
                case 29: /* air_fall_neutral */ case 30: /* air_fall_flailing */
                    p.root.y = 1.1f * fall; p.spine.x = 15 * (1 - fall);
                    Hands(ref p,.61f,.51f + .36f * fall,-.07f);
                    if (id == 30) { p.lHand.y += .44f * S(5*t); p.rHand.y -= .46f * S(5*t);
                        p.turn.z = 22 * S(2*t); p.rFoot.z += .34f * S(4*t); }
                    break;
                case 31: /* air_land_soft */ case 32: /* air_land_hard_crouch */ case 33: /* air_land_roll */
                    float land = Pulse(t,.16f,.35f,.93f);
                    p.root.y = .61f * (1 - Ramp(t,0,.29f));
                    Lower(ref p, land * (id == 31 ? .18f : .49f)); p.spine.x = land * (id == 31 ? 23 : 59);
                    Hands(ref p,.46f,.37f - .61f * land,.34f);
                    if (id == 33) { Tuck(ref p,land); p.turn.x = 360 * Ramp(t,.26f,.79f); p.root.z = 1.39f * u; }
                    break;
                case 34: /* air_hover_idle */ p.root.y = .38f + .13f * s; Hands(ref p,.58f,.03f,-.19f); p.head.x = -23+8*s; break;
                case 35: /* air_fly_forward_slow */ case 36: /* air_fly_forward_fast */
                    bool fast = id == 36;
                    p.spine.x = fast ? 72 : 41; p.head.x = -p.spine.x;
                    p.root = V(0,.35f+.07f*S(2*t),u*(fast?2.19f:1.08f));
                    p.lHand = V(.2f,.26f,fast?1.12f:.88f); p.rHand = V(-.32f,.12f,-.13f);
                    p.rFoot = V(-.18f,-.51f,-.66f); break;
                case 37: /* air_fly_ascend */ case 38: /* air_fly_descend */
                    float ascent = id == 37 ? t : 1-t;
                    p.root.y = .92f * ascent; Hands(ref p,.39f + .37f * ascent,.19f+.34f*s,-.12f);
                    p.head.x = id == 37 ? -50 : 31; break;
                case 39: /* air_glide_arms_out */ p.turn = V(52,0,18*s); p.head.x = -41; p.root = V(.25f*s,.49f,1.63f*u);
                    Hands(ref p,.87f,.52f,.06f); break;
                case 40: /* air_dive_bomb */ float dive = Ramp(t,.18f,.81f); p.root = V(0,.97f*(1-dive),1.85f*(dive-.5f));
                    p.turn.x = 116*dive; p.head.x = -52*dive; Hands(ref p,.18f,1.07f,.11f); break;
            }
        }

        static void Evade(int id, float t, ref EchoPose p)
        {
            float move = Ramp(t,.22f,.54f), dodge = Pulse(t,.21f,.48f,.91f), s = S(t);
            float flight = Mathf.InverseLerp(.2f,.77f,t);
            switch (id)
            {
                case 51: /* evade_step_left */ case 52: /* evade_step_right */ case 53: /* evade_step_back */
                    bool back = id == 53;
                    Vector3 step = back ? V(0,0,-.78f) : V(id == 51 ? .78f:-.78f,0,0);
                    Guard(ref p,s); p.root += step * move;
                    var lead = step * (Ramp(t,.13f,.35f)-move) + Vector3.up*.16f*Pulse(t,.13f,.24f,.35f);
                    var trail = step * (Ramp(t,.37f,.67f)-move) + Vector3.up*.17f*Pulse(t,.37f,.52f,.67f);
                    p.lFoot += id == 51 ? lead : trail; p.rFoot += id == 51 ? trail : lead; break;
                case 54: /* evade_roll_forward */ case 55: /* evade_roll_backward */ case 56: /* evade_roll_side */
                    float roll = Ramp(t,.18f,.8f);
                    float tuck = Ramp(t,.05f,.23f)-Ramp(t,.77f,.98f);
                    float dir = id == 55 ? -1 : 1;
                    p.root = V(0,-.4f*tuck,0) + (id == 56 ? Vector3.right : Vector3.forward) * (1.56f*dir*(roll-.5f));
                    Tuck(ref p,tuck); p.turn = id == 56 ? V(0,0,-360*roll) : V(360*roll*dir,0,0); break;
                case 57: /* evade_dash_forward */ case 58: /* evade_dash_backward */ case 59: /* evade_dash_air */
                    float dash = id == 58 ? -1 : 1;
                    p.root = V(0,id == 59 ? .61f*Arc(flight):0,1.85f*dash*(move-.5f));
                    p.spine.x = 42*dodge*dash; p.head.x = -31*dodge*dash;
                    p.lFoot += V(0,.36f,.49f*dash)*dodge; p.rFoot += V(0,.27f,-.42f*dash)*dodge;
                    Hands(ref p,.42f,.21f*dodge,-.23f*dodge*dash); break;
                case 60: /* evade_duck_low */ Guard(ref p,s); Lower(ref p,.44f*dodge); p.spine.x += 49*dodge; break;
                case 61: /* evade_lean_left */ case 62: /* evade_lean_right */ case 63: /* evade_lean_back_matrix */
                    float lean = id == 61 ? 1 : -1;
                    Guard(ref p,s);
                    if (id == 63)
                    {
                        Lower(ref p,.25f*dodge); p.spine.x -= 95*dodge; p.head.x += 29*dodge;
                        Hands(ref p,.61f,.27f,-.52f*dodge);
                    }
                    else { p.spine.z = -47*lean*dodge; p.root.x = .12f*lean*dodge;
                        p.lHand.x += lean*.39f*dodge; p.rHand.x += lean*.39f*dodge; }
                    break;
                case 64: /* evade_backflip */ Tuck(ref p,Arc(flight)); p.root = V(0,.61f*Arc(flight),-.94f*flight);
                    p.turn.x = -360*Ramp(t,.2f,.77f); break;
                case 65: /* evade_side_cartwheel */ p.turn.z = -360*Ramp(t,.16f,.79f); p.root.x = 1.54f*(t-.5f);
                    Hands(ref p,.33f,1.02f,.12f); p.lFoot.x += .5f*dodge; p.rFoot.x -= .5f*dodge; break;
                case 66: /* evade_slide_ground */ p.root.z = 1.78f*(move-.5f); Lower(ref p,.61f*dodge);
                    p.spine.x = -54*dodge; p.lFoot.z += .83f*dodge;
                    p.rFoot = Mix(p.rFoot,V(-.39f,-.25f,-.18f),dodge); Hands(ref p,.36f,-.1f,-.36f*dodge); break;
                case 67: /* evade_blink_vanish_pose */ case 68: /* evade_blink_reappear_pose */
                    float blink = id == 67 ? Ramp(t,.32f,.59f) : 1-Ramp(t,.22f,.54f);
                    p.alpha = 1-blink; p.scale = 1-.67f*blink; p.turn.y = 231*blink;
                    p.spine.x = 49*blink; Hands(ref p,.63f-.5f*blink,.48f,.3f); break;
                case 69: /* evade_burrow_sink */ case 70: /* evade_burrow_emerge */
                    float sink = id == 69 ? Ramp(t,.14f,.86f) : 1-Ramp(t,.14f,.86f);
                    // The horn tips and fingertips must pass below the clip plane too.
                    p.root.y = -2.06f*sink; p.spine.x = 47*sink; p.head.x = -62*sink;
                    Hands(ref p,.33f,.91f*sink,.59f*sink); p.alpha = 1-Ramp(sink,.88f,1); break;
                case 71: /* evade_feint_step */ Guard(ref p,s); float feint = Pulse(t,.18f,.31f,.5f)-Pulse(t,.48f,.63f,.98f);
                    p.root.x = .22f*feint; p.spine.z = -24*feint; p.lFoot.z += .25f*Lift(feint); break;
                case 72: /* evade_weave_low */ Guard(ref p,s); Lower(ref p,.27f+.1f*S(2*t)); p.root.x = .29f*s;
                    p.spine.z = -33*s; p.spine.x = 41; break;
                case 73: /* evade_drop_prone_fast */ Low(ref p,Ramp(t,.22f,.42f),0,0); p.root.z = .44f*move; break;
                case 74: /* evade_kip_up_recovery */ float kip = Ramp(t,.18f,.71f); p.turn.x = -90*(1-kip); p.root.y = -.71f*(1-kip)+.37f*Arc(kip);
                    Tuck(ref p,Pulse(t,.06f,.27f,.53f)); p.head.x += 32*(1-kip); break;
                case 75: /* evade_scramble_away */ Low(ref p,1,.23f*S(4*t),S(4*t+.25f)); p.root.z = -.98f*t;
                    p.turn.y = 38*s; p.head.y = -57*s; break;
            }
        }

        static void Melee(int id, float t, ref EchoPose p)
        {
            float wind = Pulse(t,.07f,.31f,.46f), hit = Pulse(t,.31f,.48f,.82f);
            float through = Ramp(t,.31f,.53f);
            Guard(ref p,S(t));
            p.root.z = .27f*hit - .12f*wind;
            switch (id)
            {
                case 76: /* melee_jab_quick */ p.lHand = Mix(p.lHand,V(.03f,.54f,.82f),Pulse(t,.32f,.41f,.57f)); break;
                case 77: /* melee_cross_straight */ p.spine.y += 52*hit; p.rHand = Mix(p.rHand,V(.05f,.6f,.85f),hit); break;
                case 78: /* melee_hook_wide */ p.spine.y += 64*through; p.rHand = V(-.27f-.49f*wind+.7f*through,.54f,.24f+.45f*hit); break;
                case 79: /* melee_uppercut */ Lower(ref p,.24f*wind); p.rHand = V(-.13f,.45f-.55f*wind+.49f*hit,.34f+.19f*hit); break;
                case 80: /* melee_overhand_haymaker */ p.spine.x += 45*hit; p.rHand = V(-.34f+.37f*hit,.56f+.6f*wind-.35f*hit,.2f+.57f*hit); break;
                case 81: /* melee_backfist_spin */ p.turn.y = -360*Ramp(t,.17f,.55f); p.rHand = V(-.19f-.47f*hit,.62f,.41f); break;
                case 82: /* melee_palm_thrust */ p.rHand = V(-.15f,.47f-.35f*wind,.24f+.58f*hit); p.spine.y = 22*hit; break;
                case 83: /* melee_double_palm_push */ Hands(ref p,.18f,.48f,.25f+.55f*hit); p.spine.x += 13*hit; break;
                case 84: /* melee_elbow_horizontal */ p.rHand = V(-.22f+.52f*hit,.61f,.24f); p.spine.y += 82*hit; break;
                case 85: /* melee_elbow_downward */ p.rHand = V(-.04f,.47f+.49f*wind-.28f*hit,.39f); p.spine.x += 39*hit; Lower(ref p,.24f*hit); break;
                case 86: /* melee_claw_swipe_single */ case 87: /* melee_claw_swipe_double */ case 88: /* melee_claw_flurry_loop */ // slash, return swipe, alternating flurry
                    float a = id == 86 ? 2*through-1 : S((id==87?1:3)*t-.25f);
                    p.prop = EchoProp.Claw; p.propAngles = V(68,0,-43*a);
                    p.spine.y = 42*a;
                    p.rHand = V(-.13f+.55f*a,.49f-.26f*a,.68f-.39f*a*a);
                    if (id == 88) p.lHand = V(.13f+.48f*a,.49f+.23f*a,.68f-.32f*a*a); break;
                case 89: /* melee_kick_front_push */ case 90: /* melee_kick_roundhouse */ case 91: /* melee_kick_low_sweep */ case 92: /* melee_kick_high_axe */ case 93: /* melee_kick_spinning_back */ case 94: /* melee_kick_flying_drop */ case 95: /* melee_knee_strike */
                    float kick = Pulse(t,.32f,.5f,.7f), chamber = Pulse(t,.09f,.33f,.55f);
                    p.spine.x -= 35*kick;
                    p.rFoot = Mix(p.rFoot,V(-.2f,-.32f,.13f),chamber);
                    Vector3 target = V(-.09f,.03f,.88f);
                    if (id == 90 || id == 91)
                    {
                        float sweep = 1.8f*through-.9f;
                        target = V(.81f*sweep,id==90 ? .25f:-.53f,(id==90 ? .82f:.63f)*(1-sweep*sweep));
                        p.turn.y = 62*kick;
                    }
                    if (id == 92) { kick = Pulse(t,.19f,.4f,.73f); target = V(-.12f,.81f-1.06f*through,.55f); }
                    if (id == 93) { p.turn.y = 360*Ramp(t,.19f,.82f); target = V(-.17f,.03f,-.88f); p.spine.x += 74*kick; }
                    if (id == 94) { p.root.y += .65f*kick; p.lFoot = Mix(p.lFoot,V(.18f,.04f,.82f),kick);
                        p.spine.x -= 28*kick; }
                    if (id == 95) { target = V(-.16f,-.23f,.23f); Hands(ref p,.15f,.76f-.39f*kick,.52f); }
                    p.rFoot = Mix(p.rFoot,target,kick); break;
                case 96: /* melee_headbutt_forward */ p.spine.x += 48*hit; p.head.x = 51*hit-46*wind; break;
                case 97: /* melee_bite_lunge */ p.root.z += .41f*hit; p.spine.x += 52*hit; p.head.x = -68*hit+31*through;
                    Hands(ref p,.54f,.33f,.67f*hit); break;
                case 98: /* melee_shoulder_tackle */ p.root.z += .97f*through-.51f; p.spine.x += 48*hit; p.spine.y += 79*hit;
                    p.rHand = V(-.19f,.49f,.34f); p.rFoot.z -= .37f*hit; break;
                case 99: /* melee_stomp_downward */ p.rFoot += V(0,.61f,.27f)*wind; Lower(ref p,.16f*hit); p.spine.x += 21*hit; break;
            }
        }

        static void Weapon(int id, float t, ref EchoPose p)
        {
            float wind = Ramp(t,.06f,.32f), cut = Ramp(t,.34f,.53f), finish = Ramp(t,.63f,.96f);
            float strike = Pulse(t,.3f,.51f,.79f), load = wind-cut;
            Guard(ref p,S(t));
            p.prop = EchoProp.Blade; p.root.z += .32f*strike-.1f*load;
            bool both = id == 106 || id == 108 || id == 111 || id == 114 || id == 119 || id == 120 || id == 121;
            switch (id)
            {
                case 101: /* arm_slash_diagonal_down */ case 102: /* arm_slash_diagonal_up */ case 103: /* arm_slash_horizontal_l2r */ case 104: /* arm_slash_horizontal_r2l */ // down, up, left-to-right and reverse
                    float sweep = (id == 103 ? -1:1)*(2*cut-1);
                    float tilt = id == 101 ? -1 : id == 102 ? 1 : 0;
                    p.rHand = V(-.11f+.55f*sweep,.51f+.41f*sweep*tilt,.61f-.36f*sweep*sweep);
                    p.propAngles = V(84-38*sweep*tilt,69*sweep,0); p.spine.y = 44*sweep; break;
                case 105: /* arm_cleave_overhead_1h */ case 106: /* arm_cleave_overhead_2h */ case 110: /* arm_ground_slam_1h */ case 111: /* arm_ground_slam_2h */ case 121: /* arm_leap_slam_air */
                    bool slam = id >= 110;
                    float force = id == 121 ? Arc(Mathf.InverseLerp(.13f,.58f,t)) : 0;
                    p.root.y += .72f*force;
                    float low = (cut-finish)*(slam ? 1:.42f);
                    Lower(ref p,.4f*low); p.spine.x += 54*low-19*load;
                    p.rHand = V(both?-.06f:-.25f,.48f+.55f*load-.78f*low,.29f+.39f*low);
                    p.propAngles.x = -54*load+141*low;
                    break;
                case 107: /* arm_thrust_pierce_1h */ case 108: /* arm_thrust_pierce_2h */ case 116: /* arm_flurry_stabs_loop */
                    float stab = id == 116 ? Lift(S(t*4)) : strike;
                    p.rHand = V(both?-.03f:-.2f,.36f,.17f+.68f*stab);
                    p.propAngles.x = 88; p.spine.y = 31*stab; break;
                case 109: /* arm_spin_slash_360 */ p.turn.y = 360*Ramp(t,.13f,.8f); p.rHand = V(-.77f,.51f,.12f);
                    p.propAngles.z = 84; break;
                case 112: /* arm_ground_drag_uppercut */ float drag = wind - finish;
                    Lower(ref p,.45f*load); p.spine.x += 51*load;
                    p.rHand = V(-.33f,.27f-.62f*load+.64f*strike,.13f+.45f*strike);
                    p.propAngles.x = 159*drag-151*strike; break;
                case 113: /* arm_pommel_or_hilt_bash */ p.propAngles = V(-93,15,0); p.rHand = V(-.19f,.56f,.18f+.55f*strike);
                    p.spine.y += 48*strike; break;
                case 114: /* arm_wide_sweep_2h */ float wide = 2*cut-1; p.rHand = V(.5f*wide,.24f,.43f);
                    p.spine.y = 64*wide; p.propAngles = V(86,72*wide,0); break;
                case 115: /* arm_stab_downward_ground */ Lower(ref p,.36f*(cut-finish)); p.spine.x += 56*(cut-finish);
                    p.rHand = V(-.17f,.37f+.62f*load-.64f*(cut-finish),.41f);
                    p.propAngles.x = 176; break;
                case 119: /* arm_heavy_windup_hold */ p.rHand = V(-.16f-.23f*wind,.42f+.54f*wind,.23f-.37f*wind);
                    p.propAngles.x = -66*wind; p.spine.y -= 32*wind; break;
                case 120: /* arm_heavy_follow_through */ p.rHand = V(-.1f+.58f*wind,.48f-.4f*wind,.59f-.27f*wind);
                    p.propAngles = V(109,72*wind,0); p.spine.y += 61*wind; break;
                case 122: /* arm_dual_cross_slash */ case 123: /* arm_dual_alternating_combo */
                    p.prop = EchoProp.TwinBlades;
                    float cross = id == 122 ? cut-finish : .5f+.5f*S(3*t);
                    float other = id == 122 ? cross : 1-cross;
                    p.rHand = V(-.55f+.86f*cross,.83f-.64f*cross,.43f);
                    p.lHand = V(.55f-.86f*other,.89f-.63f*other,.54f);
                    p.propAngles = V(65+49*cross,78*cross-39,0); p.spine.y = 22*(cross-other); break;
                case 124: /* arm_draw_weapon_hip */ p.rHand = Mix(V(.21f,.01f,.09f),V(-.61f,.43f,.43f),cut);
                    p.propAngles = V(21+48*cut,-76,0); p.spine.y = 31-52*cut; break;
                case 125: /* arm_draw_weapon_back */ p.rHand = Mix(V(-.13f,.85f,-.21f),V(-.21f,.57f,.56f),cut);
                    p.propAngles = V(174-123*cut,0,8); p.head.x = 27*load; break;
            }
            if (both) p.lHand = p.rHand + V(.08f,-.09f,.03f);
        }

        static void Projectile(int id, float t, ref EchoPose p)
        {
            float load = Pulse(t,.07f,.28f,.5f), release = Ramp(t,.31f,.51f), flight = Mathf.InverseLerp(.51f,.96f,t);
            float snap = Pulse(t,.36f,.51f,.84f);
            Guard(ref p,S(t));
            p.prop = EchoProp.Stone;
            p.spine.y += 43*release-26*load;
            p.root.z += .22f*snap;
            switch (id)
            {
                case 126: /* proj_throw_overhand_1h */ case 127: /* proj_throw_underhand_lob */ case 128: /* proj_throw_sidearm_disc */ case 129: /* proj_throw_2h_overhead_heavy */ case 130: /* proj_throw_2h_chest_heave */
                    bool overhead = id == 126 || id == 129;
                    bool heavy = id >= 129;
                    var start = overhead ? V(heavy?-.07f:-.32f,1.04f,-.16f) :
                        id == 127 ? V(-.32f,-.07f,-.26f) :
                        id == 128 ? V(-.78f,.41f,-.14f) : V(-.05f,.44f,.19f);
                    p.rHand = Mix(start,V(heavy?-.06f:-.17f,.54f,.75f),release);
                    if (heavy) { p.lHand = p.rHand + V(.13f,0,0); Lower(ref p,.21f*load); }
                    p.propOffset = V(id==128 ? .56f*flight:0,Arc(flight)*(id==127 ? .7f:id==128 ? .05f:.26f)-.32f*flight,1.1f*flight);
                    break;
                case 131: /* proj_bowl_ground_roll */ // bowling release
                    Lower(ref p,.44f*release); p.spine.x += 47*release;
                    p.rHand = V(-.27f,-.07f-.31f*release,-.26f+.92f*release);
                    p.propOffset = V(0,0,1.33f*flight); p.propAngles.x = 540*flight; break;
                case 132: /* proj_toss_upward_arc */ p.head.x = -48*Arc(flight); p.rHand = V(-.21f,.17f+.32f*release,.43f);
                    p.propOffset = V(.19f*flight,.91f*Arc(flight),.08f*flight); break;
                case 133: /* proj_drop_at_feet */ p.rHand = V(-.27f,.27f,.34f); p.head.x = 42*release;
                    float drop = Mathf.InverseLerp(.3f,.64f,t);
                    p.propOffset = V(0,-1.02f*drop*drop+.14f*Arc(Mathf.InverseLerp(.64f,.86f,t)),.15f*drop); break;
                case 134: /* proj_flick_wrist_fast */ p.rHand = V(-.26f,.65f,.32f+.3f*Ramp(t,.44f,.51f));
                    p.propAngles.x = 141*release; p.propOffset = V(-.53f*flight,.18f*flight,1.25f*flight); break;
                case 136: /* proj_point_fire_1h */ case 137: /* proj_aim_hold_1h */ case 138: /* proj_aim_hold_2h */ case 139: /* proj_recoil_light */ case 140: /* proj_recoil_heavy */
                    p.prop = EchoProp.Bow;
                    float recoil = Pulse(t,.47f,.54f,.77f) * (id==140?1:id==139 ? .4f:id==136 ? .2f:0);
                    float aim = id==136 ? release : 1;
                    p.spine = V(9-36*recoil,11+8*S(t),0);
                    p.rHand = V(-.13f+.11f*S(t),.12f+.5f*aim+.17f*recoil,.21f+.48f*aim-.35f*recoil);
                    p.propAngles = V(80*(aim-1)-29*recoil,14*S(t),0);
                    if (id==138 || id==140) p.lHand = p.rHand + V(.08f,-.07f,-.11f);
                    if (id==140) p.root.z -= .4f*recoil;
                    break;
                case 143: /* proj_spit_head_snap */ p.prop = EchoProp.Orb; p.head.x = -48*load+62*snap;
                    p.spine.x += 32*release; p.propOffset = V(0,.58f-.37f*flight,.29f+.48f*release+1.02f*flight)-p.rHand;
                    break;
                case 148: /* proj_scatter_spread_arms */ Hands(ref p,.08f+.78f*release,.56f,.46f-.33f*release);
                    p.propOffset = V(-.39f*flight,.29f*Arc(flight),.66f*flight); break;
            }
        }

        static void Cast(int id, float t, ref EchoPose p)
        {
            float s = S(t), f = S(3*t);
            float draw = Ramp(t,.06f,.65f), burst = Ramp(t,.41f,.58f), beat = Pulse(t,.32f,.54f,.82f);
            float rise = Pulse(t,.09f,.47f,.94f);
            p.spine.x = 8 + 4*s;
            p.head.x = -10 + 5*s;
            switch (id)
            {
                case 153: /* cast_clap_hands_together */ Hands(ref p,.75f-.71f*beat,.51f,.1f+.42f*beat); break;
                case 154: /* cast_charge_gather_inward */ Hands(ref p,.79f-.66f*draw,.55f,.31f*draw);
                    p.prop = EchoProp.Orb; p.propOffset = V(-p.rHand.x,0,.05f); p.head.x += 31*draw; break;
                case 155: /* cast_charge_hip_sphere */ p.prop = EchoProp.Orb;
                    p.rHand = V(-.39f,.04f+.08f*f,.13f); p.lHand = V(-.25f,.32f-.08f*f,.34f);
                    p.propOffset = V(.07f,.14f-.08f*f,.1f); p.spine.y = -37; break;
                case 156: /* cast_beam_2h_push_loop */ case 157: /* cast_beam_1h_push_loop */ p.prop = EchoProp.Orb; p.rHand = V(-.11f,.52f,.19f+.52f*burst+.06f*f);
                    if (id==156) p.lHand = p.rHand+V(.22f,0,0); else p.lHand = V(.6f,.24f,-.27f);
                    p.propOffset = V(id==156 ? .11f:0,0,.12f+burst*.68f); p.spine.x -= 18*burst; break;
                case 158: /* cast_sky_raise_both_hands */ case 159: /* cast_sky_pull_down */ float up = id==158 ? draw : 1-burst;
                    Hands(ref p,.29f+.22f*S(up*.5f),.13f+1.03f*up,.18f); p.head.x = -52*up;
                    if (id==159) Lower(ref p,.32f*burst); break;
                case 160: /* cast_ground_palm_touch */ case 161: /* cast_ground_double_fist_pound */
                    float down = id==160 ? rise : burst;
                    Lower(ref p,.51f*down); p.spine.x += 59*down;
                    p.rHand = V(-.17f,(id==160 ? .19f:1.02f)*(1-down)-.38f*down,.54f);
                    if (id==161) p.lHand = p.rHand+V(.34f,0,0); else p.lHand = V(.56f,.51f,-.07f);
                    break;
                case 162: /* cast_aura_burst_flex */ Hands(ref p,.17f+.46f*burst,.44f+.43f*burst,.36f-.32f*burst);
                    p.head.x -= 38*beat; p.scale += .13f*beat; break;
                case 163: /* cast_telekinesis_lift */ case 164: /* cast_telekinesis_fling_side */ case 165: /* cast_telekinesis_crush_fist */ // remote object lift, fling, crush
                    p.prop = EchoProp.Stone; p.rHand = V(-.28f,.15f+.58f*draw,.42f);
                    p.propOffset = V(0,-.63f+1.11f*draw,.48f);
                    if (id==164) { p.spine.y += 42*burst; p.rHand.x += .61f*burst;
                        p.propOffset += V(.76f*burst,-.29f*burst,.07f); }
                    if (id==165) { Hands(ref p,.59f-.53f*burst,.39f,.52f); p.propOffset = V(-p.rHand.x,0,.12f-.12f*burst);
                        Lower(ref p,.22f*beat); }
                    break;
                case 166: /* cast_summon_circle_trace */ p.prop = EchoProp.Orb; p.rHand = V(-.11f+.36f*s,.46f+.35f*S(t+.25f),.5f);
                    p.head.y = 21*s; break;
                case 167: /* cast_summon_beckon */ p.rHand = V(-.17f,.5f+.18f*f,.55f-.18f*f); p.head.z = 26*rise; break;
                case 168: /* cast_channel_levitate_pose */ p.root.y = .42f*rise; p.turn.y = 37*s; p.head.x = -38;
                    Hands(ref p,.68f,.29f+.11f*s,-.17f); p.rFoot.y += .31f*rise; break;
                case 169: /* cast_curse_point_shake */ p.rHand = V(-.06f+.05f*S(11*t),.52f+.07f*S(7*t),.79f);
                    p.spine.x += 16*rise; p.head.z = -23*rise; break;
                case 170: /* cast_ward_sweep_barrier */ p.prop = EchoProp.Shield; p.rHand = V(-.59f+.95f*draw,.49f,.43f+.19f*rise);
                    p.spine.y = -31+65*draw; p.propAngles.y = p.spine.y; break;
                case 171: /* cast_absorb_pull_chest */ p.prop = EchoProp.Orb; Hands(ref p,.24f-.14f*draw,.47f,.76f-.56f*draw);
                    p.propOffset = V(-p.rHand.x,0,.43f*(1-draw)); p.spine.x -= 23*draw; break;
                case 172: /* cast_nova_expand_arms */ Hands(ref p,.08f+.82f*burst,.42f+.13f*burst,.31f-.43f*burst);
                    p.scale += .18f*beat; p.root.y = .32f*beat; p.head.x -= 36*beat; break;
                case 173: /* cast_whisper_hand_to_mouth */ p.rHand = V(-.07f,.65f+.027f*f,.24f); p.head.y = -26;
                    p.spine.z = 16*rise; p.head.x += 17*rise; break;
                case 174: /* cast_meditate_loop */ Lower(ref p,.56f+.04f*s); Hands(ref p,.19f,.23f,.29f);
                    p.lFoot = V(-.2f,-.19f,.28f); p.rFoot = V(.2f,-.24f,.27f); p.head.x += 21; break;
                case 175: /* cast_ritual_kneel_chant */ Lower(ref p,.45f); p.lFoot.z = .32f; p.rFoot.z = -.55f;
                    p.spine.x += 18+17*f; Hands(ref p,.06f,.38f,.29f+.12f*f); break;
            }
        }

        static void Defend(int id, float t, ref EchoPose p)
        {
            float s = S(t), f = S(3*t), hit = Pulse(t,.3f,.41f,.79f);
            float wind = Pulse(t,.1f,.3f,.51f), push = Ramp(t,.34f,.57f);
            Guard(ref p,s);
            switch (id)
            {
                case 176: /* def_block_high_idle */ case 177: /* def_block_mid_idle */ case 178: /* def_block_low_idle */
                    float level = id==176 ? .89f:id==177 ? .47f:.09f;
                    Hands(ref p,.14f,level+.026f*f,.49f); p.spine.y += 7*s;
                    if (id==178) Lower(ref p,.22f); break;
                case 179: /* def_block_impact_light */ case 180: /* def_block_impact_heavy */
                    float force = id==179 ? .41f:1;
                    Hands(ref p,.13f,.61f,.62f-.32f*force*hit);
                    p.spine.x -= 29*force*hit; p.root.z -= .38f*force*hit; break;
                case 181: /* def_guard_break_stagger */ Hands(ref p,.13f+.62f*push,.57f+.21f*hit,.48f-.61f*push);
                    p.spine.x -= 42*hit; p.root.z -= .71f*push; p.lFoot.y += .23f*hit; break;
                case 182: /* def_parry_deflect_left */ case 183: /* def_parry_deflect_right */
                    float side = id==182?1:-1;
                    Hands(ref p,.09f,.58f,.59f); p.lHand.x += .46f*hit*side; p.rHand.x += .46f*hit*side;
                    p.spine.y = side*54*hit; break;
                case 185: /* def_shield_bash_forward */ p.prop = EchoProp.Shield; p.rHand = V(-.15f,.39f,.22f+.55f*hit);
                    p.root.z = .42f*hit; p.spine.y += 32*hit; break;
                case 186: /* def_brace_impact_hunch */ Lower(ref p,.25f*hit); p.spine.x += 43*hit; Hands(ref p,.21f,.42f,.39f); break;
                case 187: /* def_curl_fetal_shell */ Tuck(ref p,push); p.root.y -= .4f*push; p.turn.z = 74*push; break;
                case 188: /* def_arms_cross_x_guard */ Hands(ref p,-.21f,.72f+.03f*s,.43f); p.rHand.z += .11f; break;
                case 189: /* def_cover_face_flinch */ Hands(ref p,.08f,.69f,.21f); p.head.x = 43*hit; p.spine.z = 21*hit; break;
                case 190: /* def_counter_stance_ready */ p.rHand = V(-.52f,.16f+.08f*s,-.17f); p.lHand = V(.12f,.41f,.67f);
                    p.spine.y = -48+9*s; p.head.y = 39; break;
                case 191: /* def_counter_riposte_snap */ p.prop = EchoProp.Blade; p.rHand = V(-.17f-.44f*wind,.51f,.23f+.55f*hit);
                    p.propAngles = V(91*hit,-56*wind,0); p.root.z = .38f*hit; break;
                case 192: /* def_reflect_palm_push */ p.prop = EchoProp.Orb; p.rHand = V(-.09f,.61f,.28f+.46f*hit);
                    p.propOffset = V(0,0,.64f*push); p.spine.x -= 19*wind; break;
                case 193: /* def_anchor_feet_plant */ p.lFoot.x += .21f*push; p.rFoot.x -= .21f*push;
                    Lower(ref p,.16f*push); Hands(ref p,.49f,.13f,-.11f); break;
                case 194: /* def_shrug_off_hit */ p.spine = V(21*wind,-31+61*push,19*hit); Hands(ref p,.31f+.35f*push,.31f,.13f); break;
                case 195: /* def_phase_intangible_pose */ p.alpha = .52f+.37f*f; p.root.y = .14f+.06f*s; p.head.z = 26*s;
                    Hands(ref p,.52f,.31f,.16f); break;
                case 196: /* def_retreat_guard_walk */ Gait(ref p,t,2,-.97f,.13f,.04f); p.spine.x = 18; break;
                case 197: /* def_turn_back_shield */ p.prop = EchoProp.Shield; p.turn.y = 180*push; p.rHand = V(-.29f,.39f,.53f);
                    p.head.y = -61*push; break;
                case 198: /* def_crouch_cover_hide */ Lower(ref p,.39f*push); p.spine.x += 38*push; Hands(ref p,.15f,.76f,.53f);
                    p.head.x += 39*push; break;
                case 199: /* def_wipe_face_clear */ p.rHand = V(.22f-.59f*push,.69f+.07f*hit,.24f); p.head.y = -23*push; break;
                case 200: /* def_recover_stance */ Lower(ref p,.34f*(1-push)); p.spine.x += 46*(1-push);
                    p.lHand.y -= .63f*(1-push); p.rHand.y -= .53f*(1-push); break;
                case 201: /* grab_lunge_reach_2h */ case 202: /* grab_lunge_reach_1h */ case 203: /* grab_whiff_stumble */
                    float reach = Pulse(t,.17f,.49f,.83f);
                    p.root.z = .47f*reach; p.spine.x += 31*reach;
                    p.rHand = V(-.16f,.43f,.32f+.61f*reach);
                    if (id != 202) p.lHand = V(.16f,.47f,.32f+.61f*reach);
                    else p.lHand = V(.59f,.21f,-.24f*reach);
                    if (id == 203)
                    {
                        float stumble = Pulse(t,.51f,.72f,.96f);
                        p.root.z += .51f*push; p.spine.z = 33*stumble; p.spine.x += 42*stumble;
                        p.rHand.x -= .52f*stumble; p.lFoot += V(0,.24f,.26f)*stumble;
                    }
                    break;
            }
        }
    }
}
