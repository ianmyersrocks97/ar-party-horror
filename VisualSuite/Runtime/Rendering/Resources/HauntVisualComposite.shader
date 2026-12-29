Shader "Hidden/Haunt/Visual Composite"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" }
        ZWrite Off
        ZTest Always
        Cull Off

        HLSLINCLUDE
        #include "HauntVisualCommon.hlsl"
        #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"

        TEXTURE2D_X(_HauntVisualIdBuffer);
        TEXTURE2D_X(_HauntVisualCloudBuffer);
        TEXTURE2D_X(_HauntVisualShaftBuffer);
        TEXTURE2D(_HauntSemanticPatterns);
        TEXTURE2D(_HauntSemanticAtlas);

        float4 _HauntVisualModes;
        float4 _HauntVisualImpact;
        float4 _HauntImpactColor;
        float4 _HauntVisualScreen;
        float4 _HauntPaper;
        float4 _HauntPaperStyle;
        float _HauntStructuralMix;
        float4 _HauntPaperCream;
        float4 _HauntPaperLight;
        float4 _HauntPaperMid;
        float4 _HauntPaperDark;
        float4 _HauntPaperInk;
        float4 _HauntCloudParams;
        float4 _HauntCloudScreen;
        float4 _HauntVisualSunPoint;

        float2 ProjectVisualPoint(float3 world)
        {
            float4 clip = TransformWorldToHClip(world);
            float2 projected = clip.xy / max(0.0001, abs(clip.w));
            #if UNITY_UV_STARTS_AT_TOP
                projected.y *= -1.0;
            #endif
            return projected * 0.5 + 0.5;
        }
        float4 _HauntVisualSunColor;

        float VisualLuma(float3 color)
        {
            return dot(color, float3(0.2126, 0.7152, 0.0722));
        }

        float ValueNoise(float2 p)
        {
            float2 cell = floor(p);
            float2 f = frac(p);
            f = f * f * (3.0 - 2.0 * f);
            return lerp(lerp(HauntHash(cell), HauntHash(cell + float2(1, 0)), f.x),
                        lerp(HauntHash(cell + float2(0, 1)), HauntHash(cell + 1.0), f.x), f.y);
        }

        float FiberNoise(float2 p)
        {
            return ValueNoise(p * 0.105) * 0.57
                 + ValueNoise(p * 0.31 + 13.7) * 0.29
                 + ValueNoise(p * 0.93 + 37.1) * 0.14;
        }

        float PaperDepth(float2 uv)
        {
            return HauntEyeDepth(SampleSceneDepth(saturate(uv)));
        }

        float SliceAt(float depth)
        {
            float slice = saturate((depth - _ProjectionParams.y) / _HauntPaper.x) * _HauntPaper.w;
            return min(_HauntPaper.w - 1.0, floor(slice));
        }

        float3 PaperPosition(float2 uv, float eye)
        {
            float2 projectionScale = float2(abs(UNITY_MATRIX_P._m00), abs(UNITY_MATRIX_P._m11));
            float2 xy = (uv - 0.5) * 2.0 / max(projectionScale, 0.001);
            return float3(xy * (unity_OrthoParams.w > 0.5 ? 1.0 : eye), eye);
        }

        float3 PaperNormal(float3 a, float3 b, float3 c)
        {
            return SafeNormalize(cross(a - b, c - b));
        }

        float3 PaperSobel(float2 uv, float2 duv, float centerDepth)
        {
            float2 dx = float2(duv.x, 0);
            float2 dy = float2(0, duv.y);
            // Gather a 3x3 depth stencil. Recovered normals also work when a custom
            // opaque shader provides depth but has no URP DepthNormals pass.
            float d00 = PaperDepth(uv - dx - dy);
            float d10 = PaperDepth(uv - dy);
            float d20 = PaperDepth(uv + dx - dy);
            float d01 = PaperDepth(uv - dx);
            float d21 = PaperDepth(uv + dx);
            float d02 = PaperDepth(uv - dx + dy);
            float d12 = PaperDepth(uv + dy);
            float d22 = PaperDepth(uv + dx + dy);
            float2 depthSlope = float2(d20 + 2.0 * d21 + d22 - d00 - 2.0 * d01 - d02,
                                      d02 + 2.0 * d12 + d22 - d00 - 2.0 * d10 - d20);
            float depthEdge = length(depthSlope) / max(0.2, centerDepth);

            float3 left = PaperPosition(uv - dx, d01);
            float3 right = PaperPosition(uv + dx, d21);
            float3 top = PaperPosition(uv - dy, d10);
            float3 bottom = PaperPosition(uv + dy, d12);
            float3 center = PaperPosition(uv, centerDepth);
            float3 nw = PaperPosition(uv - dx - dy, d00);
            float3 ne = PaperPosition(uv + dx - dy, d20);
            float3 sw = PaperPosition(uv - dx + dy, d02);
            float3 se = PaperPosition(uv + dx + dy, d22);
            // Sobel weights over the two rings of normals, recovered from the same depth taps.
            float3 nNW = PaperNormal(top, center, left);
            float3 nNE = PaperNormal(right, center, top);
            float3 nSW = PaperNormal(left, center, bottom);
            float3 nSE = PaperNormal(bottom, center, right);
            float3 rimNW = PaperNormal(left, nw, top);
            float3 rimNE = PaperNormal(top, ne, right);
            float3 rimSW = PaperNormal(bottom, sw, left);
            float3 rimSE = PaperNormal(right, se, bottom);
            float3 nx = 2.0 * (nNE + nSE - nNW - nSW) + rimNE + rimSE - rimNW - rimSW;
            float3 ny = 2.0 * (nSW + nSE - nNW - nNE) + rimSW + rimSE - rimNW - rimNE;
            float normalEdge = saturate((length(nx) + length(ny)) * 0.15);
            float furthest = max(max(d10, d01), max(d21, d12));
            float normalization = max(0.32, centerDepth);
            float relativeDrop = (furthest - centerDepth) / normalization;
            float laplacian = max(abs(d01 + d21 - 2.0 * centerDepth),
                                abs(d10 + d12 - 2.0 * centerDepth)) / normalization;
            float profile = smoothstep(0.025, 0.105, relativeDrop) * smoothstep(0.014, 0.055, laplacian);
            float cut = step(SliceAt(centerDepth) + 0.5, SliceAt(furthest));
            float crease = smoothstep(0.15, 0.50, normalEdge) * smoothstep(0.004, 0.046, depthEdge);
            return float3(profile, cut, crease);
        }

        float3 TonePaper(float code)
        {
            if (code < 0.5) return _HauntPaperInk.rgb;
            if (code < 1.5) return _HauntPaperDark.rgb;
            if (code < 2.5) return _HauntPaperMid.rgb;
            if (code < 3.5) return _HauntPaperLight.rgb;
            return _HauntPaperCream.rgb;
        }

        float PaperTooth(float2 pixel)
        {
            float pulp = (ValueNoise(pixel * float2(0.13, 0.18)) - 0.5) * 0.036;
            float flecks = (HauntHash(floor(pixel * float2(1.0, 0.73))) - 0.5) * 0.026;
            return pulp + flecks;
        }

        float ShadowAt(float2 uv, float receiverDepth, float2 offset, float opacity)
        {
            float casterDepth = PaperDepth(uv + offset);
            float relative = (receiverDepth - casterDepth) / max(0.65, receiverDepth);
            float stepShadow = step(SliceAt(casterDepth) + 0.5, SliceAt(receiverDepth));
            float depthContact = smoothstep(0.025, 0.11, relative);
            return max(depthContact, stepShadow * 0.55) * opacity;
        }

        float PaperShadow(float2 uv, float receiverDepth, float noise)
        {
            if (_HauntPaperStyle.y <= 0.001)
                return 0.0;

            float2 cast = float2(-0.61, 0.79) * _HauntVisualScreen.zw * lerp(5.0, 8.0, noise);
            float shadow = ShadowAt(uv, receiverDepth, cast * 0.45, 0.56)
                         + ShadowAt(uv, receiverDepth, cast, 0.28)
                         + ShadowAt(uv, receiverDepth, cast * 1.45, 0.16);
            return shadow * _HauntPaperStyle.y;
        }

        float3 RippedPaper(float3 source, float2 uv, float eyeDepth)
        {
            float2 pixel = uv * _HauntVisualScreen.xy;
            float fiber = FiberNoise(pixel);
            float crossFiber = FiberNoise(pixel.yx + float2(41.7, 86.2));
            float2 tornUv = saturate(uv + (float2(fiber, crossFiber) - 0.5) * 4.0 * _HauntVisualScreen.zw);
            float tornDepth = PaperDepth(tornUv);
            if (abs(tornDepth - eyeDepth) > max(0.04, eyeDepth * 0.035))
            {
                tornUv = uv;
                tornDepth = eyeDepth;
            }

            float rimWidth = lerp(2.0, 5.0, saturate(0.53 + (fiber - 0.5) * 1.37));
            float3 edge = PaperSobel(tornUv, _HauntVisualScreen.zw * rimWidth, tornDepth);
            float layer = SliceAt(eyeDepth) / max(1.0, _HauntPaper.w - 1.0);
            float shade = saturate(sqrt(max(0.0, VisualLuma(source))) * 0.84 + 0.071);
            float tone = step(0.31, shade) + step(0.48, shade) + step(0.66, shade);
            float3 sheet = TonePaper(tone);
            sheet = lerp(sheet, _HauntPaperCream.rgb, smoothstep(0.85, 1.0, shade) * 0.31);
            sheet = lerp(sheet, _HauntPaperDark.rgb, layer * 0.18);
            sheet *= 0.94 + PaperTooth(pixel) - edge.z * 0.085;

            float pressedShadow = PaperShadow(uv, eyeDepth, fiber);
            sheet = lerp(sheet, _HauntPaperInk.rgb, pressedShadow * 0.63);
            float strands = smoothstep(0.20, 0.81, crossFiber);
            float3 exposedPulp = _HauntPaperCream.rgb * (0.90 + 0.10 * strands);
            // Geometric cuts expose the cream core. Depth tiers have a thinner, subtler exposed edge.
            float layerEdge = edge.y * (0.21 + 0.11 * strands) * (1.0 - layer * 0.46);
            float profileEdge = edge.x * (0.89 + 0.11 * strands);
            return lerp(sheet, exposedPulp, max(profileEdge, layerEdge));
        }

        float SkyTear(float strip, float2 pixel)
        {
            float coarse = (ValueNoise(float2(pixel.x * 0.0065, 7.15 + strip * 2.73)) - 0.5) * 0.043;
            float torn = (ValueNoise(float2(pixel.x * 0.024, 19.7 + strip * 3.72)) - 0.5) * 0.016;
            float fringe = (ValueNoise(float2(pixel.x * 0.12, 39.3 + strip * 2.41)) - 0.5) * 0.0045;
            return (coarse + torn + fringe) + strip * 0.125;
        }

        float3 RippedPaperSky(float3 source, float2 uv)
        {
            float2 pixel = uv * _HauntVisualScreen.xy;
            float index = floor(uv.y * 8.0);
            float lower = SkyTear(index, pixel);
            float upper = SkyTear(index + 1.0, pixel);
            if (uv.y < lower)
            {
                index -= 1.0;
                upper = lower;
                lower = SkyTear(index, pixel);
            }
            else if (uv.y > upper)
            {
                index += 1.0;
                lower = upper;
                upper = SkyTear(index + 1.0, pixel);
            }

            float layer = saturate(index / 7.0);
            float bandPx = (uv.y - lower) * _HauntVisualScreen.y;
            float belowPx = (upper - uv.y) * _HauntVisualScreen.y;
            float strand = FiberNoise(pixel);
            float width = lerp(2.0, 5.0, strand);
            float rim = 1.0 - smoothstep(width - 1.6, width, bandPx);
            float pressedShadow = max(0.0, 1.0 - belowPx / 8.0) * _HauntPaperStyle.y;
            float silhouetteShadow = PaperShadow(uv, _ProjectionParams.z, strand);

            float3 daylit = lerp(source * 0.90, _HauntPaperLight.rgb, 0.25);
            float3 top = lerp(source * 0.57, _HauntPaperDark.rgb, 0.48);
            float stagger = HauntHash(float2(index, 14.23)) * 0.064;
            float3 sheet = lerp(daylit, top, layer) * (0.98 - stagger + PaperTooth(pixel));
            sheet = lerp(sheet, _HauntPaperInk.rgb, max(pressedShadow * 0.20, silhouetteShadow * 0.58));
            float3 pulp = lerp(sheet, _HauntPaperCream.rgb, 0.55 + 0.13 * strand);
            return lerp(sheet, pulp, rim * (1.0 - layer * 0.24));
        }

        float SequenceIndex(int type, float2 cell)
        {
            if (type == 1) return cell.y;
            if (type == 2) return cell.x + floor(cell.y * 0.5) + frac(cell.y * 0.5) * 4.0;
            if (type == 3) return cell.x + cell.y + abs(frac(cell.x * 0.25) - 0.5) * 8.0;
            if (type == 4) return cell.x + cell.y * 3.0;
            if (type == 5) return floor(HauntHash(cell) * 31.0);
            if (type == 6) return cell.x - cell.y;
            if (type == 7) return floor(atan2(cell.y + 0.01, cell.x + 0.01) * 3.2 + length(cell) * 0.73);
            if (type == 8) return cell.x + round(sin(cell.y * 0.85) * 3.0);
            if (type == 9) return cell.y + floor(HauntHash(float2(cell.x, 3.0)) * 12.0);
            if (type == 10) return floor(HauntHash(floor(cell * 0.36)) * 15.0 + HauntHash(cell) * 7.0);
            if (type == 11) return cell.y - abs(round(sin(cell.x * 0.73) * 4.0));
            if (type == 12) return min(abs(cell.x + cell.y), abs(cell.x - cell.y));
            if (type == 13) return abs(cell.x) + abs(cell.y);
            if (type == 14) return cell.y + floor(cell.x / 3.0) * 2.0 + abs(round(sin(cell.y * 0.46) * 3.0));
            if (type == 15) return floor(HauntHash(cell + 4.9) * 31.0);
            return cell.x;
        }

        // Both projections share the same two alphabets and 8x12 atlas.
        // Choose a whole character in surface coordinates. Lighting only tints
        // it, so a moving light cannot swap or cross-fade letters.
        uint SymbolCode(int row, int count, float phase, float2 cell, float3 normal, float bend)
        {
            if (_HauntStructuralMix < 1.0 && HauntHash(cell + (float)row) >= _HauntStructuralMix)
            {
                int entry;
                if (bend > 0.42)
                {
                    float2 axis = abs(normal.xy);
                    entry = axis.x > axis.y * 1.9 ? 12 : axis.y > axis.x * 1.9 ? 13
                          : normal.x * normal.y > 0.0 ? 15 : 14;
                }
                else
                {
                    float stroke = floor(phase + normal.z * 2.0 + floor(bend * 6.0));
                    entry = 1 + (int)(stroke - floor(stroke / 11.0) * 11.0);
                }
                return (uint)round(LOAD_TEXTURE2D(_HauntSemanticPatterns, int2(1 + entry, row)).b * 255.0);
            }
            float span = max(1.0, (float)count);
            int index = 1 + (int)(phase - floor(phase / span) * span);
            return (uint)round(LOAD_TEXTURE2D(_HauntSemanticPatterns, int2(index, row)).r * 255.0);
        }

        float SemanticGlyph(float2 uv, int row, int4 metadata, float relief, float3 normal)
        {
            float2 p = uv * max(float2(1.0, 1.0), (float2)metadata.zw) * _HauntPaper.y;
            float2 cell = floor(p);
            float2 glyphUv = frac(p);
            float phase = SequenceIndex(metadata.y, cell);
            phase += floor(relief * 1.75);
            uint glyph = SymbolCode(row, metadata.x, phase, cell, normal, relief);
            int2 tile = int2(glyph % 16u, glyph / 16u);
            int2 pixel = min(int2(7, 11), (int2)(glyphUv * float2(8.0, 12.0)));
            float stamped = LOAD_TEXTURE2D(_HauntSemanticAtlas, tile * int2(8, 12) + pixel).r;
            float2 footprint = max(abs(ddx(p)), abs(ddy(p)));
            float legible = 1.0 - smoothstep(0.22, 0.72, max(footprint.x, footprint.y));
            if (metadata.y == 15)
                legible *= step(0.67, HauntHash(cell));
            return stamped * legible;
        }

        float3 GridInk(float3 lit, float2 px, float2 size, float3 normal, float bend,
                       float2 plane, int row, int4 header)
        {
            float2 cell = floor(plane * (float2)header.zw * _HauntPaper.y);
            float phase = floor(SequenceIndex(header.y, cell) + round((normal.x - normal.y) * 1.36)
                + min(3.0, floor(bend * 2.0)));
            uint glyph = SymbolCode(row, header.x, phase, cell, normal, bend);
            int2 tile = int2(glyph % 16u, glyph / 16u);
            float2 local = frac(px / size);
            #if UNITY_UV_STARTS_AT_TOP
                local.y = 1.0 - local.y;
            #endif
            int2 pixel = min(int2(7, 11), (int2)(local * float2(8.0, 12.0)));
            float mark = LOAD_TEXTURE2D(_HauntSemanticAtlas, tile * int2(8, 12) + pixel).r;
            if (header.y == 15) mark *= step(0.25, HauntHash(cell + row));
            float3 foreground = lit * (2.05 + 0.38 * saturate(bend)) + float3(.013, .016, .025);
            float3 background = lit * .025 + float3(.003, .005, .011);
            return lerp(background, foreground, mark);
        }

        // Read one surface at the centre of a screen cell. The imagery under
        // the cell colours its ink. Light values never choose its character.
        float3 ScreenGlyph(float3 lit, float2 uv, float4 tag, int row, int4 header)
        {
            float2 size = float2(_HauntPaperStyle.z, round(_HauntPaperStyle.z * 1.5));
            float2 px = uv * _HauntVisualScreen.xy;
            float2 center = (floor(px / size) * size + floor(size * 0.5) + 0.5) * _HauntVisualScreen.zw;
            float4 sampleTag = SAMPLE_TEXTURE2D_X(_HauntVisualIdBuffer, sampler_PointClamp, center);
            if (any(abs(sampleTag.rg - tag.rg) > 0.001)) return lit;
            float3 normal = HauntUnpackNormal(sampleTag.ba);
            float2 stride = size * 0.66 * _HauntVisualScreen.zw;
            float3 nx = HauntUnpackNormal(SAMPLE_TEXTURE2D_X(_HauntVisualIdBuffer, sampler_PointClamp,
                center + float2(stride.x, 0.0)).ba);
            float3 ny = HauntUnpackNormal(SAMPLE_TEXTURE2D_X(_HauntVisualIdBuffer, sampler_PointClamp,
                center + float2(0.0, stride.y)).ba);
            float bend = max(length(normal - nx), length(normal - ny));
            float3 world = HauntWorldPosition(center, SampleSceneDepth(center));
            float3 weights = abs(normal);
            float2 plane = weights.x > max(weights.y, weights.z) ? world.zy
                : weights.y > weights.z ? world.xz : world.xy;
            return GridInk(lit, px, size, normal, bend, plane, row, header);
        }

        float3 MaterialAscii(float3 source, float3 stylized, float2 uv, float sceneDepth, float4 tag)
        {
            int row = (int)round(tag.r * 255.0) - 1 + (int)round(tag.g * 255.0) * 200;
            int4 header = (int4)round(LOAD_TEXTURE2D(_HauntSemanticPatterns, int2(0, row)) * 255.0);
            if (header.x == 0)
                return stylized;
            if (_HauntPaperStyle.z > 0.5)
                return ScreenGlyph(stylized, uv, tag, row, header);

            float3 world = HauntWorldPosition(uv, sceneDepth);
            float3 normal = HauntUnpackNormal(tag.ba);
            float3 weights = abs(normal);
            float relief = saturate((length(ddx(normal)) + length(ddy(normal))) * 1.85);
            float2 planeX = float2(-world.z * (normal.x >= 0.0 ? 1.0 : -1.0), world.y);
            float2 planeY = float2(world.x, -world.z * (normal.y >= 0.0 ? 1.0 : -1.0));
            float2 planeZ = float2(world.x * (normal.z >= 0.0 ? 1.0 : -1.0), world.y);
            float mask;
            if (_HauntPaper.z > 1.5)
            {
                // Soft triplanar only at high quality. Large exponents preserve sharp characters on each face.
                weights = weights * weights;
                weights *= weights;
                weights *= weights;
                weights /= max(0.001, weights.x + weights.y + weights.z);
                mask = weights.x * SemanticGlyph(planeX, row, header, relief, normal)
                     + weights.y * SemanticGlyph(planeY, row, header, relief, normal)
                     + weights.z * SemanticGlyph(planeZ, row, header, relief, normal);
            }
            else
            {
                float2 plane = weights.x > max(weights.y, weights.z) ? planeX
                    : weights.y > weights.z ? planeY : planeZ;
                mask = SemanticGlyph(plane, row, header, relief, normal);
            }

            float luminosity = saturate(VisualLuma(source));
            float stylizedLuma = saturate(VisualLuma(stylized));
            float lighting = sqrt(luminosity);
            float edgeInk = relief * 0.19;
            float3 field = stylized * (0.69 + lighting * 0.29 - edgeInk);
            float3 whiteInk = lerp(float3(0.42, 0.49, 0.51), float3(0.97, 0.99, 0.87), lighting);
            float3 blackInk = stylized * 0.22 + float3(0.016, 0.015, 0.021);
            float3 ink = lerp(whiteInk, blackInk, smoothstep(0.30, 0.55, stylizedLuma));
            return lerp(field, ink, saturate(mask * (0.76 + 0.24 * lighting)));
        }

        float3 HitFrame(float3 color, float2 uv)
        {
            float phase = _HauntVisualImpact.w;
            float2 center = saturate(ProjectVisualPoint(_HauntVisualImpact.xyz));
            float2 p = (uv - center) * float2(_HauntVisualScreen.x / _HauntVisualScreen.y, 1);
            float radius = length(p);
            float angle = atan2(p.y + 0.00001, p.x + 0.00001) * 0.159154943 + 0.5;
            float ray = angle * 72.0;
            float rayIndex = floor(ray);
            float seed = HauntHash(float2(rayIndex, 43.21));
            float ends = HauntHash(float2(rayIndex, 17.93));
            float width = lerp(0.028, 0.16, seed);
            float split = abs(frac(ray) - lerp(0.34, 0.66, ends));
            float speedline = 1.0 - smoothstep(width, width + max(0.018, fwidth(ray) * 0.62), split);
            speedline *= smoothstep(0.11, 0.27, radius) *
                step(lerp(0.19, 0.72, ends) - phase * 0.055, radius) * step(0.19, seed);

            float cutoff = _HauntPaperStyle.w;
            float ink = step(cutoff, VisualLuma(color));
            if (phase >= 1.5 && phase < 2.5)
                ink = 1.0 - ink;
            ink = lerp(ink, 1.0 - ink, speedline);

            float ringRadius = 0.048 + phase * 0.035;
            float ring = 1.0 - smoothstep(0.0031, 0.0075, abs(radius - ringRadius));
            float selected = _HauntImpactColor.r > 0.5 ? color.r - max(color.g, color.b)
                : min(color.g, color.b) - color.r;
            float energy = step(.255, selected) * step(.47, max(color.r, max(color.g, color.b)));
            float accent = max(energy, max(ring * (phase < 3.5 ? 1.0 : 0.0), speedline * step(0.89, seed)));
            return lerp(ink.xxx, _HauntImpactColor.rgb, accent);
        }

        float CloudCoverage(float2 uv)
        {
            return SAMPLE_TEXTURE2D_X(_HauntVisualCloudBuffer, sampler_LinearClamp, uv).a;
        }

        // The cloud mesh already carries a depth-tested, premultiplied mask.
        // Reuse it for torn edges and catalog 89 without touching the clear sky.
        half4 PrintCloud(float2 uv, half4 cloud)
        {
            float2 px = uv * _HauntVisualScreen.xy;
            float3 lit = cloud.rgb / max(.001, cloud.a);
            if (_HauntVisualModes.x > 0.5)
            {
                float strand = FiberNoise(px);
                float2 r = _HauntVisualScreen.zw * lerp(2.0, 5.0, strand);
                float edge = min(min(CloudCoverage(uv + float2(r.x, 0)), CloudCoverage(uv - float2(r.x, 0))),
                    min(CloudCoverage(uv + float2(0, r.y)), CloudCoverage(uv - float2(0, r.y))));
                float luma = VisualLuma(lit);
                float3 paper = lerp(_HauntPaperDark.rgb, _HauntPaperMid.rgb, step(.54, luma));
                paper = lerp(paper, _HauntPaperLight.rgb, step(.71, luma));
                paper = lerp(paper, _HauntPaperCream.rgb, step(.88, luma) * .66);
                lit = lerp(paper, _HauntPaperCream.rgb, 1.0 - smoothstep(.34, .64, edge)) *
                    (.98 + PaperTooth(px));
                cloud.a = smoothstep(.21, .59, cloud.a + (strand - .5) * .18);
            }
            if (_HauntVisualModes.y > 0.5 && cloud.a > .16)
            {
                const int row = 88;
                float cw = _HauntPaperStyle.z > 0.5 ? _HauntPaperStyle.z : 8.0;
                float2 size = float2(cw, round(cw * 1.5));
                float2 center = (floor(px / size) * size + floor(size * .5) + .5) * _HauntVisualScreen.zw;
                if (CloudCoverage(center) > .26)
                {
                    float2 d = size * _HauntVisualScreen.zw * .6;
                    float2 slope = float2(CloudCoverage(center + float2(d.x,0)) - CloudCoverage(center - float2(d.x,0)),
                        CloudCoverage(center + float2(0,d.y)) - CloudCoverage(center - float2(0,d.y)));
                    float3 normal = normalize(float3(-slope, .27));
                    float3 ray = SafeNormalize(HauntWorldPosition(center, .5) - _WorldSpaceCameraPos);
                    int4 header = (int4)round(LOAD_TEXTURE2D(_HauntSemanticPatterns, int2(0, row)) * 255.0);
                    lit = GridInk(lit, px, size, normal, length(slope), ray.xy * 14.0, row, header);
                }
            }
            return half4(lit * cloud.a, cloud.a);
        }

        half4 CompositeFragment(Varyings input) : SV_Target
        {
            UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
            float2 uv = input.positionCS.xy * _HauntVisualScreen.zw;
            half4 cameraColor = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, input.texcoord);
            float3 color = cameraColor.rgb;
            if (_HauntVisualModes.x > 0.5 || _HauntVisualModes.y > 0.5)
            {
                float sceneDepth = SampleSceneDepth(uv);
                if (HauntHasSceneDepth(sceneDepth))
                {
                    float4 tag = 0.0;
                    bool paperCoverage = _HauntVisualModes.x > 1.5;
                    if (_HauntVisualModes.y > 0.5 || paperCoverage)
                        tag = SAMPLE_TEXTURE2D_X(_HauntVisualIdBuffer, sampler_PointClamp, uv);
                    if (_HauntVisualModes.x > 0.5 && (!paperCoverage || tag.r + tag.g > 0.001))
                        color = RippedPaper(color, uv, HauntEyeDepth(sceneDepth));
                    if (_HauntVisualModes.y > 0.5 && tag.r > 0.001)
                        color = MaterialAscii(cameraColor.rgb, color, uv, sceneDepth, tag);
                }
                else if (_HauntVisualModes.x > 0.5 && _HauntPaperStyle.x > 0.5)
                    color = RippedPaperSky(color, uv);
            }

            if (_HauntVisualModes.z > 0.5)
            {
                half4 cloud = SAMPLE_TEXTURE2D_X(_HauntVisualCloudBuffer, sampler_LinearClamp, uv);
                if (cloud.a > .001 && _HauntVisualModes.x + _HauntVisualModes.y > .5)
                    cloud = PrintCloud(uv, cloud);
                color = color * (1.0 - cloud.a) + cloud.rgb;
                if (_HauntVisualModes.w > 0.5)
                {
                    float shafts = SAMPLE_TEXTURE2D_X(_HauntVisualShaftBuffer, sampler_LinearClamp, uv).r;
                    float2 sunUv = ProjectVisualPoint(_HauntVisualSunPoint.xyz);
                    bool sunOnScreen = all(sunUv >= 0.0) && all(sunUv <= 1.0);
                    float solarVisibility = 1.0;
                    if (sunOnScreen)
                    {
                        float sunDeviceDepth = SampleSceneDepth(sunUv);
                        float sunEyeDepth = HauntEyeDepth(sunDeviceDepth);
                        float sky = HauntHasSceneDepth(sunDeviceDepth)
                            ? smoothstep(_HauntVisualSunPoint.w * 0.96, _HauntVisualSunPoint.w, sunEyeDepth)
                            : 1.0;
                        float cover = SAMPLE_TEXTURE2D_X(_HauntVisualCloudBuffer, sampler_LinearClamp, sunUv).a;
                        solarVisibility = sky * (1.0 - cover * 0.87);
                    }
                    float receiver = smoothstep(0.20, 3.9, HauntEyeDepth(SampleSceneDepth(uv)));
                    float3 lightColor = min(1.4, _HauntVisualSunColor.rgb) * float3(1.0, 0.87, 0.70);
                    color += lightColor * shafts * solarVisibility * receiver;
                }
            }
            if (_HauntVisualImpact.w > 0.5)
                color = HitFrame(color, uv);
            return half4(color, cameraColor.a);
        }

        half4 ShaftFragment(Varyings input) : SV_Target
        {
            UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
            // Depth is full resolution, while this pass rasterizes a reduced-size target.
            float2 uv = input.positionCS.xy * _HauntCloudScreen.zw;
            float2 sun = clamp(ProjectVisualPoint(_HauntVisualSunPoint.xyz), -0.6, 1.6);
            float2 delta = sun - uv;
            float distance = length(delta * float2(_HauntVisualScreen.x / _HauntVisualScreen.y, 1.0));
            float reach = exp(-distance * 2.7);
            reach *= smoothstep(0.032, 0.115, reach);
            if (reach < 0.001)
                return 0.0;

            float jitter = HauntHash(floor(uv * _HauntVisualScreen.xy * 0.24));
            int taps = _HauntCloudParams.z > 1.5 ? 12 : _HauntCloudParams.z > 0.5 ? 7 : 4;
            float transmission = 0.0;
            float weightSum = 0.0;
            float coverage = 0.0;
            for (int tap = 0; tap < taps; tap++)
            {
                float t = (tap + 0.25 + jitter * 0.35) / (float)taps;
                float2 rayUv = uv + delta * (0.10 + t * 0.86);
                float alpha = SAMPLE_TEXTURE2D_X_LOD(_HauntVisualCloudBuffer, sampler_LinearClamp, saturate(rayUv), 0.0).a;
                float weight = 1.0 - t * 0.45;
                transmission += (1.0 - alpha) * (1.0 - alpha) * weight;
                coverage += alpha * weight;
                weightSum += weight;
            }

            float shaft = transmission / max(0.01, weightSum);
            float cloudInfluence = smoothstep(0.005, 0.14, coverage / max(0.01, weightSum));
            float glow = 0.025 + cloudInfluence * 0.975;
            float light = shaft * shaft * reach * glow * _HauntCloudParams.y * 0.62;
            return half4(light, 0.0, 0.0, 1.0);
        }
        ENDHLSL

        Pass
        {
            Name "Haunt Visual Composite"
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment CompositeFragment
            ENDHLSL
        }

        Pass
        {
            Name "Haunt Cloud Shafts"
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment ShaftFragment
            ENDHLSL
        }
    }
}
