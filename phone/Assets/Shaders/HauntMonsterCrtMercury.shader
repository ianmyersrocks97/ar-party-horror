// ShaderLab wrapper for HauntMonsterCrtMercury.hlsl. Same pass state and keywords as Hidden/Haunt/Monster.
// Every variable is a property here for the reasons given in HauntMonsterKnit.shader.
Shader "Hidden/Haunt/MonsterCrtMercury"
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
        _MercuryFlow ("Skin to metal", Range(0,1)) = 0.75
        _MercuryWave ("Ripple height (m)", Float) = 0.012
        _Phosphor ("Tube colour, alpha is strength", Color) = (0.45,1,0.62,0.35)
        _PhosphorLine ("Line darkness", Range(0,0.35)) = 0.18
        _PhosphorPitch ("Real pixels per line", Float) = 5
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
            #include "HauntMonsterCrtMercury.hlsl"
            ENDHLSL
        }
    }
}
