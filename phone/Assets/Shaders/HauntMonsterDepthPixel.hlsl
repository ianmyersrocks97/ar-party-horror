// Room 8 (VID): the monster as a pixel sprite that is really there. Colour and light come in blocks fixed to its body, so they do not
// swim, with a bright and a dark bevel, a dark outline and a gentle colour fringe.
// Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. Use through HauntMonsterDepthPixel.shader.
#ifndef HAUNT_MONSTER_DEPTHPIXEL_INCLUDED
#define HAUNT_MONSTER_DEPTHPIXEL_INCLUDED

// _PixelScale  blocks per model metre
// _PixelSteps  steps of light and colour, 4..16
// _PixelBevel  0 flat .. 1 raised blocks
// _PixelFringe red and cyan along the edge. Capped at 0.25, and at 0.08 in KidMode, because a strong split is uncomfortable to look at
#define HAUNT_STYLE_VARS float _PixelScale; float _PixelSteps; float _PixelBevel; float _PixelFringe;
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

    float scale = max(_PixelScale, 1.0), steps = clamp(_PixelSteps, 4.0, 16.0);
    float3 mid = (floor(i.os * scale) + 0.5) / scale;
    float close = saturate(1.8 - perPixel * scale * 3.0);
    half3 skin = HauntSkin(lerp(i.os, mid, close), w, HauntSkinLod(max(perPixel, 0.7 / scale)));
    half lum = HauntLum(skin);
    if (_Form < 1.0) clip(HauntFormLeft(i.os, lum, scale));

    // The normal is rounded too, so one block has one light.
    float3 bn = normalize(round(n * 3.0) + n * 0.35);
    half ao = i.c.r * i.c.r;
    half3 albedo = HauntDye(skin) * HauntTint() * lerp(0.8, 1.2, i.c.g);
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = step(0.45, HauntSoaked(mid, w, gore));
    albedo = lerp(albedo, half3(0.40, 0.012, 0.010), blood);

    half wet = HauntWet(blood);
    half3 col = albedo * (HauntTorchLight(bn, torch, 0.0) * HauntShade(ao) + HauntRoomFill(bn) * ao);
    col += pow(saturate(dot(bn, normalize(torch + view))), 16.0) * wet * 0.5;
    col += HauntShine(view, bn, wet * 0.6, 4.0) * ao;

    // Bevel: light on the upper and left side of a block, shade on the lower and right side.
    float3 q = frac(i.os * scale);
    float2 uv = w.x > max(w.y, w.z) ? q.zy : w.y > w.z ? q.xz : q.xy;
    half raise = (step(0.80, uv.y) + step(uv.x, 0.20) - step(uv.y, 0.20) - step(0.80, uv.x)) * 0.5;
    col *= 1.0 + 0.30 * raise * _PixelBevel * close;
    col = floor(saturate(col) * steps + 0.5) / steps;

    // The outline is on the monster's side of the edge, so it never paints over the room.
    float turned = saturate(dot(n, view));
    col *= lerp(0.28, 1.0, smoothstep(0.16, 0.24, turned));
    float across = dot(n, UNITY_MATRIX_V[0].xyz), fringe = min(_PixelFringe, HauntKid() ? 0.08 : 0.25) * pow(1.0 - turned, 2.0);
    col += fringe * half3(saturate(across), saturate(-across) * 0.8, saturate(-across));

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
