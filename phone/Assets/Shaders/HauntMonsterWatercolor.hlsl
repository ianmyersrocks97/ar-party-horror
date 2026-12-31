// Room 10 (DOC): watercolour. Thin washes on cotton paper, pigment pooled where a wash dried, grain in the hollows of the paper. It
// arrives like ink spreading in water. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space.
// Use through HauntMonsterWatercolor.shader.
#ifndef HAUNT_MONSTER_WATERCOLOR_INCLUDED
#define HAUNT_MONSTER_WATERCOLOR_INCLUDED

// _WashScale  washes per model metre
// _WashPool   dark rims where a wash dried, 0..1
// _WashGrain  pigment caught in the paper, 0..1
// _WashPaper  0 deep colour .. 1 mostly paper
#define HAUNT_STYLE_VARS float _WashScale; float _WashPool; float _WashGrain; float _WashPaper;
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

    half3 skin = HauntSkin(i.os, w, max(HauntSkinLod(perPixel), 5.0));
    float spread = 1.0;
    if (_Form < 1.0) { spread = HauntFormSpread(i.os, 7.0 / max(_Height, 0.1)); clip(spread); }

    // Three washes laid over each other. Their borders are where the pigment gathers.
    float field = PatNoise(i.os * _WashScale) * 0.7 + PatNoise(i.os * _WashScale * 2.3 + 11.0) * 0.3;
    half ao = i.c.r * i.c.r;
    float shade = 1.0 - saturate(dot(n, torch) * 0.75 + 0.25) * lerp(0.5, 1.0, ao);
    float wash = (shade * 0.75 + field * 0.6) * 3.0, aa = fwidth(wash) + 0.06;
    float layers = floor(wash) + smoothstep(0.5 - aa, 0.5 + aa, frac(wash));
    float border = 1.0 - smoothstep(0.0, 0.16 + aa, abs(frac(wash) - 0.5));
    float turned = saturate(dot(n, view)), rim = pow(1.0 - turned, 3.0);

    float close = saturate(1.6 - perPixel * 420.0);
    float tooth = lerp(0.5, PatNoise(i.os * 330.0) * 0.6 + PatNoise(i.os * 130.0) * 0.4, close);

    half3 albedo = HauntDye(skin) * HauntTint();
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = HauntSoaked(i.os, w, gore);
    albedo = lerp(albedo, half3(0.55, 0.030, 0.040), blood);

    // Paint is a filter over white paper: twice the pigment is the colour squared, not grey.
    float pigment = lerp(1.0, 0.35, _WashPaper) * (0.45 + 0.42 * layers + _WashPool * (0.55 * border + 0.9 * rim)
                  + 0.8 * (1.0 - smoothstep(0.0, 0.12, spread)));
    pigment *= 1.0 + _WashGrain * (0.5 - tooth) * 1.3;
    half3 paper = half3(0.97, 0.95, 0.90) * (0.94 + 0.10 * tooth);
    half3 col = paper * pow(max(saturate(albedo * 1.35), 0.03), max(pigment, 0.05));

    // Still a thing in a dark room: the torch decides how much of the page can be seen.
    col *= 0.22 + 0.72 * saturate(dot(n, torch) * 0.7 + 0.3);
    col += albedo * HauntRoomFill(n) * ao;
    col += HauntShine(view, n, HauntWet(blood) * 0.35, 4.0) * ao;

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
