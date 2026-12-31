// ShaderLab wrapper for HauntMonsterToyBlock.hlsl. Same pass state and keywords as Hidden/Haunt/Monster.
// Every variable is a property here for the reasons given in HauntMonsterKnit.shader.
Shader "Hidden/Haunt/MonsterToyBlock"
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
        _BlockSize ("Width, height ratio, chamfer ratio", Vector) = (0.1,1,0.12,0)
        _BlockBaked ("1 for a baked block mesh", Float) = 0
        _BlockFinish ("0 painted wood 1 matte foam 2 satin plastic", Float) = 0
        _BlockPaints ("Paints in use", Float) = 8
        _Paint0 ("Paint 0", Color) = (0.906,0.604,0.651,1)
        _Paint1 ("Paint 1", Color) = (0.965,0.867,0.706,1)
        _Paint2 ("Paint 2", Color) = (0.663,0.820,0.698,1)
        _Paint3 ("Paint 3", Color) = (0.612,0.753,0.863,1)
        _Paint4 ("Paint 4", Color) = (0.784,0.694,0.863,1)
        _Paint5 ("Paint 5", Color) = (0.937,0.910,0.839,1)
        _Paint6 ("Paint 6", Color) = (0.824,0.608,0.463,1)
        _Paint7 ("Paint 7", Color) = (0.498,0.627,0.576,1)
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
            #include "HauntMonsterToyBlock.hlsl"
            ENDHLSL
        }
    }
}
