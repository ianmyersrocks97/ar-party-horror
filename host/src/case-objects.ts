import type { HauntType } from './unified-haunt.js';

export type Prop = readonly [name: string, motion: string];
type SetOfFour = readonly [Prop, Prop, Prop, Prop];

// Reconstructed evidence only. The first object of each set also stars in
// the offline case. Keep the names short enough for the phone's prompt.
export const caseObjects: Record<HauntType, readonly [SetOfFour, SetOfFour]> = {
  minotaur: [
    [['spool', 'unwinds in the maze'], ['bull', 'lowers its horns'],
     ['thread', 'leads to a dead end'], ['tile', 'turns a corner']],
    [['horn', 'scrapes the gate'], ['maze', 'folds in on itself'],
     ['hoop', 'rolls into the pit'], ['hoof', 'stamps the flagstone']],
  ],
  dracula: [
    [['goblet', 'tips over the rim'], ['mirror', 'swivels to the wall'],
     ['bat', 'folds its wings'], ['cloak', 'climbs the stairs']],
    [['coffin', 'opens an inch'], ['locket', 'snaps shut'],
     ['rose', 'drags a thorn'], ['fang', 'scratches the pane']],
  ],
  queen: [
    [['grille', 'lifts from the vent'], ['egg', 'rocks in the nest'],
     ['drone', 'peels off the hive'], ['husk', 'splits down the back']],
    [['larva', 'burrows into wax'], ['comb', 'seals the vent'],
     ['wing', 'beats in the duct'], ['claw', 'hooks the mesh']],
  ],
  talos: [
    [['rivet', 'pops out of bronze'], ['pin', 'slides from the heel'],
     ['gear', 'rolls into a crack'], ['axle', 'twists in its slot']],
    [['anklet', 'drops from the heel'], ['hinge', 'bends the wrong way'],
     ['helmet', 'turns out to sea'], ['bolt', 'backs out of its nut']],
  ],
  golem: [
    [['brick', 'slips from the pile'], ['kiln door', 'swings wide'],
     ['thumb', 'presses into clay'], ['shard', 'turns to dust']],
    [['fist', 'clenches in the clay'], ['slab', 'rises on one end'],
     ['trowel', 'carves a furrow'], ['pot', 'tips off the wheel']],
  ],
  drowned: [
    [['salt jar', 'tips into the pool'], ['oar', 'stirs the brine'],
     ['cork', 'sinks like lead'], ['bucket', 'lifts by its handle']],
    [['wet shoe', 'steps over the sill'], ['bottle', 'drifts upstream'],
     ['sponge', 'wrings itself out'], ['float', 'dives under the foam']],
  ],
  clown: [
    [['balloon', 'knots its own string'], ['wig', 'hops off the peg'],
     ['trumpet', 'dips for a bow'], ['ticket', 'tears in half']],
    [['red nose', 'rolls backstage'], ['drum', 'bounces off its rim'],
     ['top hat', 'bows to empty seats'], ['puppet', 'waves at the ring']],
  ],
  werewolf: [
    [['doll', 'slides downstairs'], ['mask', 'turns to the door'],
     ['soldier', 'marches away'], ['hound', 'crawls under the bed']],
    [['lamb', 'leaves hoofprints'], ['puppet', 'cuts its strings'],
     ['wolf', 'climbs the wall'], ['bear', 'shuts the door']],
  ],
  cerberus: [
    [['collar', 'slips off its hook'], ['leash', 'pulls at the gate'],
     ['jaw', 'snaps three times'], ['bone', 'rolls past the bars']],
    [['chain', 'coils like a snake'], ['gate', 'opens by a crack'],
     ['bar', 'bends out of shape'], ['lock', 'turns without a key']],
  ],
  fairy: [
    [['thimble', 'dances in a ring'], ['acorn', 'splits in two'],
     ['petal', 'floats against wind'], ['ring', 'tightens on a twig']],
    [['bluebell', 'bows to the throne'], ['moth', 'folds into a leaf'],
     ['teacup', 'tips a drop of dew'], ['throne', 'sinks into the moss']],
  ],
  demon: [
    [['cinder', 'crawls up the grate'], ['brazier', 'rocks on one leg'],
     ['coal', 'skips over the ash'], ['tongs', 'snap at the air']],
    [['poker', 'scores the hearth'], ['grate', 'kicks out a spark'],
     ['hook', 'swings in the smoke'], ['kettle', 'slides off the fire']],
  ],
  troll: [
    [['coin', 'rolls under a bridge'], ['boot', 'stomps on the span'],
     ['beam', 'bows under a load'], ['plank', 'rises like a ramp']],
    [['purse', 'shakes out a toll'], ['stone', 'hops over the brook'],
     ['cart', 'backs up the hill'], ['rope', 'pulls at the bridge']],
  ],
  guardian: [
    [['web', 'draws in a fly'], ['spindle', 'winds a silver cord'],
     ['needle', 'picks through silk'], ['knot', 'pulls into a loop']],
    [['shuttle', 'darts under a loom'], ['statue', 'blinks a stone eye'],
     ['bobbin', 'jumps its track'], ['loom', 'weaves a new snare']],
  ],
  flood: [
    [['marker', 'slides up the wall'], ['plug', 'pops from the drain'],
     ['stair', 'sinks in the tide'], ['buoy', 'climbs the rail']],
    [['raft', 'lifts off the roof'], ['tap', 'turns wide open'],
     ['drain', 'spits out a leaf'], ['barrel', 'floats upstairs']],
  ],
  brute: [
    [['board', 'buckles in the door'], ['hammer', 'pounds a nail'],
     ['boot', 'crushes a plank'], ['crate', 'lurches in the shed']],
    [['nail', 'climbs out of wood'], ['mallet', 'splits the bench'],
     ['brace', 'kicks out sideways'], ['latch', 'rattles in the door']],
  ],
  sage: [
    [['quill', 'dips into ink'], ['scroll', 'unrolls in the dust'],
     ['book', 'opens at the end'], ['seal', 'cracks in half']],
    [['inkpot', 'spills a black line'], ['page', 'turns on its own'],
     ['glove', 'points to a name'], ['desk', 'creeps to the door']],
  ],
  llorona: [
    [['shawl', 'trails in the river'], ['reed', 'bends upstream'],
     ['veil', 'drifts onto a bank'], ['lace', 'curls around a reed']],
    [['comb', 'rakes the shallows'], ['pebble', 'skips over the ford'],
     ['ribbon', 'knots in the rushes'], ['lily', 'folds on the water']],
  ],
  leviathan: [
    [['scale', 'slides into the surf'], ['coil', 'tightens on a post'],
     ['chain', 'sinks in a whirlpool'], ['fin', 'cuts through foam']],
    [['shell', 'clamps on the net'], ['conch', 'turns to the deep'],
     ['buoy', 'vanishes in a wake'], ['hook', 'bends in a loop']],
  ],
  hunter: [
    [['snare', 'closes on empty air'], ['track', 'shifts in the mud'],
     ['reed', 'parts at the bank'], ['hide', 'slides off the rack']],
    [['decoy', 'crouches in cover'], ['tail', 'sweeps the tracks'],
     ['claw', 'scores the bark'], ['leaf', 'leaps off a branch']],
  ],
  darkness: [
    [['wick', 'sinks into the wax'], ['match', 'slides out of a box'],
     ['lantern', 'swings in the dark'], ['oil tin', 'tips into the ash']],
    [['shade', 'crawls over the wick'], ['flint', 'strikes a spark'],
     ['ember', 'rolls under a door'], ['shadow', 'peels off the wall']],
  ],
  pharaoh: [
    [['fan', 'stirs the tomb air'], ['jar', 'rocks on its base'],
     ['bandage', 'unrolls in the dust'], ['bead', 'rolls into a seam']],
    [['linen', 'twists into a knot'], ['chest', 'opens in the sand'],
     ['lid', 'slips off the jar'], ['sandal', 'kicks up a dune']],
  ],
  mech: [
    [['relay', 'clicks into place'], ['servo', 'jerks in reverse'],
     ['wire', 'snakes into a port'], ['dial', 'spins past zero']],
    [['rotor', 'spins backwards'], ['clamp', 'bites the cable'],
     ['panel', 'slides off its rail'], ['lever', 'drops to the floor']],
  ],
  hanged: [
    [['stool', 'drags to the door'], ['bell', 'swings in the hall'],
     ['rope', 'loosens its twist'], ['hinge', 'pulls off the frame']],
    [['button', 'rolls down the hall'], ['cord', 'ties itself in two'],
     ['bell pull', 'jerks up the wall'], ['door', 'shuts on the knot']],
  ],
  kraken: [
    [['anchor', 'climbs from the sea'], ['net', 'hauls in the tide'],
     ['rope', 'coils around a mast'], ['hatch', 'slams on a wave']],
    [['mast', 'dips under the foam'], ['sail', 'wraps the rigging'],
     ['wheel', 'spins hard to port'], ['rudder', 'swings to starboard']],
  ],
  shoggoth: [
    [['bubble', 'swallows a drop'], ['eye', 'opens in the slime'],
     ['flask', 'tips into the ooze'], ['beaker', 'bucks on the shelf']],
    [['mould', 'creeps out of a dish'], ['blob', 'squeezes under glass'],
     ['dish', 'slides into a stain'], ['sample', 'splits in the jar']],
  ],
  camazotz: [
    [['wing', 'folds into the vent'], ['tooth', 'drops from the roof'],
     ['bat', 'hangs by one claw'], ['feather', 'plunges into shade']],
    [['claw', 'hooks a loose grate'], ['fan', 'spins in the duct'],
     ['grille', 'trembles overhead'], ['pebble', 'rises to the cave']],
  ],
  moult: [
    [['skin', 'peels off a mask'], ['scale', 'lifts off the glass'],
     ['lens', 'swivels to a crack'], ['husk', 'uncurls on the mat']],
    [['shell', 'splits at the seam'], ['mirror', 'tilts to the floor'],
     ['mask', 'shows a second face'], ['glove', 'turns inside out']],
  ],
  'star-spawn': [
    [['orbit', 'shifts off its axis'], ['clock', 'ticks in reverse'],
     ['lens', 'tilts to the sky'], ['star', 'drops from a chart']],
    [['comet', 'loops round a star'], ['hand', 'skips a whole hour'],
     ['globe', 'turns on its side'], ['chart', 'folds into a cone']],
  ],
  lamp: [
    [['spout', 'turns to the smoke'], ['handle', 'twists into a curl'],
     ['wick', 'sinks into the oil'], ['stopper', 'jumps from a flask']],
    [['vial', 'fills with smoke'], ['cloth', 'polishes the brass'],
     ['flame', 'bends to the lamp'], ['lid', 'lifts on a plume']],
  ],
  'deep-one': [
    [['scale', 'flicks off a gill'], ['mirror', 'tilts to the reef'],
     ['shell', 'slides over the ink'], ['coral', 'hooks a page']],
    [['pearl', 'dives into a pool'], ['slate', 'turns in the tide'],
     ['gill', 'opens on the sand'], ['kelp', 'writes in the foam']],
  ],
  mimic: [
    [['receiver', 'lifts off its hook'], ['tape', 'winds in reverse'],
     ['dial', 'turns three times'], ['handset', 'shivers on a desk']],
    [['speaker', 'pulses in silence'], ['cable', 'knots in a loop'],
     ['keypad', 'presses its own key'], ['plug', 'slides into a jack']],
  ],
  spitter: [
    [['bell', 'swings over a stain'], ['drop', 'leaps up the pipe'],
     ['jar', 'spills a green pool'], ['rag', 'wrings itself dry']],
    [['puddle', 'creeps under a door'], ['pipe', 'bucks in the wall'],
     ['bucket', 'tips into the drain'], ['clapper', 'jumps off the bell']],
  ],
  'crimson-jack': [
    [['shovel', 'digs up red earth'], ['boot', 'leaves a muddy print'],
     ['wreath', 'rolls to the gate'], ['clod', 'rises from a mound']],
    [['coat', 'walks down the path'], ['button', 'hops off a cuff'],
     ['spade', 'turns a sod'], ['lantern', 'bobs over the gate']],
  ],
  scarecrow: [
    [['crow', 'lands on the cross'], ['hare', 'dives into the straw'],
     ['owl', 'turns its head'], ['fox', 'slips into the corn']],
    [['bride', 'lifts her veil'], ['child', 'waves from the field'],
     ['raven', 'pecks at the glass'], ['horse', 'bolts into the fog']],
  ],
};
