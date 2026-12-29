Shader "Hidden/Haunt/CaseMotes"
{
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Transparent" "RenderType"="Transparent" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off ZWrite Off ZTest LEqual
            Blend SrcAlpha OneMinusSrcAlpha
            ColorMask RGB
            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct Motes
            {
                float4 clipPos : SV_POSITION;
                half4 tint : COLOR;
                half3 grain : TEXCOORD0;
            };
            Motes vert(float4 positionOS : POSITION, half4 tint : COLOR, half2 uv : TEXCOORD0, half2 style : TEXCOORD1)
            {
                Motes o;
                o.clipPos = TransformObjectToHClip(positionOS.xyz);
                // Keep reticles and action prompts clear, even when looking down.
                float2 screen = o.clipPos.xy / max(.01, o.clipPos.w);
                half centre = smoothstep(.018, .12, dot(screen, screen));
                o.tint = half4(tint.rgb,tint.a * centre);
                o.grain = half3(uv,style.x);
                return o;
            }
            half4 frag(Motes i) : SV_Target
            {
                half radius2 = dot(i.grain.xy,i.grain.xy);
                half soft = saturate(1 - radius2);
                half band = saturate(1 - 3.5 * abs(radius2 - .46));
                half glint = saturate(.46 - i.grain.x + i.grain.y);
                half alpha = lerp(soft*soft, .16*soft + band * (.34+.5*glint), i.grain.z);
                return half4(i.tint.rgb, i.tint.a * alpha);
            }
            ENDHLSL
        }
    }
}
