// A figure made of drifting glyphs. One mesh, one draw: every glyph flies between "scattered" and its place in the body.
// UV0 = glyph corner (-1..1). UV1 = xyz scatter direction, w seed (>= 1 marks an eye).
Shader "Hidden/Haunt/Spirit"
{
    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "HauntSpirit"
            Tags { "LightMode" = "UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite Off
            ZTest LEqual
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
            float _Age;
            float _Form;
            float _Scatter;
            CBUFFER_END

            struct Attributes { float4 positionOS : POSITION; float2 corner : TEXCOORD0; float4 drift : TEXCOORD1; };
            struct Varyings { float4 positionHCS : SV_POSITION; float2 corner : TEXCOORD0; float2 info : TEXCOORD1; };

            Varyings vert(Attributes i)
            {
                Varyings o;
                float seed = frac(i.drift.w);
                float eye = step(1.0, i.drift.w);
                float late = saturate(_Form * 1.6 - seed * 0.6);
                float away = (1.0 - late) * (1.0 - late) * 0.9 + _Scatter * (1.2 + seed);
                float3 p = i.positionOS.xyz + i.drift.xyz * away;
                p.y += _Scatter * 0.35;
                p.x += sin(_Age * 1.1 + p.y * 3.0 + seed * 6.28) * 0.018 * (1.0 - eye);
                p.xy += i.corner * lerp((0.085 + seed * 0.055) * (1.0 - 0.45 * _Scatter), 0.045, eye);
                o.positionHCS = TransformObjectToHClip(p);
                o.corner = i.corner;
                o.info = float2(i.drift.w, late * (1.0 - _Scatter));
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float alpha = i.info.y;
                float d = length(i.corner);
                if (i.info.x >= 1.0)
                {
                    float glow = saturate(1.0 - d);
                    glow *= glow;
                    return half4(float3(1.0, 0.16, 0.06) * glow * 2.2 * alpha, glow * alpha);
                }
                // Smoke; about one puff in three carries a small faint rune (4x5 random cells, re-rolled every few seconds).
                float roll = i.info.x * 91.7 + floor(_Age * 0.4 + i.info.x * 7.0);
                float2 cell = floor((i.corner * 2.6 + 0.5) * float2(4, 5));
                float inside = step(0.0, cell.x) * step(cell.x, 3.0) * step(0.0, cell.y) * step(cell.y, 4.0);
                float ink = inside * step(0.5, frac(sin(dot(cell, float2(12.99, 78.23)) + roll) * 437.585));
                ink *= step(0.66, i.info.x);
                float smoke = saturate(1.0 - d);
                smoke = smoke * smoke * (3.0 - 2.0 * smoke) * 0.6;
                float3 rune = float3(0.50, 0.85, 0.68) * ink * (0.35 + 0.35 * sin(_Age * 1.7 + i.info.x * 40.0));
                return half4(rune * alpha, max(smoke, ink * 0.5) * alpha);
            }
            ENDHLSL
        }
    }
    Fallback Off
}
