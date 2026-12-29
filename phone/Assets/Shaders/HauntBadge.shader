// The hanging ID badge. Drawn by BadgeStage with its own matrices, outside the camera: passes are 0 metal, card and cord, 1 the board
// behind it, 2 distance from the lamp (shadows). Light is worked out linear and written back for a gamma screen.
Shader "Hidden/Haunt/Badge"
{
    Properties
    {
        _MainTex ("Print", 2D) = "white" {}
        _Foil ("Foil: g roughness, b metal", 2D) = "black" {}
        [NoScaleOffset] _Patina ("Item patina", 2D) = "gray" {}
    }
    SubShader
    {
        Cull Off ZWrite On ZTest LEqual

        HLSLINCLUDE
        #pragma target 3.0
        #include "UnityCG.cginc"

        sampler2D _MainTex, _Foil, _SunMap;
        float4x4 _SunFrom, _Studio;   // world to lamp picture (xy 0..1, z distance); turns the strip lights so the sheen glides
        float4 _Color, _MainTex_ST, _Pick, _Shade, _Eye, _SunAt;
        float _Metal, _Rough, _Spec, _Bump, _Card, _SunTexel, _ShadeDark, _Glow;

        struct Vert
        {
            float4 pos : SV_POSITION;
            float3 world : TEXCOORD0;
            float3 normal : TEXCOORD1;
            float2 uv : TEXCOORD2;
        #ifdef HAUNT_BAG_WEAR
            float3 positionOS : TEXCOORD3;
            half3 normalOS : TEXCOORD4;
        #endif
        };

        Vert vert(appdata_base v)
        {
            Vert o;
            float4 world = mul(unity_ObjectToWorld, v.vertex);
            o.pos = mul(UNITY_MATRIX_VP, world);
            o.world = world.xyz;
            o.normal = mul((float3x3)unity_ObjectToWorld, v.normal);
            o.uv = v.texcoord.xy * _MainTex_ST.xy + _MainTex_ST.zw;
        #ifdef HAUNT_BAG_WEAR
            o.positionOS = v.vertex.xyz;
            o.normalOS = v.normal;
        #endif
            return o;
        }

        float3 Linear(float3 c) { return c * c * (0.25 + 0.75 * c); }
        float3 Screen(float3 c) { return pow(saturate(c), 0.4545); }

        static const float2 Disc[16] =
        {
            float2(-.94, -.40), float2(.95, -.77), float2(-.09, -.93), float2(.34, .29), float2(-.92, .46), float2(-.82, -.88), float2(-.38, .28), float2(.97, .76),
            float2(.44, -.98), float2(.54, -.47), float2(-.26, -.42), float2(.79, .19), float2(-.24, .99), float2(-.81, .91), float2(.20, .79), float2(.14, -.14)
        };

        /// How much of the lamp is blocked, softly. wide in lamp texels.
        float Blocked(float3 world, float wide, float slack, float2 pixel)
        {
            float3 p = mul(_SunFrom, float4(world, 1)).xyz;
            float turn = frac(52.9829189 * frac(dot(pixel, float2(0.06711056, 0.00583715)))) * 6.2832, s, c;
            sincos(turn, s, c);
            float sum = 0;
            for (int i = 0; i < 16; i++)
            {
                float2 at = float2(Disc[i].x * c - Disc[i].y * s, Disc[i].x * s + Disc[i].y * c);
                sum += tex2Dlod(_SunMap, float4(p.xy + at * wide * _SunTexel, 0, 0)).r < p.z - slack;
            }
            return sum / 16;
        }

        float Strip(float3 r, float3 at, float2 half_, float soft)
        {
            float3 d = normalize(at), side = normalize(cross(float3(0, 1, 0.001), d)), up = cross(d, side);
            float front = dot(r, d);
            float2 p = abs(float2(dot(r, side), dot(r, up))) / max(front, 0.05) * length(at) - half_, e = 1 - smoothstep(-soft, soft, p);
            float spread = half_.x * half_.y / ((half_.x + soft * .5) * (half_.y + soft * .5)); // a wider glow is a weaker one
            return front > 0.05 ? e.x * e.y * spread : 0;
        }

        /// A dim studio with strip lights.
        float3 Studio(float3 r, float rough)
        {
            r = mul((float3x3)_Studio, r);
            float soft = 0.35 + rough * 7;
            float l = 7 * Strip(r, float3(-6, 5, 7), float2(1.1, 4.5), soft) + 5 * Strip(r, float3(7, 3, 5), float2(0.6, 4.5), soft)
                    + 4 * Strip(r, float3(0.01, 9, 1), float2(6, 1.5), soft) + 1.6 * Strip(r, float3(1.5, -8, 5), float2(5, 0.75), soft)
                    + 3 * Strip(r, float3(-9, 0, -3), float2(1.5, 4), soft) + 3 * Strip(r, float3(9, 0, -4), float2(1.5, 4), soft);
            return l * float3(1, 0.985, 0.95) + 0.045 + 0.10 * saturate(r.y * .5 + .5);
        }
        ENDHLSL

        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_local _ HAUNT_BAG_WEAR

            #ifdef HAUNT_BAG_WEAR
                // This command-buffer shader uses UnityCG and combined samplers.
                #ifndef TEXTURE2D
                    #define TEXTURE2D(tex) sampler2D tex
                    #define SAMPLER(samp)
                    #define SAMPLE_TEXTURE2D(tex,samp,coord) tex2D(tex,coord)
                #endif
                #include "ItemWear.hlsl"
                float4 _ItemWear;
                float _WearScale;
            #endif

            float4 frag(Vert i) : SV_Target
            {
                float3 view = normalize(_Eye.xyz - i.world), n = normalize(i.normal);
                n *= dot(n, view) < 0 ? -1 : 1;
                float4 print = tex2D(_MainTex, i.uv);
            #ifdef HAUNT_BAG_WEAR
                print.rgb = HauntItemWear(print.rgb, i.positionOS * _WearScale, i.normalOS, _ItemWear);
            #endif
                float metal = _Metal, rough = _Rough;
                if (_Card > 0)
                {
                    float3 foil = tex2D(_Foil, i.uv).rgb;
                    metal = foil.b * _Metal; rough = foil.g * _Rough;
                }
                if (_Bump > 0)
                {   // the picture's own light and dark as relief
                    float h = dot(print.rgb, 0.333) * _Bump;
                    float3 dx = ddx(i.world), dy = ddy(i.world), rx = cross(dy, n), ry = cross(n, dx);
                    float det = dot(dx, rx);
                    n = normalize(abs(det) * n - sign(det) * (ddx(h) * rx + ddy(h) * ry));
                }
                float3 color = Linear(print.rgb) * _Color.rgb;
                if (_Card > 0)
                {   // pressed in round the grommet
                    float2 off = (i.uv - float2(0.5, 1 - 2.9 / 22)) * float2(15, 22);
                    color *= lerp(0.35, 1, smoothstep(0.75, 1.5, length(off)));
                }
                float3 lamp = normalize(_SunAt.xyz);
                float lit = saturate(dot(n, lamp)) * (1 - Blocked(i.world + n * 0.06, 2.6, 0.10, i.pos.xy));
                float3 light = 0.38 + 0.12 * n.y + 0.66 * lit;
                float3 r = reflect(-view, n);
                float graze = pow(1 - saturate(dot(n, view)), 5);
                float3 shine = lerp(0.04.xxx, color, metal) + graze * 0.25 * (1 - rough);
                float3 o = color * light * (1 - metal * 0.62) + Studio(r, rough) * shine * _Spec * (0.45 + 0.55 * lit);
                if (_Card > 0)
                {
                    o += Studio(r, 0.10) * (0.012 + graze * 0.2); // the laminate over the print
                    float2 d = abs(i.uv - _Pick.xy) - _Pick.zw;  // the part being changed
                    float edge = length(max(d * float2(15, 22), 0)) + min(max(d.x * 15, d.y * 22), 0);
                    float wander = 0.04 * sin(i.uv.x * 17 + i.uv.y * 23) + 0.02 * sin(i.uv.y * 70 - i.uv.x * 29); // ruled round by hand
                    o = lerp(o, float3(0.012, 0.03, 0.26), _Glow * (1 - smoothstep(0.035, 0.075, abs(edge + wander))));
                }
                return float4(Screen(o), 1);
            }
            ENDHLSL
        }

        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag

            float4 frag(Vert i) : SV_Target
            {
                float2 g = abs(frac(i.world.xy / 5) - 0.5) * 5, w = fwidth(i.world.xy);
                float ruled = max(saturate(1.2 - (2.5 - g.x) / max(w.x, 1e-4)), saturate(1.2 - (2.5 - g.y) / max(w.y, 1e-4)));
                float3 color = lerp(float3(0.60, 0.60, 0.56), float3(0.36, 0.38, 0.36), ruled * 0.55);
                // a torch held on the badge: bright behind it, dark toward the edges of the screen
                float2 s = (i.world.xy - _Eye.xy) / _Eye.w - float2(0, 0.06);
                float torch = exp(-dot(s, s) * 2.2);
                float sun = Blocked(i.world, 7, 0.2, i.pos.xy);
                // the light the card itself keeps from the board
                float2 p = i.world.xy - _Shade.xy; float sn, cs; sincos(-_Shade.z, sn, cs);
                p = float2(p.x * cs - p.y * sn, p.x * sn + p.y * cs) / float2(max(_Shade.w, 0.1), 1);
                float2 q = 1 - smoothstep(-2.2, 2.6, abs(p) - float2(7.2, 10.7));
                float3 o = color * (0.05 + 1.0 * torch) * (1 - 0.46 * sun) * (1 - _ShadeDark * q.x * q.y);
                return float4(Screen(o), 1);
            }
            ENDHLSL
        }

        Pass
        {
            HLSLPROGRAM
            #pragma vertex vertSun
            #pragma fragment fragSun
            float4x4 _SunClip;
            struct Far { float4 pos : SV_POSITION; float far_ : TEXCOORD0; };
            Far vertSun(appdata_base v)
            {
                Far o;
                float4 world = mul(unity_ObjectToWorld, v.vertex);
                o.pos = mul(_SunClip, world);
                o.far_ = mul(_SunFrom, world).z;
                return o;
            }
            float4 fragSun(Far i) : SV_Target { return i.far_; }
            ENDHLSL
        }
    }
}
