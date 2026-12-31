// Procedural patterns shared by the monster cartridges, the world pass and the props. Pure functions: no uniforms, no textures and
// no clock, so nothing in this file can flicker. Everything is float arithmetic that GLES 3.0 runs without bit operations.
#ifndef HAUNT_PATTERNS_INCLUDED
#define HAUNT_PATTERNS_INCLUDED

// Dave Hoskins' hashes: no sin(), so they look the same on every phone.
float PatHash(float2 p)
{
    float3 q = frac(p.xyx * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return frac((q.x + q.y) * q.z);
}
float PatHash(float3 p)
{
    p = frac(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return frac((p.x + p.y) * p.z);
}

// Smooth noise, 0..1.
float PatNoise(float3 p)
{
    float3 c = floor(p), f = p - c;
    f = f * f * (3.0 - 2.0 * f);
    float4 a = float4(PatHash(c), PatHash(c + float3(1, 0, 0)), PatHash(c + float3(0, 1, 0)), PatHash(c + float3(1, 1, 0)));
    float4 b = float4(PatHash(c + float3(0, 0, 1)), PatHash(c + float3(1, 0, 1)), PatHash(c + float3(0, 1, 1)), PatHash(c + float3(1, 1, 1)));
    float4 z = lerp(a, b, f.z);
    float2 y = lerp(z.xy, z.zw, f.y);
    return lerp(y.x, y.y, f.x);
}

// x: distance to the nearest scattered point, about 0..0.9 of a cell   y: that point's own random number
// ponytail: looks at 8 cells, not 27, so a point is now and then missed. Invisible at these jitters, and three times cheaper.
float2 PatWorley(float3 p)
{
    float3 base = floor(p - 0.5);
    float2 best = float2(9.0, 0.0);
    for (int k = 0; k < 8; k++)
    {
        float3 c = base + float3(fmod(k, 2.0), fmod(floor(k * 0.5), 2.0), floor(k * 0.25));
        float h = PatHash(c);
        float3 at = c + 0.5 + (float3(h, frac(h * 57.31), frac(h * 113.7)) - 0.5) * 0.6;
        float d = length(p - at);
        if (d < best.x) best = float2(d, h);
    }
    return best;
}

// 0..15/16 in the usual 4x4 order.
float PatBayer2(float2 a) { a = floor(a); return frac(a.x * 0.5 + a.y * a.y * 0.75); }
float PatBayer4(float2 a) { a = fmod(floor(a), 4.0); return PatBayer2(a * 0.5) * 0.25 + PatBayer2(a); }

// v in cells. 1 on every whole number, width and aa in cells.
float PatLine(float v, float width, float aa) { float d = 0.5 - abs(frac(v) - 0.5); return 1.0 - smoothstep(width, width + max(aa, 1e-4), d); }

// Rounds x down to one of n steps with a soft edge aa wide, so bands do not crawl.
float PatSteps(float x, float n, float aa)
{
    x = saturate(x) * n;
    float c = floor(x);
    return saturate((c + smoothstep(1.0 - max(aa * n, 0.04), 1.0, x - c)) / n);
}

// Pen strokes. p in strokes, dark 0 paper .. 1 black, levels 2..4 directions that cross as it gets darker.
float PatHatch(float2 p, float dark, float levels, float aa)
{
    const float2 way[4] = { float2(0.7071, 0.7071), float2(0.7071, -0.7071), float2(0.10, 0.995), float2(0.995, 0.10) };
    float ink = 0.0;
    float bend = 0.18 * sin(p.x * 0.61 + 1.7 * sin(p.y * 0.37));   // a hand does not draw with a ruler
    for (int k = 0; k < 4; k++)
    {
        float width = 0.34 * saturate(dark * levels - k) * step(k + 0.5, levels);
        float d = abs(frac(dot(p, way[k]) + bend + k * 0.31) - 0.5);
        ink = max(ink, (1.0 - smoothstep(width - aa, width + aa, d)) * step(0.01, width));
    }
    return saturate(ink);
}

// One of eight 5x5 characters, thin to heavy:  . : * o & 8 @ #    q: place in the cell 0..1, y up, level 0..7
float PatGlyph(float2 q, float level)
{
    float2 dotAt = floor(float2(q.x, 1.0 - q.y) * 6.0);
    if (max(dotAt.x, dotAt.y) > 4.5 || level < 0.0) return 0.0;
    float bits = level < 3.5 ? (level < 1.5 ? (level < 0.5 ? 4096.0 : 65600.0) : (level < 2.5 ? 332772.0 : 15255086.0))
                             : (level < 5.5 ? (level < 4.5 ? 23385164.0 : 15252014.0) : (level < 6.5 ? 13199452.0 : 11512810.0));
    return fmod(floor(bits / round(exp2(dotAt.x + dotAt.y * 5.0))), 2.0);
}

// One V stitch as a height 0..1, for places too small or too far away for the full knit cartridge.
float PatStitch(float2 uv)
{
    float2 c = float2(abs(frac(uv.x) - 0.5), frac(uv.y));
    float d = abs(c.x - lerp(0.10, 0.38, frac(c.y + 0.15))) * 4.2;
    return sqrt(saturate(1.0 - d * d)) * (0.75 + 0.25 * sin(saturate(c.y) * PI));
}
#endif
