Shader "Hidden/Haunt/FlashShadow"
{
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Cull Off
            ZWrite On
            ZTest LEqual
            ColorMask R
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            float4x4 _HauntWorldToLamp;
            float4x4 _HauntLampToClip;
            float4 _HauntLampPose; // static sculpt height, slump, crouch, sway
            float4 _HauntLampReaction;
            struct ShadowPoint { float4 positionCS : SV_POSITION; float distance : TEXCOORD0; };
            ShadowPoint vert(float3 p : POSITION)
            {
                // Skinned geometry already has the animated pose. Static sculpts
                // animate in the vertex stage, so include their major posture changes.
                if (_HauntLampPose.x > 0)
                {
                    float height = _HauntLampPose.x;
                    float h = saturate(p.y/height);
                    p.y *= 1.0-_HauntLampPose.z*.34;
                    p.z += _HauntLampPose.z*.14*height*smoothstep(.25,.75,h);
                    p.z += height*smoothstep(.12,.82,h)*(.16*_HauntLampReaction.x-.105*_HauntLampReaction.y);
                    p.y -= height*h*(.09*_HauntLampReaction.z+.045*_HauntLampReaction.y);
                    p.x += height*h*h*_HauntLampPose.w;
                    float s,c;
                    sincos(-_HauntLampPose.y*.8*smoothstep(.30,.58,h),s,c);
                    float hip = .42*height;
                    p.zy = mul(float2x2(c,-s,s,c),float2(p.z,p.y-hip)) + float2(0,hip-.04*height*_HauntLampPose.y*h);
                }
                float3 lamp=mul(_HauntWorldToLamp,float4(TransformObjectToWorld(p),1)).xyz;
                ShadowPoint o;
                o.positionCS=mul(_HauntLampToClip,float4(lamp,1));
                o.distance=lamp.z/8.0;
                return o;
            }
            half frag(ShadowPoint i) : SV_Target { return saturate(i.distance); }
            ENDHLSL
        }
    }
}
