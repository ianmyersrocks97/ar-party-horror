Shader "Hidden/Haunt/CaseSet"
{
    Properties { _Patina("Patina",2D)="gray" {} }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            TEXTURE2D(_Patina);
            SAMPLER(sampler_Patina);
            struct Out {
                float4 pos : SV_POSITION;
                half4 paint : COLOR;
                float4 uv : TEXCOORD0;
                half4 light : TEXCOORD1;
                half4 type : TEXCOORD2;
                half3 edge : TEXCOORD3;
            };
            Out vert(float4 p : POSITION, half4 paint : COLOR, half3 n : NORMAL, float4 surface : TEXCOORD0)
            {
                Out o;
                float3 ws = TransformObjectToWorld(p.xyz);
                float3 vs = TransformWorldToView(ws);
                // A small uniform view-space displacement protects the base from
                // noisy floor depth. Project along each ray to retain screen size.
                float d = max(length(vs), .4);
                vs *= 1 - .075 / d;
                o.pos = mul(UNITY_MATRIX_P,float4(vs,1));
                o.paint = paint;
                o.edge = surface.yzw;
                // Anchor projection to the object, never to display pixels. Each
                // triangle has a single baked normal, including at UV splits.
                float2 uv = abs(n.x)>abs(n.z) ? p.zy : p.xy;
                if (abs(n.y)>max(abs(n.x),abs(n.z))) uv = p.xz;
                uv += float2(.17,.41)*surface.x;
                o.uv.xy = uv * 1.96;
                o.uv.zw = uv * (surface.x == 1 ? float2(4.8,.69) : float2(3.85,3.85));
                half3 view = TransformWorldToObjectDir(GetWorldSpaceNormalizeViewDir(ws));
                half3 key = half3(-.51,.72,-.47);
                half3 halfway = SafeNormalize(key+view);
                half spec = saturate(dot(n,halfway));
                half grazing = 1-saturate(dot(n,view));
                o.light = half4(p.y, spec, grazing*grazing, saturate(n.y));
                o.type = half4(surface.x==1, surface.x==3, surface.x==4, surface.x==5);
                return o;
            }
            half4 frag(Out i) : SV_Target
            {
                half4 field = SAMPLE_TEXTURE2D(_Patina,sampler_Patina,i.uv.xy);
                half4 fine = SAMPLE_TEXTURE2D(_Patina,sampler_Patina,i.uv.zw);
                half timber=i.type.x, metal=i.type.y, growth=i.type.z, cloth=i.type.w;
                half low = 1 - smoothstep(.012,.16,i.light.x);
                half dust = saturate(field.r*.77 + fine.r*.38 - .08);
                half leak = saturate((field.a-.22)*1.8 + fine.a*.53);
                half dirt = smoothstep(.25,.8, 1-dust + low*.17 + leak*.28);
                half edge = min(i.edge.x,min(i.edge.y,i.edge.z));
                half width = 1.5 + 3.4 * fine.r;
                half chips = saturate(i.paint.a*(fine.b+field.r*1.4-.53)) * (1-smoothstep(.0,width,edge));
                half split = saturate(field.g*1.23 + fine.g*.62);
                // Directional fibres and water streaks in place of stone fractures.
                split *= 1 - .62*timber - .81*metal - .66*growth - .95*cloth;
                split += timber*saturate((fine.a-.22)*2.9);
                half corrosion = saturate((.47-field.r)*3 + fine.g*.85 + leak*.58);
                half3 base = i.paint.rgb;
                half3 stain = lerp(half3(.41,.42,.28),half3(.63,.24,.10),metal);
                stain = lerp(stain,half3(.57,.17,.11),growth);
                stain = lerp(stain,half3(.56,.27,.15),timber);
                base *= lerp(half3(1,1,1),stain,dirt*.74);
                half3 oxide = half3(.46,.215,.082) * (.45+fine.r) * (.42+field.b);
                base = lerp(base,oxide,metal*smoothstep(.53,.86,corrosion)*.86);
                base *= 1 - cloth*(.17+fine.b*.24) - growth*leak*.26;
                base *= .91 + (field.r-.35)*.45 + (field.b-.5)*.62 + fine.b*.36;
                base *= 1 - saturate(split)*.83;
                base += half3(.33,.29,.215)*chips*(1-dirt*.72)*(1-split);
                // Broken oily highlights only on the wet patches. The dry
                // mineral crust and absorbent timber stay comparatively matte.
                half wet = smoothstep(.45,.94, leak + field.r*.38 + growth*.21 + low*.22);
                half gloss = saturate(.05 + wet*.72 + metal*(.53-corrosion*.5) + growth*.12 - timber*.22 - cloth*.6);
                half spec = i.light.y*i.light.y;
                spec *= spec;
                spec *= spec;
                half highlight = spec*spec + i.light.z*.45 + low*i.light.w*.19;
                base += half3(.62,.69,.66)*highlight*gloss*saturate(1-split)*(.28+fine.b);
                return half4(saturate(base + .1*base*(1-base)),1);
            }
            ENDHLSL
        }
    }
}
