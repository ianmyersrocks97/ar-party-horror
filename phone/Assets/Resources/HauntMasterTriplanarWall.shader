// HIVE v4 Master Triplanar Wall Shader (URP 14.0.12 Forward).
// Pass 1: Depth-writing occlusion matte (ColorMask 0, ZWrite On) so walls occlude virtual objects behind them
//         while leaving punched doorways/windows transparent to the AR camera feed.
// Pass 2: 4-stage _HauntIntensity takeover (0-0.25 subtle ambient/shadow, 0.25-0.50 baseboard/crown decay,
//         0.50-0.75 triplanar PBR + vertex breathing, 0.75-1.00 fully opaque surreal takeover + upper sagging),
//         Whiteout axis-reoriented triplanar normals, R=roughness/G=metallic/B=AO RMA channels, and flashlight shadows.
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
        _BreatheMultiplier ("Breathe Multiplier", Range(0.0, 3.0)) = 1.0
        _AmbientTint ("Ambient Tint", Color) = (0.85, 0.85, 0.85, 1.0)
        _CeilingHeight ("Ceiling Height", Float) = 2.6
    }

    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent-30" "RenderPipeline" = "UniversalPipeline" }

        Pass
        {
            Name "HauntWallDepthOcclusion"
            Tags { "LightMode" = "SRPDefaultUnlit" }
            ColorMask 0
            ZWrite On
            ZTest LEqual
            Cull Back

            HLSLPROGRAM
            #pragma vertex vertDepth
            #pragma fragment fragDepth
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
            float _TilingMeters;
            float _HauntIntensity;
            float _Wetness;
            float _VertexBreatheAmp;
            float _BreatheMultiplier;
            float4 _AmbientTint;
            float _CeilingHeight;
            CBUFFER_END

            struct AttrDepth { float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv2 : TEXCOORD1; };
            struct VaryDepth { float4 positionHCS : SV_POSITION; };

            VaryDepth vertDepth(AttrDepth i)
            {
                VaryDepth o;
                float3 posWS = TransformObjectToWorld(i.positionOS.xyz);
                float3 normalWS = normalize(TransformObjectToWorldNormal(i.normalOS));
                float heightRatio = saturate(i.uv2.y);
                float motionGate = step(0.01, _BreatheMultiplier);
                float breatheMask = smoothstep(0.50, 0.90, _HauntIntensity) * motionGate;
                float wave = sin(_Time.y * 1.35 + posWS.x * 1.7 + posWS.z * 1.7);
                posWS += normalWS * (wave * _VertexBreatheAmp * _BreatheMultiplier * breatheMask);
                float sag = smoothstep(0.75, 1.0, heightRatio) * smoothstep(0.75, 1.0, _HauntIntensity) * 0.06 * motionGate;
                posWS.y -= sag * (0.65 + 0.35 * cos(_Time.y * 0.9 + posWS.x * 2.1 - posWS.z * 1.9));
                o.positionHCS = TransformWorldToHClip(posWS);
                return o;
            }

            half4 fragDepth(VaryDepth i) : SV_Target { return 0; }
            ENDHLSL
        }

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
            float4 _HauntLamp; // xyz: direction light travels, w: strength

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

            // Whiteout triplanar normal reorientation matching world axes.
            float3 SampleTriplanarNormalWS(float3 posWS, float3 nWS, float3 blend, float invTile)
            {
                float3 tX = SAMPLE_TEXTURE2D(_NormalMap, sampler_NormalMap, posWS.zy * invTile).xyz * 2.0 - 1.0;
                float3 tY = SAMPLE_TEXTURE2D(_NormalMap, sampler_NormalMap, posWS.xz * invTile).xyz * 2.0 - 1.0;
                float3 tZ = SAMPLE_TEXTURE2D(_NormalMap, sampler_NormalMap, posWS.xy * invTile).xyz * 2.0 - 1.0;

                float3 nX = float3(nWS.x + tX.z * sign(nWS.x), nWS.y + tX.y, nWS.z + tX.x);
                float3 nY = float3(nWS.x + tY.x, nWS.y + tY.z * sign(nWS.y), nWS.z + tY.y);
                float3 nZ = float3(nWS.x + tZ.x, nWS.y + tZ.y, nWS.z + tZ.z * sign(nWS.z));
                return normalize(nX * blend.x + nY * blend.y + nZ * blend.z + float3(0.0, 0.0, 1e-4));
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

                float motionGate = step(0.01, _BreatheMultiplier);
                float breatheMask = smoothstep(0.50, 0.90, _HauntIntensity) * motionGate;
                float wave = sin(_Time.y * 1.35 + posWS.x * 1.7 + posWS.z * 1.7);
                posWS += normalWS * (wave * _VertexBreatheAmp * _BreatheMultiplier * breatheMask);

                float sag = smoothstep(0.75, 1.0, heightRatio) * smoothstep(0.75, 1.0, _HauntIntensity) * 0.06 * motionGate;
                posWS.y -= sag * (0.65 + 0.35 * cos(_Time.y * 0.9 + posWS.x * 2.1 - posWS.z * 1.9));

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
                float3 bumpWS = SampleTriplanarNormalWS(i.positionWS, nWS, blend, invTile);
                // RMA packing matches host/src/style-textures.ts: R = roughness, G = metallic, B = ambient occlusion.
                float3 rma = SampleTriplanarRma(i.positionWS, blend, invTile);
                float decay = SampleTriplanarDecay(i.positionWS, blend, invTile);
                float4 trim = SAMPLE_TEXTURE2D(_TrimMap, sampler_TrimMap, float2(i.uv.x * invTile, i.heightRatio));

                float h = saturate(_HauntIntensity);
                float isBaseboard = 1.0 - smoothstep(0.08, 0.14, i.heightRatio);
                float isCrown = smoothstep(0.86, 0.93, i.heightRatio);
                float trimMask = saturate(isBaseboard + isCrown);

                // Exact quarter-stage boundaries:
                // Stage 0 (0.00-0.25): clean AR passthrough with subtle shadow/grain near corners only.
                // Stage 1 (0.25-0.50): decay-mask rot spreading from baseboards & crown molding.
                // Stage 2 (0.50-0.75): full triplanar PBR + vertex breathing.
                // Stage 3 (0.75-1.00): fully opaque surreal takeover (alpha -> 1.0) + upper sagging.
                float s1 = smoothstep(0.25, 0.50, h);
                float s2 = smoothstep(0.50, 0.75, h);
                float s3 = smoothstep(0.75, 1.00, h);

                float rotReach = saturate(trimMask * 1.15 + smoothstep(1.0 - s1 * 1.15, 1.0 - s1 * 0.45, decay));
                float grain = (Hash21(i.positionWS.xy * 42.0 + _Time.y * 0.5) - 0.5) * 0.03;

                float3 baseColor = lerp(_AmbientTint.rgb + grain, albedo * _AmbientTint.rgb, saturate(s1 * 0.5 + s2 * 0.5));
                baseColor = lerp(baseColor, baseColor * trim.rgb, trimMask * (0.25 + 0.65 * s1));

                // _HauntLamp.xyz points along light travel direction, matching HauntMonster/HauntThing shaders.
                float3 lightDir = _HauntLamp.w > 0.01 ? normalize(-_HauntLamp.xyz) : normalize(float3(0.3, 0.8, 0.4));
                float3 pertN = normalize(lerp(nWS, bumpWS, 0.35 + 0.65 * s2));
                float ndl = saturate(dot(pertN, lightDir) * 0.5 + 0.5);
                float rough = saturate(rma.r - _Wetness * 0.55);
                float metal = saturate(rma.g);
                float ao = lerp(1.0, rma.b, 0.65);

                float3 viewDir = normalize(_WorldSpaceCameraPos - i.positionWS);
                float3 halfVec = normalize(lightDir + viewDir);
                float specPower = lerp(8.0, 56.0, 1.0 - rough);
                float spec = pow(saturate(dot(pertN, halfVec)), specPower) * lerp(_Wetness * 0.35, 0.75, metal);

                float shadow = ShadowMatte(i.positionWS);
                float3 roomTint = max(float3(0.25, 0.25, 0.25), 1.0 + _HauntRoom.rgb);
                float3 lit = baseColor * roomTint * lerp(0.55, 1.25, ndl) * ao * shadow + spec * roomTint;

                float pulse = 0.92 + 0.08 * sin(_Time.y * 2.0 + decay * 6.2831);
                lit *= lerp(1.0, pulse, s3);

                float alpha0 = (1.0 - shadow) * 0.25 + trimMask * (h / 0.25) * 0.08;
                float alpha1 = lerp(0.10, 0.55, saturate(rotReach * 0.78 + s1 * 0.22));
                float alpha2 = lerp(0.55, 0.90, s2);
                float alpha3 = lerp(0.90, 1.00, s3);

                float alpha = h < 0.25 ? alpha0 : (h < 0.50 ? alpha1 : (h < 0.75 ? alpha2 : alpha3));
                return half4(saturate(lit), saturate(alpha));
            }
            ENDHLSL
        }
    }
    Fallback Off
}
