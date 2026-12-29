Shader "Hidden/Haunt/VisualSuite/WizardEnergy"
{
    Properties
    {
        [HDR] _Tint ("Tint", Color) = (1,1,1,1)
        _Clock ("Local clock", Float) = 0
        _Fade ("Fade", Range(0,1)) = 1
        _Effect ("Effect", Float) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Blend One One
            ColorMask RGB
            Cull Off
            ZWrite Off
            HLSLPROGRAM
            #pragma target 3.0
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float4 _Tint;
                float _Clock;
                float _Fade;
                float _Effect;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float2 uv : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv : TEXCOORD0;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            Varyings Vert(Attributes input)
            {
                Varyings output = (Varyings)0;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
                output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
                output.uv = input.uv;
                return output;
            }

            float Noise(float2 uv)
            {
                float2 cell = floor(uv);
                float2 fraction = frac(uv);
                fraction = fraction * fraction * (3.0 - 2.0 * fraction);
                float4 seeds = frac(sin(dot(cell, float2(12.9898, 78.233)) +
                    float4(0.0, 12.9898, 78.233, 91.2228)) * 43758.5453);
                return lerp(lerp(seeds.x, seeds.y, fraction.x),
                    lerp(seeds.z, seeds.w, fraction.x), fraction.y);
            }

            half4 Frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                float2 p = input.uv * 2.0 - 1.0;
                float radius = length(p);
                float power;
                half3 tint = _Tint.rgb;
                if (_Effect < .5)
                {
                    float flow = Noise(float2(input.uv.x * 14.0 - _Clock * 5.0, input.uv.y * 2.0));
                    float thread = abs(p.y + (flow - .5) * .17);
                    float halo = saturate(1.0 - thread);
                    float core = saturate(1.0 - thread * 6.0);
                    float ends = .72 + .28 * smoothstep(0, .04, input.uv.x);
                    tint = lerp(half3(.42h, .04h, 1.0h), tint, saturate(flow * 1.44 - .26));
                    tint = lerp(tint, half3(1.3h, 1.3h, 1.3h), core);
                    power = (halo * halo * (.14 + flow * .31) + core * .89) * ends;
                }
                else if (_Effect < 1.5)
                {
                    float jitter = Noise(p * 11.0 + _Clock * .8) * .055;
                    float ring = abs(radius + jitter - .72);
                    power = (1.0 - smoothstep(0.0, .14, ring)) * (.34 + .66 * Noise(p * 18.0 - _Clock * 3.0));
                    power += (1.0 - smoothstep(0.0, .025, ring)) * .55;
                }
                else if (_Effect < 2.5)
                {
                    float angle = atan2(p.y, p.x) / 6.2831853;
                    float spokes = angle * 9.0 + Noise(float2(radius * 7.0, angle * 4.0)) * .31;
                    float cracks = 1.0 - smoothstep(.012, .063, abs(frac(spokes) - .5));
                    float forks = 1.0 - smoothstep(.012, .045, abs(frac(spokes + radius * .86) - .5));
                    power = (cracks + forks * smoothstep(.15, .5, radius) * .55) *
                        (1.0 - smoothstep(.23, .95, radius)) * smoothstep(.03, .14, radius);
                }
                else if (_Effect < 3.5)
                {
                    float halo = saturate(1.0 - radius);
                    float core = halo * halo;
                    float rays = saturate(1.0 - min(abs(p.x), abs(p.y)) * 21.0) * halo;
                    power = core * core * 1.6 + rays * .65;
                }
                else if (_Effect < 4.5)
                {
                    float2 grid = abs(frac(input.uv * 9.0) - .5);
                    float outline = max(abs(p.x), abs(p.y));
                    power = .028 + .24 * smoothstep(.45, .49, max(grid.x, grid.y)) +
                        .32 * smoothstep(.86, .99, outline);
                }
                else
                {
                    float cloud = Noise(p * 7.0 - float2(0.0, _Clock * 2.4));
                    float ring = 1.0 - smoothstep(0.0, .32, abs(radius - .53));
                    power = ring * cloud * cloud * .52;
                }
                return half4(tint * power * _Fade, 0);
            }
            ENDHLSL
        }
    }
}
