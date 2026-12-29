#ifndef HAUNT_ITEM_WEAR_INCLUDED
#define HAUNT_ITEM_WEAR_INCLUDED

// Packed linear data shared with Case File scenery. No screen-space dirt:
// the wear follows a prop from the shelf into a hand or a pocket.
TEXTURE2D(_Patina);
SAMPLER(sampler_Patina);

half3 HauntItemWear(half3 base, float3 positionOS, half3 normalOS, float4 wear)
{
    if (wear.x <= 0) return base;
    half timber = saturate(1 - abs(wear.y - 1));
    half metal = saturate(1 - abs(wear.y - 3));
    half enamel = saturate(1 - abs(wear.y - 4));
    half cloth = saturate(1 - abs(wear.y - 5));
    half paper = saturate(1 - abs(wear.y - 6));
    half organic = saturate(1 - abs(wear.y - 7));

    // Blend three planes across round grips, no jumps at UV seams.
    half3 weight = normalOS*normalOS;
    weight *= weight;
    weight /= max(.0001h,weight.x+weight.y+weight.z);
    float3 p = positionOS * float3(1.19+timber*2.6,1.16-timber*.56,1.27+timber*2.4)
        + wear.w*float3(1.71,2.31,3.07);
    half4 f = SAMPLE_TEXTURE2D(_Patina,sampler_Patina,p.zy)*weight.x
            + SAMPLE_TEXTURE2D(_Patina,sampler_Patina,p.xz)*weight.y
            + SAMPLE_TEXTURE2D(_Patina,sampler_Patina,p.xy)*weight.z;
    // Damp runs, chalked high spots and pitting. Mips average the fine
    // pores away on small icons while the larger smears stay readable.
    half bright = max(base.r,max(base.g,base.b));
    half rangeRGB = bright - min(base.r,min(base.g,base.b));
    half chroma = smoothstep(.075,.32,rangeRGB);
    half preserve = max(chroma, (half)wear.z);
    half runs = smoothstep(.23,.65,f.a);
    half pits = saturate((f.g-.075)*1.72);
    half grime = smoothstep(.34,.86,1-f.r + runs*.29 + (1-bright)*.1);
    half grain = (f.b-.5)*.52;
    half cut = pits * (.48-.33*metal-.28*cloth-.18*paper-.27*enamel-.17*organic);
    half porous = saturate(grime*.68 + runs*.29 + cut*.7);
    half soil = saturate(grime*.38 + runs*.23 + cut - grain - (f.r-.52)*.45);
    // Bright paint gets the same map, primarily as value variations.
    // Keep the weakest channel from picking up an opaque sepia wash.
    half3 tint = lerp(half3(.88,.82,.68),half3(.97,.67,.45),timber+paper);
    tint = lerp(tint,half3(.89,.69,.47),organic);
    half3 result = base * lerp(half3(1,1,1),tint,porous*(1-preserve));
    result *= 1-soil*lerp(.90,.37,preserve);
    half oxide = metal*smoothstep(.50,.91,porous+f.g*.28);
    half3 rust = half3(.49,.241,.096)*(.35+f.b*.8);
    result = lerp(result,rust,oxide*.84*(1-preserve));
    half chalk = smoothstep(.61,.91,f.r+.13*f.b) * (.095+.16*metal+.12*enamel);
    half sheen = saturate(.64 + .45*f.r + grain*.46);
    result += (1-bright)*chalk*lerp(half3(.97,.93,.83),base,preserve);
    result += base * (.12*sheen + grain*.49) * (1-soil);
    // Bound the colour gain uniformly so saturated channels never clip separately.
    result /= max(1.0h,max(result.r,max(result.g,result.b)));
    return lerp(base, result, saturate(wear.x));
}
#endif
