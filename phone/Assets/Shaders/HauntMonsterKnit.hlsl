// Cartridge 1: triplanar multi-gauge knit for Haunt monsters. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space.
// The sculpts have no texture UVs, so the stitches are drawn from three sides in rest-pose space (i.os), like the skin in
// HauntMonster.shader. Rigged monsters read that space from uv0.xy + uv1.x, so wool never slides over a moving arm.
// Vertex colour: r = crease shadow, g = raised edges, b = 1 on eyes.
// Use through HauntMonsterKnit.shader. Set _KnitGauge, _KnitStitch and _KnitLoft per skin family (see monsterStyle.knit.bySkin).
#ifndef HAUNT_MONSTER_KNIT_INCLUDED
#define HAUNT_MONSTER_KNIT_INCLUDED

// _KnitGauge   stitches per model metre
// _KnitStitch  0 stockinette, 1 ribbing (2x2), 2 cable
// _KnitLoft    0 tight cotton .. 1 fluffy wool: strand width and rim fuzz
// _KnitDepth   relief in world metres, about a third of a stitch
#define HAUNT_STYLE_VARS float _KnitGauge; float _KnitStitch; float _KnitLoft; float _KnitDepth;
#include "HauntMonsterShared.hlsl"

struct Varyings
{
    float4 hcs : SV_POSITION;
    float3 os : TEXCOORD0;   // rest pose
    float3 nOS : TEXCOORD1;
    float3 ws : TEXCOORD2;
    float3 nWS : TEXCOORD3;
    float4 c : COLOR;
    float4 sp : TEXCOORD4;
};

Varyings vert(Attributes i)
{
    Varyings o;
    float3 p = i.p, n = i.n;
    o.os = HauntPose(i, p, n);
    VertexPositionInputs v = GetVertexPositionInputs(p);
    o.hcs = v.positionCS;
    o.sp = ComputeScreenPos(v.positionCS);
    o.ws = v.positionWS;
    o.nOS = i.n;
    o.nWS = TransformObjectToWorldNormal(n);
    o.c = i.c;
    return o;
}

// Height of a round strand of radius r laid from a to b.
float Strand(float2 p, float2 a, float2 b, float r)
{
    float2 pa = p - a, ba = b - a;
    float d = length(pa - ba * saturate(dot(pa, ba) / dot(ba, ba))) / r;
    return sqrt(saturate(1.0 - d * d));
}

// One V of stockinette. The loop above tucks behind it, the one below in front, so rows interlock.
float Vee(float2 uv, float r)
{
    float2 c = float2(abs(frac(uv.x) - 0.5), frac(uv.y));
    const float2 a = float2(0.07, -0.30), b = float2(0.28, 0.80);
    float h = max(Strand(c, a, b, r), max(0.86 * Strand(c - float2(0, 1), a, b, r), 0.72 * Strand(c + float2(0, 1), a, b, r)));
    // Two plies twisted together.
    return h * (0.90 + 0.10 * sin((c.x * 5.0 + uv.y * 4.0) * TWO_PI));
}

float Stitches(float2 uv)
{
    float r = lerp(0.18, 0.25, _KnitLoft);
    float vee = Vee(uv, r);
    if (_KnitStitch < 0.5) return vee;
    if (_KnitStitch < 1.5)
    {
        // Two raised columns, two sunken ones.
        float rib = smoothstep(0.0, 0.12, 0.25 - abs(frac(uv.x * 0.25) - 0.25));
        return vee * lerp(0.40, 1.0, rib);
    }
    // Two ropes crossing over each other every four rows, on a sunken ground.
    float x = frac(uv.x * 0.125) * 8.0 - 4.0, wave = uv.y * (TWO_PI / 8.0);
    float swing = 1.15 * sin(wave), over = step(0.0, cos(wave));
    float a = saturate(1.0 - abs(x - swing) / 1.15), b = saturate(1.0 - abs(x + swing) / 1.15);
    float ha = sqrt(a) * lerp(0.62, 1.0, over) * (0.15 + 0.85 * Vee(uv - float2(swing, 0), r));
    float hb = sqrt(b) * lerp(1.0, 0.62, over) * (0.15 + 0.85 * Vee(uv + float2(swing, 0), r));
    return max(max(ha, hb), 0.45 * vee);
}

// m: rest-pose metres on one of the three planes. Adds that plane's height and yarn colour.
void KnitPlane(float2 m, float w, float gauge, float detail, float lod, inout float height, inout half3 yarn)
{
    UNITY_BRANCH if (w < 0.02) return;
    float2 uv = m * gauge;
    height += w * Stitches(uv);
    // Every stitch is one colour of yarn. Far away the stitch is smaller than a pixel and the skin is read directly.
    float2 at = lerp(m, (floor(uv) + 0.5) / gauge, detail);
    yarn += w * SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, at * _Tile + _Seed, lod).rgb;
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

    // Screen derivatives first: nothing below may take one inside a branch.
    float3 px = fwidth(i.os);
    float perPixel = max(px.x, max(px.y, px.z));
#ifdef HAUNT_SKINNED
    // Rest-pose normal from the baked rest-pose coordinates, so the three planes stay locked to the sculpt on moving limbs.
    float3 restN = cross(ddx(i.os), ddy(i.os));
    float restLen = length(restN);
    float3 w = abs(restLen > 1e-9 ? restN / restLen : normalize(i.nOS));
#else
    float3 w = abs(normalize(i.nOS));
