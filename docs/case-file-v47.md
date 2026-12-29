# HAUNT v47 · tools, pickups and gear

Open [the comparison viewer](case-file-v47.html) alongside its five PNGs. The two sides are Unity renders at the same angle and lighting, with the new material switch off and on. The inventory view contains every weathered prop. The larger highlights and bag views are examples.

## What changed

The same object keeps its scratches when picked up, carried, displayed for sale or rotated in the bag. The shared material samples v46's packed patina in mesh coordinates. The projection blends three directions around curved handles. Each object gets a repeatable offset based on its model name, so items that share a model also share the same finish.

- Bare metal picks up broken oxide patches and chalky scuffs. Wood streaks follow the length of the grain. Cloth, glass, paper and food have separate wear strengths.
- Bright paint and printed details get more variation in brightness and less brown staining. The shader protects saturated areas even on otherwise neutral tools.
- The 364 inventory IDs use 234 distinct sculpts. Including profession gear and other scene props brings the total to 342. Bag rendering covers another 62 handles and 26 linings.
- Skin, hair, character outfits, animals and the merchant keep their original materials. Older clients that rely on the PC's pre-rendered portrait layers still get the original pictures. Current phones supply their own rendered portraits.

## Verification

On Unity's D3D11 editor renderer, every one of the 342 before/after pairs at 192 × 192 had changed surface pixels and identical alpha. For 320 models with more than 50 vivid pixels, total RGB chroma in the sampled pixels retained 99.1% of its original value. Mean absolute hue change was about 0.6°. The sample uses original alpha above 220 and bright-to-dark channel spread of at least 80 out of 255. The retention number is an aggregate across the sample, not a guarantee for each pixel.

The standard EditMode suite compares 12 tools and checks the bag renderer separately. For complete capture, set `HAUNT_ITEM_CAPTURE` to an output directory and `HAUNT_BAG_WEAR_CAPTURE` to a PNG path in an existing directory, then run EditMode with graphics enabled. The capture test checks every model for surface changes, silhouette changes and excessive loss of vivid colour. The PNG sheets follow the order in the corresponding text files. Keep the viewer lists in sync if that order changes.

## Phone check

Start the Case File host and install v47 from its download link. Inspect the red medical kit and yellow radio against a dark room, then look at the wrench in the shop and the bag. Lift a bright item and confirm the marks move with it. Check that a wall-mounted item remains correctly clipped and that a busy bag scrolls smoothly after the phone warms up. The shader adds three filtered texture reads to weathered surfaces. Editor renders do not establish thermal performance or AR depth on a phone.
