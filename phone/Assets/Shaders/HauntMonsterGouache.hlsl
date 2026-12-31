// Room 12 (LOR): thick gouache and oil. Short loaded brush marks with bristle ridges, each one colour, catching the light like dried
// paint. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space. Use through HauntMonsterGouache.shader.
#ifndef HAUNT_MONSTER_GOUACHE_INCLUDED
#define HAUNT_MONSTER_GOUACHE_INCLUDED

// _DabScale   brush marks per model metre
// _DabRelief  paint thickness in world metres
// _DabHue     how much one mark differs from the next, 0..1
// _DabSatin   0 dry gouache .. 1 oil
#define HAUNT_STYLE_VARS float _DabScale; float _DabRelief; float _DabHue; float _DabSatin;
#include "HauntMonsterShared.hlsl"
#include "HauntMonsterKit.hlsl"

Varyings vert(Attributes i)
{
    float3 p = i.p, n = i.n, os = HauntPose(i, p, n);
    return HauntPack(i, os, p, n);
}

// One layer of marks on one plane, laid over what is already there.
void DabLayer(float2 m, float shift, float lod, inout float height, inout half3 paint)
{
    float2 uv = m * _DabScale + shift, cell = floor(uv);
    float h = PatHash(cell + shift * 31.0);
    float2 q = turn(uv - cell - 0.5 + (float2(h, frac(h * 37.3)) - 0.5) * 0.16, 0.6 + (h - 0.5) * 1.7);
    float body = 1.0 - smoothstep(0.55, 1.0, length(q * float2(2.0, 3.4)) + 0.10 * sin(q.x * 26.0));
    float bristle = 0.72 + 0.28 * sin(q.y * 62.0 + h * 40.0 + 3.0 * sin(q.x * 5.0));
    float2 at = (cell + 0.5 - shift) / _DabScale;
    half3 colour = SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, at * _Tile + _Seed, lod).rgb;
    colour *= 1.0 + (half3(h, frac(h * 17.7), frac(h * 91.1)) - 0.5) * _DabHue;
    paint = lerp(paint, colour, body);
    height = lerp(height, 0.45 + 0.55 * bristle, body);
}

void DabPlane(float2 m, float w, half3 ground, float lod, inout float height, inout half3 paint)
{
    UNITY_BRANCH if (w > 0.02)
    {
        float h = 0.25;
        half3 c = ground;
        DabLayer(m, 0.0, lod, h, c);
        DabLayer(m, 0.5, lod, h, c);
        height += h * w;
        paint += c * w;
    }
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

    float close = saturate(1.7 - perPixel * _DabScale * 4.0);
    half3 ground = HauntSkin(i.os, w, max(HauntSkinLod(perPixel), 5.0)), paint = 0.0;
    float height = 0.0, lod = max(HauntSkinLod(perPixel), 4.0);
    DabPlane(i.os.zy, w.x, ground, lod, height, paint);
    DabPlane(i.os.xz, w.y, ground, lod, height, paint);
    DabPlane(i.os.xy, w.z, ground, lod, height, paint);
    paint = lerp(ground, paint, close);
    height = lerp(0.5, height, close);
    half lum = HauntLum(paint);
    if (_Form < 1.0) clip(HauntFormLeft(i.os, lum, _DabScale));

    half ao = i.c.r * i.c.r;
    half3 albedo = HauntDye(paint) * HauntTint() * lerp(0.80, 1.20, i.c.g);
    albedo = saturate(lerp(HauntLum(albedo).xxx, albedo, 1.25));          // gouache is strong in colour
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0) blood = HauntSoaked(i.os, w, gore);
    albedo = lerp(albedo, half3(0.40, 0.018, 0.014) * (0.6 + 0.6 * height), blood * 0.9);

    float3 bn = HauntBump(i.ws, n, height, _DabRelief);
    // Painters turn shadow cool, not black.
    half light = HauntTorchLight(bn, torch, 0.20);
    half3 col = albedo * light * lerp(half3(0.72, 0.80, 1.05), half3(1.05, 1.0, 0.92), saturate(light)) * HauntShade(ao);
    col += albedo * HauntRoomFill(bn) * ao;
    half satin = saturate(_DabSatin * 0.6 + HauntWet(blood) * 0.5);
    float ndh = saturate(dot(bn, normalize(torch + view)));
    col += pow(ndh, 22.0) * satin * 0.45 * height * ao;
    col += HauntShine(view, bn, satin * 0.4, 3.0) * ao;

    col = HauntFinish(col, i.ws, n, view);
    if (i.c.b >= 0.95) col = HauntEyeStyled(n, view, 3.0);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
