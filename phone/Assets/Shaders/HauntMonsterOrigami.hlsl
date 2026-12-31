// Room 4 (BKP): folded paper. Every triangle is lit as one flat sheet, folds show their white core, and the monster tears itself out of
// the air. Works on any sculpt; meshes from tools/bake-haunt-proxies.mjs have bigger, cleaner folds.
// Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. Use through HauntMonsterOrigami.shader.
#ifndef HAUNT_MONSTER_ORIGAMI_INCLUDED
#define HAUNT_MONSTER_ORIGAMI_INCLUDED

// _PaperFiber  0 smooth card .. 1 rough kraft
// _PaperPhoto  0 one clean sheet .. 1 the skin photo printed on it
// _FoldSnap    0 every triangle its own fold. Higher joins neighbours that nearly line up into one bigger facet: 2 big, 5 small
// _FoldLine    strength of the pale line along a fold
#define HAUNT_STYLE_VARS float _PaperFiber; float _PaperPhoto; float _FoldSnap; float _FoldLine;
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

    // One flat normal per triangle. The cross product may point either way, so it is turned to the side the smooth normal is on.
    float3 flatN = cross(ddx(i.ws), ddy(i.ws));
    float len = length(flatN);
    flatN = len > 1e-12 ? flatN / len : n;
    flatN *= dot(flatN, n) < 0.0 ? -1.0 : 1.0;
    float3 fold = _FoldSnap > 0.5 ? normalize(round(flatN * _FoldSnap) + flatN * 0.05) : flatN;
    float crease = saturate(length(fwidth(fold)) * 1.4) * _FoldLine;

    half3 photo = HauntSkin(i.os, w, max(HauntSkinLod(perPixel), 3.0));
    // Torn paper: what is left near the tear shows its white fibres.
    float tear = 1.0;
    if (_Form < 1.0) { tear = HauntFormSpread(i.os, 9.0 / max(_Height, 0.1)); clip(tear); }

    // Long pulp fibres and a fine tooth. They fade before they are smaller than a pixel.
    float close = saturate(1.6 - perPixel * 500.0);
    float fibre = PatNoise(i.os * float3(90.0, 420.0, 90.0)) * 0.6 + PatNoise(i.os.zxy * float3(60.0, 300.0, 60.0)) * 0.4;
    float grain = lerp(0.5, fibre, _PaperFiber * close);

    half ao = i.c.r * i.c.r;
    half3 albedo = HauntDye(lerp(HauntLum(photo).xxx * 0.5 + 0.35, photo, _PaperPhoto)) * HauntTint();
    albedo *= 0.90 + 0.20 * PatHash(round(fold * 4.0) + 9.0);            // no two sheets are quite the same
    albedo = saturate(albedo * (0.80 + 0.40 * grain));
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = HauntSoaked(i.os, w, gore);
    albedo = lerp(albedo, half3(0.36, 0.020, 0.012) * (0.6 + 0.5 * grain), blood * 0.85);   // paper drinks it

    half3 col = albedo * (HauntTorchLight(fold, torch, 0.30) * lerp(0.55, 1.0, ao) + HauntRoomFill(fold) * ao);
    col = lerp(col, half3(0.95, 0.93, 0.88) * (0.45 + 0.75 * saturate(dot(fold, torch))), saturate(crease * 0.55 + 1.0 - smoothstep(0.02, 0.07, tear)));
    half damp = HauntWet(blood) * 0.35;
    col += HauntShine(view, fold, damp, 4.0) * ao;

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
