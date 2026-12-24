// Room effect drawn on a real wall or floor: 0 ripple, 1 reaching shadow, 2 peeling wallpaper, 3 breathing wall,
// 4 a face and hands pressing through from behind, 5 eyes in the dark of a vent or shelf, 6 the shade round a wall cabinet.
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

            float Bump(float2 p, float2 at, float2 size) { float2 d = (p - at) / size; return exp(-dot(d, d)); }

            // How far the wall stands out here, in shares of the patch: slow swelling, like something asleep behind it.
            float Breath(float2 p, float t)
            {
                float2 q = p + 0.05 * float2(sin(t * 0.43 + _Seed), cos(t * 0.37 + _Seed));
                float slow = 0.5 - 0.5 * cos(t * 1.25);
                float ribs = 0.5 + 0.5 * sin((q.y + q.x * q.x * 0.8) * 34.0 + sin(q.x * 9.0 + _Seed) * 0.8);
                return Bump(q, float2(0, 0), float2(0.26, 0.24)) * (0.03 + 0.07 * slow) * (1.0 + 0.10 * ribs * smoothstep(0.04, 0.12, abs(q.x)));
            }

            // A head and two hands under the wall's skin. p in metres from the middle of the face.
            float Hand(float2 p, float2 at, float lean, float t)
            {
                p -= at;
                p = float2(p.x * cos(lean) - p.y * sin(lean), p.x * sin(lean) + p.y * cos(lean));
                float d = length(p * float2(1.0, 0.85)) - 0.036;
                for (int k = 0; k < 5; k++)
                {
                    float a = (k - 2) * 0.27 + (k == 0 ? -0.35 : 0.0);
                    float len = (k == 0 ? 0.080 : 0.135 - 0.008 * abs(k - 2.4)) + 0.006 * sin(t * 2.1 + k);
                    d = min(d, Capsule(p, float2(sin(a), cos(a)) * 0.03, float2(sin(a), cos(a)) * len, 0.0085));
                }
                // stretched skin between the fingers and out to the wall
                return smoothstep(0.014, -0.010, d) * 0.017 + exp(-pow(max(length(p - float2(0, 0.03)) / 0.115, 0.001), 1.7)) * 0.042;
            }

            float Press(float2 p, float t)
            {
                p /= 1.3;
                p.x += 0.015 * sin(t * 0.8);
                float turn = 0.12 * sin(t * 0.6);
                float2 f = float2(p.x * cos(turn) - p.y * sin(turn), p.x * sin(turn) + p.y * cos(turn));
                float open = 0.5 + 0.5 * sin(t * 0.9);
                float away = length(f / float2(0.105, 0.145));
                float head = exp(-pow(max(away * 0.80, 0.001), 2.6)) * 0.105;   // no edge: the wall is pulled over it like a sheet
                head += Bump(f, float2(0, 0.045), float2(0.075, 0.014)) * 0.016;       // brow
                head += Bump(f, float2(0, 0.000), float2(0.013, 0.034)) * 0.030;       // nose
                head -= (Bump(f, float2(-0.038, 0.018), float2(0.021, 0.015)) + Bump(f, float2(0.038, 0.018), float2(0.021, 0.015))) * 0.040;
                head += (Bump(f, float2(-0.055, -0.022), float2(0.022, 0.018)) + Bump(f, float2(0.055, -0.022), float2(0.022, 0.018))) * 0.012;
                head -= Bump(f, float2(0, -0.075), float2(0.028, 0.012 + 0.022 * open)) * 0.055;   // the mouth
                head += Bump(f, float2(0, 0), float2(0.21, 0.24)) * 0.030;             // the wall stretched round it
                float2 left = float2(-0.22, 0.03 + 0.02 * sin(t * 0.7)), right = float2(0.23, -0.05 + 0.02 * sin(t * 0.9 + 2.0));
                head += Hand(p, left, -0.25, t) + Hand(float2(-p.x, p.y), float2(-right.x, right.y), -0.15, t + 1.0);
                return head;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float2 p = i.uv - 0.5;
                float r = length(p);

                if (_Mode > 5.5)
                {
                    float2 q = abs(p) * 2.0;
                    return half4(0, 0, 0, smoothstep(1.0, 0.72, q.x) * smoothstep(1.0, 0.72, q.y) * 0.62 * _Level);
                }
                if (_Mode > 4.5)
                {
                    // Two eyes far back in the dark (_Size: width by height). They look round, blink, and go when the effect ends.
                    float dark = smoothstep(0.5, 0.36, abs(p.x)) * smoothstep(0.5, 0.34, abs(p.y));
                    float2 q = float2(p.x * _Size, p.y);
                    float2 look = 0.05 * float2(sin(_Age * 0.9 + _Seed) + 0.5 * sin(_Age * 2.3), 0.5 * sin(_Age * 1.1));
                    float blink = smoothstep(0.02, 0.10, abs(frac(_Age * 0.29 + _Seed * 0.1) - 0.5)) * smoothstep(0.8, 2.2, _Age);
                    float eyes = 0.0, core = 0.0;
                    for (int k = -1; k <= 1; k += 2)
                    {
                        float2 e = (q - look - float2(k * 0.13, 0.02)) / float2(1.0, max(blink, 0.02));
                        eyes += exp(-dot(e, e) * 420.0);
                        float2 s = (q - look * 1.5 - float2(k * 0.13, 0.02)) * float2(3.2, 1.0);
                        core += exp(-dot(s, s) * 900.0);
                    }
                    half3 glow = half3(1.0, 0.72, 0.25) * saturate(eyes * 1.4) * blink * (1.0 - 0.9 * saturate(core));
                    return half4(glow, saturate(dark * 0.86 + eyes * blink) * _Level);
                }
                if (_Mode > 2.5)
                {
                    // The wall itself bends: its own picture is stretched over the shape and lit from above.
                    float e = 0.004, h, hx, hy;
                    float2 m = p * _Size;
                    if (_Mode > 3.5) { h = Press(m, _Age); hx = Press(m + float2(e, 0), _Age); hy = Press(m + float2(0, e), _Age); }
                    else
                    {
                        h = Breath(p, _Age) * _Size;
                        hx = Breath(p + float2(e / _Size, 0), _Age) * _Size;
                        hy = Breath(p + float2(0, e / _Size), _Age) * _Size;
                    }
                    float2 slope = float2(hx - h, hy - h) / e * _Level;
                    float light = dot(normalize(float3(-slope, 1.0)), normalize(float3(-0.45, 0.75, 0.75))) / 0.65;
                    float3 col = Wall(i, -p * _Size * h * _Level * 0.9 + slope * 0.012) * lerp(1.0, clamp(light, 0.16, 1.65), 0.9);
                    if (_Mode > 3.5)
                        col *= 1.0 - 0.35 * _Level * (Bump(m, float2(-0.038, 0.018), float2(0.02, 0.014)) + Bump(m, float2(0.038, 0.018), float2(0.02, 0.014)) +
                            Bump(m, float2(0, -0.075), float2(0.03, 0.03)));
                    return half4(col, smoothstep(0.5, 0.36, r) * saturate(_Level * 4.0));
                }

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
