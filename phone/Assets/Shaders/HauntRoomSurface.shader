// Room effect drawn on a real wall or floor: 0 ripple, 1 reaching shadow, 2 peeling wallpaper.
// Ripple and peel bend the real camera picture (_CameraOpaqueTexture, only switched on while one is showing).
Shader "Hidden/Haunt/RoomSurface"
{
    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent-20" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "HauntRoomSurface"
            Tags { "LightMode" = "UniversalForward" }
            Blend SrcAlpha OneMinusSrcAlpha
            ZWrite Off
            ZTest LEqual
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl"

            CBUFFER_START(UnityPerMaterial)
            float _Mode;
            float _Age;
            float _Level;
            float _Size;
            float _Seed;
            CBUFFER_END

            struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };
            struct Varyings
            {
                float4 positionHCS : SV_POSITION;
                float2 uv : TEXCOORD0;
                float3 positionWS : TEXCOORD1;
                float3 rightWS : TEXCOORD2;
                float3 upWS : TEXCOORD3;
            };

            Varyings vert(Attributes i)
            {
                Varyings o;
                o.uv = i.uv;
                o.positionWS = TransformObjectToWorld(i.positionOS.xyz);
                o.rightWS = TransformObjectToWorldDir(float3(1, 0, 0));
                o.upWS = TransformObjectToWorldDir(float3(0, 1, 0));
                o.positionHCS = TransformWorldToHClip(o.positionWS);
                // Depth only: 20 cm nearer, so a slightly wrong room scan cannot swallow a patch lying on that wall.
                float3 toCamera = _WorldSpaceCameraPos - o.positionWS;
                float range = max(length(toCamera), 0.01);
                float4 nearer = TransformWorldToHClip(o.positionWS + toCamera / range * min(0.2, range * 0.5));
                o.positionHCS.z = nearer.z / nearer.w * o.positionHCS.w;
                return o;
            }

            float Hash(float2 p)
            {
                float3 p3 = frac(float3(p.xyx) * 0.1031);
                p3 += dot(p3, p3.yzx + 33.33);
                return frac((p3.x + p3.y) * p3.z);
            }

            float Noise(float2 p)
            {
                float2 c = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(Hash(c), Hash(c + float2(1, 0)), f.x),
                            lerp(Hash(c + float2(0, 1)), Hash(c + 1.0), f.x), f.y);
            }

            // The camera picture as if this bit of wall had slid by `metres` along the wall.
            float3 Wall(Varyings i, float2 metres)
            {
                float3 moved = i.positionWS + i.rightWS * metres.x + i.upWS * metres.y;
                return SampleSceneColor(saturate(ComputeNormalizedDeviceCoordinates(moved, UNITY_MATRIX_VP)));
            }

            float Capsule(float2 p, float2 a, float2 b, float r)
            {
                float2 pa = p - a, ba = b - a;
                return length(pa - ba * saturate(dot(pa, ba) / dot(ba, ba))) - r;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float2 p = i.uv - 0.5;
                float r = length(p);

                if (_Mode < 0.5)
                {
                    float mask = 1.0 - smoothstep(0.30, 0.5, r);
                    float phase = r * _Size * 24.0 - _Age * 6.0 + Noise(p * 7.0 + _Seed) * 3.0;
                    float2 push = p / max(r, 0.001) * sin(phase) * 0.045 * mask * _Level;
                    float3 col = Wall(i, push) * (1.0 + 0.28 * cos(phase) * mask * _Level);
                    return half4(col, mask * saturate(_Level * 2.0));
                }

                if (_Mode < 1.5)
                {
                    // A long hand reaching up the wall (or over the floor towards the player).
                    float reach = saturate(_Age / 5.0);
                    float2 q = p + float2(sin(_Age * 0.9 + p.y * 5.0) * 0.012, 0);
                    q += (Noise(p * 14.0 + _Age * 0.3) - 0.5) * 0.02;
                    float2 palm = float2(0, -0.32 + reach * 0.16);
                    float d = min(length((q - palm) * float2(1.0, 0.8)) - 0.085, Capsule(q, palm, float2(0.02, -0.6), 0.045));
                    for (int k = 0; k < 5; k++)
                    {
                        float a = (k - 2) * 0.36 + sin(_Age * 1.3 + k * 1.7) * 0.07;
                        float len = (0.20 + 0.26 * reach) * ((k == 0 || k == 4) ? 0.72 : 1.0);
                        float2 knuckle = palm + float2(sin(a), cos(a)) * len * 0.5;
                        float2 tip = knuckle + float2(sin(a * 0.45), cos(a * 0.45)) * len * 0.55;
                        d = min(d, min(Capsule(q, palm, knuckle, 0.020), Capsule(q, knuckle, tip, 0.011)));
                    }
                    float shade = 1.0 - smoothstep(-0.008, 0.030, d);
                    return half4(0.01, 0.0, 0.02, shade * 0.82 * _Level * (1.0 - smoothstep(0.42, 0.5, r)));
                }

                // Four strips of wallpaper curling down off the wall.
                float strip = floor(i.uv.x * 4.0);
                float roll = Hash(float2(strip, _Seed));
                float ragged = (Noise(float2(i.uv.y * 18.0, strip + _Seed)) - 0.5) * 0.05;
                float across = frac(i.uv.x * 4.0) - 0.5 + ragged * 2.0;
                float inStrip = 1.0 - smoothstep(0.36, 0.42, abs(across));
                float top = 0.90 - roll * 0.12 - Noise(float2(i.uv.x * 26.0, _Seed)) * 0.07 - abs(across) * 0.10;
                float fold = 0.88 - roll * 0.12 - saturate(_Age / 4.0 - roll * 0.35) * (0.38 + roll * 0.30);
                float y = i.uv.y + ragged * 0.4;
                float curl = 0.075;
                float open = step(0.01, _Age / 4.0 - roll * 0.35);
                float bare = step(fold, y) * (1.0 - smoothstep(top - 0.01, top + 0.01, y)) * open;
                float rolled = step(fold - curl, y) * step(y, fold) * open;
                float below = smoothstep(fold - curl - 0.08, fold - curl, y) * step(y, fold - curl) * open;

                float3 scene = Wall(i, float2(0, 0));
                float stain = Noise(i.uv * 22.0 + _Seed) * 0.6 + Noise(i.uv * 60.0) * 0.4;
                float3 rot = scene * 0.12 + float3(0.10, 0.055, 0.035) * stain;
                float turn = saturate((y - (fold - curl)) / curl);
                float3 paper = Wall(i, float2(0, (turn - 0.5) * 0.10)) * (0.35 + 0.95 * sin(turn * 3.14159));
                float3 c = bare > 0.5 ? rot : (rolled > 0.5 ? paper : scene * 0.45);
                float alpha = max(max(bare * 0.94, rolled), below * 0.8) * inStrip;
                float edge = 1.0 - smoothstep(0.44, 0.5, max(abs(p.x), abs(p.y)));
                return half4(c, alpha * edge * saturate(_Level * 3.0));
            }
            ENDHLSL
        }
    }
    Fallback Off
}
