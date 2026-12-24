// Items, clothes, heads and gear: one baked picture, lit by the phone's torch like the monsters, but brighter so colours read.
Shader "Hidden/Haunt/Thing"
{
    Properties
    {
        _Skin ("Skin", 2D) = "grey" {}
        _Mask ("Red: skin, green: painted hair", 2D) = "white" {}
        _Tone ("New skin colour, alpha 1 = use it", Color) = (0,0,0,0)
        _ToneWas ("Painted skin colour", Color) = (1,1,1,1)
        _Hair ("New hair colour, alpha 1 = use it", Color) = (0,0,0,0)
        _HairWas ("Painted hair colour", Color) = (1,1,1,1)
        _Cut ("Nothing above this height", Float) = 100000
    }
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
            #pragma multi_compile_local _ HAUNT_WALL
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "HauntWall.hlsl"

            TEXTURE2D(_Skin); SAMPLER(sampler_Skin); TEXTURE2D(_Mask);
            CBUFFER_START(UnityPerMaterial)
            float4 _Skin_ST;
            half4 _Tone, _ToneWas, _Hair, _HairWas;
            float _Cut;
            HAUNT_WALL_VARS
            CBUFFER_END

            // The real room, same as HauntMonster.shader (RoomLight.cs). Zero means normally lit.
            float4 _HauntRoom;     // rgb: light colour and level minus one   w: fog per metre
            float4 _HauntLamp;     // xyz: direction the strongest real light travels   w: strength

            struct Attributes { float3 p : POSITION; float3 n : NORMAL; float2 uv : TEXCOORD0; };
            struct Varyings { float4 hcs : SV_POSITION; float2 uv : TEXCOORD0; float3 ws : TEXCOORD1; float3 n : TEXCOORD2; };

            // Same paint, other colour: the light and dark of the picture stay, half of its hue differences too.
            half3 Recolour(half3 base, half3 was, half3 now)
            {
                half3 ratio = base / max(was, 0.02);
                half grey = dot(base, half3(0.3, 0.59, 0.11)) / max(dot(was, half3(0.3, 0.59, 0.11)), 0.02);
                return now * pow(max(lerp(ratio, grey.xxx, 0.5), 0.001), 0.85);
            }

            Varyings vert(Attributes i)
            {
                Varyings o;
                o.ws = TransformObjectToWorld(i.p);
                o.hcs = TransformWorldToHClip(o.ws);
                o.n = TransformObjectToWorldNormal(i.n);
                o.uv = i.uv;
                return o;
            }

            half4 frag(Varyings i
            #ifdef HAUNT_WALL
                , out float wallDepth : SV_Depth
            #endif
            ) : SV_Target
            {
            #ifdef HAUNT_WALL
                wallDepth = HauntWallCut(i.ws, _WallAt, _WallN.xyz, _WallX, _WallY);
            #endif
                half4 paint = SAMPLE_TEXTURE2D(_Skin, sampler_Skin, i.uv);
                clip(min(paint.a - 0.4, _Cut - i.ws.y));
                half3 base = paint.rgb;
                half2 mask = SAMPLE_TEXTURE2D(_Mask, sampler_Skin, i.uv).rg;
                base = lerp(base, Recolour(base, _ToneWas.rgb, _Tone.rgb), mask.r * _Tone.a);
                base = lerp(base, Recolour(base, _HairWas.rgb, _Hair.rgb), mask.g * _Hair.a);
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
            #ifdef HAUNT_WALL
                col += base * half3(0.42, 0.26, 0.12);   // the little light in the cabinet
            #endif
                return half4(col, 1.0);
            }
            ENDHLSL
        }
    }
}
