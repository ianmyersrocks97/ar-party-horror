// Monster skin. The sculpts have no UVs, so one photo skin is projected from three sides in the monster's own space.
// Vertex colour: r = crease shadow, g = raised edges, b = 1 on glowing eyes.
Shader "Hidden/Haunt/Monster"
{
    Properties
    {
        _Skin ("Skin", 2D) = "grey" {}
        _Tint ("Tint", Color) = (1,1,1,1)
        _Eye ("Eye glow", Color) = (1,0.15,0.03,1)
        _SkinDye ("Clean skin colour for KidMode", Color) = (0.85,0.78,0.68,1)
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "HauntMonster"
            Tags { "LightMode" = "UniversalForward" }
            ZWrite On
            ZTest LEqual
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile_local _ HAUNT_WALL
            #pragma multi_compile_local _ HAUNT_SKINNED
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "HauntWall.hlsl"

            TEXTURE2D(_Skin); SAMPLER(sampler_Skin);
            CBUFFER_START(UnityPerMaterial)
            float4 _Skin_ST;
            float4 _Tint;
            float4 _Eye;
            float _Tile;     // skin repeats per metre
            float _Wet;      // 0 dry .. 1 dripping
            float _Gore;     // 0 clean .. 1 soaked
            float _Height;   // metres
            float _Flap;     // wings and legs out to the sides
            float _Writhe;   // tentacles and hems
            float _Scuttle;  // radial legs
            float4 _Reaction; // reach, recoil, brace, head turn
            float _Age;
            float _Seed;
            float _Form;     // 0 gone .. 1 solid
            float _Slump;    // 0 upright .. 1 stunned
            float _Alert;    // 0..1 "can be struck now"
            float _Veiled;   // 1: only visible through the warding lens
            float4 _Posture; // x: headSnap rad  y: crouch 0..1  z: cornerStiff 0..1  w: eyeShine boost
            HAUNT_WALL_VARS
            float4 _SkinDye;   // rgb: a clean colour for the skin, used in KidMode (HauntStyle.cs)
            CBUFFER_END
            float _HauntKidMode;   // 1 in KidMode (HauntStyle.cs)
            #include "HauntPatterns.hlsl"

            float _HauntLens;      // lens radius as a share of the screen's short side, set by RoomScares.cs
            float4 _HauntLensAt;   // xy: its centre as a share of the screen, bottom up

            // The real room, set for every monster by RoomLight.cs. All zero (editor pictures, no AR) means "as painted".
            float4 _HauntRoom;     // rgb: light colour and level minus one   w: fog per metre
            float4 _HauntLamp;     // xyz: direction the strongest real light travels   w: strength
            float4 _HauntRoomLight; // rgb: dim ambient irradiance   w: live environment probe weight
            TEXTURECUBE(_HauntRoomProbe); SAMPLER(sampler_HauntRoomProbe);

            struct Attributes { float3 p : POSITION; float3 n : NORMAL; float4 c : COLOR; float2 uv0 : TEXCOORD0; float2 uv1 : TEXCOORD1; };
            struct Varyings
            {
                float4 hcs : SV_POSITION;
                float3 os : TEXCOORD0;
                float3 nOS : TEXCOORD1;
                float3 ws : TEXCOORD2;
                float3 nWS : TEXCOORD3;
                float4 c : COLOR;
                float4 sp : TEXCOORD4;
            };

            float hash(float x) { return frac(sin(x * 91.17) * 4375.5); }
            float2 turn(float2 v, float a) { float s = sin(a), c = cos(a); return float2(v.x * c - v.y * s, v.x * s + v.y * c); }

            Varyings vert(Attributes i)
            {
                Varyings o;
                float3 p = i.p, n = i.n;
                float t = _Age + _Seed * 17.0;
            #ifdef HAUNT_SKINNED
                // Skeletal motion, including fitted creature rigs.
                // Rest-pose object coordinates live in uv0.xy + uv1.x so triplanar gore/skin NEVER swims on moving limbs!
                float3 restOS = float3(i.uv0.x, i.uv0.y, i.uv1.x);
                float h = saturate(i.uv1.y);
                // Keep subtle chest swell + uncanny micro-shudder without double-animating limbs.
                float c = (h - 0.62) * 4.5;
                p.xz *= 1.0 + 0.015 * exp(-c * c) * sin(t * 2.1);
                float shudder = (_Alert * 0.004 + _Posture.z * 0.0025) * sin(t * 37.0 + h * 19.0);
                p.x += shudder * _Height;
                VertexPositionInputs v = GetVertexPositionInputs(p);
                o.hcs = v.positionCS;
                o.sp = ComputeScreenPos(v.positionCS);
                o.ws = v.positionWS;
                o.os = restOS;
                o.nOS = i.n;
                o.nWS = TransformObjectToWorldNormal(n);
                o.c = i.c;
                return o;
            #else
                float h = saturate(p.y / _Height), awake = 1.0 - _Slump;
                // Breath: the chest swells, then the shoulders lift.
                float c = (h - 0.62) * 4.5;
                float breath = sin(t * 1.9);
                p.xz *= 1.0 + 0.03 * exp(-c * c) * breath;
                p.y += 0.008 * _Height * h * breath;
                // A sudden jerk of the head and shoulders every few seconds.
                float roll = hash(floor(t * 0.7)), beat = frac(t * 0.7);
                float jerk = step(0.6, roll) * exp(-beat * 9.0) * sin(beat * 60.0) * awake;
                float twist = (0.10 * sin(t * 0.8) + 0.22 * jerk) * h * h * (1.0 - _Posture.z * 0.85);
                // Uncanny head-snap twist strictly on head/neck vertices (h > 0.72).
                twist += (_Posture.x + _Reaction.w * 0.32) * smoothstep(0.65, 0.86, h);
                p.xz = turn(p.xz, twist);
                n.xz = turn(n.xz, twist);
                // Crouched peek lowers knees & hips cleanly behind tables/furniture.
                p.y *= 1.0 - _Posture.y * 0.34;
                p.z += _Posture.y * 0.14 * _Height * smoothstep(0.25, 0.75, h);
                float upper = smoothstep(.12,.82,h);
                p.z += _Height * upper * (.16 * _Reaction.x - .105 * _Reaction.y);
                p.y -= _Height * h * (.09 * _Reaction.z + .045 * _Reaction.y);
                // Arms, wings, legs: whatever is far from the middle moves most.
                float side = p.x / _Height, reach = saturate(abs(side) * 2.2 - 0.25);
                float stepCycle = t * 8 + 7 * p.z / _Height + step(0,side) * PI;
                p.y += _Height * reach * _Scuttle * awake * max(0,sin(stepCycle)) * (.025 + .04 * _Reaction.x);
                p.z += _Height * reach * _Scuttle * awake * .035 * cos(stepCycle);
                p.y += _Height * reach * (0.020 * sin(t * 1.4 + (side > 0 ? 0.0 : 1.9)) + _Flap * 0.16 * sin(t * 7.0) * reach);
                p.z += _Height * reach * 0.025 * sin(t * 1.1 + (side > 0 ? 0.7 : 2.6));
                // Low parts and hems writhe.
                float low = saturate(1.0 - h * 1.6) * _Writhe * saturate(length(p.xz) / _Height * 2.5);
                p.z += _Height * low * (.15 * _Reaction.x - .075 * _Reaction.y);
                p.xz += _Height * low * 0.05 * float2(sin(t * 2.3 + p.z * 7.0), cos(t * 1.9 + p.x * 7.0));
                p.y += _Height * low * 0.05 * (0.5 + 0.5 * sin(t * 2.7 + (p.x + p.z) * 6.0));
                // Sway, and folding forward when stunned.
                p.x += _Height * h * h * 0.025 * sin(t * 0.9) * awake;
                // The hinge is the hips, so the head stays whole.
                float fold = _Slump * 0.8 * smoothstep(0.30, 0.58, h), hip = 0.42 * _Height;
                p.zy = turn(float2(p.z, p.y - hip), -fold) + float2(0.0, hip - 0.04 * _Height * _Slump * h);
                n.zy = turn(n.zy, -fold);

                VertexPositionInputs v = GetVertexPositionInputs(p);
                o.hcs = v.positionCS;
                o.sp = ComputeScreenPos(v.positionCS);   // bottom up whichever way the target is flipped
                o.ws = v.positionWS;
                o.os = i.p;
                o.nOS = i.n;
                o.nWS = TransformObjectToWorldNormal(n);
                o.c = i.c;
                return o;
            #endif
            }

            half3 skin(float3 p, float3 w)
            {
                return SAMPLE_TEXTURE2D(_Skin, sampler_Skin, p.zy).rgb * w.x
                     + SAMPLE_TEXTURE2D(_Skin, sampler_Skin, p.xz).rgb * w.y
                     + SAMPLE_TEXTURE2D(_Skin, sampler_Skin, p.xy).rgb * w.z;
            }

            half4 frag(Varyings i, bool front : SV_IsFrontFace
            #ifdef HAUNT_WALL
                , out float wallDepth : SV_Depth
            #endif
            ) : SV_Target
            {
            #ifdef HAUNT_WALL
                wallDepth = HauntWallCut(i.ws, _WallAt, _WallN.xyz, _WallX, _WallY);
            #endif
                if (_Veiled > 0.5)
                    clip(_HauntLens - length((i.sp.xy / i.sp.w - _HauntLensAt.xy) * _ScaledScreenParams.xy) / min(_ScaledScreenParams.x, _ScaledScreenParams.y));
            #ifdef HAUNT_SKINNED
                // N9: Derive un-deformed rest-pose normal from screen derivatives of baked rest-pose coordinates
                // so triplanar blend weights stay locked to the sculpt with zero texture shift on moving limbs.
                float3 restN = cross(ddx(i.os), ddy(i.os));
                float restLen = length(restN);
                float3 w = pow(abs(restLen > 1e-6 ? restN / restLen : normalize(i.nOS)), 4.0);
            #else
                float3 w = pow(abs(normalize(i.nOS)), 4.0);
            #endif
                w /= w.x + w.y + w.z;
                half3 base = skin(i.os * _Tile + _Seed, w);
                half lum = dot(base, half3(0.3, 0.6, 0.1));
                // One slow, stretched read of the same skin decides where blood has run.
                half stain = dot(skin(float3(i.os.x * 2.3, i.os.y * 0.55, i.os.z * 2.3) * _Tile * 0.6 + 3.7, w), half3(0.3, 0.6, 0.1));

                if (_Form < 1.0)
                    clip(_Form * 1.15 - lum * 0.6 - 0.5 * frac(sin(dot(floor(i.os * 60.0), float3(12.9, 78.2, 37.7))) * 43758.5));

                // Bump from the skin's own light and dark.
                float3 n = normalize(i.nWS) * (front ? 1.0 : -1.0);
                float3 dx = ddx(i.ws), dy = ddy(i.ws);
                float3 r1 = cross(dy, n), r2 = cross(n, dx);
                float det = dot(dx, r1);
                float depth = 0.022 / max(_Tile, 0.2);
                float3 slope = sign(det) * (ddx(lum) * depth * r1 + ddy(lum) * depth * r2);
                float3 bn = normalize(max(abs(det), 1e-9) * n - slope);

                half ao = i.c.r * i.c.r;
                // It feeds: jaw, chest and hands are soaked, and it runs down from there.
                float bh = i.os.y / _Height, bs = abs(i.os.x) / _Height;
                half fed = saturate(1.0 - abs(bh - 0.74) * 5.0) * saturate(1.3 - bs * 6.0) + saturate(bs * 4.0 - 0.75);
                half blood = saturate((0.16 + 0.30 * _Gore + 0.26 * fed * _Gore - stain) * 7.0) * saturate(_Gore * 1.5);
                half3 tint = _Tint.rgb;
                if (_HauntKidMode > 0.5)
                {
                    // KidMode: no blood, and a clean colour over the red stains that are painted into the skin photos.
                    blood = 0.0;
                    base = _SkinDye.rgb * saturate(0.45 + 0.75 * lum);
                    tint = 1.0;
                }
                half3 albedo = base * tint * lerp(0.75, 1.25, i.c.g);
                albedo = lerp(albedo, half3(0.34, 0.010, 0.006) * (0.35 + lum), blood * 0.92);

                // The phone is the torch: light from beside the camera, a cold edge from behind, almost nothing else.
                float3 view = normalize(GetCameraPositionWS() - i.ws);
                float3 torch = normalize(view + UNITY_MATRIX_V[1].xyz * 0.55 - UNITY_MATRIX_V[0].xyz * 0.45);
                half lit = saturate(dot(bn, torch));
                half3 col = albedo * (lit * lit * 0.35 + lit * 1.25 + 0.14) * lerp(0.18, 1.0, ao);
                half wet = saturate(_Wet + blood * 0.7) * (0.35 + lum);
                col += pow(saturate(dot(bn, normalize(torch + view))), lerp(14.0, 70.0, wet)) * wet * 1.5 * ao;
                half rim = pow(1.0 - saturate(dot(bn, view)), 3.5);
                col += rim * half3(0.10, 0.15, 0.19) * ao;
                col += albedo * saturate(dot(bn, -_HauntLamp.xyz)) * _HauntLamp.w * ao;   // the lit side matches the furniture
                col += albedo * _HauntRoomLight.rgb * ao;
                UNITY_BRANCH if (_HauntRoomLight.w > 0.0 && wet > 0.04)
                {
                    half3 reflection = SAMPLE_TEXTURECUBE_LOD(_HauntRoomProbe, sampler_HauntRoomProbe, reflect(-view, bn), 0).rgb;
                    col += saturate(reflection) * (_HauntRoomLight.w * saturate(wet) * (0.38 + 0.62 * rim) * ao);
                }
                col *= 1.0 + _HauntRoom.rgb;
                col = lerp(half3(0.035, 0.040, 0.045), col, exp(-_HauntRoom.w * length(GetCameraPositionWS() - i.ws)));
                col += _Alert * (rim * 1.4 + 0.10) * half3(1.0, 0.10, 0.04);

                half flick = 0.8 + 0.2 * sin(_Age * 11.0 + _Seed * 40.0) * sin(_Age * 7.3);
                half core = pow(saturate(dot(n, view)), 1.5);
                // Tapetum lucidum eye-shine: catches the flashlight beam through deep darkness before the body resolves.
                half shine = pow(saturate(dot(n, view)), 6.0) * (0.9 + _Posture.w);
                half3 eyeCol = (_Eye.rgb * (0.35 + 1.8 * core + shine) + 0.9 * pow(core, 6.0)) * flick * (1.0 - 0.75 * _Slump);
                col = lerp(col, eyeCol, step(0.95, i.c.b));
                // The ring that brings a new look, as in every restyled monster (HauntMonsterShared.hlsl).
                UNITY_BRANCH if (_HauntRipple.y > 0.5 && IsPerspectiveProjection()) col = HauntRippleGlow(col, i.sp.xy / i.sp.w);
                return half4(col, 1.0);
            }
            ENDHLSL
        }
    }
}
