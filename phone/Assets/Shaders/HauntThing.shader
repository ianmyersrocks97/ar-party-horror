// Items, clothes, heads and gear: one baked picture, lit by the phone's torch like the monsters, but brighter so colours read.
// Optional HAUNT_FACE projects an aligned selfie photo across the front of a 3D head model using its measured anatomy.
Shader "Hidden/Haunt/Thing"
{
    Properties
    {
        _Skin ("Skin", 2D) = "grey" {}
        _Patina ("Surface wear", 2D) = "gray" {}
        _ItemWear ("Strength, material, colour retention, offset", Vector) = (0,0,0,0)
        _Mask ("Red: skin, green: painted hair", 2D) = "white" {}
        _FaceTex ("Aligned Selfie Face", 2D) = "black" {}
        _Tone ("New skin colour, alpha 1 = use it", Color) = (0,0,0,0)
        _ToneWas ("Painted skin colour", Color) = (1,1,1,1)
        _Hair ("New hair colour, alpha 1 = use it", Color) = (0,0,0,0)
        _HairWas ("Painted hair colour", Color) = (1,1,1,1)
        _Cut ("Nothing above this height", Float) = 100000
        _FaceBounds ("x:eyeY y:chinY z:halfW w:frontZ", Vector) = (0, -0.5, 0.5, 0)
        _FaceUv ("x:eyeUvY y:chinUvY z:halfU w:blend", Vector) = (0.56, 0.22, 0.27, 0)
        _FaceHorror ("x:eyeDarken y:desat z:warp w:time", Vector) = (0, 0, 0, 0)
        _FaceMouth ("Lip-sync mouth open 0..1", Range(0, 1)) = 0
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile_local _ HAUNT_WALL
            #pragma multi_compile_local _ HAUNT_FACE HAUNT_ITEM_WEAR
            #pragma multi_compile_local _ HAUNT_HOLLOW
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "HauntWall.hlsl"
            #include "HauntPropRestyle.hlsl"
            #ifdef HAUNT_ITEM_WEAR
            #include "ItemWear.hlsl"
            #endif

            TEXTURE2D(_Skin); SAMPLER(sampler_Skin); TEXTURE2D(_Mask); TEXTURE2D(_FaceTex);
            CBUFFER_START(UnityPerMaterial)
            float4 _Skin_ST;
            float4 _ItemWear;
            half4 _Tone, _ToneWas, _Hair, _HairWas;
            float _Cut;
            float4 _FaceBounds;
            float4 _FaceUv;
            float4 _FaceHorror;
            float _FaceMouth;
            HAUNT_WALL_VARS
            CBUFFER_END

            // The real room, same as HauntMonster.shader (RoomLight.cs). Zero means normally lit.
            float4 _HauntRoom;     // rgb: light colour and level minus one   w: fog per metre
            float4 _HauntLamp;     // xyz: direction the strongest real light travels   w: strength

            struct Attributes { float3 p : POSITION; float3 n : NORMAL; float2 uv : TEXCOORD0; };
            struct Varyings
            {
                float4 hcs : SV_POSITION;
                float2 uv : TEXCOORD0;
                float3 ws : TEXCOORD1;
                float3 n : TEXCOORD2;
                float3 os : TEXCOORD3;
                float3 nOS : TEXCOORD4;
            };

            // Same paint, other colour: the light and dark of the picture stay, half of its hue differences too.
            half3 Recolour(half3 base, half3 was, half3 now)
            {
                half3 ratio = base / max(was, 0.02);
                half grey = dot(base, half3(0.3, 0.59, 0.11)) / max(dot(was, half3(0.3, 0.59, 0.11)), 0.02);
                return now * pow(max(lerp(ratio, grey.xxx, 0.5), 0.001), 0.85);
            }

            Varyings vert(Attributes i)
            {
                Varyings o;
                o.os = i.p;
                o.nOS = i.n;
                o.ws = TransformObjectToWorld(i.p);
                o.hcs = TransformWorldToHClip(o.ws);
                o.n = TransformObjectToWorldNormal(i.n);
                o.uv = i.uv;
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
            #ifdef HAUNT_HOLLOW
                // Hollow-Face optical illusion: keep only the front face shell's concave back side
                // so paired with Cull Off + viewer-facing normal flip it appears convex and follows gaze.
                float3 vHollow = normalize(GetCameraPositionWS() - i.ws);
                clip(i.nOS.z - 0.05);
                clip(-dot(normalize(i.n), vHollow));
            #endif
                half4 paint = SAMPLE_TEXTURE2D(_Skin, sampler_Skin, i.uv);
                clip(min(paint.a - 0.4, _Cut - i.ws.y));
                half3 base = paint.rgb;
            #ifdef HAUNT_ITEM_WEAR
                base = HauntItemWear(base,i.os,SafeNormalize(i.nOS),_ItemWear);
            #endif
                half2 mask = SAMPLE_TEXTURE2D(_Mask, sampler_Skin, i.uv).rg;
                base = lerp(base, Recolour(base, _ToneWas.rgb, _Tone.rgb), mask.r * _Tone.a);
                base = lerp(base, Recolour(base, _HairWas.rgb, _Hair.rgb), mask.g * _Hair.a);

            #ifdef HAUNT_FACE
                if (_FaceUv.w > 0.01)
                {
                    float3 nLocal = normalize(i.nOS);
                    float front = smoothstep(0.12, 0.62, nLocal.z);
                    float halfW = max(_FaceBounds.z, 0.01);
                    float spanY = max(_FaceBounds.x - _FaceBounds.y, 0.01);
                    float nx = i.os.x / halfW;
                    float ny = (i.os.y - _FaceBounds.y) / spanY;
                    float2 fuv = float2(0.5 + nx * _FaceUv.z, lerp(_FaceUv.y, _FaceUv.x, ny));
                    // Subtle horror distortion & amplitude lip-sync jaw shift around the mouth/cheeks.
                    float mouthY = _FaceUv.y + (_FaceUv.x - _FaceUv.y) * 0.35;
                    float dyMouth = fuv.y - mouthY;
                    float mouthDist = length(float2(fuv.x - 0.5, dyMouth * 1.8));
                    float mouthMask = exp(-mouthDist * mouthDist * 45.0);
                    fuv.y += _FaceHorror.z * 0.035 * mouthMask * (0.6 + 0.4 * sin(_FaceHorror.w * 2.3));
                    float mouthOpen = saturate(_FaceMouth);
                    fuv.y -= mouthOpen * 0.045 * mouthMask * (dyMouth / (abs(dyMouth) + 0.035));
                    float inBounds = step(0.02, fuv.x) * step(fuv.x, 0.98) * step(0.02, fuv.y) * step(fuv.y, 0.98);
                    float2 oval = float2(nx * 0.92, (ny - 0.62) * 0.95);
                    float ovalMask = 1.0 - smoothstep(0.72, 1.08, length(oval));
                    float blend = front * ovalMask * inBounds * _FaceUv.w * (1.0 - mask.g * 0.85);
                    half3 faceCol = SAMPLE_TEXTURE2D(_FaceTex, sampler_Skin, saturate(fuv)).rgb;
                    float2 mouthCav = float2((fuv.x - 0.5) / max(_FaceUv.z * 0.42, 0.04), dyMouth / max(0.012 + mouthOpen * 0.042, 0.012));
                    float cavity = mouthOpen * exp(-dot(mouthCav, mouthCav) * 2.2);
                    faceCol *= 1.0 - saturate(cavity * 0.85);
                    // Hollow darkened eye sockets when _FaceHorror.x > 0.
                    float2 eL = (fuv - float2(0.5 - _FaceUv.z * 0.44, _FaceUv.x)) * float2(1.0, 1.45);
                    float2 eR = (fuv - float2(0.5 + _FaceUv.z * 0.44, _FaceUv.x)) * float2(1.0, 1.45);
                    float eyes = exp(-dot(eL, eL) * 420.0) + exp(-dot(eR, eR) * 420.0);
                    faceCol *= 1.0 - saturate(eyes * 0.92 * _FaceHorror.x);
                    half faceLuma = dot(faceCol, half3(0.299, 0.587, 0.114));
                    faceCol = lerp(faceCol, faceLuma.xxx * half3(0.82, 0.88, 0.94), _FaceHorror.y);
                    base = lerp(base, faceCol, blend);
                }
            #endif

                float3 view = normalize(GetCameraPositionWS() - i.ws);
                if (unity_OrthoParams.w > 0.5) view = UNITY_MATRIX_V[2].xyz;
                float3 n = normalize(i.n);
                if (dot(n, view) < 0.0) n = -n; // both sides lit alike: no dark flecks where the surface turns away
                float3 torch = normalize(view + UNITY_MATRIX_V[1].xyz * 0.6 - UNITY_MATRIX_V[0].xyz * 0.5);
                half lit = saturate(dot(n, torch));
                half3 col = base * (0.42 + 0.78 * lit);
                col += pow(saturate(dot(n, normalize(torch + view))), 40.0) * 0.12;
                col += pow(1.0 - saturate(dot(n, view)), 4.0) * half3(0.10, 0.12, 0.15);
                float inRoom = 1.0 - unity_OrthoParams.w;   // card and icon photos (flat camera) stay normally lit
                col += base * saturate(dot(n, -_HauntLamp.xyz)) * _HauntLamp.w * inRoom;
                col *= 1.0 + _HauntRoom.rgb * inRoom;
                col = lerp(half3(0.035, 0.040, 0.045), col, exp(-_HauntRoom.w * inRoom * length(GetCameraPositionWS() - i.ws)));
            #ifndef HAUNT_FACE
                // The chosen style. Never on a player's own face, nor on card and icon photos.
                UNITY_BRANCH if (max(_HauntPropMode, _HauntRipple.y) > 0.5 && inRoom > 0.5) col = HauntPropRestyle(col, base, i.os, i.nOS, i.ws, n, view, i.hcs.xy);
            #endif
            #ifdef HAUNT_WALL
                col += base * half3(0.42, 0.26, 0.12);   // the little light in the cabinet
            #endif
                return half4(col, 1.0);
            }
            ENDHLSL
        }
    }
}
