Shader "Spellcraft/Hollow Sky"
{
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" "RenderPipeline"="UniversalPipeline" }
        Cull Off
        ZWrite Off
        Pass
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct Varyings { float4 position : SV_POSITION; float3 dir : TEXCOORD0; };
            Varyings Vert(float3 p : POSITION)
            {
                Varyings o;
                o.position = TransformObjectToHClip(p);
                o.dir = p;
                return o;
            }
            half4 Frag(Varyings i) : SV_Target
            {
                float3 d = normalize(i.dir);
                float sun = saturate(dot(d, normalize(float3(-.28, .40, .93))));
                float3 color = lerp(float3(.61,.79,.91),float3(.02,.20,.52),smoothstep(.004,.78,d.y));
                color += float3(1,.84,.55) * (.15 * pow(sun,24) + .6 * pow(sun,230) + smoothstep(.9979,.9983,sun));
                return half4(color, 1);
            }
            ENDHLSL
        }
    }
}