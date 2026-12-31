// Items, clothes and set pieces in every style. One call in phone/Assets/Shaders/HauntThing.shader, after its own lighting, so an item
// keeps its picture and a player still knows what it is. No material changes: the style is two globals set by HauntStyle.cs, and zero
// means "as today". integration/haunt-restyle.patch puts it in. It is not used on heads with a player's own face.
#ifndef HAUNT_PROP_RESTYLE_INCLUDED
#define HAUNT_PROP_RESTYLE_INCLUDED

#include "HauntPatterns.hlsl"

#define PROP_DEFAULT 0
#define PROP_CEL_MATTE 1
#define PROP_CRT_GLASS 2
#define PROP_BAYER_HALFTONE 3
#define PROP_PAPERCRAFT 4
#define PROP_PS1_RETRO 5
#define PROP_TOY_BLOCK 6
#define PROP_CLAY 7
#define PROP_DEPTH_PIXEL 8
#define PROP_ASCII 9
#define PROP_WATERCOLOR 10
#define PROP_INK_CROSSHATCH 11
#define PROP_GOUACHE 12
#define PROP_KNIT_WRAP 13

float _HauntPropMode;
float _HauntPropMix;       // manifest propStyle.strength
float _HauntPrevPropMode;  // the style before it, outside the ring that brings the new one
float _HauntPrevPropMix;
float4 _HauntOlderProp;    // x: mode   y: strength. The one before that, after two quick changes

// One style. col: lit colour   base: the item's own paint   p, uv: metres on the item, and its flattest plane   perPixel: metres one pixel covers
// lum: brightness of col   turned: 1 facing the viewer   facet: the same for the whole triangle   pixel: SV_Position.xy
half3 EvalPropMode(int mode, half3 col, half3 base, float3 p, float2 uv, float perPixel, half lum, half turned, half facet, float2 pixel)
{
    half outline = 1.0 - smoothstep(0.18, 0.28, turned);
    half3 made = col;
    if (mode == PROP_CEL_MATTE)
        made = lerp(base * (0.30 + 0.95 * PatSteps(saturate(lum / max(dot(base, half3(0.3, 0.6, 0.1)), 0.05)), 3.0, 0.05)), half3(0.02, 0.02, 0.025), outline);
    else if (mode == PROP_CRT_GLASS)
        made = lerp(col, lum * half3(0.55, 1.15, 0.75), 0.55) + pow(turned, 40.0) * 0.35 + pow(1.0 - turned, 3.0) * half3(0.15, 0.35, 0.22);
    else if (mode == PROP_BAYER_HALFTONE)
        made = lerp(base * 0.22, saturate(base * 1.25 + 0.08), step(PatBayer4(pixel / 3.0) + 0.03125, lum * 1.2));
    else if (mode == PROP_PAPERCRAFT)
        made = base * (0.40 + 0.85 * facet) * (0.88 + 0.24 * PatNoise(p * float3(180.0, 900.0, 180.0)));
    else if (mode == PROP_PS1_RETRO)   // one light for each triangle, 32 steps for each colour
        made = floor(saturate(col * (0.50 + 0.65 * facet)) * 31.0 + PatBayer4(pixel / 3.0) - 0.46875 + 0.5) / 31.0;
    else if (mode == PROP_TOY_BLOCK)
    {
        // Drawn blocks of 4 cm, one cube wide or two, with wide soft edges.
        float2 at = uv / 0.04;
        float row = floor(at.y);
        at.x = at.x * 0.5 + 0.5 * fmod(abs(row), 2.0);
        float2 toEdge = float2((0.5 - abs(frac(at.x) - 0.5)) * 2.0, 0.5 - abs(frac(at.y) - 0.5));
        half face = lerp(0.8, smoothstep(0.0, 0.14, min(toEdge.x, toEdge.y)), saturate(1.6 - perPixel * 120.0));
        made = col * (0.55 + 0.50 * face) * (0.94 + 0.12 * PatHash(float2(floor(at.x), row)));
    }
    else if (mode == PROP_CLAY)
    {
        float2 lump = PatWorley(p * 32.0);
        half print = step(0.4, lump.y) * (1.0 - smoothstep(0.30, 0.55, lump.x)) * sin(lump.x * 95.0) * saturate(1.6 - perPixel * 900.0);
        made = col * (0.82 + 0.28 * smoothstep(0.0, 0.7, lump.x) + 0.07 * print) + pow(turned, 9.0) * 0.05;
    }
    else if (mode == PROP_DEPTH_PIXEL)
    {
        float2 q = frac(uv * 90.0);
        half raise = (step(0.8, q.y) + step(q.x, 0.2) - step(q.y, 0.2) - step(0.8, q.x)) * 0.5 * saturate(1.8 - perPixel * 270.0);
        made = floor(saturate(col * (1.0 + 0.22 * raise)) * 9.0 + 0.5) / 9.0 * (1.0 - 0.6 * outline);
    }
    else if (mode == PROP_ASCII)
    {
        float2 at = uv * 70.0, c = floor(at);
        half mark = lerp(0.35, PatGlyph(at - c, clamp(floor(lum * 9.0 + PatHash(c)), 0.0, 7.0)), saturate(1.7 - perPixel * 350.0));
        made = base * 0.30 + saturate(base * 1.2 + 0.12) * mark * (0.25 + lum);
    }
    else if (mode == PROP_WATERCOLOR)
    {
        half field = PatNoise(p * 22.0), dry = PatNoise(p * 420.0) - 0.5;
        half pigment = 0.65 + 0.55 * field + 0.8 * pow(1.0 - turned, 2.5) - 0.3 * dry;
        made = half3(0.97, 0.95, 0.90) * pow(max(saturate(base * 1.2), 0.04), pigment) * (0.35 + 0.75 * saturate(lum * 1.6));
    }
    else if (mode == PROP_INK_CROSSHATCH)
    {
        float aa = perPixel * 260.0;
        half dark = saturate(1.05 - lum * 1.5), ink = lerp(dark * 0.7, PatHatch(uv * 260.0, dark, 4.0, aa), saturate(1.8 - aa * 2.6));
        made = lerp(half3(0.93, 0.91, 0.86), saturate(base * 1.3), 0.35) * (1.0 - 0.92 * max(ink, outline)) * saturate(0.45 + lum);
    }
    else if (mode == PROP_GOUACHE)
    {
        half stroke = PatNoise(float3((uv.x + uv.y) * 30.0, (uv.x - uv.y) * 190.0, 2.0));
        made = lerp(lum.xxx, col, 1.3) * (0.80 + 0.40 * lerp(0.5, stroke, saturate(1.6 - perPixel * 250.0))) + pow(turned, 14.0) * 0.06 * stroke;
    }
    else if (mode == PROP_KNIT_WRAP)
    {
        half stitch = lerp(0.7, PatStitch(uv * 110.0), saturate(1.6 - perPixel * 330.0));
        made = col * (0.45 + 0.72 * stitch) + base * pow(1.0 - turned, 3.0) * 0.35;
    }
    return made;
}

