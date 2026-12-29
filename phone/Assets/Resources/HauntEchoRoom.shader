Shader "Hidden/Haunt/EchoRoom"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent+80" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Tags { "LightMode"="SRPDefaultUnlit" }
            Cull Off ZWrite Off ZTest Always
            Blend SrcAlpha OneMinusSrcAlpha
            ColorMask RGB
            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct Varyings { float4 pos : SV_POSITION; half4 colour : COLOR; half2 disc : TEXCOORD0; };
            Varyings vert(float4 positionOS : POSITION, half4 colour : COLOR, half2 disc : TEXCOORD0)
            {
                Varyings v;
                v.pos = float4(positionOS.xy * float2(2,2 * _ProjectionParams.x), 0.5, 1);
                v.colour = colour;
                v.disc = disc;
                return v;
            }
            half4 frag(Varyings v) : SV_Target
            {
                // Solid ribbons use disc (0,0). Feathered quads approximate motes and smoke.
                half f = saturate(1.0h - dot(v.disc,v.disc));
                return half4(v.colour.rgb, v.colour.a * f * f);
            }
            ENDHLSL
        }
    }
}