#endif
    w *= w; w *= w; w *= w;          // power 8: two crossing stitch patterns turn to mush, so keep the overlap narrow
    w /= w.x + w.y + w.z;

    float gauge = max(_KnitGauge, 1.0);
    float detail = saturate(1.6 - 3.0 * perPixel * gauge);   // 1 close by, 0 when a stitch is about two pixels
    float texels = _Skin_TexelSize.z * _Tile;
    float lod = log2(max(1.0, texels * max(perPixel, detail / gauge)));
    float height = 0.0;
    half3 yarn = 0.0;
    KnitPlane(i.os.zy, w.x, gauge, detail, lod, height, yarn);
    KnitPlane(i.os.xz, w.y, gauge, detail, lod, height, yarn);
    KnitPlane(i.os.xy, w.z, gauge, detail, lod, height, yarn);
    height = lerp(0.62, height, detail);
    half lum = dot(yarn, half3(0.3, 0.6, 0.1));

    // It arrives and leaves stitch by stitch.
    if (_Form < 1.0)
        clip(_Form * 1.15 - lum * 0.6 - 0.5 * frac(sin(dot(floor(i.os * gauge), float3(12.9, 78.2, 37.7))) * 43758.5));

    // Same screen-space bump as HauntMonster.shader, driven by the stitch height.
    float3 n = normalize(i.nWS) * (front ? 1.0 : -1.0);
    float3 dx = ddx(i.ws), dy = ddy(i.ws);
    float3 r1 = cross(dy, n), r2 = cross(n, dx);
    float det = dot(dx, r1);
    float3 slope = sign(det) * _KnitDepth * (ddx(height) * r1 + ddy(height) * r2);
    float3 bn = normalize(max(abs(det), 1e-9) * n - slope);

    // Dark between the strands. Without this wool looks like plastic.
    half valley = lerp(0.30, 1.0, smoothstep(0.02, 0.60, height));
    half ao = i.c.r * i.c.r * valley;

    half3 albedo = HauntDye(yarn) * HauntTint() * lerp(0.80, 1.20, i.c.g);
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0)
    {
        float3 s = float3(i.os.x * 2.3, i.os.y * 0.55, i.os.z * 2.3) * _Tile * 0.6 + 3.7;
        half3 slow = SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, s.zy, 3.0).rgb * w.x
                   + SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, s.xz, 3.0).rgb * w.y
                   + SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, s.xy, 3.0).rgb * w.z;
        blood = HauntBlood(i.os, dot(slow, half3(0.3, 0.6, 0.1)), gore);
        albedo = lerp(albedo, half3(0.34, 0.010, 0.006) * (0.35 + lum), blood * 0.88);   // soaked in, not lying on top
    }
    half damp = saturate(_Wet * 0.8 + blood * 0.5) * (1.0 - _HauntKidMode);
    albedo *= lerp(1.0, 0.76, damp);

    float3 view = normalize(GetCameraPositionWS() - i.ws);
    float3 torch = HauntTorch(view);
    half lit = saturate((dot(bn, torch) + 0.25) / 1.25);   // light creeps round fibres
    half3 col = albedo * (lit * lit * 0.35 + lit * 1.25 + 0.14) * lerp(0.18, 1.0, ao);

    // Charlie sheen: the pale edge of wool. Fluffy yarn has more of it, wet yarn less.
    float3 halfway = normalize(torch + view);
    float ndv = saturate(dot(bn, view)), ndl = saturate(dot(bn, torch)), ndh = saturate(dot(bn, halfway));
    float inv = 1.0 / lerp(0.35, 0.70, _KnitLoft);
    float charlie = (2.0 + inv) * pow(max(1.0 - ndh * ndh, 1e-4), inv * 0.5) * INV_TWO_PI / (4.0 * max(ndl + ndv - ndl * ndv, 0.08));
    half rim = pow(1.0 - ndv, 3.5);
    col += (albedo * 0.7 + 0.10) * (min(charlie, 1.5) * ndl + rim * 0.35) * lerp(0.35, 1.0, _KnitLoft) * (1.0 - 0.7 * damp) * ao;
    col += pow(ndh, 18.0) * damp * 0.35 * ao;

    col += albedo * saturate(dot(bn, -_HauntLamp.xyz)) * _HauntLamp.w * ao;   // the lit side matches the furniture
    col += albedo * _HauntRoomLight.rgb * ao;
    UNITY_BRANCH if (_HauntRoomLight.w > 0.0 && damp > 0.3)
    {
        half3 reflection = SAMPLE_TEXTURECUBE_LOD(_HauntRoomProbe, sampler_HauntRoomProbe, reflect(-view, bn), 3).rgb;
        col += saturate(reflection) * (_HauntRoomLight.w * damp * 0.18 * ao);
    }
    col *= 1.0 + _HauntRoom.rgb;
    col = lerp(half3(0.035, 0.040, 0.045), col, exp(-_HauntRoom.w * length(GetCameraPositionWS() - i.ws)));
    // "It can be struck now" is a rule of the game, so it is drawn from the smooth normal and is never hidden by stitches.
    col += _Alert * (pow(1.0 - saturate(dot(n, view)), 3.5) * 1.4 + 0.10) * half3(1.0, 0.10, 0.04);

    // A knitted monster in KidMode always has toy eyes. Without a chosen style they are buttons.
    float eye = _EyeStyle < 0.5 && _HauntKidMode > 0.5 ? 1.0 : _EyeStyle;
    if (i.c.b >= 0.95) col = HauntEye(n, view, eye);
    return half4(HauntRippleOverlay(i.sp, col), 1.0);
}
#endif
