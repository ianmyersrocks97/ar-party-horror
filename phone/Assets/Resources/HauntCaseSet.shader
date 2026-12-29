Shader "Hidden/Haunt/CaseSet"
{
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct Out { float4 pos : SV_POSITION; half3 rgb : COLOR; };
            Out vert(float4 p : POSITION, half4 paint : COLOR)
            {
                Out o;
                float3 vs = TransformWorldToView(TransformObjectToWorld(p.xyz));
                // A small uniform view-space displacement protects the base from
                // noisy floor depth. Project along each ray to retain screen size.
                float d = max(length(vs), .4);
                vs *= 1 - .075 / d;
                o.pos = mul(UNITY_MATRIX_P,float4(vs,1));
                o.rgb = paint.rgb;
                return o;
            }
            half4 frag(Out i) : SV_Target { return half4(i.rgb,1); }
            ENDHLSL
        }
    }
}
