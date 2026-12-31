// Room 1 (CRE): flat matte cel paint, an ink outline, and black magnetic ferrofluid that stands up in spikes while the monster can be
// struck. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. Use through HauntMonsterCelFerro.shader.
#ifndef HAUNT_MONSTER_CELFERRO_INCLUDED
#define HAUNT_MONSTER_CELFERRO_INCLUDED

// _CelBands    flat steps of light, 2..5
// _CelInk      outline width as a share of the turned-away edge, 0..0.5
// _FerroShare  0 a few drops .. 1 nearly covered
// _FerroSpike  tallest spike in model metres
// _FerroScale  spikes per model metre
#define HAUNT_STYLE_VARS float _CelBands; float _CelInk; float _FerroShare; float _FerroSpike; float _FerroScale;
#include "HauntMonsterShared.hlsl"
#include "HauntMonsterKit.hlsl"

Varyings vert(Attributes i)
{
    float3 p = i.p, n = i.n, os = HauntPose(i, p, n);
    p += n * (_FerroSpike * FerroPeak(os, _FerroScale) * FerroEnergy() * FerroPool(os, i.c.r, _FerroShare) * step(i.c.b, 0.94));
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

    // Flat paint: the photo is read far too blurred to show hairs or stains, only its patches of colour.
    half3 skin = HauntSkin(i.os, w, max(HauntSkinLod(perPixel), 5.0));
    half lum = HauntLum(skin);
    if (_Form < 1.0) clip(HauntFormLeft(i.os, lum, 40.0));

    float pool = FerroPool(i.os, i.c.r, _FerroShare), peak = FerroPeak(i.os, _FerroScale);
    float3 bn = HauntBump(i.ws, n, peak * pool, 0.030 * (0.35 + FerroEnergy()));
    half ao = i.c.r * i.c.r;

    half3 albedo = HauntDye(skin) * HauntTint();
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = step(0.5, HauntSoaked(i.os, w, gore));   // one flat red shape, like a print
    albedo = lerp(albedo, half3(0.42, 0.015, 0.010), blood);

    float light = saturate(dot(n, torch)) * lerp(0.45, 1.0, ao);
    half band = PatSteps(light, max(_CelBands, 2.0), fwidth(light));
    half3 col = albedo * (0.30 + 1.45 * band) + albedo * HauntRoomFill(n) * lerp(0.5, 1.0, band);
    float turned = saturate(dot(n, view)), soft = fwidth(turned) + 0.01;
    half ink = max(1.0 - smoothstep(_CelInk - soft, _CelInk + soft, turned), 1.0 - smoothstep(0.20, 0.30, i.c.r));
    col = lerp(col, half3(0.015, 0.013, 0.018), ink);

    // Ferrofluid: black, and razor-sharp where it shines. In KidMode it is a clear jelly of the monster's own clean colour.
    float ndh = saturate(dot(bn, normalize(torch + view)));
    half gloss = 0.25 + 0.55 * HauntWet(blood);
    half3 body = HauntKid() ? HauntDye(skin) * 0.55 : half3(0.012, 0.012, 0.016);
    half3 oil = body * (0.6 + 0.8 * saturate(dot(bn, torch))) + pow(ndh, 70.0) * 1.3
              + smoothstep(0.35, 0.55, reflect(-view, bn).y) * pow(1.0 - saturate(dot(bn, view)), 2.0) * 0.45
              + HauntShine(view, bn, gloss, 1.0);
    col = lerp(col, oil, pool);

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
