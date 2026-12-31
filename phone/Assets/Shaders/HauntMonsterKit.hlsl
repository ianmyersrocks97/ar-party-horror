// What the painted and built cartridges have in common, on top of HauntMonsterShared.hlsl: the vertex output, the three rest-pose
// planes, the skin photo, room light, fog and the strike warning. Each cartridge keeps its own vert and frag, so its look can be read
// in one file. Knit and PS1 came first and do not use this file.
#ifndef HAUNT_MONSTER_KIT_INCLUDED
#define HAUNT_MONSTER_KIT_INCLUDED

#include "HauntMonsterShared.hlsl"
#include "HauntPatterns.hlsl"

struct Varyings
{
    float4 hcs : SV_POSITION;
    float3 os : TEXCOORD0;   // rest pose
    float3 nOS : TEXCOORD1;
    float3 ws : TEXCOORD2;
    float3 nWS : TEXCOORD3;
    float4 c : COLOR;        // r crease shadow, g raised edges, b 1 on eyes, a palette number on baked blocks
    float4 sp : TEXCOORD4;
};

Varyings HauntPack(Attributes i, float3 os, float3 p, float3 n)
{
    Varyings o;
    VertexPositionInputs v = GetVertexPositionInputs(p);
    o.hcs = v.positionCS;
    o.sp = ComputeScreenPos(v.positionCS);
    o.os = os;
    o.nOS = i.n;
    o.ws = v.positionWS;
    o.nWS = TransformObjectToWorldNormal(n);
    o.c = i.c;
    return o;
}

bool HauntKid() { return _HauntKidMode > 0.5; }

// Normal of the undeformed sculpt, so patterns stay locked to a moving arm.
float3 HauntRestNormal(Varyings i)
{
#ifdef HAUNT_SKINNED
    float3 restN = cross(ddx(i.os), ddy(i.os));
    float restLen = length(restN);
    return restLen > 1e-9 ? restN / restLen : normalize(i.nOS);
#else
    return normalize(i.nOS);
#endif
}

// How much each of the planes zy, xz, xy counts. perPixel: rest-pose metres one pixel covers.
float3 HauntPlanes(Varyings i, out float perPixel)
{
    float3 px = fwidth(i.os);
    perPixel = max(px.x, max(px.y, px.z));
    float3 w = HauntRestNormal(i);
    w *= w; w *= w;
    return w / (w.x + w.y + w.z);
}

float HauntSkinLod(float perPixel) { return log2(max(1.0, _Skin_TexelSize.z * _Tile * perPixel)); }

half3 HauntSkin(float3 os, float3 w, float lod)
{
    float3 p = os * _Tile + _Seed;
    return SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, p.zy, lod).rgb * w.x
         + SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, p.xz, lod).rgb * w.y
         + SAMPLE_TEXTURE2D_LOD(_Skin, sampler_Skin, p.xy, lod).rgb * w.z;
}

half HauntLum(half3 c) { return dot(c, half3(0.3, 0.6, 0.1)); }

// Below zero where the body has not formed yet. grain: pieces per rest-pose metre it arrives in.
float HauntFormLeft(float3 os, half lum, float grain) { return _Form * 1.15 - 0.02 - lum * 0.6 - 0.5 * PatHash(floor(os * grain) + 40.0); }
// The same, but it spreads like damp instead of arriving in pieces. Watercolour and torn paper use the last few hundredths as an edge.
float HauntFormSpread(float3 os, float scale)
{
    return _Form * 1.24 - 0.12 - 0.72 * PatNoise(os * scale) - 0.28 * PatNoise(os * scale * 3.7);
}

// Blood, where the monster feeds. Call only with gore above zero, which KidMode never has: see HauntGore().
half HauntSoaked(float3 os, float3 w, float gore)
{
    float3 s = float3(os.x * 2.3, os.y * 0.55, os.z * 2.3) * 0.6 + 3.7 / max(_Tile, 0.01);
    return HauntBlood(os, HauntLum(HauntSkin(s, w, 3.0)), gore);
}

half HauntWet(half blood) { return HauntKid() ? 0.0 : saturate(_Wet + blood * 0.7); }

// Torch light as today: 0.14 in shadow, 1.74 facing it. wrap: how far light creeps round the edge.
half HauntTorchLight(float3 n, float3 torch, half wrap)
{
    half lit = saturate((dot(n, torch) + wrap) / (1.0 + wrap));
    return lit * lit * 0.35 + lit * 1.25 + 0.14;
}
half HauntShade(half ao) { return lerp(0.18, 1.0, ao); }

// The strongest real lamp and the dim light of the real room.
half3 HauntRoomFill(float3 n) { return saturate(dot(n, -_HauntLamp.xyz)) * _HauntLamp.w + _HauntRoomLight.rgb; }

// The real room mirrored in anything shiny.
half3 HauntShine(float3 view, float3 n, half gloss, half lod)
{
    half3 c = 0.0;
    UNITY_BRANCH if (_HauntRoomLight.w > 0.0 && gloss > 0.04)
        c = saturate(SAMPLE_TEXTURECUBE_LOD(_HauntRoomProbe, sampler_HauntRoomProbe, reflect(-view, n), lod).rgb) * (_HauntRoomLight.w * gloss);
    return c;
}

// Screen-space bump, as in HauntMonster.shader. height 0..1, depth in world metres. Never call it inside a branch.
float3 HauntBump(float3 ws, float3 n, float height, float depth)
{
    float3 dx = ddx(ws), dy = ddy(ws), r1 = cross(dy, n), r2 = cross(n, dx);
    float det = dot(dx, r1);
    float3 slope = sign(det) * depth * (ddx(height) * r1 + ddy(height) * r2);
    return normalize(max(abs(det), 1e-9) * n - slope);
}

// Room colour, fog, then "it can be struck now". The warning is a rule of the game: it comes last, from the smooth normal, so no style
// can hide it.
half3 HauntFinish(half3 col, float3 ws, float3 n, float3 view)
{
    col *= 1.0 + _HauntRoom.rgb;
    col = lerp(half3(0.035, 0.040, 0.045), col, exp(-_HauntRoom.w * length(GetCameraPositionWS() - ws)));
    return col + _Alert * (pow(1.0 - saturate(dot(n, view)), 3.5) * 1.4 + 0.10) * half3(1.0, 0.10, 0.04);
}

// KidMode never shows the glow. toy: the eye this style falls back to.
half3 HauntEyeStyled(float3 n, float3 view, float toy) { return HauntEye(n, view, _EyeStyle < 0.5 && HauntKid() ? toy : _EyeStyle); }

// ------------------------------------------------------------------ magnetic ferrofluid (cel and ASCII looks)
// It gathers in creases and slowly shifting pools, and stands up in spikes while the monster can be struck.
float FerroPool(float3 os, float crease, float share)
{
    return smoothstep(0.62, 0.72, PatNoise(os * 5.0 / max(_Height, 0.1)) * 0.75 + (1.0 - crease) * 0.45 + share * 0.45 - 0.05);
}
float FerroPeak(float3 os, float scale) { float s = saturate(1.0 - PatWorley(os * scale).x * 1.55); return s * s * s; }
float FerroEnergy() { return (0.22 + 0.78 * saturate(_Alert)) * (0.92 + 0.08 * sin(_Age * 1.7)) * (1.0 - 0.7 * _Slump) * (HauntKid() ? 0.45 : 1.0); }
#endif
