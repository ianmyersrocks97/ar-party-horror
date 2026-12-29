#ifndef HAUNT_VISUAL_COMMON
#define HAUNT_VISUAL_COMMON

#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"

float HauntEyeDepth(float deviceDepth)
{
    if (unity_OrthoParams.w > 0.5)
    {
        #if UNITY_REVERSED_Z
            deviceDepth = 1.0 - deviceDepth;
        #endif
        return lerp(_ProjectionParams.y, _ProjectionParams.z, deviceDepth);
    }

    return LinearEyeDepth(deviceDepth, _ZBufferParams);
}

bool HauntHasSceneDepth(float deviceDepth)
{
    #if UNITY_REVERSED_Z
        return deviceDepth > 0.000001;
    #else
        return deviceDepth < 0.999999;
    #endif
}

float3 HauntWorldPosition(float2 uv, float deviceDepth)
{
    #if !UNITY_REVERSED_Z
        deviceDepth = lerp(UNITY_NEAR_CLIP_VALUE, 1.0, deviceDepth);
    #endif
    return ComputeWorldSpacePosition(uv, deviceDepth, UNITY_MATRIX_I_VP);
}

float2 HauntSignNotZero(float2 value)
{
    return float2(value.x >= 0.0 ? 1.0 : -1.0, value.y >= 0.0 ? 1.0 : -1.0);
}

float2 HauntPackNormal(float3 unitNormal)
{
    float3 normal = unitNormal / max(0.0001, dot(abs(unitNormal), 1.0));
    float2 packed = normal.z >= 0.0 ? normal.xy : (1.0 - abs(normal.yx)) * HauntSignNotZero(normal.xy);
    return packed * 0.5 + 0.5;
}

float3 HauntUnpackNormal(float2 packed)
{
    float2 uv = packed * 2.0 - 1.0;
    float3 normal = float3(uv, 1.0 - abs(uv.x) - abs(uv.y));
    normal.xy += HauntSignNotZero(normal.xy) * min(normal.z, 0.0);
    return normalize(normal);
}

float HauntHash(float2 p)
{
    float3 q = frac(float3(p.xyx) * float3(0.1031, 0.11369, 0.13787));
    q += dot(q, q.yzx + 19.19);
    return frac((q.x + q.y) * q.z);
}

#endif
