// Everything a restyled monster must share with phone/Assets/Shaders/HauntMonster.shader: material variables, room globals,
// vertex motion, veil, dissolve, blood and eyes. Styles define HAUNT_STYLE_VARS, include this, and write their own surface.
//
// The two blocks between BEGIN/END COPY are taken from HauntMonster.shader unchanged. tools/validate-manifests.mjs compares them
// with the live file, so a change to the monster's motion cannot leave a style behind.
#ifndef HAUNT_MONSTER_SHARED_INCLUDED
#define HAUNT_MONSTER_SHARED_INCLUDED

#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "HauntWall.hlsl"
#include "HauntPatterns.hlsl"

#ifndef HAUNT_STYLE_VARS
#define HAUNT_STYLE_VARS
#endif
// The clock the body moves by. Stop-motion clay steps it. Whatever a style puts here must stand still when _Age stands still.
#ifndef HAUNT_POSE_AGE
#define HAUNT_POSE_AGE _Age
#endif

TEXTURE2D(_Skin); SAMPLER(sampler_Skin);
CBUFFER_START(UnityPerMaterial)
float4 _Skin_ST;
float4 _Skin_TexelSize;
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
// New, shared by every style.
float _EyeStyle;   // 0 glow, 1 button_stitch, 2 toy_peg, 3 painted_cartoon
float _EyeInflate; // metres each eye grows, so buttons and pegs read across a room
float4 _EyeToy;    // rgb: colour of the toy eye
float4 _SkinDye;   // rgb: a clean colour for the skin   a: how much of it. KidMode always uses all of it
HAUNT_STYLE_VARS
CBUFFER_END

float _HauntLens;      // lens radius as a share of the screen's short side, set by RoomScares.cs
float4 _HauntLensAt;   // xy: its centre as a share of the screen, bottom up

// The real room, set for every monster by RoomLight.cs and HorrorLightEstimate.cs. All zero means "as painted".
float4 _HauntRoom;     // rgb: light colour and level minus one   w: fog per metre
float4 _HauntLamp;     // xyz: direction the strongest real light travels   w: strength
float4 _HauntRoomLight; // rgb: dim ambient irradiance   w: live environment probe weight
TEXTURECUBE(_HauntRoomProbe); SAMPLER(sampler_HauntRoomProbe);

float _HauntKidMode;   // NEW global, 1 in KidMode. Set by the style runtime from BodycamDarknessSettings.KidMode.

struct Attributes { float3 p : POSITION; float3 n : NORMAL; float4 c : COLOR; float2 uv0 : TEXCOORD0; float2 uv1 : TEXCOORD1; };

float hash(float x) { return frac(sin(x * 91.17) * 4375.5); }
float2 turn(float2 v, float a) { float s = sin(a), c = cos(a); return float2(v.x * c - v.y * s, v.x * s + v.y * c); }

// Moves a vertex exactly as HauntMonster.shader does and returns its rest-pose place, which every pattern must be drawn in.
float3 HauntPose(Attributes i, inout float3 p, inout float3 n)
{
    // Eyes are separate little spheres, so pushing them along their normals makes them bigger, not thicker.
    p += n * (_EyeInflate * step(0.95, i.c.b));
    float t = HAUNT_POSE_AGE + _Seed * 17.0;
#ifdef HAUNT_SKINNED
    // BEGIN COPY skinned
    float3 restOS = float3(i.uv0.x, i.uv0.y, i.uv1.x);
    float h = saturate(i.uv1.y);
    // Keep subtle chest swell + uncanny micro-shudder without double-animating limbs.
    float c = (h - 0.62) * 4.5;
    p.xz *= 1.0 + 0.015 * exp(-c * c) * sin(t * 2.1);
    float shudder = (_Alert * 0.004 + _Posture.z * 0.0025) * sin(t * 37.0 + h * 19.0);
    p.x += shudder * _Height;
    // END COPY skinned
    return restOS;
#else
    // BEGIN COPY sculpt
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
    // END COPY sculpt
    return i.p;
#endif
}

// The warding lens. sp is ComputeScreenPos of the unsnapped position.
void HauntVeil(float4 sp)
{
    if (_Veiled > 0.5)
        clip(_HauntLens - length((sp.xy / sp.w - _HauntLensAt.xy) * _ScaledScreenParams.xy) / min(_ScaledScreenParams.x, _ScaledScreenParams.y));
}

