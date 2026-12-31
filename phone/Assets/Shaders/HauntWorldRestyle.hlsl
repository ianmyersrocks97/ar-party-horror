// The picture of the real room, restyled. One call at the very end of phone/Assets/Shaders/BodycamDarkness.shader, so there is no extra
// pass and no copy. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. integration/haunt-restyle.patch puts it in.
//
// A player walks through this picture. So, in every mode:
//   - the result is never darker than _HauntWorldFloor times the camera picture, and never below 0.22 (adult) or 0.40 (KidMode)
//   - things within arm's reach keep more of the real picture (_HauntEnvDepth), and nothing is moved, blurred for effect or shaken
//   - monsters and items have their own style, so this one is held back on them
//   - a new style comes in behind a ring that grows out of the middle of the screen (HauntPatterns.hlsl). It costs nothing when idle,
//     one style per pixel while it runs, two in the soft edge, and no pass and no copy
//   - patterns stand still. The two that move read _HauntStyleAge, which stops at ALL-STOP, and change 1 time a second or less
//   - KidMode has no scan lines, at most 60% style and picture pixels of 2
//
// Needs, from BodycamDarkness.shader: _BlitTexture, sampler_LinearClamp, _HauntEnvDepth, _HauntDisplayMatrix, _HP7, _HTint and
// DeclareDepthTexture.hlsl. Everything below is a global set by HauntStyle.cs. All zero means "no style": the picture is returned as it came.
#ifndef HAUNT_WORLD_RESTYLE_INCLUDED
#define HAUNT_WORLD_RESTYLE_INCLUDED

#include "HauntPatterns.hlsl"

#define WORLD_REAL_ROOM_CLEAN 0
#define WORLD_BODYCAM_DARK 1
#define WORLD_CEL_POSTER 2
#define WORLD_CEL_TOYBOX 3
#define WORLD_CRT_PHOSPHOR 4
#define WORLD_BAYER_CRT 5
#define WORLD_TORN_PAPER 6
#define WORLD_PS1_BODYCAM 7
#define WORLD_DEPTH_PIXEL_WORLD 8
#define WORLD_ASCII_MATRIX 9
#define WORLD_WATERCOLOR_STORYBOOK 10
#define WORLD_INK_CROSSHATCH 11
#define WORLD_GOUACHE_OIL 12
#define WORLD_KNIT_TACTILE 13

float _HauntWorldMode;    // one of the numbers above
float _HauntWorldMix;     // manifest stylizeStrength
float _HauntWorldFloor;   // manifest walkFloor. Zero: the style runtime is not running
float4 _HauntWorldLook;   // x: cell in real pixels   y: steps of tone   z: ink on edges   w: paper, canvas or wool texture
float4 _HauntWorldQuant;  // x: Bayer dither   y: real pixels per picture pixel
float _HauntKidMode;

// The style before this one, outside the ring that brings the new one.
float _HauntPrevWorldMode, _HauntPrevWorldMix;
float4 _HauntPrevWorldLook, _HauntPrevWorldQuant;
float4 _HauntPrevLight;   // its bodycam   x: darkness   y: grain   z: vignette   w: scan lines
float4 _HauntPrevTint;    // rgb: its genre tint
float4 _HauntPrevGrade;   // x: saturation   y: strength of the tint   z: its walking floor, at least the 0.22 or 0.40 of this moment
// The one before that, while its ring is still on the way out after two quick changes.
float4 _HauntOlderWorld;  // x: mode   y: mix
float4 _HauntOlderWorldLook, _HauntOlderWorldQuant, _HauntOlderLight, _HauntOlderTint, _HauntOlderGrade;

// Darkness, tint, grain and walking floor belong to a style as much as its pattern does. Without this the whole room would jump when the
// ring starts. grade: saturation, strength of the tint, walking floor.
// Called once by BodycamDarkness.shader, before it uses them.
void HauntRippleGrade(float2 uv, inout float4 light, inout float3 tint, inout float3 grade)
{
    UNITY_BRANCH if (_HauntRipple.y > 0.5)
    {
        float3 share = HauntScreenRipple(uv);
        light = light * share.x + _HauntPrevLight * share.y + _HauntOlderLight * share.z;
        tint = tint * share.x + _HauntPrevTint.rgb * share.y + _HauntOlderTint.rgb * share.z;
        grade = grade * share.x + _HauntPrevGrade.xyz * share.y + _HauntOlderGrade.xyz * share.z;
    }
}

float WorldLum(float3 c) { return dot(c, float3(0.299, 0.587, 0.114)); }
float3 WorldTap(float2 uv) { return SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, saturate(uv), 0).rgb; }

