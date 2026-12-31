// Cartridge 3: first-generation console look for Haunt monsters. Unity 2022.3.62f3, URP 14.0.12, GLES 3.0, gamma colour space.
// Integer vertex snapping, light worked out per vertex, optional affine texture warp, chunky texels, 15-bit colour with a 4x4 Bayer dither.
// Vertex colour: r = crease shadow, g = raised edges, b = 1 on eyes. Use through HauntMonsterPS1.shader.
#ifndef HAUNT_MONSTER_PS1_INCLUDED
#define HAUNT_MONSTER_PS1_INCLUDED

// _Ps1SnapRes  xy: the pretend screen in pixels, e.g. 240 x 426 in portrait. Zero switches snapping off
// _Ps1Texels   texels per skin repeat, e.g. 96
// _Ps1Affine   0 correct .. 1 fully warped texture
// _Ps1Dither   0 plain 15-bit bands .. 1 full Bayer dither. Use 0 when BodycamDarkness already dithers the whole picture
// _Ps1Pixel    real pixels per dither cell
#define HAUNT_STYLE_VARS float4 _Ps1SnapRes; float _Ps1Texels; float _Ps1Affine; float _Ps1Dither; float _Ps1Pixel;
#include "HauntMonsterShared.hlsl"

struct Varyings
{
    float4 hcs : SV_POSITION;
    float3 os : TEXCOORD0;     // rest pose
    float3 nOS : TEXCOORD1;
    float3 ws : TEXCOORD2;
    float3 nWS : TEXCOORD3;
    float4 sp : TEXCOORD4;
    float4 warp : TEXCOORD5;   // rest pose times w, and w
    half4 light : TEXCOORD6;   // rgb: what the skin colour is multiplied by   a: how clear the air is
    half3 shine : TEXCOORD7;   // x: highlight before wetness  y: rim  z: crease shadow
    float4 c : COLOR;
};

Varyings vert(Attributes i)
{
    Varyings o;
    float3 p = i.p, n = i.n;
    o.os = HauntPose(i, p, n);
    VertexPositionInputs v = GetVertexPositionInputs(p);
    o.sp = ComputeScreenPos(v.positionCS);   // the lens and the wall use the true position
    o.ws = v.positionWS;
    o.nOS = i.n;
    o.nWS = TransformObjectToWorldNormal(n);
    o.c = i.c;

    // The geometry chip only knew whole pixels. Points at or behind the camera are left alone.
    float4 cs = v.positionCS;
    if (_Ps1SnapRes.x > 1.0 && cs.w > 0.05)
    {
        float2 grid = _Ps1SnapRes.xy * 0.5;
        cs.xy = floor(cs.xy / cs.w * grid + 0.5) / grid * cs.w;
    }
    o.hcs = cs;
    o.warp = float4(o.os * cs.w, cs.w);

    // Gouraud: the same torch, real lamp, room light and fog as HauntMonster.shader, once per vertex.
    float3 toEye = GetCameraPositionWS() - o.ws, view = normalize(toEye), torch = HauntTorch(view), nw = normalize(o.nWS);
    half ao = i.c.r * i.c.r, lit = saturate(dot(nw, torch));
    o.light.rgb = (lit * lit * 0.35 + lit * 1.25 + 0.14) * lerp(0.18, 1.0, ao);
    o.light.rgb += saturate(dot(nw, -_HauntLamp.xyz)) * _HauntLamp.w * ao;
    o.light.rgb += _HauntRoomLight.rgb * ao;
    o.light.a = exp(-_HauntRoom.w * length(toEye));
    o.shine = half3(pow(saturate(dot(nw, normalize(torch + view))), 20.0), pow(1.0 - saturate(dot(nw, view)), 3.5), ao);
    return o;
}

// 0..15/16 in the usual 4x4 order, from arithmetic only: no array and no texture.
float Bayer2(float2 a) { a = floor(a); return frac(a.x * 0.5 + a.y * a.y * 0.75); }
float Bayer4(float2 a) { return Bayer2(a * 0.5) * 0.25 + Bayer2(a); }

// 32 steps a channel. The app renders in gamma space, which is also where the console's 15 bits lived.
half3 Rgb555(half3 col, float2 pixel, float strength)
{
    float d = (Bayer4(fmod(floor(pixel), 4.0)) - 0.46875) * strength;
    return floor(saturate(col) * 31.0 + d + 0.5) / 31.0;
}

