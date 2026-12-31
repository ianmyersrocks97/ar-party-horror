// The little pieces of runtime/StyleDebris.cs: one mesh, vertex colours, the same torch and room light as the monsters.
// Opaque, so it costs one cheap draw, and it stands still when the mesh stands still.
Shader "Hidden/Haunt/Debris"
{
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

            float4 _HauntRoom, _HauntLamp, _HauntRoomLight;

            struct Attributes { float3 p : POSITION; float3 n : NORMAL; half4 c : COLOR; };
            struct Varyings { float4 hcs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; half4 c : COLOR; };

            Varyings vert(Attributes i)
            {
                Varyings o;
                o.ws = TransformObjectToWorld(i.p);
                o.hcs = TransformWorldToHClip(o.ws);
                o.n = TransformObjectToWorldNormal(i.n);
                o.c = i.c;
                return o;
            }

            // Vertex alpha is how much a piece shines: 0 paper and yarn, 1 mercury.
            half4 frag(Varyings i) : SV_Target
            {
                float3 toEye = GetCameraPositionWS() - i.ws, view = normalize(toEye), n = normalize(i.n);
                n *= dot(n, view) < 0.0 ? -1.0 : 1.0;
                float3 torch = normalize(view + UNITY_MATRIX_V[1].xyz * 0.55 - UNITY_MATRIX_V[0].xyz * 0.45);
                half3 col = i.c.rgb * (0.35 + 0.85 * saturate(dot(n, torch)) + saturate(dot(n, -_HauntLamp.xyz)) * _HauntLamp.w + _HauntRoomLight.rgb);
                col += pow(saturate(dot(n, normalize(torch + view))), 30.0) * i.c.a;
                col *= 1.0 + _HauntRoom.rgb;
                col = lerp(half3(0.035, 0.040, 0.045), col, exp(-_HauntRoom.w * length(toEye)));
                return half4(col, 1.0);
            }
            ENDHLSL
        }
    }
}
