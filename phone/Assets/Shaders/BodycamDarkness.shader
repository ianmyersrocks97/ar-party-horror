// Bodycam and room relighting share one fullscreen material. Colour costs 1-3 taps.
// Tracked high tiers also sample receiver depth and a single lamp shadow map.
//
// Order: subtle barrel warp + macroblock/band UV warp -> CA + horizontal chroma bleed (3 taps)
//        -> synthetic darkness + flashlight -> ACES-ish grade -> genre tint -> vignette
//        -> animated grain -> black lift -> scanlines -> dropout.
// The darkening happens to the RENDERED feed only. ARCore keeps tracking on the raw, fully lit camera image.
// Deliberately absent (B2-19 DO NOT): camera shake, motion blur, bokeh DoF, baked grain texture, encoded video.
Shader "Hidden/Haunt/BodycamDarkness"
{
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" }
        ZTest Always ZWrite Off Cull Off Blend Off

        Pass
        {
            Name "BodycamDarkness"

            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma target 3.0

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"

            // Set from BodycamDarknessFeature every frame.
            float4 _HP0; // x time(s, wrapped)  y darkness   z flashlight intensity  w grain strength
            float4 _HP1; // x vignette          y chroma     z scanline              w macroblock freq
            float4 _HP2; // x flash uv.x        y flash uv.y z flash inner radius    w flash outer radius
            float4 _HP3; // x flicker           y band       z exposure              w aces mix
            float4 _HP4; // x black lift        y saturation z fx on (1) / off (0)   w dropout
            float4 _HP5; // x ambient floor     y grain size z tint strength         w barrel distortion
            float4 _HP6; // x chroma bleed      y room light taken away   zw unused
            float4 _HP7; // x env depth on      y depth fog density       z flashlight range (m)  w frost
            float4 _HTint;
            float4 _HauntDepthOn; // x depth on  y walking visibility floor (0.22 adult, 0.40 kid)
            float4x4 _HauntDisplayMatrix;
            TEXTURE2D_FLOAT(_HauntEnvDepth); SAMPLER(sampler_HauntEnvDepth);
            TEXTURE2D_FLOAT(_HauntShadowMap); SAMPLER(sampler_HauntShadowMap);
            TEXTURE2D_FLOAT(_HauntReceiverDepth); SAMPLER(sampler_HauntReceiverDepth);
            float4x4 _HauntWorldToLamp;
            float _HauntShadowOn;
            float4 _HauntRelight, _HauntBulbPosition; // active, settled, proxy-only, reserved

            #include "HauntWorldRestyle.hlsl"

            float ShadowMatte(float3 world)
            {
                if (_HauntShadowOn < .5) return 1;
                float3 p = mul(_HauntWorldToLamp,float4(world,1)).xyz;
                float2 uv = .5 + p.xy / (max(p.z,.17)*.9326153); // 2*tan(25 degrees)
                if (p.z < .17 || p.z > 8 || any(abs(uv-.5) >= .499)) return 1;
                float z = SAMPLE_TEXTURE2D_LOD(_HauntShadowMap,sampler_HauntShadowMap,uv,0).r*8;
                return 1-.78*smoothstep(.025,.075,p.z-z);
            }

            // Dave Hoskins hash (no sin(): stable on mobile precision).
            float Hash13(float3 p3)
            {
                p3 = frac(p3 * 0.1031);
                p3 += dot(p3, p3.zyx + 31.32);
                return frac((p3.x + p3.y) * p3.z);
            }

            float Hash12(float2 p)
            {
                float3 p3 = frac(float3(p.xyx) * 0.1031);
                p3 += dot(p3, p3.yzx + 33.33);
                return frac((p3.x + p3.y) * p3.z);
            }

            // Narkowicz ACES fit. Leave URP Tonemapping = None in the Volume; this pass owns the curve.
            float3 AcesFilm(float3 x)
            {
                const float a = 2.51; const float b = 0.03; const float c = 2.43; const float d = 0.59; const float e = 0.14;
                return saturate((x * (a * x + b)) / (x * (c * x + d) + e));
            }

            float4 Frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);

                float2 uv = input.texcoord;
                float2 res = _ScreenParams.xy;
                float aspect = res.x / res.y;
                float t = _HP0.x;
                float fx = _HP4.z;

                // ---- subtle barrel lens distortion + fake compression + tracking band (UV warp only) ----
                float2 fromCenter = uv - 0.5;
                float2 sampleUV = uv;
                float bandMask = 0.0;
                if (fx > 0.5)
                {
                    // Subtle wide-angle bodycam barrel distortion (O(1), zero extra fetches, no black border creep).
                    float barrelK = _HP5.w;
                    float2 aspectCenter = fromCenter * float2(aspect, 1.0);
                    float r2 = dot(aspectCenter, aspectCenter);
                    float barrelScale = 1.0 + barrelK * (r2 - 0.35);
                    sampleUV = saturate(0.5 + fromCenter * barrelScale);

                    // macroblocks: a few 16px blocks re-sample from their centre ("stuck" block), 3 Hz re-roll.
                    float2 block = floor(res * sampleUV / 16.0);
                    float blockRoll = Hash13(float3(block, floor(t * 3.0)));
                    float blockHit = step(1.0 - _HP1.w * 0.02, blockRoll);
                    float2 blockCenter = (block + 0.5) * 16.0 / res;
                    sampleUV = lerp(sampleUV, blockCenter, blockHit);

                    // occasional tracking band: ~0.4 s every ~7 s, drifts down the frame.
                    float slot = floor(t / 7.0);
                    float inSlot = frac(t / 7.0) * 7.0;
                    float bandActive = step(0.45, Hash12(float2(slot, 3.7))) * step(inSlot, 0.4);
                    float bandY = frac(Hash12(float2(slot, 9.1)) + inSlot * 0.8);
                    bandMask = bandActive * (1.0 - smoothstep(0.0, 0.035, abs(uv.y - bandY))) * _HP3.y;
                    sampleUV.x = saturate(sampleUV.x + bandMask * (Hash12(float2(floor(uv.y * 90.0), floor(t * 3.0))) - 0.5) * 0.06);
                }

                // ---- while a new style spreads, every pixel keeps the grade of the style it still shows ----------------
                float4 look = float4(_HP0.y, _HP0.w, _HP1.x, _HP1.z);   // darkness, grain, vignette, scan lines
                float3 genreTint = _HTint.rgb;
                float3 grade = float3(_HP4.y, _HP5.z, max(0.20, _HauntDepthOn.y));   // saturation, strength of the tint, walking floor
                HauntRippleGrade(sampleUV, look, genreTint, grade);

                // ---- chromatic aberration + subtle horizontal chroma bleed (<= 3 fetches; 1 when fx off) -
                float bleed = _HP6.x;
                float3 col;
                if (fx > 0.5 && (_HP1.y > 0.001 || bleed > 0.001))
                {
                    float2 caOff = fromCenter * (_HP1.y * 0.012) * (0.35 + dot(fromCenter, fromCenter) * 4.0);
                    float2 bleedOff = float2(bleed * 0.0045, 0.0);
                    float3 tapL = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, saturate(sampleUV + caOff + bleedOff)).rgb;
                    float3 tapC = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, saturate(sampleUV)).rgb;
                    float3 tapR = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, saturate(sampleUV - caOff - bleedOff)).rgb;

                    col = float3(tapL.r, tapC.g, tapR.b);

                    // Preserve sharp luma while gently smearing chroma horizontally (composite/bodycam bleed).
                    float3 avgTap = (tapL + tapC + tapR) * 0.3333333;
                    float lumaC = dot(col, float3(0.299, 0.587, 0.114));
                    float lumaAvg = dot(avgTap, float3(0.299, 0.587, 0.114));
                    float3 sharpChroma = col - lumaC.xxx;
                    float3 smearedChroma = avgTap - lumaAvg.xxx;
                    col = lumaC.xxx + lerp(sharpChroma, smearedChroma, saturate(bleed));
                }
                else
                {
                    col = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, sampleUV).rgb;
                }

                // ---- synthetic darkness + depth-attenuated virtual flashlight ---------------------------
                float2 fl = float2((uv.x - _HP2.x) * aspect, uv.y - _HP2.y);
                float flDist = length(fl);
                float cone = 1.0 - smoothstep(_HP2.z, max(_HP2.w, _HP2.z + 0.01), flDist);
                cone *= cone; // soft shoulder
                // Safe <= 3 Hz flicker ceiling (photosensitive safety rule).
                float flicker = 1.0 - _HP3.x * (0.5 + 0.5 * Hash13(float3(floor(t * 3.0), 1.0, 2.0)));
                float depthReach = 1.0;
                float depthFog = 1.0;
                float receiver = 0;
                if (_HP7.x > 0.5)
                {
                    // Apply ARCore displayMatrix so portrait rotation/crop aligns depth pixels to the camera feed.
                    float2 depthUV = saturate(mul(_HauntDisplayMatrix, float4(sampleUV.x, 1.0 - sampleUV.y, 1.0, 0.0)).xy);
                    float rawDepth = SAMPLE_TEXTURE2D(_HauntEnvDepth, sampler_HauntEnvDepth, depthUV).r;
                    if (rawDepth > 0.15 && rawDepth < 20.0)
                    {
                        float d = clamp(rawDepth, 0.2, 12.0);
                        receiver = d;
                        depthReach = 1.0 / (1.0 + pow(d / max(_HP7.z, 1.2), 2.1));
                        depthFog = lerp(0.32, 1.0, exp(-_HP7.y * max(d - 1.35, 0.0)));
                    }
                }
                float stationary=0;
                float bulb=0;
                if (_HauntRelight.x > .5)
                {
                    float sceneZ=LinearEyeDepth(SampleSceneDepth(sampleUV),_ZBufferParams);
                    if (_HauntRelight.z>.5)
                        receiver=SAMPLE_TEXTURE2D(_HauntReceiverDepth,sampler_HauntReceiverDepth,sampleUV).r;
                    // A nearer opaque asset is lit by its own material. Do not project
                    // the monster's shadow back onto itself or the player's gear.
                    float valid=step(.18,receiver)*step(receiver,8)*step(receiver-.065,sceneZ);
                    float3 ray=ComputeWorldSpacePosition(sampleUV,.5,UNITY_MATRIX_I_VP)-_WorldSpaceCameraPos;
                    ray/=max(.0001,-mul((float3x3)UNITY_MATRIX_V,ray).z);
                    float3 world=_WorldSpaceCameraPos+ray*max(.18,receiver);
                    // Derivatives before branching. Reject discontinuities at silhouettes and
                    // keep some diffuse fill on noisy depth rather than introducing black edges.
                    float3 dx=ddx(world),dy=ddy(world);
                    float3 normal=SafeNormalize(cross(dx,dy));
                    float reliable=1-smoothstep(.02,.08,max(length(dx),length(dy)));
                    float3 facing=SafeNormalize(-ray);
                    normal*=dot(normal,facing)<0?-1:1;
                    float3 key=facing;
                    if (_HauntShadowOn>.5)
                    {
                        float3 lamp=mul(_HauntWorldToLamp,float4(world,1)).xyz;
                        key=SafeNormalize(mul(-lamp,(float3x3)_HauntWorldToLamp));
                    }
                    float cosine=saturate(dot(normal,key));
                    float matte=ShadowMatte(world);
                    float beam=smoothstep(.9063,.963,rsqrt(dot(ray,ray)));
                    float diffuse=lerp(.82,.27+.73*cosine,reliable);
                    cone=lerp(cone,beam*diffuse*matte,valid);
                    // A weak, fixed room light above the scan origin. No additional shadow map.
                    float3 toBulb=_HauntBulbPosition.xyz-world;
                    float glow=.84+.11*sin(7.2*t)+.05*sin(11.5*t);
                    bulb=valid*.16*glow*saturate(dot(normal,SafeNormalize(toBulb))) /
                         (1+dot(toBulb,toBulb)) * _HauntBulbPosition.w;
                    stationary=valid*_HauntRelight.y;
                }
                float lit = _HP5.x + bulb + _HP0.z * cone * flicker * depthReach * (1.0 - _HP5.x);
                float walkFloor = grade.z;
                float gain = lerp(1.0, lit * depthFog, look.x);
                gain=lerp(gain,lerp(1,lit*depthFog,saturate(look.x*1.135)),stationary);
                gain *= 1.0 + 0.35 * cone * cone * _HP0.z * look.x * depthReach; // slightly blown hot spot on nearby surfaces
                float totalGain = max(gain * max(0.20, 1.0 - _HP6.y), lerp(walkFloor,.115,stationary));
                col *= totalGain;

                // ---- bodycam grade: ACES-ish blown highlights, desaturate -------------------------------
                float3 graded = AcesFilm(col * _HP3.z);
                col = lerp(col, graded, _HP3.w);
                float luma = dot(col, float3(0.299, 0.587, 0.114));
                col = lerp(luma.xxx, col, grade.x*(1-.13*stationary*(1-cone)));

                // ---- genre tint hook ----------------------------------------------------------------------
                col *= lerp(float3(1.0, 1.0, 1.0), genreTint, grade.y);

                // ---- vignette -----------------------------------------------------------------------------
                float vig = smoothstep(0.95, 0.25, length(fromCenter * float2(aspect * 0.75, 1.0) * 1.15));
                col *= lerp(1.0, vig, look.z);

                if (fx > 0.5)
                {
                    // ---- animated, time-seeded grain: stronger in shadows (sensor noise), never a texture ----
                    float2 gp = floor(uv * res / max(_HP5.y, 1.0));
                    float frameId = floor(t * 24.0);
                    float n1 = Hash13(float3(gp, frameId));
                    float n2 = Hash13(float3(gp + 17.0, frameId + 5.0));
                    float luma2 = dot(col, float3(0.299, 0.587, 0.114));
                    float shadow = 1.0 - smoothstep(0.0, 0.55, luma2);
                    float gStrength = look.y * (0.30 + 0.70 * shadow);
                    float g = (n1 + n2 - 1.0);                     // triangular, gaussian-ish
                    col += g * gStrength * float3(1.0, 0.92, 0.96); // tiny chroma bias

                    // ---- scanlines ----------------------------------------------------------------------
                    float scan = 0.5 + 0.5 * cos(uv.y * 540.0 * 6.2831853);
                    col *= 1.0 - look.w * scan;

                    // band brightens + whitens slightly
                    col += bandMask * 0.08;

                    // ---- cold-spot frost / breath condensation creeping from screen edges ---------------
                    if (_HP7.w > 0.01)
                    {
                        float edge = smoothstep(0.32, 0.72, length(fromCenter * float2(aspect * 0.82, 1.0)));
                        float crystal = Hash12(floor(uv * res / 3.0) + floor(t * 2.0) * 0.01);
                        float frostMask = saturate(edge * (0.65 + 0.35 * crystal)) * _HP7.w * 0.72;
                        col = lerp(col, float3(0.76, 0.89, 0.98) * (0.35 + 0.65 * luma2), frostMask);
                    }

                    // ---- dropout (scare hook): crush to noisy black ----------------------------------------
                    col = lerp(col, float3(n1, n1, n1) * 0.15, _HP4.w);
                }

                // ---- black lift last so grain lives above true black -----------------------------------------
                col = col * (1.0 - _HP4.x) + _HP4.x;

                // ---- the chosen style. It ends by holding the walking floor (Scripts/Rendering/Core/HauntStyle.cs) -------
                col = HauntWorldRestyle(saturate(col), sampleUV, input.texcoord, 1.0 - _HP4.w);

                return float4(saturate(col), 1.0);
            }
            ENDHLSL
        }
    }
    Fallback Off
}
