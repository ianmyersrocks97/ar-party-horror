// Room 7 (FAB): stop motion. Thumbed clay, needle felt with a pale fuzzy edge, and for adults a wire armature showing where it has worn
// through. The body moves 12 times a second; its light and dark change 3 times a second at most.
// Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. Use through HauntMonsterClayFelt.shader.
#ifndef HAUNT_MONSTER_CLAYFELT_INCLUDED
#define HAUNT_MONSTER_CLAYFELT_INCLUDED

// _PoseFps     steps a second for breathing and limbs, 0 smooth. The place in the room never steps
// _ClayLump    lumps per model metre
// _ClayPrint   0 smoothed .. 1 full of thumbprints
// _ClayBoil    times a second the prints are redrawn, 3 at most
// _Felt        0 clay .. 1 felt
// _FeltShell   fuzz height in model metres   _ShellAt  0 the body, up to 1 the outermost fuzz (extra materials made by HauntStyle)
// _WireSkin    0 none .. 1 much wire. Always 0 in KidMode
#define HAUNT_STYLE_VARS float _PoseFps; float _ClayLump; float _ClayPrint; float _ClayBoil; float _Felt; float _FeltShell; float _ShellAt; float _WireSkin;
#define HAUNT_POSE_AGE (_PoseFps > 0.5 ? floor(_Age * _PoseFps) / _PoseFps : _Age)
#include "HauntMonsterShared.hlsl"
#include "HauntMonsterKit.hlsl"

Varyings vert(Attributes i)
{
    float3 p = i.p, n = i.n, os = HauntPose(i, p, n);
    p += n * (_FeltShell * _ShellAt);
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

    float fibre = PatHash(floor(i.os * 260.0));
    if (_ShellAt > 0.0) clip(min(min(fibre - _ShellAt * 0.92, _Felt - 0.5), 0.94 - i.c.b));   // a shell is only fibres, and has no eyes

    half3 skin = HauntSkin(i.os, w, max(HauntSkinLod(perPixel), 4.0));   // clay is one colour at a time
    half lum = HauntLum(skin);
    if (_Form < 1.0) clip(HauntFormLeft(i.os, lum, 24.0));

    // Clay: lumps, and rings round some of their middles that read as fingerprints. The whole pattern is redrawn now and then.
    float redraw = floor(_Age * min(_ClayBoil, 3.0));
    float3 at = i.os * max(_ClayLump, 1.0) + PatHash(float2(redraw, 3.0)) * 0.22;
    float2 lump = PatWorley(at);
    float seen = saturate(1.6 - perPixel * _ClayLump * 16.0);
    float print = step(0.35, lump.y) * (1.0 - smoothstep(0.30, 0.55, lump.x)) * (0.5 + 0.5 * sin(lump.x * 95.0)) * seen;
    float clay = 0.75 * smoothstep(0.0, 0.75, lump.x) + 0.16 * _ClayPrint * print;
    float wool = PatNoise(i.os * 150.0) * 0.65 + fibre * 0.35;
    float height = lerp(clay, lerp(0.5, wool, saturate(1.6 - perPixel * 300.0)), _Felt);

    // Wire: tilted turns round the body, where the clay has worn thin.
    float wear = HauntKid() ? 0.0 : smoothstep(0.0, 0.12, PatNoise(i.os * 7.0 / max(_Height, 0.1) + 5.0) - 1.0 + _WireSkin * 0.62);
    float turns = dot(i.os, float3(0.38, 1.0, 0.31)) * 180.0 / max(_Height, 0.1);
    float across = abs(frac(turns) - 0.5) * 2.3;
    float coil = sqrt(saturate(1.0 - across * across));
    height = lerp(height, coil, wear);
    float3 bn = HauntBump(i.ws, n, height, lerp(lerp(0.020, 0.006, _Felt), 0.008, wear));

    half ao = i.c.r * i.c.r * lerp(1.0, lerp(0.65, 1.0, smoothstep(0.0, 0.5, height)), 0.8);
    half3 albedo = HauntDye(skin) * HauntTint() * lerp(0.85, 1.15, i.c.g) * lerp(1.0, 0.85 + 0.3 * fibre, _Felt * 0.6);
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = HauntSoaked(i.os, w, gore);
    albedo = lerp(albedo, half3(0.36, 0.014, 0.010), blood * 0.9);

    float ndv = saturate(dot(bn, view)), ndh = saturate(dot(bn, normalize(torch + view)));
    half3 col = albedo * (HauntTorchLight(bn, torch, lerp(0.20, 0.45, _Felt)) * HauntShade(ao) + HauntRoomFill(bn) * ao);
    half wet = HauntWet(blood);
    col += pow(ndh, 10.0) * (0.10 + 0.25 * wet) * (1.0 - _Felt) * ao;                                    // a waxy bloom on clay
    // Charlie sheen, cheaply: light caught in the fibres along the edge.
    col += (albedo * 0.8 + 0.12) * pow(1.0 - ndv, 3.2) * 0.65 * _Felt * lerp(0.45, 1.0, _ShellAt) * (1.0 - 0.6 * wet);
    col += HauntShine(view, bn, wet * 0.4, 4.0) * ao;
    // Metal: bright on top of each turn, dark between the turns, a little rust.
    half3 steel = half3(0.42, 0.40, 0.38) * (0.12 + 0.85 * coil) * HauntTorchLight(bn, torch, 0.0) + pow(ndh, 40.0) * coil * 0.9
                + half3(0.22, 0.09, 0.03) * PatNoise(i.os * 40.0) * coil;
    col = lerp(col, steel, wear);

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
