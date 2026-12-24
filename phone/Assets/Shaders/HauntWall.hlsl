// Things that sit in a real wall. The camera's own depth picture is a few centimetres off, so the wall is not left to it: everything
// is cut off exactly at the wall's plane, and drawn as if it stood 25 cm nearer. A person in front still covers it.
//   _WallAt  xyz a point on the wall, w: 1 = comes out of the wall, 2 = is seen through an opening in it
//   _WallN   xyz into the room         _WallX, _WallY  xyz sideways and up, w half the opening
#ifndef HAUNT_WALL_INCLUDED
#define HAUNT_WALL_INCLUDED

#define HAUNT_WALL_VARS float4 _WallAt, _WallN, _WallX, _WallY;

float HauntWallCut(float3 ws, float4 at, float3 n, float4 x, float4 y)
{
    float3 eye = GetCameraPositionWS(), way = ws - eye;
    float depth = dot(ws - at.xyz, n);
    float3 stand = ws;
    if (at.w < 1.5) clip(depth);
    else if (depth < 0.0)
    {
        float3 on = eye + way * (dot(at.xyz - eye, n) / min(dot(way, n), -0.0001));
        float3 q = on - at.xyz;
        clip(float2(x.w - abs(dot(q, x.xyz)), y.w - abs(dot(q, y.xyz))));
        stand = on + (ws - on) * 0.03;   // keeps its order, but stays in front of the real wall
    }
    float range = length(stand - eye);
    stand = eye + (stand - eye) * (max(range - 0.25, range * 0.5) / range);
    float4 cs = TransformWorldToHClip(stand);
    float z = cs.z / cs.w;
#if !UNITY_REVERSED_Z
    z = z * 0.5 + 0.5;
#endif
    return z;
}
#endif
