Shader "Hidden/Haunt/TvKiosk"
{
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile_local _ HAUNT_WALL
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "../Shaders/HauntWall.hlsl"
            CBUFFER_START(UnityPerMaterial)
            HAUNT_WALL_VARS
            CBUFFER_END
            struct Varyings { float4 pos : SV_POSITION; half4 tint : COLOR; float3 ws : TEXCOORD0; };
            Varyings vert(float4 positionOS : POSITION, half4 tint : COLOR)
            {
                Varyings result;
                result.ws = TransformObjectToWorld(positionOS.xyz);
                result.pos = TransformWorldToHClip(result.ws);
                result.tint = tint;
                return result;
            }
            half4 frag(Varyings input
            #ifdef HAUNT_WALL
                , out float wallDepth : SV_Depth
            #endif
            ) : SV_Target
            {
            #ifdef HAUNT_WALL
                wallDepth = HauntWallCut(input.ws, _WallAt, _WallN.xyz, _WallX, _WallY);
            #endif
                return input.tint;
            }
            ENDHLSL
        }
    }
}
