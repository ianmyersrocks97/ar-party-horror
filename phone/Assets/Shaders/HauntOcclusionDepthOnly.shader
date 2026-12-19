Shader "Hidden/Haunt/OcclusionDepthOnly"
{
    // Depth-only occlusion shader for reconstructed room geometry under URP 14.
    // Renders at Geometry-10 (queue 1990) with ColorMask 0 + ZWrite On so virtual props (2000+) depth-test
    // against physical room walls without overwriting the AR camera passthrough background.
    // Pass-order requirement (BeforeOpaques):
    //   - ARBackgroundRendererFeature MUST render at RenderPassEvent.BeforeRenderingOpaques (BeforeOpaques)
    //     so the camera passthrough color/depth clear happens before Geometry-10 occlusion geometry writes depth.
    //   - The DepthOnly pass participates in URP's _CameraDepthTexture depth prepass (BeforeOpaques) when
    //     camera depth texture is enabled.
    SubShader
    {
        Tags
        {
            "RenderType" = "Opaque"
            "Queue" = "Geometry-10"
            "RenderPipeline" = "UniversalPipeline"
        }

        Pass
        {
            Name "HauntOcclusionDepthOnly"
            Tags { "LightMode" = "UniversalForward" }

            ZWrite On
            ZTest LEqual
            ColorMask 0
            Cull Back

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
            };

            struct Varyings
            {
                float4 positionHCS : SV_POSITION;
            };

            Varyings vert(Attributes input)
            {
                Varyings output;
                output.positionHCS = TransformObjectToHClip(input.positionOS.xyz);
                return output;
            }

            half4 frag(Varyings input) : SV_Target
            {
                return 0;
            }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode" = "DepthOnly" }

            ZWrite On
            ZTest LEqual
            ColorMask 0
            Cull Back

            HLSLPROGRAM
            #pragma vertex DepthOnlyVert
            #pragma fragment DepthOnlyFrag

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct DepthAttributes
            {
                float4 positionOS : POSITION;
            };

            struct DepthVaryings
            {
                float4 positionHCS : SV_POSITION;
            };

            DepthVaryings DepthOnlyVert(DepthAttributes input)
            {
                DepthVaryings output;
                output.positionHCS = TransformObjectToHClip(input.positionOS.xyz);
                return output;
            }

            half4 DepthOnlyFrag(DepthVaryings input) : SV_Target
            {
                return 0;
            }
            ENDHLSL
        }
    }
}