// Metres to the real surface, 0 when the phone does not know.
float WorldDepth(float2 uv)
{
    if (_HP7.x < 0.5) return 0.0;
    float2 at = saturate(mul(_HauntDisplayMatrix, float4(uv.x, 1.0 - uv.y, 1.0, 0.0)).xy);
    float d = SAMPLE_TEXTURE2D_LOD(_HauntEnvDepth, sampler_HauntEnvDepth, at, 0).r;
    return d > 0.15 && d < 20.0 ? d : 0.0;
}

// Every pixel has the floor of the style it shows (share: HauntScreenRipple), and none is ever under 0.22, or 0.40 in KidMode.
float WorldFloor(float3 share)
{
    return max(share.x * _HauntWorldFloor + share.y * _HauntPrevGrade.z + share.z * _HauntOlderGrade.z, _HauntKidMode > 0.5 ? 0.40 : 0.22);
}

// Lifts what a style made too dark. Adding grey, not scaling, so a black pen line on a white door still reads as a line on a door.
// hold: 1, or less while the signal drops out in a scare. KidMode always holds.
float3 WorldKeepWalkable(float3 col, float3 feed, float hold, float3 share)
{
    float least = WorldLum(feed) * WorldFloor(share) * (_HauntKidMode > 0.5 ? 1.0 : hold);
    return saturate(col) + max(0.0, least - WorldLum(saturate(col)));
}

