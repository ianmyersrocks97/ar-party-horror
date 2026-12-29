Shader "Hidden/Haunt/Visual Geometry"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" }

        HLSLINCLUDE
        #include "HauntVisualCommon.hlsl"

        float4 _HauntDrawId;
        float4 _HauntVisualScreen;
        float4 _HauntCloudScreen;
        float4 _HauntCloudTint;
        float4 _HauntCloudParams;
        float4 _HauntVisualSun;
        float4 _HauntVisualSunColor;

        struct MeshAttributes
        {
            float4 positionOS : POSITION;
            float3 normalOS : NORMAL;
            float4 color : COLOR;
            UNITY_VERTEX_INPUT_INSTANCE_ID
        };

        struct MeshVaryings
        {
            float4 positionCS : SV_POSITION;
            float3 positionWS : TEXCOORD0;
            half3 normalWS : TEXCOORD1;
            half3 density : TEXCOORD2;
            UNITY_VERTEX_OUTPUT_STEREO
        };

        MeshVaryings MeshVertex(MeshAttributes input)
        {
            MeshVaryings output;
            UNITY_SETUP_INSTANCE_ID(input);
            UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
            output.positionWS = TransformObjectToWorld(input.positionOS.xyz);
            output.positionCS = TransformWorldToHClip(output.positionWS);
            output.normalWS = TransformObjectToWorldNormal(input.normalOS);
            output.density = input.color.rgb;
            return output;
        }

        half4 SemanticFragment(MeshVaryings input) : SV_Target
        {
            UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
            float2 uv = input.positionCS.xy * _HauntVisualScreen.zw;
            float deviceDepth = SampleSceneDepth(uv);
            clip(HauntHasSceneDepth(deviceDepth) ? 1.0 : -1.0);
            float opaqueEye = HauntEyeDepth(deviceDepth);
            float fragmentEye = -TransformWorldToView(input.positionWS).z;
            float tolerance = clamp(opaqueEye * 0.0025, 0.006, 0.065);
            // A previously drawn opaque surface, including an AR occluder, can hide this tag.
            clip(tolerance - abs(fragmentEye - opaqueEye));
            return half4(_HauntDrawId.xy, HauntPackNormal(normalize(input.normalWS)));
        }

        float HGPhase(float cosine, float g)
        {
            float denominator = max(0.025, 1.0 + g * g - 2.0 * g * cosine);
            return (1.0 - g * g) / (12.56637 * denominator * sqrt(denominator));
        }

        half4 CloudFragment(MeshVaryings input) : SV_Target
        {
            UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
            float2 uv = input.positionCS.xy * _HauntCloudScreen.zw;
            float opaqueEye = HauntEyeDepth(SampleSceneDepth(uv));
            float fragmentEye = -TransformWorldToView(input.positionWS).z;
            float fade = saturate((opaqueEye - fragmentEye) / _HauntCloudParams.x);
            if (fade < 0.001)
                discard;

            half3 normal = normalize(input.normalWS);
            float3 toEye = SafeNormalize(_WorldSpaceCameraPos - input.positionWS);
            float3 toSun = normalize(_HauntVisualSun.xyz);
            float front = saturate(dot(normal, toEye));
            float thickness = input.density.r;
            float occlusion = input.density.g;
            float altitude = input.density.b;
            float sunFacing = saturate(dot(normal, toSun) * 0.56 + 0.44);
            float alignment = dot(-toEye, toSun);
            float forwardScatter = saturate(HGPhase(alignment, 0.68) * 0.96);
            float overhead = saturate(normal.y * 0.59 + altitude * 0.72 + 0.06);
            float bodyLight = saturate(sunFacing * (0.48 + 0.19 * (1.0 - forwardScatter)) +
                overhead * 0.60 - occlusion * 0.33 - thickness * 0.13);

            half3 cool = _HauntCloudTint.rgb * half3(0.39, 0.48, 0.62) + half3(0.045, 0.062, 0.082);
            half3 cream = lerp(_HauntCloudTint.rgb, half3(1.0, 0.96, 0.87), 0.68);
            half3 color = lerp(cool, cream, 0.14 + bodyLight * 0.72);

            // Scattered sunlight peaks near grazing angles and escapes through the thinner lobes.
            float feather = smoothstep(0.008, 0.24, front);
            float grazing = (1.0 - smoothstep(0.25, 0.77, front)) * feather;
            float silver = grazing * (0.28 + sunFacing * 0.31 + forwardScatter * 0.64) *
                (1.0 - thickness * 0.30) * (1.0 - occlusion * 0.19);
            color = lerp(color, cream, saturate(silver));
            color += min(_HauntVisualSunColor.rgb, 1.45) * half3(1.0, 0.88, 0.69) * silver * 0.27;

            float alpha = smoothstep(-0.014, 0.42, front) * lerp(0.72, 0.995, thickness);
            alpha *= fade * _HauntCloudParams.y;
            return half4(color * alpha, alpha);
        }
        ENDHLSL

        Pass
        {
            Name "Haunt Semantic IDs"
            Cull Back
            ZWrite On
            ZTest LEqual

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex MeshVertex
            #pragma fragment SemanticFragment
            #pragma multi_compile_instancing
            ENDHLSL
        }

        Pass
        {
            Name "Haunt Cloud Layers"
            Cull Back
            ZWrite Off
            ZTest Always
            Blend One OneMinusSrcAlpha

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex MeshVertex
            #pragma fragment CloudFragment
            #pragma multi_compile_instancing
            ENDHLSL
        }
    }
}
