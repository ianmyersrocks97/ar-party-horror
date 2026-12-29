// Projection adapted for AR perspective cameras from ColinLeung-NiloCat's
// UnityURPUnlitScreenSpaceDecalShader (11b2e58c09bd869fd7dd4c7c098eea2256ae9c3e).
// MIT license and upstream URL in HauntBloodDecalLicense.txt.
Shader "Hidden/Haunt/BloodDecal"
{
    Properties
    {
        [NoScaleOffset] _Patina("Patina",2D)="gray" {}
        _Stain("Seed, wall weight, age, opacity", Vector) = (0,0,0,1)
    }
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent-80" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            // Only the front faces of the thin projection box need shading.
            // Hardware rejects foreground occluders before sampling the depth texture.
            Cull Back ZTest LEqual ZWrite Off
            Blend SrcAlpha OneMinusSrcAlpha, One OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            TEXTURE2D(_Patina);
            SAMPLER(sampler_Patina);
            CBUFFER_START(UnityPerMaterial)
                float4 _Stain;
            CBUFFER_END

            struct Out
            {
                float4 positionCS : SV_POSITION;
                float4 rayOS : TEXCOORD0;
                float3 eyeOS : TEXCOORD1;
                half grazing : TEXCOORD2;
            };

            Out vert(float3 positionOS : POSITION)
            {
                Out o;
                float3 world = TransformObjectToWorld(positionOS);
                o.positionCS = TransformWorldToHClip(world);
                o.eyeOS = TransformWorldToObject(GetCameraPositionWS());
                // Interpolate the ray and its view-space depth separately for perspective.
                o.rayOS = float4(positionOS - o.eyeOS, -TransformWorldToView(world).z);
                half3 n = TransformObjectToWorldNormal(float3(0,0,1));
                o.grazing = 1 - saturate(dot(n, GetWorldSpaceNormalizeViewDir(world)));
                return o;
            }

            // A drop travelling down a wall leaves a thin, irregular tail.
            half Run(float2 p, float travel, float offset, float width)
            {
                float y = -p.y;
                float x = abs(p.x-offset + y*(.07*offset) + (.004+offset*.009)*sin(41*y));
                float body = x-width*(1.1-y);
                float tip = length(float2(x,y-travel))-width*1.85;
                float d = min(max(body,y-travel),tip);
                return smoothstep(0,.04,y) * (1-smoothstep(-.002,.003,d));
            }

            half4 frag(Out i) : SV_Target
            {
                float3 ray = i.rayOS.xyz / max(i.rayOS.w,.00001);
                float raw = SampleSceneDepth(GetNormalizedScreenSpaceUV(i.positionCS));
                float distanceVS = LinearEyeDepth(raw, _ZBufferParams);
                // No receiver in this pixel on a depth-less phone. Intersect the ray with
                // the original measured impact plane. Never bypass a closer receiver.
                if (distanceVS > .999 * _ProjectionParams.z)
                    distanceVS = -i.eyeOS.z / min(-.00001, ray.z);
                float3 local = i.eyeOS + ray * distanceVS;
                clip(.5 - abs(local));
                float seed = _Stain.x;
                float wall = _Stain.y;
                float age = _Stain.z;
                float2 p = local.xy - float2(0, .115*wall);
                float2 q = p * float2(1,1+.26*wall);
                half4 fleck = SAMPLE_TEXTURE2D(_Patina, sampler_Patina,
                    q*1.21 + seed*float2(3.13,2.17));
                float radius = length(q);
                // Uneven central puddle, radial spokes, then detached satellite drops.
                float2 dir = q / max(radius,.001);
                half4 spoke = SAMPLE_TEXTURE2D(_Patina, sampler_Patina,
                    dir*.32 + float2(seed, .63*seed) + q*.11);
                float spread = smoothstep(0, .32, age);
                float edge = (.13 + .055*seed + .075*(fleck.r-.5) + .038*(fleck.b-.5)
                    + .158*smoothstep(.57,.87,spoke.r) - .022*fleck.g) * lerp(.64,1,spread);
                float aa = clamp(fwidth(radius),.002,.035);
                half body = 1-smoothstep(edge-aa,edge+aa,radius);
                float2 grid = q*12 + seed*13;
                float3 h = frac(floor(grid).xyx * float3(.1031,.103,.0973));
                h += dot(h,h.yzx+33.33);
                h = frac((h.xxy+h.yzz)*h.zyx);
                float bead = length(frac(grid)-.22-.56*h.xy) - (.05+.165*h.z);
                half drops = (1 - smoothstep(-aa*5,aa*5,bead)) * smoothstep(.6,.8,h.z);
                drops *= (1-smoothstep(.32,.46,radius))*spread;
                half run = 0;
                if (wall > .15)
                {
                    float travel = lerp(.19,.55,smoothstep(0,3.4,age));
                    run = max(Run(p,travel*(.82+.18*seed),-.067*seed,.012),
                              Run(p,travel*(.65-.2*seed),.086,.006)) * wall;
                }
                half coverage = max(max(body,drops),run);
                half opacity = coverage * _Stain.w * (1-smoothstep(.415,.5,abs(local.z)));
                clip(opacity-.008);
                // Thin scuffed edges catch the room light. The film darkens and loses
                // its gloss over time, independently of the final reclamation fade.
                half wet = 1-smoothstep(1.5,17,age);
                half deep = saturate((edge-radius)*7 + .55*(.5-fleck.r));
                half3 stain = lerp(half3(.54,.033,.026),half3(.21,.006,.014),deep);
                stain *= lerp(half3(.52,.63,.47), half3(1,1,1),wet) * (.68+.56*fleck.b);
                half rim = 1-smoothstep(0,.024,abs(radius-edge+.016));
                half glint = smoothstep(.6,.9,fleck.r+fleck.g*.13+i.grazing*.22);
                stain += half3(.45,.32,.27) * wet * glint * (.17 + .67*rim + .25*run + .23*drops);
                return half4(stain,opacity*(.82+.14*deep));
            }
            ENDHLSL
        }
    }
}
