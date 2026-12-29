Shader "Hidden/Haunt/TvSwarm"
{
    Properties
    {
        _StrideTex ("Walk cycle", 2D) = "gray" {}
        _Cycle ("Stride", Float) = 0
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Geometry" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile_instancing
            // One object-to-world per instance. Even the GLES 3 minimum UBO fits 200.
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap nolodfade forcemaxcount:200
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            TEXTURE2D(_StrideTex);
            SAMPLER(sampler_StrideTex);
            CBUFFER_START(UnityPerMaterial)
                float _Cycle;
            CBUFFER_END

            struct Attributes
            {
                float3 positionOS : POSITION;
                float2 uv : TEXCOORD0;
                half4 tint : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };
            struct Varyings { float4 pos : SV_POSITION; half3 tint : COLOR; };

            Varyings vert(Attributes input)
            {
                UNITY_SETUP_INSTANCE_ID(input);
                // Scale belongs to the creature even when packing removes a neighbour.
                // The length of the +Y column stays constant as the AR frame turns.
                float3 upWS = mul((float3x3)GetObjectToWorldMatrix(), float3(0, 1, 0));
                float3 heading = mul((float3x3)GetObjectToWorldMatrix(), float3(0, 0, 1));
                float phase = frac(_Cycle + 10.0 * length(upWS) +
                    dot(SafeNormalize(heading), float3(.23, .31, .17)));

                // Bilinear V blends adjacent frames, including the last-to-first seam.
                float2 uv = float2(input.uv.x, input.uv.y + phase);
                float3 offset = SAMPLE_TEXTURE2D_LOD(_StrideTex, sampler_StrideTex, uv, 0).xyz;
                float3 ws = TransformObjectToWorld(input.positionOS + (offset - 128.0/255.0));

                // Same 25 cm depth allowance as HauntWallCut. Moving along each eye ray
                // leaves the silhouette in place and keeps ordinary hardware depth tests.
                if (unity_OrthoParams.w == 0)
                {
                    float3 eye = GetCameraPositionWS();
                    float3 ray = ws - eye;
                    ws = eye + ray * max(0.5, 1.0 - 0.25 * rsqrt(max(dot(ray, ray), 0.0001)));
                }
                Varyings result;
                result.pos = TransformWorldToHClip(ws);
                result.tint = input.tint.rgb;
                return result;
            }

            half4 frag(Varyings input) : SV_Target { return half4(input.tint, 1); }
            ENDHLSL
        }
    }
}
