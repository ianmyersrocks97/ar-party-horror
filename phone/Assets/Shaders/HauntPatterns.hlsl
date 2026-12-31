// Procedural patterns shared by the monster cartridges, the world pass and the props. The Pat functions are pure: no uniforms, no
// textures and no clock, so they cannot flicker. The Ripple functions at the end read the globals of HauntStyle.Tick, and their only
// clock is _HauntStyleAge, which stops at ALL-STOP. Everything is float arithmetic that GLES 3.0 runs without bit operations.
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

// ------------------------------------------------------------------ from one style to the next
// Two waves grow out of the middle of the screen. The first is drawn the way the OLD style is made (ink, yarn, folded paper ...) and the old
// style dissolves behind it. The second follows, drawn the way the NEW style is made, and behind it the new style is there. The world pass,
// the props and the monsters all ask here, so the waves are in one place on all of them. Lengths are in short sides of the screen: a wave is
// a true circle in portrait and in landscape.
float4 _HauntRipple;        // x: how far the first wave is from the middle   y: 1 while they run, 0 for no work at all   z: half the width of a wave   w: how far the second one is
float4 _HauntRippleOlder;   // the pair before it, while that is still on its way out after a quick second change. Same numbers
float4 _HauntRippleMotifs;  // MOTIF_ numbers. x: second wave (new style)   y: first wave (old style)   z: first wave of the older pair   w: its second wave
float4 _HauntRippleColor;   // rgb: light on the waves   a: how strong, less in KidMode
float _HauntStyleAge;       // seconds, stopped by ALL-STOP
float _HauntKidMode;        // 1 in KidMode (HauntStyle.cs)

#define MOTIF_CLEAN 0
#define MOTIF_CEL_INK 1
#define MOTIF_CRT_SCAN 2
#define MOTIF_BAYER_DOTS 3
#define MOTIF_ORIGAMI_FOLD 4
#define MOTIF_PS1_POLY 5
#define MOTIF_TOY_BLOCKS 6
#define MOTIF_CLAY_SCULPT 7
#define MOTIF_DEPTH_PIXEL 8
#define MOTIF_ASCII_GLYPH 9
#define MOTIF_WATERCOLOR 10
#define MOTIF_INK_HATCH 11
#define MOTIF_GOUACHE 12
#define MOTIF_KNIT_YARN 13

// x: distance from the middle, with a slow uneven edge like water   y: angle in turns, 0..1   zw: the place itself, middle 0
float4 HauntRipplePolar(float2 uv)
{
    float2 d = (uv - 0.5) * _ScreenParams.xy / min(_ScreenParams.x, _ScreenParams.y) + 1e-5;
    float angle = atan2(d.y, d.x);
    return float4(length(d) + sin(angle * 7.0 + _HauntStyleAge * 2.1) * 0.012, frac(angle / 6.2831853), d);
}

// How much of each style a place on the screen shows. x: the new one   y: the one before   z: the one before that. Together 1.
float3 HauntScreenRipple(float2 uv)
{
    if (_HauntRipple.y < 0.5) return float3(1.0, 0.0, 0.0);
    const float feather = 0.022;
    float dist = HauntRipplePolar(uv).x;
    float old = smoothstep(_HauntRipple.w - feather, _HauntRipple.x + feather, dist);
    float older = _HauntRippleOlder.y < 0.5 ? 0.0 : smoothstep(_HauntRippleOlder.w - feather, _HauntRippleOlder.x + feather, dist);
    return float3(1.0 - old, old * (1.0 - older), old * older);
}

