// Rooms 3 (SEC) and 9 (DEV): a monster made of printed dots, of glowing wire, or of characters. All three are drawn from rest-pose space
// or screen pixels, because the sculpts have no UVs. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space.
// Use through HauntMonsterBayerAscii.shader.
#ifndef HAUNT_MONSTER_BAYERASCII_INCLUDED
#define HAUNT_MONSTER_BAYERASCII_INCLUDED

// _GlyphMode   0 Bayer 4x4 halftone, 1 wireframe with characters, 2 characters over ferrofluid
// _GlyphScale  characters or grid squares per model metre
// _GlyphHz     how often a character may change, 3 at most. Each cell changes at its own moment, so the body never blinks
// _DotPixel    real pixels per halftone dot
// _InkLow, _InkHigh  the two inks   _InkHue 0 two inks .. 1 the monster's own colour (KidMode: always its clean colour)
// _FerroSpike, _FerroScale  as in the cel look, mode 2 only
#define HAUNT_STYLE_VARS float _GlyphMode; float _GlyphScale; float _GlyphHz; float _DotPixel; float4 _InkLow; float4 _InkHigh; float _InkHue; float _FerroSpike; float _FerroScale;
#include "HauntMonsterShared.hlsl"
#include "HauntMonsterKit.hlsl"

Varyings vert(Attributes i)
{
    float3 p = i.p, n = i.n, os = HauntPose(i, p, n);
    if (_GlyphMode > 1.5)
        p += n * (_FerroSpike * FerroPeak(os, _FerroScale) * FerroEnergy() * FerroPool(os, i.c.r, 0.25) * step(i.c.b, 0.94));
    return HauntPack(i, os, p, n);
}

// x: wire   y: character, for one plane.
float2 GlyphPlane(float2 m, float w, float aa, float shade)
{
    float2 mark = 0.0;
    UNITY_BRANCH if (w > 0.02)
    {
        float2 uv = m * _GlyphScale, cell = floor(uv);
        mark.x = max(max(PatLine(uv.x, 0.045, aa), PatLine(uv.y, 0.045, aa)), PatLine(uv.x + uv.y, 0.030, aa) * 0.6);
        float own = PatHash(cell + 7.0), roll = PatHash(cell + floor(_Age * min(_GlyphHz, 3.0) + own * 9.0) * 3.1);
        mark.y = PatGlyph(uv - cell, clamp(floor(shade * 7.0 + roll * 2.4 - 0.4), 0.0, 7.0));
    }
    return mark * w;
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
    HauntVeil(i.sp);

    float perPixel;
    float3 w = HauntPlanes(i, perPixel);
    float3 n = normalize(i.nWS) * (front ? 1.0 : -1.0), view = normalize(GetCameraPositionWS() - i.ws), torch = HauntTorch(view);

    half3 skin = HauntSkin(i.os, w, HauntSkinLod(perPixel) + 1.0);
    half lum = HauntLum(skin);
    if (_Form < 1.0) clip(HauntFormLeft(i.os, lum, max(_GlyphScale, 8.0)));

    half ao = i.c.r * i.c.r;
    half3 albedo = HauntDye(skin) * HauntTint() * lerp(0.7, 1.3, i.c.g);
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = HauntSoaked(i.os, w, gore);

    float pool = _GlyphMode > 1.5 ? FerroPool(i.os, i.c.r, 0.25) : 0.0;
    float3 bn = HauntBump(i.ws, n, FerroPeak(i.os, max(_FerroScale, 1.0)) * pool, 0.025);
    float ndh = saturate(dot(bn, normalize(torch + view))), edge = pow(1.0 - saturate(dot(n, view)), 3.0);
    half wet = HauntWet(blood);
    half3 lit = albedo * (HauntTorchLight(n, torch, 0.1) * HauntShade(ao) + HauntRoomFill(n) * ao) + pow(ndh, 24.0) * wet * 0.5;
    lit += HauntShine(view, n, wet, 4.0);
    half shade = saturate(HauntLum(lit) * 1.15 + edge * 0.20);

    float hue = HauntKid() ? 1.0 : _InkHue;
    half3 dye = HauntDye(skin);
    half3 low = lerp(_InkLow.rgb, dye * 0.38, hue), high = lerp(_InkHigh.rgb, saturate(dye * 1.15 + 0.08), hue);
    high = lerp(high, half3(0.85, 0.06, 0.04), blood);
    half3 col;
    if (_GlyphMode < 0.5)
    {
        // Halftone. The outline stays solid so the shape holds in the dark.
        float cut = PatBayer4(i.hcs.xy / max(_DotPixel, 1.0)) + 0.03125;
        col = lerp(low, high, step(cut, shade));
        col = lerp(col, high * 0.8, smoothstep(0.55, 0.75, edge));
    }
    else
    {
        float aa = perPixel * _GlyphScale, near = saturate(1.7 - aa * 5.0);   // too small to read: plain shade
        float2 mark = GlyphPlane(i.os.zy, w.x, aa, shade) + GlyphPlane(i.os.xz, w.y, aa, shade) + GlyphPlane(i.os.xy, w.z, aa, shade);
        float wire = _GlyphMode < 1.5 ? 1.0 : 0.0;
        float drawn = lerp(0.30, max(mark.x * wire, mark.y * lerp(1.0, 0.45, wire)), near);
        col = lerp(low, high, saturate(drawn * (0.35 + 1.1 * shade) + edge * 0.7));
        half3 oil = low * 0.35 + pow(ndh, 70.0) * 1.2 + high * edge * 0.5 + HauntShine(view, bn, 0.6, 1.0);
        col = lerp(col, oil, pool);
    }

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