// os, nOS: place and normal on the item   n, view: world
half3 HauntPropRestyle(half3 col, half3 base, float3 os, float3 nOS, float3 ws, float3 n, float3 view, float2 pixel)
{
    // Patterns are sized in real centimetres, whatever scale the item was built at.
    float grow = length(float3(unity_ObjectToWorld._m00, unity_ObjectToWorld._m10, unity_ObjectToWorld._m20));
    float3 p = os * grow, away = abs(normalize(nOS));
    float2 uv = away.x > max(away.y, away.z) ? p.zy : away.y > away.z ? p.xz : p.xy;
    float3 px = fwidth(p);
    float perPixel = max(px.x, max(px.y, px.z));
    half lum = dot(col, half3(0.3, 0.6, 0.1)), turned = saturate(dot(n, view));
    float3 flat_ = cross(ddx(ws), ddy(ws));
    flat_ /= max(length(flat_), 1e-12);
    half facet = abs(dot(flat_, view));

    // Once when nothing changes. While a ring runs: again only for a style this pixel still shows.
    float3 share = HauntScreenRipple(GetNormalizedScreenSpaceUV(pixel));
    int layers = _HauntRipple.y < 0.5 ? 1 : 3;
    half3 shown = 0.0;
    UNITY_LOOP for (int k = 0; k < layers; k++)
    {
        float part = k == 0 ? share.x : k == 1 ? share.y : share.z;
        if (part > 0.0)
        {
            int mode = (int)round(k == 0 ? _HauntPropMode : k == 1 ? _HauntPrevPropMode : _HauntOlderProp.x);
            float mix_ = k == 0 ? _HauntPropMix : k == 1 ? _HauntPrevPropMix : _HauntOlderProp.y;
            half3 made = EvalPropMode(mode, col, base, p, uv, perPixel, lum, turned, facet, pixel);
            shown += part * lerp(col, made, mode == PROP_DEFAULT ? 0.0 : saturate(mix_));
        }
    }
    return shown;
}
#endif
