Shader "Hidden/Haunt/EchoFigure"
{
    Properties { _Fade("Presence", Range(0,1)) = 1 }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="TransparentCutout" "Queue"="AlphaTest" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off ZWrite On ZTest LEqual
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            CBUFFER_START(UnityPerMaterial)
            float _Fade;
            float _Floor;
            CBUFFER_END
            struct Varyings { float4 pos:SV_POSITION; half3 col:COLOR; float3 world:TEXCOORD0; };
            Varyings vert(float4 p:POSITION, half4 tint:COLOR)
            {
                Varyings o;
                o.world = TransformObjectToWorld(p.xyz);
                o.pos = TransformWorldToHClip(o.world);
                o.col = tint.rgb;
                return o;
            }
            half4 frag(Varyings i):SV_Target
            {
                clip(i.world.y - _Floor);
                // Screen-door transparency preserves depth ordering on the limbs.
                float grain = frac(52.982 * frac(dot(floor(i.pos.xy),float2(.06711056,.00583715))));
                clip(.78 * _Fade - grain - .001);
                float3 n = normalize(cross(ddx(i.world),ddy(i.world)));
                half edge = 1 - saturate(abs(dot(n, normalize(_WorldSpaceCameraPos.xyz-i.world))));
                half stripe = .9 + .1 * sin(i.world.y * 145);
                return half4((i.col + half3(.12,.31,.32)*edge*edge + half3(.012,.021,.03))*stripe,1);
            }
            ENDHLSL
        }
    }
}
