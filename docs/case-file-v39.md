# HAUNT v39 · TV and apothecary pilot

Run `Start Haunt Case File.cmd` on the PC for Werewolf, or run
`"Start Haunt Case File.cmd" scarecrow` for Scarecrow. Use the compiled host
(`npm run build` in `host` after a source change). Leave port 3100 free.
The standard launcher and its phone download stay separate.

## Set up the room

1. Open [the console](http://localhost:3100/host) on the PC. Connect the phones
   to the same LAN and use the printed v39 download link. Join the same room.
2. Scan the floor on the lead phone. Open [TV setup](http://localhost:3100/tv)
   on the host PC and move that window onto the TV. Measure the distance between
   the gold ticks with a ruler. Set it to exactly 22 cm and lock the picture.
3. Tap **ROOM READY** on the lead and aim at the entire crow from about an arm's
   length. Use **JOIN ROOM** or **ROOM READY** on the others. The crow stays still
   so late arrivals can line up. The adjacent QR points to the LAN host.
4. Once the waiting phones align, the QR turns into a voxel skull. If someone
   can't align, select **Allow remaining phones in 2D** on the PC. This leaves
   their shop in 2D. A solo lead can trigger the change immediately. Use
   **Show join code** for anyone who arrives later.
5. During either break, go from **CASE FILE** to **SHOP**, then **3D SHOP**.
   Point at the crow to see the counter. Browse the stock on the phone and
   check the price before buying. The two views share coins and inventory.

If the TV moves or the window changes size, reset and measure again in the lobby.
If alignment drifts, try **Line up again** during a break. If tracking, network
or thermal checks fail, keep shopping in 2D. The entire case works without a TV.
Set `HAUNT_TV=0` before launching to disable TV routes. Set
`HAUNT_MOTIONBRICKS=0` to use the offline animation bank. The pilot prefers
the local MotionBricks copy under `%LOCALAPPDATA%\Haunt\motionbricks` if present.

## Physical acceptance pass

- Align two phones and compare the same room point 3 m from the TV. Aim for
  disagreement below 10 cm. Repeat off-axis and check the far wall.
- Check the kiosk and item at 1 m and 2 m, straight on and at an angle.
  Look for holes, a reversed model, text overlap and incorrect hand occlusion.
- Briefly cover a camera and interrupt Wi-Fi on the other phone during round one.
  Check that each can recover. Buy once per view and confirm one charge per order.
- Test pause, STOP, skip and a late arrival. Check the second break after a
  warm round, including frame pacing, thermal fallback and 2D access.
- Repeat with the other haunt and with the TV disabled.
