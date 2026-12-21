---
visibility: public
title: Haunts and finales
system_id: haunts-finales
---
# Haunts and finales

## LAN campaigns

The lobby offers 23 haunts with preparation, three rounds and breathers. The host can change the selection in the lobby. These are the names shown by the operator console, in display order.

- Minotaur, Dracula, Queen and Talos
- Golem, Drowned, Clown and Werewolf
- Cerberus, Fairy Queen, Demon Lord and Jotunn Troll
- Guardian Wakes, The Flood, Hulking Brute and Speak the Name
- La Llorona, Leviathan, Reptilian Hunter and The Darkness
- Pharaoh, Mech and The Hanged

The four before La Llorona are Wave 13. Each has its own encounter rules, phone controls and console display. They share timing, reconnect, interruption and privacy rules. Their default game types reuse the existing rules catalog. Changing a game type does not add another haunt.

La Llorona is the first Wave 14 haunt. A seance finale: one player carries a keepsake to the mirror, taps to say her name and holds a light, while every other player holds the circle. The seance runs five verses (six solo), and a finished verse sends a surge of shadows that must be put down before the next light. She sends private false hints (lies) to one phone at a time; the shared screen and console show only that she whispered. Solo play is allowed: the light hold at the mirror stands as the circle. It uses the same private views and reconnect rules as Wave 13.

Leviathan is the second Wave 14 haunt. A serpent coils around the room and crushes doors shut. The party clears each crushed door from next door, which unlocks three floodgate seals. A full party holds the seals together for five seconds before the coil closes. Two players hold two seals together. A solo player sets the three seals one at a time and gets a longer clock. Hurting the serpent only makes it withdraw, and three recoveries lose. When and where the next door will be crushed is hidden until the warning opens, and the shared screen shows only what the warning shows. It uses the same private views and reconnect rules as Wave 13.

The Reptilian Hunter is the third Wave 14 haunt. A reptile that has stopped camouflaging hunts the party in the open, fast and loud. One player holds a mirror at spine, which reveals the hunter for as long as the mirror is held steady and hides it again the moment it is released. A different player tags the revealed hunter from mouth. In the finale the mirror stays cold for the first 85 seconds while the party survives the hunt and the shared screen counts down to it. Fifty damage in five seconds pins the hunter for twelve seconds, and three tags inside that one pin expose it. A pin that runs out is a recovery, and three recoveries lose. The hunter freezes a hero who stands still in its sight for three seconds, and a teammate at the same node thaws them with a two second hold. Moving breaks the freeze, and the host works out stillness from the phone's pose stream, so a phone cannot claim it. Solo play is impossible: the lobby says so before the haunt starts and a lone host cannot begin. Where the hunter is hidden, what it has heard and which hero it will follow next stay on the server. The shared screen shows the hunter's node only while a mirror is held, and shows who holds it, the tags landed, the recoveries and the cold-mirror countdown. It uses the same private views and reconnect rules as Wave 13.
The Darkness is the fourth Wave 14 haunt. A runner made of dark hunts the nearest hero while the dead walk toward whoever is still lit. The party burns out five anchors. In the finale each anchor takes three five-second holds, only one burn runs in the room at a time, and the Darkness relights a half-burned anchor it steps onto. A party burn needs a second free hero watching from the same node or next door, and a shambler on the burner's node pauses the burn until it is struck. Three tags end a solo run and down a hero in a party. Solo is allowed and announced as hard, each anchor burned out in the finale forgives one tag, and the rule is shown before the haunt starts. There is no hidden schedule: every beat of the Darkness is public. Hit points, hold ids, tracking and the burn cooldown stay with their own seat. It uses the same private views and reconnect rules as Wave 13.

Pharaoh is the fifth Wave 14 haunt. A procession of mummies guards a Pharaoh who shrugs off ordinary weapons. Players light torches at the brazier, strike the Pharaoh with fire to stagger him, and three of them hold their lit torches together to burn him. It needs three or more players: solo and duo are impossible, and the lobby says so before the haunt starts. It uses the same private views and reconnect rules as Wave 13.

Mech is the sixth Wave 14 haunt. A walking machine must be stunned by several players striking together, have three core words pulled while another player watches, and then be anchored by the party holding together. One player is secretly a traitor who can spoil a hold; only that phone is told, and the shared screen and console learn who only if the traitor is exposed or flees. The end debrief goes to the phones. It needs four or more players. It uses the same private views and reconnect rules as Wave 13.

The Hanged is the seventh Wave 14 haunt. A hanged woman blocks the Hall door in the finale, so the party takes the long way round. One player holds a steady light on the noose, another taps it and holds the cut, and the possessed player is touched in the same moment. The host works out steadiness from the phone's pose stream. In a party the possession is public and the possessed player cannot cut; only that phone receives the false whispers. Solo is allowed and announced as hard: one player holds the light with one hand and the cut with the other. A broken attempt raises the tier, and a break at the top tier loses. It uses the same private views and reconnect rules as Wave 13.

## Scene lab finales

The browser lab offers 27 finale scenarios. These isolate objectives so testers can exercise item effects, profession abilities, player counts and win or loss conditions in a simulated room. The lab can save and restore its own runs. A matching theme in the LAN lobby does not imply identical controls, timing or progression.

## What the checks establish

The content checks cover finale definitions, runtime decisions and saved state. Separate LAN tests drive Wave 13 through complete campaigns with simulated phones, including solo and multiplayer coverage for Hulking Brute. La Llorona has solo and two-player campaign wins through real connections, and a privacy check that her private hints never reach another phone, the shared screen, the console or the logs. Leviathan has solo and two-player campaign wins through real connections, and a privacy check that the hidden crush schedule never reaches another phone, the shared screen, the console or the logs before its warning opens. The Reptilian Hunter has a two-player campaign win through real connections, a refusal of a solo begin, a freeze that lands on a hero the host has seen standing still and one that two moving samples break, a thaw, and a privacy check that its hidden position, noise and next target never reach another phone, the shared screen, the console or the logs before a mirror shows it. The phone compatibility check replays captured test frames through the staged native parsers. The Darkness has campaign wins with one and with three players through real connections, a rejoin and an ALL-STOP in the middle of a burn, and a privacy check that the match secret, hold ids and hit points never reach another phone, the shared screen, the console or the logs. Pharaoh has a three-player campaign win through real connections. Mech has a four-player campaign win through real connections, run twice with a different hidden traitor to show that nothing outside the two seats concerned changes. The Hanged has solo and two-player campaign wins through real connections, a light dropped by two moving pose samples, and a privacy check that whispers stay on the possessed phone. Physical movement, camera alignment and two-phone play still require a device run.

See [haunt runtime](haunt-runtime.md), [content runtime](content-runtime.md) and [phone and host](phone-host.md).
