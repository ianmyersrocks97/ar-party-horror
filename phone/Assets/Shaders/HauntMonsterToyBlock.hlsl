// Room 6 (OPS): generic nursery blocks of painted wood, matte foam or satin plastic, with wide soft edges. No studs, no tubes, no flat
// plates and no brand colours: see tools/toy-rules.mjs.
//   _BlockBaked 1  a mesh from tools/bake-haunt-proxies.mjs. The blocks are real and vertex alpha is the paint number
//   _BlockBaked 0  any sculpt. The blocks are drawn on it, so every monster has the look before it has a bake
// Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. Use through HauntMonsterToyBlock.shader.
#ifndef HAUNT_MONSTER_TOYBLOCK_INCLUDED
#define HAUNT_MONSTER_TOYBLOCK_INCLUDED

// _BlockSize    x: width in model metres   y: height over width, 1 or 0.5   z: chamfer as a share of the width
// _BlockFinish  0 painted wood, 1 matte foam, 2 satin plastic
// _BlockPaints  how many of _Paint0 .. _Paint7 are used
#define HAUNT_STYLE_VARS float4 _BlockSize; float _BlockBaked; float _BlockFinish; float _BlockPaints; float4 _Paint0; float4 _Paint1; float4 _Paint2; float4 _Paint3; float4 _Paint4; float4 _Paint5; float4 _Paint6; float4 _Paint7;
#include "HauntMonsterShared.hlsl"
#include "HauntMonsterKit.hlsl"

Varyings vert(Attributes i)
{
    float3 p = i.p, n = i.n, os = HauntPose(i, p, n);
#ifndef HAUNT_SKINNED
    // A baked block on a monster without a skeleton: the block goes where its centre goes, and does not bend.
    if (_BlockBaked > 0.5 && i.c.b < 0.95)
    {
        Attributes block = i;
        block.p = float3(i.uv0, i.uv1.x);
        float3 centre = block.p, turned = i.n;
        HauntPose(block, centre, turned);
        p = centre + (i.p - block.p);
        n = i.n;
    }
#endif
    return HauntPack(i, os, p, n);
}

half3 BlockPaint(float k)
{
    k = fmod(k, clamp(_BlockPaints, 1.0, 8.0));
    half3 a = k < 0.5 ? _Paint0.rgb : k < 1.5 ? _Paint1.rgb : k < 2.5 ? _Paint2.rgb : _Paint3.rgb;
    half3 b = k < 4.5 ? _Paint4.rgb : k < 5.5 ? _Paint5.rgb : k < 6.5 ? _Paint6.rgb : _Paint7.rgb;
    return k < 3.5 ? a : b;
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

    half ao = i.c.r * i.c.r;
    float size = max(_BlockSize.x, 0.01), tall = size * (_BlockSize.y > 0.75 ? 1.0 : 0.5);   // two shapes only, whatever was asked for
    // Drawn blocks: rows of blocks two wide, each row half a block along, seen from the side the sculpt faces most.
    float3 rest = i.os / float3(size, tall, size);
    float3 side = float3(w.x >= w.y && w.x >= w.z ? 1.0 : 0.0, w.y > w.x && w.y >= w.z ? 1.0 : 0.0, w.z > w.x && w.z > w.y ? 1.0 : 0.0);
    float2 uv = side.x > 0.5 ? rest.zy : side.y > 0.5 ? rest.xz : rest.xy;
    float row = floor(uv.y), along = uv.x * 0.5 + 0.5 * fmod(abs(row), 2.0);
    float rowTall = side.y > 0.5 ? size : tall;
    float2 inBlock = float2((frac(along) - 0.5) * 2.0 * size, (frac(uv.y) - 0.5) * rowTall);
    float2 toEdge = float2(size, rowTall * 0.5) - abs(inBlock);
    float chamfer = clamp(_BlockSize.z, 0.08, 0.20) * size;
    float height = _BlockBaked > 0.5 ? 1.0 : smoothstep(0.0, chamfer, min(toEdge.x, toEdge.y));
    float number = _BlockBaked > 0.5 ? floor(i.c.a * 16.0) : floor(PatHash(float3(floor(along), row, dot(side, float3(3, 7, 11)))) * 8.0);

    // Painted, never photographed: the skin photos have red stains in them, so this look does not read them for its colour.
    half3 albedo = BlockPaint(number);
    if (_Form < 1.0) clip(_Form * 1.05 - 0.02 - PatHash(float3(number + floor(along), row, 5.0)));   // block by block

    float close = saturate(1.6 - perPixel * 420.0);
    float relief = _BlockFinish < 0.5 ? PatNoise(i.os * float3(26.0, 240.0, 26.0)) : PatNoise(i.os * 420.0);
    float rough = (_BlockFinish < 0.5 ? 0.10 : _BlockFinish < 1.5 ? 0.16 : 0.02) * close;
    float3 bn = HauntBump(i.ws, n, height + relief * rough, chamfer * 0.8);
    albedo *= lerp(1.0, 0.86 + 0.28 * relief, saturate(rough * 6.0)) * lerp(0.62, 1.0, height);

    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = HauntSoaked(i.os, w, gore);
    albedo = lerp(albedo, half3(0.34, 0.012, 0.008), blood * 0.9);

    half gloss = _BlockFinish < 0.5 ? 0.10 : _BlockFinish < 1.5 ? 0.0 : 0.38;
    float ndh = saturate(dot(bn, normalize(torch + view)));
    half3 col = albedo * (HauntTorchLight(bn, torch, _BlockFinish > 0.5 && _BlockFinish < 1.5 ? 0.35 : 0.15) * HauntShade(ao) * 0.80 + HauntRoomFill(bn) * ao);
    col /= max(1.0, max(col.r, max(col.g, col.b)) * 1.06);   // pale paint in a bright torch keeps its colour
    col += pow(ndh, _BlockFinish < 1.5 ? 12.0 : 34.0) * (gloss + HauntWet(blood) * 0.3) * ao;
    col += HauntShine(view, bn, gloss * 0.6, 3.0) * ao;

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 2.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