// One style. Nothing in here may take a derivative: it runs inside a branch.
// lum: brightness of col   lit: what darkness, torch and grade did to this pixel   edge: outlines of real things   metres: 0 when unknown
float3 EvalWorldMode(int mode, float3 col, float3 feed, float2 uv, float2 pixel, float2 px, float metres, float lit, float lum, float edge, float4 look, float4 quant, bool kid, float3 tint)
{
    float cell = clamp(look.x, 1.0, 24.0), steps = clamp(look.y, 2.0, 16.0), inkOn = look.z, tooth = look.w;
    float3 made = col;

    if (mode == WORLD_CEL_POSTER || mode == WORLD_CEL_TOYBOX)
    {
        // Flat steps of light in the room's own colours, and an ink line round things.
        float flat_ = PatSteps(lum, steps, 0.05) + 0.5 / steps;
        made = col * (flat_ / max(lum, 0.02));
        made = lerp(WorldLum(made).xxx, made, mode == WORLD_CEL_TOYBOX ? 1.20 : 1.35);
        made *= 1.0 - edge * inkOn * (mode == WORLD_CEL_TOYBOX ? 0.45 : 0.85);
    }
    else if (mode == WORLD_CRT_PHOSPHOR)
    {
        float3 tube = tint * (0.10 + 1.15 * lum) + pow(lum, 3.0) * 0.35;
        float stripe = fmod(floor(pixel.x / 2.0), 3.0);
        tube *= lerp(1.0, 0.82 + 0.54 * float3(stripe < 0.5 ? 1.0 : 0.0, stripe > 0.5 && stripe < 1.5 ? 1.0 : 0.0, stripe > 1.5 ? 1.0 : 0.0), tooth * 0.6);
        if (!kid) tube *= 1.0 - 0.14 * (0.5 + 0.5 * cos(pixel.y * 6.2831853 / max(cell, 3.0)));
        made = tube * (1.0 + 0.05 * sin(_HauntStyleAge * 1.3 + uv.y * 5.0));     // the tube breathes, 0.2 Hz
    }
    else if (mode == WORLD_BAYER_CRT)
    {
        float cut = PatBayer4(pixel / max(cell, 1.0)) - 0.46875;
        float tone = floor(saturate(lum) * (steps - 1.0) + 0.5 + cut * 0.98) / (steps - 1.0);
        made = lerp(tint * 0.05, tint, saturate(tone));
    }
    else if (mode == WORLD_TORN_PAPER)
    {
        // Sheets of paper, one behind the other: by distance when it is known, by brightness when it is not.
        float rag = PatNoise(float3(pixel / 26.0, 1.0)) * 0.7 + PatNoise(float3(pixel / 7.0, 2.0)) * 0.3 - 0.5;
        float at = metres > 0.0 ? log2(max(metres, 0.3)) * 1.6 + 4.0 + rag * 0.22 : lum * steps + rag * 0.35;
        float sheet = floor(at), tear = 1.0 - smoothstep(0.02, 0.10, frac(at));
        float fibre = PatNoise(float3(pixel.x / 2.2, pixel.y / 14.0, 3.0));
        float3 kraft = lerp(float3(1.0, 0.96, 0.88), float3(0.86, 0.74, 0.58), PatHash(float2(sheet, 5.0)));
        made = kraft * (0.12 + PatSteps(lum, steps, 0.08) * 0.95 + 0.5 / steps) * lerp(1.0, 0.86 + 0.28 * fibre, tooth);
        made = lerp(made, float3(0.98, 0.97, 0.94) * saturate(0.35 + lum), tear * 0.8);
    }
    else if (mode == WORLD_PS1_BODYCAM || mode == WORLD_DEPTH_PIXEL_WORLD)
    {
        // Bigger picture pixels. Four at most (two in KidMode), or a chair leg would vanish.
        float big = min(max(quant.y, 1.0), kid ? 2.0 : 4.0);
        float2 corner = floor(pixel / big);
        made = big > 1.5 ? WorldTap(uv + ((corner + 0.5) * big - pixel) * px) * lit : col;
        if (mode == WORLD_PS1_BODYCAM)
            made = floor(saturate(made) * 31.0 + (PatBayer4(corner) - 0.46875) * quant.x + 0.5) / 31.0;
        else
        {
            // Steps of brightness, not of red, green and blue apart: those step in different places and leave coloured rings on a grey wall.
            float top = max(made.r, max(made.g, made.b));
            made *= max(floor(saturate(top) * steps + 0.5), 0.5) / steps / max(top, 0.02);
            // Outlines from depth: the near side of a jump goes dark, its far side a little light.
            float2 far_ = px * big * 2.0;
            float a = WorldDepth(uv + float2(far_.x, 0)), b = WorldDepth(uv - float2(far_.x, 0)), c = WorldDepth(uv + float2(0, far_.y)), d = WorldDepth(uv - float2(0, far_.y));
            float jump = metres > 0.0 ? max(max(a, b), max(c, d)) - metres : 0.0, back = metres > 0.0 ? metres - min(min(a, b), min(c, d)) : 0.0;
            made *= 1.0 - 0.65 * inkOn * smoothstep(0.12, 0.30, jump);
            made *= 1.0 + 0.25 * inkOn * smoothstep(0.12, 0.30, back);
        }
    }
    else if (mode == WORLD_ASCII_MATRIX)
    {
        // The real picture stays under the characters: they add light and take a little away, and never replace it.
        float size = max(cell, 6.0);
        float2 at = floor(pixel / size), q = pixel / size - at;
        float tone = WorldLum(WorldTap(uv + ((at + 0.5) * size - pixel) * px)) * lit;
        float own = PatHash(at), roll = PatHash(at + floor(_HauntStyleAge * 0.5 + own * 13.0) * 1.7);   // each changes every 2 seconds, not together
        float mark = PatGlyph(q, clamp(floor(tone * 8.0 + roll * 2.0 - 0.6), 0.0, 7.0));
        made = lerp(lum.xxx * tint, col, 0.35) * 0.80 + tint * mark * (0.10 + 0.55 * tone);
    }
    else if (mode == WORLD_WATERCOLOR_STORYBOOK)
    {
        // A light wash: neighbours run together, pigment gathers at the borders, white paper shows through.
        float2 r = px * 3.5 * max(cell, 1.0);
        float3 wet = (WorldTap(uv + r) + WorldTap(uv - r) + WorldTap(uv + float2(r.x, -r.y)) + WorldTap(uv + float2(-r.x, r.y))) * 0.25 * lit;
        float grain = PatNoise(float3(pixel / 3.1, 7.0)) * 0.6 + PatNoise(float3(pixel / 9.0, 8.0)) * 0.4;
        float pool = smoothstep(0.02, 0.14, abs(WorldLum(wet) - lum));
        made = lerp(wet, col, 0.35);
        made = lerp(WorldLum(made).xxx, made, 1.20);
        made = lerp(made, made * lit + (1.0 - made) * 0.22 * min(lit, 1.0), 0.8);
        made *= 1.0 - 0.30 * pool * inkOn;
        made *= 1.0 + tooth * 0.22 * (grain - 0.5);
    }
    else if (mode == WORLD_INK_CROSSHATCH)
    {
        float ink = PatHatch(pixel / max(cell, 4.0), saturate(1.0 - lum * 1.35), min(steps, 4.0), 0.12);
        float grain = PatNoise(float3(pixel / 2.7, 4.0));
        float3 paper = lerp(float3(0.95, 0.93, 0.88), saturate(col * 1.4), 0.25) * saturate(0.35 + lum * 1.2) * lerp(1.0, 0.90 + 0.20 * grain, tooth);
        made = paper * (1.0 - 0.90 * max(ink, edge * inkOn));
    }
    else if (mode == WORLD_GOUACHE_OIL)
    {
        // Four corners of a brush mark: the calmest one wins, so flat things turn to paint and outlines stay sharp.
        float2 r = px * max(cell, 2.0);
        float3 best = col / max(lit, 0.05);
        float calm = 9.0;
        for (int k = 0; k < 4; k++)
        {
            float2 way = float2(k == 0 || k == 3 ? 1.0 : -1.0, k < 2 ? 1.0 : -1.0) * r;
            float3 a = WorldTap(uv + way * 0.5), b = WorldTap(uv + way * float2(1.4, 0.5)), c = WorldTap(uv + way * float2(0.5, 1.4));
            float3 mean = (a + b + c) / 3.0;
            float rough = dot(abs(a - mean) + abs(b - mean) + abs(c - mean), 1.0);
            if (rough < calm) { calm = rough; best = mean; }
        }
        float mark = PatNoise(float3((pixel.x + pixel.y) / 22.0, (pixel.x - pixel.y) / 4.0, 6.0));
        made = lerp(WorldLum(best).xxx, best, 1.25) * lit;
        made *= 1.0 + tooth * 0.30 * (mark - 0.5);
    }
    else if (mode == WORLD_KNIT_TACTILE)
    {
        float size = clamp(cell, 6.0, 16.0);
        float2 at = pixel / size, mid = (floor(at) + 0.5) * size;
        float stitch = PatStitch(at);
        made = lerp(col, WorldTap(uv + (mid - pixel) * px) * lit, 0.55);        // one stitch, one colour of wool
        made *= lerp(1.0, 0.62 + 0.55 * stitch, tooth);
    }
    return made;
}

