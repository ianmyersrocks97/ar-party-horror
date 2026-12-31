// HIVE v4 Master Triplanar Wall Shader (URP 14.0.12 Forward).
// Supports 4-stage _HauntIntensity takeover, Stage 2-3 vertex breathing + upper corner sagging,
// triplanar PBR sampling (_AlbedoMap/_NormalMap/_RmaMap/_DecayMask/_TrimMap), and flashlight shadow map integration.
Shader "Hidden/Haunt/MasterTriplanarWall"
{
    Properties
    {
        _AlbedoMap ("Albedo", 2D) = "white" {}
        _NormalMap ("Normal", 2D) = "bump" {}
        _RmaMap ("RMA (Rough/Metal/AO)", 2D) = "white" {}
        _DecayMask ("Decay Mask", 2D) = "gray" {}
        _TrimMap ("Trim (Baseboard/Crown)", 2D) = "white" {}
        _TilingMeters ("Tiling Meters", Float) = 2.0
        _HauntIntensity ("Haunt Intensity", Range(0, 1)) = 0.15
        _Wetness ("Wetness Smoothness", Range(0, 1)) = 0.1
        _VertexBreatheAmp ("Vertex Breathe Amp", Range(0, 0.1)) = 0.008
        _BreatheMultiplier ("Breathe Multiplier", Range(0.5, 3.0)) = 1.0
        _AmbientTint ("Ambient Tint", Color) = (0.85, 0.85, 0.85, 1.0)
        _CeilingHeight ("Ceiling Height", Float) = 2.6
    }

    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent-30" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "HauntMasterTriplanarWall"
            Tags { "LightMode" = "UniversalForward" }
            Blend SrcAlpha OneMinusSrcAlpha
            ZWrite Off
            ZTest LEqual
            Cull Back

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            TEXTURE2D(_AlbedoMap); SAMPLER(sampler_AlbedoMap);
            TEXTURE2D(_NormalMap); SAMPLER(sampler_NormalMap);
            TEXTURE2D(_RmaMap); SAMPLER(sampler_RmaMap);
            TEXTURE2D(_DecayMask); SAMPLER(sampler_DecayMask);
            TEXTURE2D(_TrimMap); SAMPLER(sampler_TrimMap);

            // Global flashlight shadow & room light parameters (intentionally outside UnityPerMaterial CBUFFER).
            TEXTURE2D_FLOAT(_HauntShadowMap); SAMPLER(sampler_HauntShadowMap);
            float4x4 _HauntWorldToLamp;
            float _HauntShadowOn;
            float4 _HauntRoom;
            float4 _HauntLamp;

            CBUFFER_START(UnityPerMaterial)
            float _TilingMeters;
            float _HauntIntensity;
            float _Wetness;
            float _VertexBreatheAmp;
            float _BreatheMultiplier;
            float4 _AmbientTint;
            float _CeilingHeight;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
                float2 uv : TEXCOORD0;
                float2 uv2 : TEXCOORD1;
            };

            struct Varyings
            {
                float4 positionHCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS : TEXCOORD1;
                float2 uv : TEXCOORD2;
                float heightRatio : TEXCOORD3;
            };

            float Hash21(float2 p)
            {
                float3 p3 = frac(float3(p.xyx) * 0.1031);
                p3 += dot(p3, p3.yzx + 33.33);
                return frac((p3.x + p3.y) * p3.z);
            }

            float ShadowMatte(float3 world)
            {
                if (_HauntShadowOn < 0.5) return 1.0;
                float3 p = mul(_HauntWorldToLamp, float4(world, 1.0)).xyz;
                float2 uv = 0.5 + p.xy / (max(p.z, 0.17) * 0.9326153);
                if (p.z < 0.17 || p.z > 8.0 || any(abs(uv - 0.5) >= 0.499)) return 1.0;
                float z = SAMPLE_TEXTURE2D_LOD(_HauntShadowMap, sampler_HauntShadowMap, uv, 0).r * 8.0;
                return 1.0 - 0.78 * smoothstep(0.025, 0.075, p.z - z);
            }

            float3 SampleTriplanarAlbedo(float3 posWS, float3 blend, float invTile)
            {
                float3 cx = SAMPLE_TEXTURE2D(_AlbedoMap, sampler_AlbedoMap, posWS.zy * invTile).rgb;
                float3 cy = SAMPLE_TEXTURE2D(_AlbedoMap, sampler_AlbedoMap, posWS.xz * invTile).rgb;
                float3 cz = SAMPLE_TEXTURE2D(_AlbedoMap, sampler_AlbedoMap, posWS.xy * invTile).rgb;
                return cx * blend.x + cy * blend.y + cz * blend.z;
            }

            float3 SampleTriplanarNormal(float3 posWS, float3 blend, float invTile)
            {
                float3 nx = SAMPLE_TEXTURE2D(_NormalMap, sampler_NormalMap, posWS.zy * invTile).xyz * 2.0 - 1.0;
                float3 ny = SAMPLE_TEXTURE2D(_NormalMap, sampler_NormalMap, posWS.xz * invTile).xyz * 2.0 - 1.0;
                float3 nz = SAMPLE_TEXTURE2D(_NormalMap, sampler_NormalMap, posWS.xy * invTile).xyz * 2.0 - 1.0;
                return normalize(nx * blend.x + ny * blend.y + nz * blend.z + float3(0.0, 0.0, 1e-4));
            }

            float3 SampleTriplanarRma(float3 posWS, float3 blend, float invTile)
            {
                float3 rx = SAMPLE_TEXTURE2D(_RmaMap, sampler_RmaMap, posWS.zy * invTile).rgb;
                float3 ry = SAMPLE_TEXTURE2D(_RmaMap, sampler_RmaMap, posWS.xz * invTile).rgb;
                float3 rz = SAMPLE_TEXTURE2D(_RmaMap, sampler_RmaMap, posWS.xy * invTile).rgb;
                return rx * blend.x + ry * blend.y + rz * blend.z;
            }

            float SampleTriplanarDecay(float3 posWS, float3 blend, float invTile)
            {
                float dx = SAMPLE_TEXTURE2D(_DecayMask, sampler_DecayMask, posWS.zy * invTile).r;
                float dy = SAMPLE_TEXTURE2D(_DecayMask, sampler_DecayMask, posWS.xz * invTile).r;
                float dz = SAMPLE_TEXTURE2D(_DecayMask, sampler_DecayMask, posWS.xy * invTile).r;
                return dx * blend.x + dy * blend.y + dz * blend.z;
            }

            Varyings vert(Attributes i)
            {
                Varyings o;
                float3 posWS = TransformObjectToWorld(i.positionOS.xyz);
                float3 normalWS = normalize(TransformObjectToWorldNormal(i.normalOS));
                float heightRatio = saturate(i.uv2.y);

                // Stage 2-3 organic breathing + upper-corner sagging when _HauntIntensity rises above 0.30.
                float breatheMask = smoothstep(0.30, 0.85, _HauntIntensity);
                float amp = _VertexBreatheAmp * _BreatheMultiplier * breatheMask;
                float wave = sin(_Time.y * 1.35 + posWS.x * 1.7 + posWS.z * 1.7);
                posWS += normalWS * (wave * amp);

                float sag = smoothstep(0.65, 1.0, heightRatio) * smoothstep(0.65, 1.0, _HauntIntensity) * 0.06;
                float lateralWave = cos(_Time.y * 0.9 + posWS.x * 2.1 - posWS.z * 1.9);
                posWS.y -= sag * (0.65 + 0.35 * lateralWave);

                o.positionWS = posWS;
                o.normalWS = normalWS;
                o.uv = i.uv;
                o.heightRatio = heightRatio;
                o.positionHCS = TransformWorldToHClip(posWS);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 nWS = normalize(i.normalWS);
                float3 blend = pow(abs(nWS), 4.0);
                blend /= max(blend.x + blend.y + blend.z, 1e-4);

                float invTile = 1.0 / max(_TilingMeters, 0.25);
                float3 albedo = SampleTriplanarAlbedo(i.positionWS, blend, invTile);
                float3 bump = SampleTriplanarNormal(i.positionWS, blend, invTile);
                float3 rma = SampleTriplanarRma(i.positionWS, blend, invTile);
                float decay = SampleTriplanarDecay(i.positionWS, blend, invTile);
                float4 trim = SAMPLE_TEXTURE2D(_TrimMap, sampler_TrimMap, float2(i.uv.x * invTile, i.heightRatio));

                float h = saturate(_HauntIntensity);
                float isBaseboard = 1.0 - smoothstep(0.08, 0.14, i.heightRatio);
                float isCrown = smoothstep(0.86, 0.93, i.heightRatio);
                float trimMask = saturate(isBaseboard + isCrown);

                // Stage masks:
                // Stage 0 (0.00-0.15): subtle ambient tint + faint micro-grain, mostly transparent AR pass-through.
                // Stage 1 (0.16-0.45): decay-mask rot spreading from baseboards & crown molding.
                // Stage 2 (0.46-0.75): full triplanar PBR takeover with normal/RMA specular & wetness.
                // Stage 3 (0.76-1.00): opaque surreal architectural takeover.
                float s1 = smoothstep(0.15, 0.45, h);
                float s2 = smoothstep(0.45, 0.75, h);
                float s3 = smoothstep(0.75, 1.00, h);

                float rotReach = saturate(trimMask * 1.15 + smoothstep(1.0 - s1 * 1.15, 1.0 - s1 * 0.45, decay));
                float grain = (Hash21(i.positionWS.xy * 42.0 + _Time.y * 0.5) - 0.5) * 0.04;

                float3 baseColor = lerp(_AmbientTint.rgb + grain, albedo * _AmbientTint.rgb, saturate(s1 * 0.55 + s2 * 0.45));
                baseColor = lerp(baseColor, baseColor * trim.rgb, trimMask * (0.25 + 0.65 * s1));

                // Live lighting + normal perturbation + wetness sheen.
                float3 lightDir = _HauntLamp.w > 0.01 ? normalize(_HauntLamp.xyz) : normalize(float3(0.3, 0.8, 0.4));
                float3 pertN = normalize(nWS + bump * (0.25 + 0.55 * s2));
                float ndl = saturate(dot(pertN, lightDir) * 0.5 + 0.5);
                float ao = lerp(1.0, rma.b, 0.65);
                float rough = saturate(rma.g - _Wetness * 0.55);
                float3 viewDir = normalize(_WorldSpaceCameraPos - i.positionWS);
                float3 halfVec = normalize(lightDir + viewDir);
                float spec = pow(saturate(dot(pertN, halfVec)), lerp(6.0, 48.0, 1.0 - rough)) * _Wetness * 0.45;

                float shadow = ShadowMatte(i.positionWS);
                float3 roomTint = max(float3(0.25, 0.25, 0.25), 1.0 + _HauntRoom.rgb);
                float3 lit = baseColor * roomTint * lerp(0.55, 1.25, ndl) * ao * shadow + spec * roomTint;

                // Subtle deep-stage vignette/pulse in Stage 3.
                float pulse = 0.92 + 0.08 * sin(_Time.y * 2.0 + decay * 6.2831);
                lit *= lerp(1.0, pulse, s3);

                // Alpha progression across the 4 stages.
                float alpha0 = 0.14 + 0.08 * (h / 0.15);
                float alpha1 = lerp(0.18, 0.58, saturate(rotReach * 0.75 + s1 * 0.25));
                float alpha2 = lerp(0.55, 0.84, s2);
                float alpha3 = lerp(0.84, 0.96, s3);

                float alpha = h <= 0.15 ? alpha0 : (h <= 0.45 ? lerp(alpha0, alpha1, s1) : (h <= 0.75 ? lerp(alpha1, alpha2, s2) : lerp(alpha2, alpha3, s3)));
                alpha = saturate(alpha);
                return half4(saturate(lit), alpha);
            }
            ENDHLSL
        }
    }
    Fallback Off
}
