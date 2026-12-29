Shader "Hidden/Haunt/GoreLimb"
{
    Properties
    {
        _Tissue ("Tissue normal + relief", 2D) = "gray" {}
        _Tint ("Albedo", Color) = (.39,.03,.045,1)
        _Rough ("Roughness", Range(.18,1)) = .26
        _Interior ("Cut", Float) = 0
        _Drop ("Droplet", Float) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry" }
        Pass
        {
            Cull Back
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            TEXTURE2D(_Tissue);
            SAMPLER(sampler_Tissue);
            CBUFFER_START(UnityPerMaterial)
                half4 _Tint;
                half _Rough, _Interior, _Drop;
            CBUFFER_END
            struct Varyings {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
                half3 normal : TEXCOORD1;
                half3 side : TEXCOORD2;
                half3 view : TEXCOORD3;
            };
            Varyings vert(float4 p : POSITION, float3 normal : NORMAL, float2 uv : TEXCOORD0)
            {
                Varyings o;
                float3 ws = TransformObjectToWorld(p.xyz);
                o.pos = TransformWorldToHClip(ws);
                o.view = GetWorldSpaceNormalizeViewDir(ws);
                o.normal = TransformObjectToWorldNormal(normal);
                o.side = TransformObjectToWorldDir(float3(1,0,0));
                o.uv = _Drop > .5 ? uv : (_Interior > .5 ? uv : p.xy * float2(9,4) + p.zz*3);
                return o;
            }
            half4 frag(Varyings i) : SV_Target
            {
                if (_Drop > .5)
                {
                    half2 q = i.uv*2-1;
                    half r = dot(q,q);
                    clip(1-r);
                    return half4(_Tint.rgb*(1-.53*r)+.25*saturate(1-8*length(q+half2(.21,.36))),1);
                }
                half4 tissue = SAMPLE_TEXTURE2D(_Tissue,sampler_Tissue,i.uv);
                half3 n = SafeNormalize(i.normal);
                half3 b = SafeNormalize(cross(n,i.side));
                half3 t = cross(b,n);
                half3 bump = tissue.xyz*2-1;
                n = SafeNormalize(n*bump.z + t*bump.x + b*bump.y);
                half3 v = SafeNormalize(i.view);
                // View-relative lantern for the AR rig. GGX distribution, Schlick
                // visibility and dielectric Fresnel, with a dark room fill.
                half3 l = SafeNormalize(v+half3(-.55,.73,.25));
                half3 h = SafeNormalize(l+v);
                float nh = saturate(dot(n,h));
                float nv = max(.01,saturate(dot(n,v)));
                float nl = saturate(dot(n,l));
                float alpha = _Rough*_Rough;
                float den = nh*nh*(alpha*alpha-1)+1;
                float d = alpha*alpha/max(.00001,PI*den*den);
                float k = (_Rough+1)*(_Rough+1)*.125;
                float vis = .25/((nv*(1-k)+k)*(nl*(1-k)+k));
                float f = .04+.96*pow(1-saturate(dot(h,v)),5);
                half3 diffuse = _Tint.rgb*(.55+.9*tissue.a);
                return half4(diffuse*(.34+.68*nl)+min(.82,d*f*vis*nl),1);
            }
            ENDHLSL
        }
    }
}