half3 Texel(float2 uv, float lod)
{
    if (_Ps1Texels > 1.0) uv = (floor(uv * _Ps1Texels) + 0.5) / _Ps1Texels;
    return SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, uv, lod).rgb;
}

half3 Skin(float3 p, float3 w, float lod) { return Texel(p.zy, lod) * w.x + Texel(p.xz, lod) * w.y + Texel(p.xy, lod) * w.z; }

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

    float3 px = fwidth(i.os);
#ifdef HAUNT_SKINNED
    // Rest-pose normal from the baked rest-pose coordinates, so the skin stays locked to moving limbs.
    float3 restN = cross(ddx(i.os), ddy(i.os));
    float restLen = length(restN);
    float3 w = pow(abs(restLen > 1e-9 ? restN / restLen : normalize(i.nOS)), 4.0);
#else
    float3 w = pow(abs(normalize(i.nOS)), 4.0);
#endif
    w /= w.x + w.y + w.z;

    // Multiplying by w and dividing again cancels the GPU's perspective correction: the texture swims as it did in 1995.
    float3 affinePos = abs(i.warp.w) > 1e-4 ? i.warp.xyz / i.warp.w : i.os;
    float3 at = lerp(i.os, affinePos, _Ps1Affine);
    float size = _Skin_TexelSize.z;
    float lod = log2(max(1.0, size * max(max(px.x, max(px.y, px.z)) * _Tile, _Ps1Texels > 1.0 ? 1.0 / _Ps1Texels : 0.0)));
    half3 base = Skin(at * _Tile + _Seed, w, lod);
    half lum = dot(base, half3(0.3, 0.6, 0.1));

    if (_Form < 1.0)
        clip(_Form * 1.15 - lum * 0.6 - 0.5 * frac(sin(dot(floor(i.os * 60.0), float3(12.9, 78.2, 37.7))) * 43758.5));

    half3 albedo = HauntDye(base) * HauntTint() * lerp(0.75, 1.25, i.c.g);
    float gore = HauntGore();
    half blood = 0.0;
    UNITY_BRANCH if (gore > 0.0)
    {
        half stain = dot(Skin(float3(i.os.x * 2.3, i.os.y * 0.55, i.os.z * 2.3) * _Tile * 0.6 + 3.7, w, lod), half3(0.3, 0.6, 0.1));
        blood = HauntBlood(i.os, stain, gore);
        albedo = lerp(albedo, half3(0.34, 0.010, 0.006) * (0.35 + lum), blood * 0.92);
    }

    float3 n = normalize(i.nWS) * (front ? 1.0 : -1.0), view = normalize(GetCameraPositionWS() - i.ws);
    half wet = saturate(_Wet + blood * 0.7) * (0.35 + lum), ao = i.shine.z;
    half3 col = albedo * i.light.rgb;
    col += i.shine.x * wet * 0.7 * ao;
    col += i.shine.y * half3(0.10, 0.15, 0.19) * ao;
    UNITY_BRANCH if (_HauntRoomLight.w > 0.0 && wet > 0.04)
    {
        half3 reflection = SAMPLE_TEXTURECUBE_LOD(_HauntRoomProbe, sampler_HauntRoomProbe, reflect(-view, n), 4).rgb;
        col += saturate(reflection) * (_HauntRoomLight.w * wet * (0.38 + 0.62 * i.shine.y) * ao);
    }
    col *= 1.0 + _HauntRoom.rgb;
    col = lerp(half3(0.035, 0.040, 0.045), col, i.light.a);
    col += _Alert * (i.shine.y * 1.4 + 0.10) * half3(1.0, 0.10, 0.04);

    // Eyes keep their full per-pixel glow and are never dithered: a dither pattern over a few pixels would eat them.
    float dither = _Ps1Dither, eye = _EyeStyle < 0.5 && _HauntKidMode > 0.5 ? 3.0 : _EyeStyle;
    if (i.c.b >= 0.95) { col = HauntEye(n, view, eye); dither = 0.0; }
    return half4(HauntRippleOverlay(i.sp, Rgb555(col, i.hcs.xy / max(_Ps1Pixel, 1.0), dither)), 1.0);
}
#endif
