---
visibility: public
title: Items and effects
system_id: items-effects
---
# Items and effects

**Purpose:** items players find, carry and use, and the world effects they cause.

**Interfaces**
- Item records carry a role: usable, ambiance or hazard-cover.
- Item families: wards, spatial items, player support, status cleanse, truth reveal, garment wards.
- World effects apply item results to rooms and creatures.

**Dependencies:** content runtime; haunt definitions.

**Evidence:** covered by the `content-runtime` suite.

**Limitations:** about 280 item IDs have no effect text in the design masters and are spec-blocked.

**Next:** owner or source author supplies effect text; classify remaining items by role.
