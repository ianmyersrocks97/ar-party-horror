// Room 11 (FIN): pen and ink. The darker it is, the more directions the strokes cross in, on paper with graphite rubbed into it. Strokes
// lie on the body, not on the screen. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. Use through HauntMonsterInkHatch.shader.
#ifndef HAUNT_MONSTER_INKHATCH_INCLUDED
#define HAUNT_MONSTER_INKHATCH_INCLUDED

// _InkScale     strokes per model metre
// _InkLevels    directions that can cross, 2..4
// _InkOutline   outline width as a share of the turned-away edge, 0..0.5
// _InkBoil      times a second the drawing is redrawn, 3 at most
// _InkTone      0 black on white .. 1 on paper of the monster's colour (KidMode: at least 0.7)
// _InkGraphite  0 clean .. 1 rubbed pencil
#define HAUNT_STYLE_VARS float _InkScale; float _InkLevels; float _InkOutline; float _InkBoil; float _InkTone; float _InkGraphite;
#include "HauntMonsterShared.hlsl"
#include "HauntMonsterKit.hlsl"

Varyings vert(Attributes i)
{
    float3 p = i.p, n = i.n, os = HauntPose(i, p, n);
    return HauntPack(i, os, p, n);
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

    half3 skin = HauntSkin(i.os, w, HauntSkinLod(perPixel) + 1.5);
    half lum = HauntLum(skin);
    if (_Form < 1.0) clip(HauntFormLeft(i.os, lum, 50.0));

    half ao = i.c.r * i.c.r;
    half3 albedo = HauntDye(skin) * HauntTint() * lerp(0.75, 1.25, i.c.g);
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = HauntSoaked(i.os, w, gore);

    float light = saturate(dot(n, torch) * 0.85 + 0.15) * lerp(0.35, 1.0, ao) + HauntLum(HauntRoomFill(n)) * 0.5;
    float dark = saturate(1.05 - light * (0.65 + 0.9 * lum));

    // Fine strokes turn to grey before they turn to noise.
    float aa = perPixel * _InkScale, close = saturate(1.8 - aa * 2.6);
    float3 p = i.os * _InkScale + PatHash(float2(floor(_Age * min(_InkBoil, 3.0)), 1.0)) * 0.45;
    float ink = PatHatch(p.zy, dark, _InkLevels, aa) * w.x + PatHatch(p.xz, dark, _InkLevels, aa) * w.y + PatHatch(p.xy, dark, _InkLevels, aa) * w.z;
    ink = lerp(dark * 0.75, ink, close);
    float tooth = PatNoise(i.os * 260.0) * 0.6 + PatNoise(i.os * 90.0) * 0.4;
    float rubbed = _InkGraphite * dark * lerp(0.5, smoothstep(0.35, 0.75, tooth), saturate(1.6 - perPixel * 330.0));

    float turned = saturate(dot(n, view)), soft = fwidth(turned) + 0.01;
    ink = max(ink, 1.0 - smoothstep(_InkOutline - soft, _InkOutline + soft, turned));

    half3 dye = saturate(HauntDye(skin) * 1.25 + 0.05);
    half3 paper = lerp(half3(0.93, 0.91, 0.86), dye, HauntKid() ? max(_InkTone, 0.7) : _InkTone);
    paper = lerp(paper, half3(0.62, 0.030, 0.025), blood * 0.9);        // the only colour on an adult page
    half3 col = lerp(paper, paper * half3(0.40, 0.41, 0.44), saturate(rubbed));
    col = lerp(col, half3(0.030, 0.028, 0.035), ink * 0.96);
    col *= 0.25 + 0.80 * saturate(dot(n, torch) * 0.6 + 0.4);
    col += albedo * HauntRoomFill(n) * 0.25;
    col += HauntShine(view, n, HauntWet(blood) * 0.3, 4.0) * ao;

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