// The ring that brings a new style, over the monster too and in step with the world. The last thing every cartridge does, eyes included.
// Not on card and icon photos, which a flat camera takes. (Written as "unity_OrthoParams.w < 0.5", this crashes the shader compiler
// of Unity 2022.3.62, with an "internal error" and no line number.)
half3 HauntRippleOverlay(float4 sp, half3 col)
{
    UNITY_BRANCH if (_HauntRipple.y > 0.5 && IsPerspectiveProjection()) col = HauntRippleGlow(col, sp.xy / sp.w);
    return col;
}

// KidMode never shows blood, whatever the material was given.
float HauntGore() { return _HauntKidMode > 0.5 ? 0.0 : _Gore; }

// The skin photos have red stains painted into them (scarecrow, golem, clown), so no gore is not the same as clean.
// This keeps the light and dark of the photo and replaces its colour.
half3 HauntDye(half3 skin)
{
    half lum = dot(skin, half3(0.3, 0.6, 0.1));
    return lerp(skin, _SkinDye.rgb * saturate(0.45 + 0.75 * lum), _HauntKidMode > 0.5 ? 1.0 : _SkinDye.a);
}

// The tint was chosen for the photo. Dyed skin does not need it.
half3 HauntTint() { return lerp(_Tint.rgb, 1.0, _HauntKidMode > 0.5 ? 1.0 : _SkinDye.a); }

// It feeds: jaw, chest and hands are soaked, and it runs down from there. stain: brightness of one slow, stretched skin read.
half HauntBlood(float3 os, half stain, float gore)
{
    float bh = os.y / _Height, bs = abs(os.x) / _Height;
    half fed = saturate(1.0 - abs(bh - 0.74) * 5.0) * saturate(1.3 - bs * 6.0) + saturate(bs * 4.0 - 0.75);
    return saturate((0.16 + 0.30 * gore + 0.26 * fed * gore - stain) * 7.0) * saturate(gore * 1.5);
}

// The phone is the torch: light from beside the camera.
float3 HauntTorch(float3 view) { return normalize(view + UNITY_MATRIX_V[1].xyz * 0.55 - UNITY_MATRIX_V[0].xyz * 0.45); }

// Eyes. Style 0 is the original glow (its flicker peaks at 2.9 Hz). The toy eyes do not glow or flicker.
// They are drawn on the sphere's own normal, facing the viewer, because the sculpts carry no eye centre or UV.
half3 HauntEye(float3 n, float3 view, float style)
{
    if (style < 0.5)
    {
        half flick = 0.8 + 0.2 * sin(_Age * 11.0 + _Seed * 40.0) * sin(_Age * 7.3);
        half core = pow(saturate(dot(n, view)), 1.5);
        half shine = pow(saturate(dot(n, view)), 6.0) * (0.9 + _Posture.w);
        return (_Eye.rgb * (0.35 + 1.8 * core + shine) + 0.9 * pow(core, 6.0)) * flick * (1.0 - 0.75 * _Slump);
    }
    float3 right = normalize(cross(float3(0, 1, 0), view) + float3(1e-4, 0, 0)), up = cross(view, right);
    float2 d = float2(dot(n, right), dot(n, up));
    float r = length(d);
    half lit = 0.45 + 0.65 * saturate(dot(n, HauntTorch(view)));
    half glint = pow(saturate(dot(n, normalize(HauntTorch(view) + view))), 60.0);
    half3 toy = _EyeToy.rgb, col;
    if (style < 1.5)
    {
        // A sewn button: raised rim, four holes, a cross of thread.
        half rim = smoothstep(0.60, 0.68, r) * (1.0 - smoothstep(0.86, 0.94, r));
        float2 q = abs(d);
        half holes = 1.0 - smoothstep(0.075, 0.105, length(q - 0.20));
        half thread = (1.0 - smoothstep(0.035, 0.060, abs(q.x - q.y) * 0.7071)) * (1.0 - smoothstep(0.26, 0.30, r));
        col = toy * (0.72 + 0.45 * rim) * (1.0 - 0.75 * smoothstep(0.88, 0.98, r));
        col = lerp(col, toy * 0.12, holes);
        col = lerp(col, half3(0.95, 0.90, 0.80), thread);
        return col * lit + glint * 0.25 * (1.0 - thread);
    }
    if (style < 2.5)
        return toy * lit + glint * 0.9;   // a glossy round peg
    // Painted: white, iris, pupil, one fixed highlight.
    col = lerp(half3(0.96, 0.95, 0.90), toy, 1.0 - smoothstep(0.52, 0.56, r));
    col = lerp(col, half3(0.06, 0.06, 0.08), 1.0 - smoothstep(0.32, 0.36, r));
    col = lerp(col, half3(1, 1, 1), 1.0 - smoothstep(0.09, 0.12, length(d - float2(0.13, 0.17))));
    return col * lit;
}
#endif