// col: the finished bodycam picture   uv: where it was read   screen: 0..1 across the screen, before the lens bend   hold: see above
float3 HauntWorldRestyle(float3 col, float2 uv, float2 screen, float hold)
{
    if (_HauntWorldFloor <= 0.0) return col;
    float2 pixel = screen * _ScreenParams.xy, px = 1.0 / _ScreenParams.xy;
    float3 feed = WorldTap(uv);
    bool kid = _HauntKidMode > 0.5;

    float metres = WorldDepth(uv), scene = LinearEyeDepth(SampleSceneDepth(uv), _ZBufferParams);
    float held = metres > 0.0 ? lerp(0.60, 1.0, smoothstep(0.5, 1.6, metres)) : 1.0;
    // Virtual: nearer than the real surface, or anything at all in the depth picture when the phone has no depth of the room.
    bool ours = metres > 0.0 ? scene < metres - 0.12 : scene < 15.0;
    held *= ours ? 0.30 : 1.0;

    float lum = WorldLum(col), lit = (lum + 0.015) / (WorldLum(feed) + 0.015);   // what darkness, torch and grade did to this pixel
    float edge = smoothstep(0.05, 0.16, fwidth(lum));      // outlines of real things, read before any branch

    // The ring is measured where the picture was read, like the monsters and props in it, so the lens bend moves all of them together.
    // Idle: the chosen style once and nothing else. While a ring runs: again only for a style this pixel still shows.
    float3 share = HauntScreenRipple(uv), shown = 0.0;
    int layers = _HauntRipple.y < 0.5 ? 1 : 3;
    UNITY_LOOP for (int k = 0; k < layers; k++)
    {
        float part = k == 0 ? share.x : k == 1 ? share.y : share.z;
        if (part > 0.0)
        {
            int mode = (int)round(k == 0 ? _HauntWorldMode : k == 1 ? _HauntPrevWorldMode : _HauntOlderWorld.x);
            float mixed = k == 0 ? min(_HauntWorldMix, kid ? 0.6 : 1.0) : k == 1 ? min(_HauntPrevWorldMix, kid ? 0.6 : 1.0) : min(_HauntOlderWorld.y, kid ? 0.6 : 1.0);
            float4 look = k == 0 ? _HauntWorldLook : k == 1 ? _HauntPrevWorldLook : _HauntOlderWorldLook;
            float4 quant = k == 0 ? _HauntWorldQuant : k == 1 ? _HauntPrevWorldQuant : _HauntOlderWorldQuant;
            float3 tint = k == 0 ? _HTint.rgb : k == 1 ? _HauntPrevTint.rgb : _HauntOlderTint.rgb;
            float3 made = EvalWorldMode(mode, col, feed, uv, pixel, px, metres, lit, lum, edge, look, quant, kid, tint);
            // Modes 0 and 1 are the real room and today's bodycam: only the walking floor applies.
            shown += part * lerp(col, made, mode < WORLD_CEL_POSTER ? 0.0 : mixed * held);
        }
    }

    return WorldKeepWalkable(HauntRippleGlow(shown, uv), feed, hold, share);
}
#endif