// Characters that ride on a circle. off: distance from it   r: its radius   angle: in turns   tall: one character with its gap
// Their number doubles as the circle grows, and new ones fade in halfway between two old ones, so none ever jumps.
float HauntRippleGlyphs(float off, float r, float angle, float tall, float seed, float gaps)
{
    float way = fmod(seed, 2.0) < 0.5 ? 1.0 : -1.0;     // neighbouring rows go round in opposite directions
    angle = frac(angle + way * (_HauntStyleAge * 0.05 + seed * 0.137));
    float room = max(log2(6.2831853 * max(r, 0.001) / (12.0 * tall)), 0.0), level = floor(room) + 1.0, count = 12.0 * exp2(level);
    float mark = 0.0;
    for (int k = 0; k < 2; k++)
    {
        float slot = k == 0 ? 2.0 * floor(angle * count * 0.5 + 0.5) : 2.0 * floor(angle * count * 0.5) + 1.0;
        float h = PatHash(float2(fmod(slot, count) * exp2(9.0 - level), seed));    // the same character whatever the count is now
        float2 q = float2((slot / count - angle) * 6.2831853 * r, off) / tall + (float2(frac(h * 57.31), frac(h * 113.7)) - 0.5) * 0.16;
        float lean = (h - 0.5) * 0.7;
        q = float2(q.x - q.y * lean, q.y + q.x * lean) / 0.94 + 0.5;
        if (min(q.x, q.y) <= 0.0 || max(q.x, q.y) >= 1.0 || frac(h * 31.7) < gaps) continue;
        mark = max(mark, PatGlyph(q, 3.0 + floor(frac(h * 7.13) * 4.99)) * (0.62 + 0.38 * frac(h * 19.3)) * (k == 0 ? 1.0 : smoothstep(0.7, 1.0, frac(room))));
    }
    return mark;
}

// One cell of rows laid round the middle, like the courses of a round tower. The cells keep their place on the screen and the wave runs over
// them, so their number never jumps. shift: how far every other row is moved along
// xy: place in the cell, -0.5..0.5, x along the row, y outward   z: how far the row is from the middle   w: the cell's own random number
float4 HauntRippleCell(float dist, float turn, float tall, float wide, float shift)
{
    float row = floor(dist / tall), middle = (row + 0.5) * tall, count = max(round(6.2831853 * middle / wide), 3.0);
    float along = turn * count + shift * fmod(row, 2.0), slot = floor(along);
    return float4(along - slot - 0.5, dist / tall - row - 0.5, middle, PatHash(float2(fmod(slot, count), row)));
}

