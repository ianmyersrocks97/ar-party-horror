// ShaderLab wrapper for HauntMonsterBayerAscii.hlsl. Same pass state and keywords as Hidden/Haunt/Monster.
// Every variable is a property here for the reasons given in HauntMonsterKnit.shader.
Shader "Hidden/Haunt/MonsterBayerAscii"
{
    Properties
    {
        _Skin ("Skin", 2D) = "grey" {}
        _Tint ("Tint", Color) = (1,1,1,1)
        _Eye ("Eye glow", Color) = (1,0.15,0.03,1)
        [HideInInspector] _Tile ("", Float) = 0
        [HideInInspector] _Wet ("", Float) = 0
        [HideInInspector] _Gore ("", Float) = 0
        [HideInInspector] _Height ("", Float) = 1
        [HideInInspector] _Flap ("", Float) = 0
        [HideInInspector] _Writhe ("", Float) = 0
        [HideInInspector] _Scuttle ("", Float) = 0
        [HideInInspector] _Reaction ("", Vector) = (0,0,0,0)
        [HideInInspector] _Age ("", Float) = 0
        [HideInInspector] _Seed ("", Float) = 0
        [HideInInspector] _Form ("", Float) = 0
        [HideInInspector] _Slump ("", Float) = 0
        [HideInInspector] _Alert ("", Float) = 0
        [HideInInspector] _Veiled ("", Float) = 0
        [HideInInspector] _Posture ("", Vector) = (0,0,0,0)
        [HideInInspector] _WallAt ("", Vector) = (0,0,0,0)
        [HideInInspector] _WallN ("", Vector) = (0,0,0,0)
        [HideInInspector] _WallX ("", Vector) = (0,0,0,0)
        [HideInInspector] _WallY ("", Vector) = (0,0,0,0)
        _EyeStyle ("Eyes: 0 glow 1 button 2 peg 3 painted", Float) = 0
        _EyeInflate ("Eye growth (m)", Float) = 0
        _EyeToy ("Toy eye colour", Color) = (0.10,0.12,0.20,1)
        _SkinDye ("Clean skin colour, alpha is strength", Color) = (0.85,0.78,0.68,0)
        _GlyphMode ("0 halftone 1 wireframe 2 ferro characters", Float) = 0
        _GlyphScale ("Characters per model metre", Float) = 22
        _GlyphHz ("Character changes per second", Range(0,3)) = 1
        _DotPixel ("Real pixels per dot", Float) = 3
        _InkLow ("Dark ink", Color) = (0.02,0.04,0.03,1)
        _InkHigh ("Light ink", Color) = (0.79,1,0.85,1)
        _InkHue ("Monster's own colour", Range(0,1)) = 0
        _FerroSpike ("Tallest spike (model m)", Float) = 0
        _FerroScale ("Spikes per model metre", Float) = 14
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            Name "HauntMonster"
            Tags { "LightMode" = "UniversalForward" }
            ZWrite On
            ZTest LEqual
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile_local _ HAUNT_WALL
            #pragma multi_compile_local _ HAUNT_SKINNED
            #include "HauntMonsterBayerAscii.hlsl"
            ENDHLSL
        }
    }
}
