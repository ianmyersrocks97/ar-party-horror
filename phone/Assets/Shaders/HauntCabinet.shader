// The cupboard that sits in a real wall. Vertex colour: r 1 = inside, g 1 = metal.
Shader "Hidden/Haunt/Cabinet"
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
            #pragma multi_compile_local _ HAUNT_WALL
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "HauntWall.hlsl"

            CBUFFER_START(UnityPerMaterial)
            HAUNT_WALL_VARS
            float4 _Lamp;    // xyz the little light inside, w how bright
            float _Seed;
            CBUFFER_END
            float4 _HauntRoom;

            struct Attributes { float3 p : POSITION; float3 n : NORMAL; float4 c : COLOR; };
            struct Varyings { float4 hcs : SV_POSITION; float3 os : TEXCOORD0; float3 ws : TEXCOORD1; float3 n : TEXCOORD2; float3 nOS : TEXCOORD3; float4 c : COLOR; };

            float Hash(float2 p) { float3 q = frac(float3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return frac((q.x + q.y) * q.z); }
            float Noise(float2 p)
            {
                float2 c = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(Hash(c), Hash(c + float2(1, 0)), f.x), lerp(Hash(c + float2(0, 1)), Hash(c + 1.0), f.x), f.y);
            }

            Varyings vert(Attributes i)
            {
                Varyings o;
                o.os = i.p;
                o.nOS = i.n;
                o.ws = TransformObjectToWorld(i.p);
                o.hcs = TransformWorldToHClip(o.ws);
                o.n = TransformObjectToWorldNormal(i.n);
                o.c = i.c;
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
                float3 a = abs(i.nOS);
                float2 uv = (a.z > 0.5 ? i.os.xy : a.x > 0.5 ? i.os.zy : i.os.zx) + 7.0;   // grain runs up, along the boards on top
                float warp = Noise(uv * float2(9, 2) + _Seed) * 1.2;
                float grain = Noise(float2(uv.x * 90.0 + warp * 6.0, uv.y * 5.0 + _Seed));
                float fine = Noise(float2(uv.x * 420.0, uv.y * 22.0));
                float worn = Noise(uv * 14.0 + _Seed * 3.0);
                half3 wood = lerp(half3(0.10, 0.045, 0.022), half3(0.34, 0.18, 0.09), saturate(grain * 0.75 + fine * 0.35 - 0.1));
                wood *= lerp(0.78, 1.1, smoothstep(0.25, 0.7, worn));
                half3 metal = lerp(half3(0.42, 0.33, 0.16), half3(0.16, 0.10, 0.05), worn);
                half3 base = lerp(wood, metal, i.c.g);

                float3 view = normalize(GetCameraPositionWS() - i.ws), n = normalize(i.n);
                if (dot(n, view) < 0.0) n = -n;
                float3 torch = normalize(view + UNITY_MATRIX_V[1].xyz * 0.6 - UNITY_MATRIX_V[0].xyz * 0.5);
                half lit = saturate(dot(n, torch));
                half3 col = base * (0.42 + 1.10 * lit) * lerp(1.0, 0.45, i.c.r);
                col += pow(saturate(dot(n, normalize(torch + view))), lerp(24.0, 60.0, i.c.g)) * lerp(0.10, 0.7, i.c.g);
                col *= 1.0 + _HauntRoom.rgb;
                // Its own light does not care how dark the room is.
                float3 to = _Lamp.xyz - i.ws;
                float near = 1.0 / (1.0 + dot(to, to) * 45.0);
                float flick = 0.86 + 0.14 * sin(_Time.y * 9.0 + _Seed * 40.0) * sin(_Time.y * 6.1);
                col += (base + 0.05) * half3(1.0, 0.55, 0.20) * near * flick * _Lamp.w * lerp(0.35, 2.6, i.c.r);
                return half4(col, 1.0);
            }
            ENDHLSL
        }
    }
    Fallback Off
}
