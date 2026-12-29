Shader "Spellcraft/Hollow Surface"
{
    Properties
    {
        [HideInInspector] _Cull ("Cull", Float) = 2
        [HideInInspector] _BaseColor ("Tint", Color) = (1,1,1,1)
        [HideInInspector] _Cutoff ("Alpha cutoff", Float) = .5
    }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "RenderType" = "Opaque" "Queue" = "Geometry" }
        Pass
        {
            Name "Sunlit courtyard"
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE _MAIN_LIGHT_SHADOWS_SCREEN
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            struct Varyings
            {
                float4 pos : SV_POSITION;
                float3 worldPos : TEXCOORD0;
                half3 normal : TEXCOORD1;
                half4 paint : COLOR;
            };
            Varyings Vert(float3 p : POSITION, float3 n : NORMAL, half4 color : COLOR)
            {
                Varyings o;
                o.worldPos = TransformObjectToWorld(p);
                o.pos = TransformWorldToHClip(o.worldPos);
                o.normal = TransformObjectToWorldNormal(n);
                o.paint = color;
                return o;
            }
            half4 Frag(Varyings i) : SV_Target
            {
                half3 normal = normalize(i.normal);
                Light sun = GetMainLight(TransformWorldToShadowCoord(i.worldPos));
                half cosine = saturate(dot(normal, sun.direction));
                half3 sky = lerp(half3(.40,.23,.18), half3(.49,.59,.74), saturate(.5 + .5 * normal.y));
                half3 light = sky + sun.color * cosine * lerp(.13, 1., sun.shadowAttenuation);
                half3 surface = i.paint.rgb * light + i.paint.a * half3(.74, .33, .074);
                float distance = length(i.worldPos - GetCameraPositionWS());
                half fog = exp2(-distance * distance * .00061);
                return half4(lerp(half3(.39,.57,.72), surface, fog), 1);
            }
            ENDHLSL
        }
        UsePass "Universal Render Pipeline/Lit/ShadowCaster"
        UsePass "Universal Render Pipeline/Lit/DepthOnly"
        UsePass "Universal Render Pipeline/Lit/DepthNormals"
    }
}