// Pre-opaque depth-writing occlusion matte matching HauntMasterTriplanarWall vertex displacement.
Shader "Hidden/Haunt/MasterWallDepth"
{
    Properties
    {
        _HauntIntensity ("Haunt Intensity", Range(0, 1)) = 0.15
        _VertexBreatheAmp ("Vertex Breathe Amp", Range(0, 0.1)) = 0.008
        _BreatheMultiplier ("Breathe Multiplier", Range(0.0, 3.0)) = 1.0
        _CeilingHeight ("Ceiling Height", Float) = 2.6
    }

    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry-10" "RenderPipeline" = "UniversalPipeline" }

        Pass
        {
            Name "HauntMasterWallDepthForward"
            Tags { "LightMode" = "UniversalForward" }
            ColorMask 0
            ZWrite On
            ZTest LEqual
            Cull Back

            HLSLPROGRAM
            #pragma vertex vertDepth
            #pragma fragment fragDepth
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            float _HauntKidMode;

            CBUFFER_START(UnityPerMaterial)
            float _HauntIntensity;
            float _VertexBreatheAmp;
            float _BreatheMultiplier;
            float _CeilingHeight;
            CBUFFER_END

            struct Attr { float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv2 : TEXCOORD1; };
            struct Vary { float4 positionHCS : SV_POSITION; };

            Vary vertDepth(Attr i)
            {
                Vary o;
                float3 posWS = TransformObjectToWorld(i.positionOS.xyz);
                float3 normalWS = normalize(TransformObjectToWorldNormal(i.normalOS));
                float heightRatio = saturate(i.uv2.y);
                float motionGate = step(0.01, _BreatheMultiplier) * step(_HauntKidMode, 0.5);
                float breatheMask = smoothstep(0.50, 0.90, _HauntIntensity) * motionGate;
                float wave = sin(_Time.y * 1.35 + posWS.x * 1.7 + posWS.z * 1.7);
                posWS += normalWS * (wave * _VertexBreatheAmp * _BreatheMultiplier * breatheMask);
                float sag = smoothstep(0.75, 1.0, heightRatio) * smoothstep(0.75, 1.0, _HauntIntensity) * 0.06 * motionGate;
                posWS.y -= sag * (0.65 + 0.35 * cos(_Time.y * 0.9 + posWS.x * 2.1 - posWS.z * 1.9));
                o.positionHCS = TransformWorldToHClip(posWS);
                return o;
            }

            half4 fragDepth(Vary i) : SV_Target { return 0; }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode" = "DepthOnly" }
            ColorMask 0
            ZWrite On
            ZTest LEqual
            Cull Back

            HLSLPROGRAM
            #pragma vertex vertDepth
            #pragma fragment fragDepth
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            float _HauntKidMode;

            CBUFFER_START(UnityPerMaterial)
            float _HauntIntensity;
            float _VertexBreatheAmp;
            float _BreatheMultiplier;
            float _CeilingHeight;
            CBUFFER_END

            struct Attr { float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv2 : TEXCOORD1; };
            struct Vary { float4 positionHCS : SV_POSITION; };

            Vary vertDepth(Attr i)
            {
                Vary o;
                float3 posWS = TransformObjectToWorld(i.positionOS.xyz);
                float3 normalWS = normalize(TransformObjectToWorldNormal(i.normalOS));
                float heightRatio = saturate(i.uv2.y);
                float motionGate = step(0.01, _BreatheMultiplier) * step(_HauntKidMode, 0.5);
                float breatheMask = smoothstep(0.50, 0.90, _HauntIntensity) * motionGate;
                float wave = sin(_Time.y * 1.35 + posWS.x * 1.7 + posWS.z * 1.7);
                posWS += normalWS * (wave * _VertexBreatheAmp * _BreatheMultiplier * breatheMask);
                float sag = smoothstep(0.75, 1.0, heightRatio) * smoothstep(0.75, 1.0, _HauntIntensity) * 0.06 * motionGate;
                posWS.y -= sag * (0.65 + 0.35 * cos(_Time.y * 0.9 + posWS.x * 2.1 - posWS.z * 1.9));
                o.positionHCS = TransformWorldToHClip(posWS);
                return o;
            }

            half4 fragDepth(Vary i) : SV_Target { return 0; }
            ENDHLSL
        }
    }
    Fallback Off
}
