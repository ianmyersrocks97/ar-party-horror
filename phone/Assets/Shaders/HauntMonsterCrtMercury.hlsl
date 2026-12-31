// Room 2 (AUD): liquid mercury seen on a phosphor tube. The skin melts into rippling metal, and a still line pattern gives it the tube's
// colour. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. Use through HauntMonsterCrtMercury.shader.
#ifndef HAUNT_MONSTER_CRTMERCURY_INCLUDED
#define HAUNT_MONSTER_CRTMERCURY_INCLUDED

// _MercuryFlow   0 the monster's own skin .. 1 all metal
// _MercuryWave   ripple height in world metres
// _Phosphor      rgb: the tube's colour   a: how much of it
// _PhosphorLine  0..0.35 darkness of the lines. They never move, and KidMode has none
// _PhosphorPitch real pixels per line
#define HAUNT_STYLE_VARS float _MercuryFlow; float _MercuryWave; float4 _Phosphor; float _PhosphorLine; float _PhosphorPitch;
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

    half3 skin = HauntSkin(i.os, w, HauntSkinLod(perPixel) + 1.0);
    half lum = HauntLum(skin);
    if (_Form < 1.0) clip(HauntFormLeft(i.os, lum, 60.0));

    // Slow rings running down the body, like a struck speaker cone.
    float3 q = i.os / max(_Height, 0.1);
    float swirl = PatNoise(q * 6.0 + float3(0, _Age * 0.25, 0));
    float wave = 0.5 + 0.5 * sin(q.y * 46.0 + swirl * 7.0 - _Age * 2.2);
    float3 bn = HauntBump(i.ws, n, wave * 0.6 + swirl, _MercuryWave * saturate(1.5 - perPixel * 120.0 / max(_Height, 0.1)));

    half ao = i.c.r * i.c.r;
    half3 albedo = HauntDye(skin) * HauntTint() * lerp(0.75, 1.25, i.c.g);
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = HauntSoaked(i.os, w, gore);
    albedo = lerp(albedo, half3(0.34, 0.010, 0.006) * (0.35 + lum), blood * 0.9);

    // Metal needs something to mirror. A made-up room: dark floor, bright band at eye level, dim ceiling. The real room is added on top.
    float3 mirror = reflect(-view, bn);
    half sky = smoothstep(-0.25, 0.15, mirror.y) * (1.0 - 0.55 * smoothstep(0.25, 0.80, mirror.y));
    float ndh = saturate(dot(bn, normalize(torch + view))), edge = pow(1.0 - saturate(dot(bn, view)), 4.0);
    half3 tint = lerp(half3(0.80, 0.84, 0.90), HauntDye(skin) * 1.25, HauntKid() ? 0.65 : 0.12);
    half3 metal = tint * (0.06 + 0.80 * sky) * HauntTorchLight(bn, torch, 0.4) * 0.75 + pow(ndh, 90.0) * 1.4 + edge * 0.35 * tint;
    metal += HauntShine(view, bn, 0.75 + 0.25 * HauntWet(blood), 1.0) * tint;

    half flow = saturate(_MercuryFlow * 1.6 - (1.0 - swirl) * 0.8) * (1.0 - 0.8 * blood);
    half3 col = lerp(albedo * HauntTorchLight(bn, torch, 0.0), metal, flow) * HauntShade(ao);
    col += lerp(albedo, tint * 0.5, flow) * HauntRoomFill(bn) * ao;

    // The tube. Its lines stand still on the screen.
    half glow = HauntLum(col);
    col = lerp(col, _Phosphor.rgb * (glow * 1.25 + edge * 0.25), _Phosphor.a);
    float pitch = max(_PhosphorPitch, 2.0);
    col *= 1.0 - (HauntKid() ? 0.0 : min(_PhosphorLine, 0.35)) * (0.5 + 0.5 * cos(i.hcs.y * TWO_PI / pitch));

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
