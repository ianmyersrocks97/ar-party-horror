'use strict';

// Minotaur R1 LEARN — Development Scene Fixture.
// Provides NODES (graph nodes as pedestals) and ROUND (creature checkpoints)
// for the development scene's Three.js graph.

// -- NODES: logical graph nodes, some forbidden, some allowed --
// Each node has:
//   id: unique string identifier
//   label: display label
//   forbidden: true if this node/connection must be avoided
export const NODES = [
  // Core hub
  { id: 'hall', label: 'Hall', forbidden: false },
  { id: 'hall_fork', label: 'Hall Fork', forbidden: false },
  { id: 'tribute_door', label: 'Tribute Door', forbidden: false },
  { id: 'spine', label: 'Spine', forbidden: false },
  // Branches
  { id: 'corner_a', label: 'Corner A', forbidden: false },
  { id: 'corner_b', label: 'Corner B', forbidden: false },
  { id: 'mouth', label: 'Mouth', forbidden: false },
  { id: 'cellar_mouth', label: 'Cellar Mouth', forbidden: true }, // forbidden node
  // Yard & offerings
  { id: 'yard', label: 'Yard', forbidden: false },
  { id: 'cemetery_lantern', label: 'Cemetery Lantern', forbidden: false },
  { id: 'coin_pouch', label: 'Coin Pouch', forbidden: false },
  { id: 'cat', label: 'Arched Black Cat', forbidden: false },
  { id: 'cauldron', label: 'Bubbling Cauldron', forbidden: false },
  { id: 'headstone', label: 'Carved Headstone', forbidden: false },
  // DEV markers
  { id: 'dev_creature', label: 'DEV Creature', forbidden: false },
];

// -- ROUND: creature checkpoints (authoritative snapshots) --
// These are the waypoints a DEV creature follows, derived from the
// qualification authority. Used as the creature graph marker.
export const ROUND = {
  // Checkpoints in order the creature traverses
  checkpoints: [
    { id: 'spine', position: [0, 0.5, 0] },
    { id: 'corner_a', position: [-3, 0.5, -3] },
    { id: 'mouth', position: [0, 0.5, -4] },
    { id: 'yard', position: [3, 0.5, 2] },
    { id: 'coin_pouch', position: [4, 0.5, -1] },
    { id: 'cemetery_lantern', position: [-4, 0.5, -2] },
  ],
  // Current state of the creature
  state: 'patrol', // patrol, delivering, returning, stopped
  // Last known generation (decrements when STOP is observed)
  generation: 3,
};

// -- Helper: find a node by id --
export function node(id) {
  return NODES.find((n) => n.id === id) || null;
}

// -- Helper: check if a node is forbidden --
export function isForbidden(id) {
  return node(id)?.forbidden === true;
}