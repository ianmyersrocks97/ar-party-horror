// A warding lens held in front of the camera: old glass, a worn brass rim, and a pale arc that fills while the hand is steady.
// The hidden figure is cut to the same circle in HauntMonster.shader (_Veiled + _HauntLens).
Shader "Hidden/Haunt/Lens"
{
    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent+60" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "HauntLens"
            Tags { "LightMode" = "UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite Off
            ZTest Always
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
            float _Open;
            float _Charge;
            float _Age;
            CBUFFER_END

            struct Attributes { float4 p : POSITION; float2 uv : TEXCOORD0; };
            struct Varyings { float4 hcs : SV_POSITION; float2 at : TEXCOORD0; };

            Varyings vert(Attributes i)
            {
                Varyings o;
                o.hcs = TransformObjectToHClip(i.p.xyz);
                o.at = (i.uv - 0.5) * 2.5;   // 1 = the lens edge when fully open (see RoomScares.Show)
                return o;
            }

            float hash(float2 p) { return frac(sin(dot(p, float2(12.99, 78.23))) * 43758.5); }

            half4 frag(Varyings i) : SV_Target
            {
                float r = length(i.at) / max(_Open, 0.001);
                float a = atan2(i.at.x, i.at.y);              // 0 at the top, clockwise
                // Rim, 1.00 to 1.13, rounded, with notches all the way round.
                float rim = smoothstep(0.99, 1.005, r) * (1.0 - smoothstep(1.115, 1.13, r));
                float bend = saturate(1.0 - abs(r - 1.06) / 0.065);
                float notch = smoothstep(0.35, 0.5, abs(frac(a * 36.0 / 6.2832) - 0.5)) * step(1.03, r) * step(r, 1.09);
                float wear = 0.75 + 0.25 * hash(floor(float2(a * 60.0, r * 90.0)));
                float3 brass = float3(0.36, 0.25, 0.11) * (0.25 + 1.1 * bend * bend) * wear * (1.0 - 0.6 * notch);
                brass += float3(0.9, 0.75, 0.45) * pow(bend, 8.0) * saturate(cos(a + 0.7)) * 0.5;
                // The steady-hand arc just inside the rim.
                float turn = frac(a / 6.2832 + 1.0);
                float arc = step(turn, _Charge) * step(0.001, _Charge) * smoothstep(0.935, 0.945, r) * (1.0 - smoothstep(0.975, 0.985, r));
                // Glass: a cold green cast that thickens towards the edge, with two slow smears.
                float inside = 1.0 - smoothstep(0.985, 1.0, r);
                float smear = 0.5 + 0.5 * sin(i.at.x * 5.0 + i.at.y * 9.0 + sin(i.at.y * 4.0 + _Age * 0.3) * 1.5);
                float alpha = inside * (0.10 + 0.42 * pow(saturate(r), 5.0) + 0.05 * smear);
                float3 col = float3(0.035, 0.085, 0.060) * alpha + inside * float3(0.010, 0.030, 0.018) * smear;
                col = lerp(col, float3(0.80, 0.95, 0.78), arc);
                alpha = max(alpha, arc);
                col = lerp(col, brass, rim);
                alpha = max(alpha, rim);
                return half4(col, alpha) * saturate(_Open * 3.0);
            }
            ENDHLSL
        }
    }
    Fallback Off
}
