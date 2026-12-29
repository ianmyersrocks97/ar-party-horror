Shader "Hidden/Haunt/ScanDepth"
{
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Geometry+480" "RenderType"="Opaque" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            ColorMask 0 Cull Off ZTest LEqual ZWrite On
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            float4 vert(float3 p : POSITION) : SV_POSITION
            {
                // Keep the virtual receiver just behind the last measured surface.
                return TransformWorldToHClip(p + SafeNormalize(p - _WorldSpaceCameraPos) * .035);
            }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
        // Independently retain the measured distance. Comparing against the
        // game depth buffer keeps nearer models out of the receiver matte.
        Pass
        {
            Name "ReceiverMask"
            Tags { "LightMode"="HauntReceiver" }
            Cull Off ZTest LEqual ZWrite On
            HLSLPROGRAM
            #pragma vertex vertMask
            #pragma fragment mask
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            float4x4 _ReceiverVP;
            float4 vertMask(float3 p:POSITION) : SV_POSITION { return mul(_ReceiverVP,float4(p,1)); }
            float mask(float4 p:SV_POSITION) : SV_Target { return rcp(max(p.w,.0001)); }
            ENDHLSL
        }
    }
}
