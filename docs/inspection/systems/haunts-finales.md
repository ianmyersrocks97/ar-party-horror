---
visibility: public
title: Haunts and finales
system_id: haunts-finales
---
# Haunts and finales

## LAN campaigns

The lobby offers 17 haunts with preparation, three rounds and breathers. The host can change the selection in the lobby. These are the names shown by the operator console, in display order.

- Minotaur, Dracula, Queen and Talos
- Golem, Drowned, Clown and Werewolf
- Cerberus, Fairy Queen, Demon Lord and Jotunn Troll
- Guardian Wakes, The Flood, Hulking Brute and Speak the Name
- La Llorona

The four before La Llorona are Wave 13. Each has its own encounter rules, phone controls and console display. They share timing, reconnect, interruption and privacy rules. Their default game types reuse the existing rules catalog. Changing a game type does not add another haunt.

La Llorona is the first Wave 14 haunt. A seance finale: one player carries a keepsake to the mirror, taps to say her name and holds a light, while every other player holds the circle. She sends private false hints (lies) to one phone at a time; the shared screen and console show only that she whispered. Solo play is allowed: the light hold at the mirror stands as the circle. It uses the same private views and reconnect rules as Wave 13.

## Scene lab finales

The browser lab offers 27 finale scenarios. These isolate objectives so testers can exercise item effects, profession abilities, player counts and win or loss conditions in a simulated room. The lab can save and restore its own runs. A matching theme in the LAN lobby does not imply identical controls, timing or progression.

## What the checks establish

The content checks cover finale definitions, runtime decisions and saved state. Separate LAN tests drive Wave 13 through complete campaigns with simulated phones, including solo and multiplayer coverage for Hulking Brute. La Llorona has solo and two-player campaign wins through real connections, and a privacy check that her private hints never reach another phone, the shared screen, the console or the logs. The phone compatibility check replays captured test frames through the staged native parsers. Physical movement, camera alignment and two-phone play still require a device run.

See [haunt runtime](haunt-runtime.md), [content runtime](content-runtime.md) and [phone and host](phone-host.md).