// One wave, drawn the way its style is made. The same drawing serves a style that leaves (first wave) and one that comes (second wave).
// col: the picture under it   at: HauntRipplePolar   r: radius of the wave   wide: half its width
// rgb: the paint   a: how much of it covers the picture
float4 HauntRippleMotif(int motif, float3 col, float4 at, float r, float wide, bool kid)
{
    float2 d = at.zw;
    float dist = length(d), sway = at.x - dist - r;      // sway + the distance of a whole cell: where that cell is in the wave
    float off = at.x - r, v = off / wide, band = 1.0 - smoothstep(0.7, 1.1, abs(v));
    float aa = 1.0 / min(_ScreenParams.x, _ScreenParams.y);   // one pixel
    float4 made = float4(1.0, 1.0, 1.0, 0.0);

    // What several drawings need is worked out once for all of them. A copy in each would make every shader three times as big.
    // cell: height and width of a cell, and how far its rows wind round like a spiral
    float3 size_ = motif == MOTIF_CEL_INK ? float3(0.046, 0.058, 0.0) : motif == MOTIF_ORIGAMI_FOLD ? float3(0.050, 0.060, 0.0)
                 : motif == MOTIF_GOUACHE ? float3(0.024, 0.085, 0.45) : float3(0.050, 0.050, 0.0);
    float4 cell = HauntRippleCell(dist, frac(at.y + dist * size_.z), size_.x, size_.y, 0.5);
    // noise: up to four at different sizes
    float2 spot = motif == MOTIF_CEL_INK ? d / dist : motif == MOTIF_GOUACHE ? float2(cell.y * 11.0, cell.x * 2.2) : d;
    float4 scale = 1.0, layer = float4(1.0, 4.0, 7.0, 11.0), noise = 0.0;
    int noises = 0;
    if (motif == MOTIF_CEL_INK) { scale.x = 7.0; noises = 1; }
    else if (motif == MOTIF_ORIGAMI_FOLD) { scale = float4(170.0, 26.0, 120.0, 0.0); noises = 3; }
    else if (motif == MOTIF_WATERCOLOR) { scale = float4(7.0, 21.0, 150.0, 4.0); noises = 4; }
    else if (motif == MOTIF_INK_HATCH) { scale.x = 24.0; noises = 1; }
    else if (motif == MOTIF_GOUACHE) { layer.x = cell.w * 40.0; noises = 1; }
    UNITY_LOOP for (int k = 0; k < noises; k++)
    {
        float4 which = float4(k == 0, k == 1, k == 2, k == 3);
        noise += which * PatNoise(float3(spot * dot(scale, which), dot(layer, which)));
    }

    if (motif == MOTIF_CLEAN)
    {
        // A thin rim of light in a little film grain.
        float grain = PatHash(floor(d / (aa * 2.5)) + floor(_HauntStyleAge * 3.0) * float2(17.0, 31.0));
        made = float4(0.90, 0.94, 1.0, 0.72 * exp(-v * v * 22.0) + band * (0.10 + 0.20 * grain));
    }
    else if (motif == MOTIF_CEL_INK)
    {
        // A black splash with pulled spikes and loose drops, a white comic outline round all of it and a shine on it.
        float lobe = at.y * 54.0, back = at.y * 37.0, h = PatHash(float2(floor(lobe), 3.0)), g = PatHash(float2(floor(back), 8.0));
        float tip = pow(1.0 - abs(frac(lobe) - 0.5) * 2.0, 1.0 + 1.6 * h) * (0.25 + 1.0 * h), root = (1.0 - abs(frac(back) - 0.5) * 2.0) * g * 0.7;
        float edge = max(v - 0.40 - tip, -0.45 - root - v), soft = aa / wide;
        float drop = 0.40 * frac(cell.w * 7.7) * step(0.5, cell.w) * (1.0 - smoothstep(0.9, 1.7, abs(cell.z + sway) / wide));
        edge = min(edge, drop > 0.03 ? (length(cell.xy) - drop) * 0.046 / wide : 9.0);
        float ink = 1.0 - smoothstep(-soft, soft, edge);
        float shine = (1.0 - smoothstep(0.06, 0.06 + soft * 2.0, abs(v - 0.12))) * step(0.42, noise.x);
        made = float4(lerp(float3(0.98, 0.98, 0.96), float3(0.02, 0.02, 0.03), ink * (1.0 - shine)), 1.0 - smoothstep(0.13, 0.13 + soft * 2.0, edge));
    }
    else if (motif == MOTIF_CRT_SCAN)
    {
        // The trace of an oscilloscope bent into a circle, its three colours a little apart.
        float phase = at.y * 6.2831853 * 26.0 + _HauntStyleAge * 4.0, tall = wide * (0.40 + 0.28 * sin(at.y * 6.2831853 * 5.0));
        float slope = tall * 26.0 / max(r, 0.05) * cos(phase);
        float3 away = (off + float3(0.007, 0.0, -0.007) - tall * sin(phase)) / sqrt(1.0 + slope * slope);
        float fine = max(0.0045, aa * 1.1);
        float3 beam = exp(-away * away / (fine * fine)) * float3(0.55, 1.0, 0.90) + float3(0.06, 0.50, 0.40) * exp(-away.y * away.y / 0.0005);
        float3 tube = col * (1.0 - 0.62 * band);
        if (!kid) tube *= 1.0 - 0.40 * band * (0.5 + 0.5 * sin(d.y / aa * 1.5708));      // KidMode has no scan lines
        made = float4(tube + beam + float3(0.0, 0.10, 0.08) * band, 1.0 - smoothstep(1.7, 2.2, abs(v)));
    }
    else if (motif == MOTIF_BAYER_DOTS)
    {
        // Square dots in the 4x4 order: a chequerboard in the middle of the wave that thins out to both sides.
        float size = max(round(0.009 / aa), 2.0) * aa;
        float2 dot_ = floor(d / size);
        float dense = saturate(1.25 - abs((length((dot_ + 0.5) * size) + sway) / wide) * 0.85);
        float on = step(PatBayer4(dot_ + 1024.0) + 0.02, dense * 0.62);
        made = float4(lerp(float3(0.03, 0.03, 0.05), float3(0.97, 0.97, 0.93), on), max(on, 0.85 * smoothstep(0.40, 0.75, dense)));
    }
    else if (motif == MOTIF_ORIGAMI_FOLD)
    {
        // Every cell is folded into three triangles. A triangle comes and goes as a whole and catches the light as it turns.
        float fold = abs(cell.x) * 2.0 - (0.5 - cell.y), front = step(fold, 0.0);
        float turned = (cell.z + sway) / wide + (cell.w - 0.5) * 0.5 + (front - 0.5) * 0.4;
        float shade = (front > 0.5 ? 1.0 : cell.x < 0.0 ? 0.80 : 0.60) * (0.82 + 0.20 * cos(turned * 2.6)) + 0.06 * (noise.x - 0.5);
        float crease = min(abs(fold) * 0.022, min((0.5 - abs(cell.x)) * 0.060, (0.5 - abs(cell.y)) * 0.050));
        float3 paper = cell.w < 0.30 ? float3(0.78, 0.62, 0.44) : cell.w < 0.62 ? float3(0.94, 0.88, 0.76) : float3(0.98, 0.96, 0.91);
        made = float4(paper * shade * (0.62 + 0.38 * smoothstep(0.0008, 0.0008 + aa * 1.6, crease)), 1.0 - smoothstep(0.92, 1.06, abs(turned)));
        // Behind it a strip of torn kraft paper with its white fibres.
        float torn = v + 1.12 + 0.55 * (noise.y - 0.5) + 0.16 * (noise.z - 0.5);
        float strip = 1.0 - smoothstep(0.20, 0.20 + aa / wide * 2.0, abs(torn));
        made = lerp(made, float4(abs(torn) > 0.11 ? float3(0.98, 0.96, 0.92) : float3(0.74, 0.58, 0.40), 1.0), strip * (1.0 - made.a));
    }
    else if (motif == MOTIF_PS1_POLY)
    {
        // A ring of sixteen flat pieces whose corners snap to a coarse grid, in big pixels and few colours.
        const float grid = 0.0125;
        float2 big = floor(d / grid), s = (big + 0.5) * grid;
        float seg = frac(atan2(s.y, s.x) / 6.2831853) * 16.0, id = floor(seg), f = seg - id;
        float kink = lerp(PatHash(float2(id, 1.0)), PatHash(float2(fmod(id + 1.0, 16.0), 1.0)), f) - 0.5;
        float flat_ = (length(s) * cos((f - 0.5) * 0.3926991) * 1.0098 + kink * 0.055 - floor(r * 60.0) / 60.0) / wide;
        float shard = PatHash(float2(id, step(1.0, f + flat_ * 0.5 + 0.5) + 4.0));
        float3 tone = lerp(float3(0.46, 0.34, 0.74), float3(0.24, 0.72, 0.66), shard) * (0.45 + 0.50 * f);
        if (abs(flat_) > 0.68) tone = float3(0.72, 0.70, 0.60);
        // ponytail: RGB555 has 32 steps a colour, which nobody would see in a second. Eight do the same job.
        made = float4(floor(tone * 7.0 + PatBayer4(big + 1024.0)) / 7.0, step(abs(flat_), 0.92));
    }
    else if (motif == MOTIF_TOY_BLOCKS)
    {
        // Plain chamfered cubes in matte nursery paint, laid in rounds. No pegs, no holes, no marks.
        const float3 paint[5] = { float3(0.851, 0.561, 0.525), float3(0.890, 0.722, 0.400), float3(0.561, 0.710, 0.541), float3(0.525, 0.686, 0.788), float3(0.710, 0.608, 0.788) };
        float grown = 0.47 * (1.0 - smoothstep(0.55, 1.25, abs(cell.z + sway) / wide));
        float2 q = abs(cell.xy), corner = max(q - grown + 0.07, 0.0);
        float box = length(corner) - 0.07, soft = aa / 0.050;
        float side = q.y > q.x ? (cell.y > 0.0 ? 1.16 : 0.62) : (cell.x < 0.0 ? 0.98 : 0.76);
        float shade = lerp(0.92, side, smoothstep(-0.13, -0.13 + soft, max(q.x, q.y) - grown));
        made = float4(paint[(int)min(floor(cell.w * 5.0), 4.0)] * shade, grown > 0.08 ? 1.0 - smoothstep(-soft, soft, box) : 0.0);
    }
    else if (motif == MOTIF_CLAY_SCULPT)
    {
        // Beads of clay pressed on by hand. They are pressed again three times a second at most, like stop motion.
        float pose = floor(_HauntStyleAge * 3.0);
        float3 p = float3(d * 25.0 + (float2(PatHash(float2(pose, 1.0)), PatHash(float2(pose, 2.0))) - 0.5) * 0.14, 0.5);
        float2 bead = 0.0;
        float lift = 0.0;
        UNITY_LOOP for (int j = 1; j >= 0; j--) { bead = PatWorley(p + j * float3(-0.10, 0.14, 0.0)); lift += j > 0 ? bead.x : -bead.x; }   // first a little towards the lamp
        float3 clay = bead.y < 0.3 ? float3(0.80, 0.52, 0.40) : bead.y < 0.55 ? float3(0.90, 0.79, 0.63) : bead.y < 0.8 ? float3(0.60, 0.69, 0.53) : float3(0.54, 0.63, 0.73);
        float print = sin((p.x * 0.6 + p.y + bead.y * 9.0) * 21.0) * 0.035;    // a thumb
        made = float4(clay * saturate(0.84 - bead.x * bead.x * 0.75 + lift * 1.7 + print), 1.0 - smoothstep(0.92, 1.02, abs(v) + bead.x * 0.75 - 0.18));
    }
    else if (motif == MOTIF_DEPTH_PIXEL)
    {
        // Big square pixels that stand out of the picture in four steps.
        const float size = 0.028;
        float2 at_ = floor(d / size), q = d / size - at_ - 0.5;
        float here = (length((at_ + 0.5) * size) + sway) / wide, h = PatHash(at_ + 64.0);
        float up = floor((1.0 - smoothstep(0.55, 1.15, abs(here) + h * 0.3)) * 4.0 + 0.5) * 0.25;
        float3 block = lerp(floor(col * 5.0 + 0.5) * 0.2, lerp(float3(0.30, 0.34, 0.72), float3(0.98, 0.70, 0.38), saturate(floor(here * 3.0 + 2.0) * 0.25)), 0.72) * (0.70 + 0.45 * h);
        float rim = step(0.36, max(abs(q.x), abs(q.y)));
        block *= lerp(1.0, q.y - q.x > 0.0 ? 1.35 : 0.62, rim);
        float fringe = kid ? 0.08 : 0.26;
        block += float3(step(0.36, q.x), 0.0, step(q.x, -0.36)) * fringe;
        made = float4(block, up);
    }
    else if (motif == MOTIF_ASCII_GLYPH)
    {
        // Three dense rows of characters that turn against each other in a little lavender light.
        float tall = wide * 0.6667, row = clamp(floor(off / tall + 0.5), -1.0, 1.0), mark = 0.0, glow = exp(-v * v) * 0.30;
        if (abs(off - row * tall) < tall * 0.6) mark = HauntRippleGlyphs(off - row * tall, max(r + row * tall, 0.0), at.y, tall, row + 1.0, 0.08);
        made = float4(lerp(float3(0.80, 0.74, 1.0), float3(1.0, 1.0, 1.0), mark), max(mark, glow));
    }
    else if (motif == MOTIF_WATERCOLOR)
    {
        // Wet paint runs out unevenly and dries darkest at its edge.
        float run = noise.x * 0.7 + noise.y * 0.3;
        float wet = abs(v + (run - 0.5) * 1.3) / 1.15, pool = exp(-(wet - 0.80) * (wet - 0.80) * 90.0);
        float3 pigment = lerp(float3(0.30, 0.56, 0.80), float3(0.80, 0.46, 0.66), smoothstep(0.35, 0.65, noise.w));
        made = float4(lerp(pigment, float3(0.96, 0.94, 0.90), 0.34 * (1.0 - pool)) * (1.0 - 0.42 * pool), (1.0 - smoothstep(0.82, 1.0, wet)) * (0.56 + 0.34 * pool + 0.16 * (noise.z - 0.5)));
    }
    else if (motif == MOTIF_INK_HATCH)
    {
        // Pen strokes that cross where the wave is thickest, on a strip of warm paper.
        float rough = abs(v) + 0.35 * (noise.x - 0.5);
        float ink = PatHatch(d * 50.0, saturate(0.74 - rough * 0.42), 3.0, min(50.0 * aa, 0.3));
        float line_ = 1.0 - smoothstep(0.035, 0.035 + aa / wide * 1.5, abs(rough - 0.93));      // the pen goes round it once
        made = float4(lerp(float3(0.95, 0.90, 0.79), float3(0.09, 0.07, 0.07), max(ink, line_)), 1.0 - smoothstep(0.96, 1.04, rough));
    }
    else if (motif == MOTIF_GOUACHE)
    {
        // Thick dabs of a flat brush, all pulled the same way round, each with its own colour and the ridges of the bristles.
        const float3 tube_[5] = { float3(0.18, 0.30, 0.62), float3(0.88, 0.62, 0.20), float3(0.16, 0.50, 0.46), float3(0.93, 0.86, 0.72), float3(0.52, 0.30, 0.56) };
        float hair = noise.x;
        float dab = length(max(abs(cell.xy) - float2(0.30, 0.20), 0.0) * float2(3.0, 1.7)) + (hair - 0.5) * 0.80;
        float where_ = abs(cell.z + sway + cell.x * 0.02) / wide + (cell.w - 0.5) * 0.4;
        // Neighbours are mixed from the same heap of paint, which slowly changes on the way round.
        float3 heap = lerp(tube_[0], tube_[1], 0.5 + 0.5 * sin(at.y * 6.2831853 * 3.0 + dist * 5.0));
        float3 oil = lerp(heap, tube_[(int)min(floor(cell.w * 5.0), 4.0)], 0.48), under = heap * 0.70;     // under: what shows between two dabs
        oil = lerp(oil * (0.74 + 0.46 * hair) + 0.14 * smoothstep(0.10, 0.34, cell.y) * hair, under, smoothstep(0.45, 0.62, dab));
        made = float4(oil, (1.0 - smoothstep(0.86, 1.04, where_)) * (0.96 - 0.25 * smoothstep(0.45, 0.62, dab)));
    }
    else if (motif == MOTIF_KNIT_YARN)
    {
        // V stitches in rounds, wool in three warm colours. Six rows share one number of stitches, so the Vs stand on each other.
        const float tall = 0.021;
        float row = floor(dist / tall), count = max(round(6.2831853 * (floor(row / 6.0) * 6.0 + 3.5) * tall / 0.027), 6.0);
        float2 at_ = float2(at.y * count, dist / tall);
        float stitch = PatStitch(at_), three = fmod(row, 6.0), bow = abs(frac(at_.x) - 0.5);
        float3 wool = three < 1.5 ? float3(0.80, 0.42, 0.34) : three < 3.5 ? float3(0.95, 0.87, 0.72) : float3(0.88, 0.63, 0.36);
        float ply = 0.90 + 0.10 * sin((at_.y * 3.0 + bow * 9.0) * 6.2831853);
        float here = abs(((row + 0.5) * tall + sway) / wide);
        made = float4(wool * (0.30 + 0.74 * stitch) * ply, (1.0 - smoothstep(0.90, 1.08, here + 0.25 * bow)) * (0.55 + 0.45 * saturate(stitch * 4.0)));
    }
    return made;
}

// Paints the waves over a finished colour, the oldest first.
float3 HauntRippleGlow(float3 col, float2 uv)
{
    if (_HauntRipple.y < 0.5) return col;
    float4 at = HauntRipplePolar(uv);
    bool kid = _HauntKidMode > 0.5;
    float strength = min(_HauntRippleColor.a, kid ? 0.6 : 1.0);
    col = saturate(col);
    UNITY_LOOP for (int k = 0; k < 4; k++)
    {
        float4 pair = k < 2 ? _HauntRippleOlder : _HauntRipple;
        float r = k == 0 || k == 2 ? pair.x : pair.w, wide = max(pair.z, 0.01), part = pair.y * smoothstep(0.0, 0.05, r);
        float motif = k == 0 ? _HauntRippleMotifs.z : k == 1 ? _HauntRippleMotifs.w : k == 2 ? _HauntRippleMotifs.y : _HauntRippleMotifs.x;
        if (part > 0.0 && abs(at.x - r) < wide * 2.2)
        {
            float4 made = HauntRippleMotif((int)round(motif), col, at, r, wide, kid);
            col = lerp(col, saturate(made.rgb) * _HauntRippleColor.rgb, saturate(made.a) * part * strength);
        }
    }
    return col;
}
#endif
