// Items, clothes, heads and gear: one baked picture, lit by the phone's torch like the monsters, but brighter so colours read.
Shader "Hidden/Haunt/Thing"
{
    Properties { _Skin ("Skin", 2D) = "grey" {} }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            TEXTURE2D(_Skin); SAMPLER(sampler_Skin);
            CBUFFER_START(UnityPerMaterial)
            float4 _Skin_ST;
            CBUFFER_END

            // The real room, same as HauntMonster.shader (RoomLight.cs). Zero means normally lit.
            float4 _HauntRoom;     // rgb: light colour and level minus one   w: fog per metre
            float4 _HauntLamp;     // xyz: direction the strongest real light travels   w: strength

            struct Attributes { float3 p : POSITION; float3 n : NORMAL; float2 uv : TEXCOORD0; };
            struct Varyings { float4 hcs : SV_POSITION; float2 uv : TEXCOORD0; float3 ws : TEXCOORD1; float3 n : TEXCOORD2; };

            Varyings vert(Attributes i)
            {
                Varyings o;
                o.ws = TransformObjectToWorld(i.p);
                o.hcs = TransformWorldToHClip(o.ws);
                o.n = TransformObjectToWorldNormal(i.n);
                o.uv = i.uv;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                half3 base = SAMPLE_TEXTURE2D(_Skin, sampler_Skin, i.uv).rgb;
                float3 view = normalize(GetCameraPositionWS() - i.ws);
                if (unity_OrthoParams.w > 0.5) view = UNITY_MATRIX_V[2].xyz;
                float3 n = normalize(i.n);
                if (dot(n, view) < 0.0) n = -n; // both sides lit alike: no dark flecks where the surface turns away
                float3 torch = normalize(view + UNITY_MATRIX_V[1].xyz * 0.6 - UNITY_MATRIX_V[0].xyz * 0.5);
                half lit = saturate(dot(n, torch));
                half3 col = base * (0.42 + 0.78 * lit);
                col += pow(saturate(dot(n, normalize(torch + view))), 40.0) * 0.12;
                col += pow(1.0 - saturate(dot(n, view)), 4.0) * half3(0.10, 0.12, 0.15);
                float inRoom = 1.0 - unity_OrthoParams.w;   // card and icon photos (flat camera) stay normally lit
                col += base * saturate(dot(n, -_HauntLamp.xyz)) * _HauntLamp.w * inRoom;
                col *= 1.0 + _HauntRoom.rgb * inRoom;
                col = lerp(half3(0.035, 0.040, 0.045), col, exp(-_HauntRoom.w * inRoom * length(GetCameraPositionWS() - i.ws)));
                return half4(col, 1.0);
            }
            ENDHLSL
        }
    }
}
