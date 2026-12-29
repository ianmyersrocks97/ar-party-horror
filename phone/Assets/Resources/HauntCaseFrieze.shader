Shader "Hidden/Haunt/CaseFrieze"
{
    Properties { [NoScaleOffset] _Patina ("Mineral, cracks, grit, runoff", 2D) = "gray" {} }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile_local _ HAUNT_WALL
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "../Shaders/HauntWall.hlsl"
            CBUFFER_START(UnityPerMaterial)
            HAUNT_WALL_VARS
            CBUFFER_END
            TEXTURE2D(_Patina);
            SAMPLER(sampler_Patina);
            struct Varyings
            {
                float4 pos : SV_POSITION;
                half4 tint : COLOR;
                float3 ws : TEXCOORD0;
                float4 wear : TEXCOORD1;
                half2 local : TEXCOORD2;
                half gloss : TEXCOORD3;
            };

            Varyings vert(float4 positionOS : POSITION, half4 tint : COLOR, float4 wear : TEXCOORD0)
            {
                Varyings o;
                o.ws = TransformObjectToWorld(positionOS.xyz);
                o.pos = TransformWorldToHClip(o.ws);
                o.tint = tint;
                o.wear = wear;
                o.local = positionOS.xy / .035;
                float3 viewOS = TransformWorldToObjectDir(GetCameraPositionWS() - o.ws);
                o.gloss = saturate(dot(viewOS, float3(.28,viewOS.y<0 ? -.22 : .22,-.934)));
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
                // The field follows the object even when AR corrects a wall.
                float2 uv = i.wear.xy;
                half materialId = i.wear.w;
                half iron = saturate(1-abs(materialId-1));
                half salt = saturate(1-abs(materialId-2));
                half timber = saturate(1-abs(materialId-3));
                half hide = saturate(materialId-3);
                half4 p = SAMPLE_TEXTURE2D(_Patina,sampler_Patina,uv);
                half4 fleck = SAMPLE_TEXTURE2D(_Patina,sampler_Patina,
                    uv*float2(2.27,2.27+timber*5.6)+float2(0,.027*p.r));
                half4 grit = SAMPLE_TEXTURE2D(_Patina,sampler_Patina,uv*6.4);
                half crack = saturate(p.g*1.32+fleck.g*.44)*(1-.64*iron-.52*timber-.68*hide);
                half grain = saturate(.42*p.b+.32*fleck.b+.26*grit.b);
                half gritLight = clamp(1+(grain-.5)*1.48+(p.r-.5)*.92, .30, 1.65);
                half3 paint = i.tint.rgb;
                half shine = saturate(i.gloss + (fleck.b-.5)*.21 + (p.r-.5)*.13 - .16*crack);
                half gloss = shine*shine;
                gloss *= gloss;
                gloss *= gloss;

                if (i.wear.z < .5)
                {
                    half2 at = i.local;
                    // A pair of uneven iron-oxide trails below the upper spikes.
                    half dx = abs(abs(at.x)-10.66+(p.b-.5)*.36);
                    half drip = saturate(1-dx*(1.6+fleck.b))*saturate(4.6-at.y);
                    drip *= saturate(.86+at.y*.095+p.a);
                    half damp = saturate(p.a*.96+drip*.95+(.5-p.r)*.9);
                    half3 oxide = lerp(half3(.33,.15,.078),half3(.14,.32,.285),salt);
                    oxide = lerp(oxide,half3(.265,.067,.047),hide);
                    paint = lerp(paint,oxide,saturate(damp*.78+fleck.g*.15));
                    paint *= gritLight * (.94-.36*damp);
                    // Wood fibres, split boards and the chalk line where water evaporated.
                    half seam = abs(frac((at.y+.14*p.r)*.244)-.5);
                    paint *= 1-timber*(.54*saturate(1-seam*18)+.26*fleck.a);
                    half tide = abs(at.y+3.3+(p.r-.5)*3);
                    paint += half3(.26,.26,.20)*salt*saturate(1-tide*3)*gritLight;
                    half pit = saturate((.46-fleck.r)*5);
                    paint *= 1-.46*pit*(iron+hide);
                    paint *= 1-.78*crack;
                    paint += half3(.33,.32,.286)*gloss*grit.b*damp*(.58+salt+iron+hide);
                }
                else
                {
                    // Raised chips and rivets retain a pale edge under the bodycam grade.
                    half3 lime = half3(.94,.83,.62);
                    paint = lerp(paint, lime*paint.r, .16);
                    paint *= clamp(.95+(grain-.5)*1.15+(p.r-.5)*.4,.52,1.41);
                    paint *= 1-.55*crack-.21*p.a;
                    paint += lime*gloss*saturate((fleck.b-.42)*2.5)*.23;
                }
                return half4(saturate(paint),1);
            }
            ENDHLSL
        }
    }
}
