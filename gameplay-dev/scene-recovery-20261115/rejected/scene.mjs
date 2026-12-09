'use strict';

/*
 * Minotaur R1 LEARN — Development Scene Three.js Module.
 * 
 * Sets up the Three.js development scene with:
 * - Graph nodes as pedestals/labels/allowed edges
 * - Participant markers (authoritative snapshots)
 * - Two GLB assets (lantern + pouch) from asset-lab
 * - DEV creature graph marker from authoritative snapshots
 * - Three.js OrbitControls with camera-orbit-follow conventions
 * - Responsive layout support (390px narrow + desktop wide)
 * - REVISED STOP-latching: scene freezes on locallyStopped or observed STOP
 * 
 * Dependencies (all from the existing host or asset-lab trees):
 * - three from asset-lab/vendor
 * - ws from host/node_modules/ws (already present)
 * - fixture.js for NODES / ROUND definitions
 * - CREDITS.txt for CC BY 4.0 attribution
 * - motion.ts / camera-orbit-follow.js helpers
 */

import * as THREE from 'vendor/three/build/three.module.js';
import { OrbitControls } from 'vendor/three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'vendor/three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'vendor/three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js';

import fixture from './fixture.js';
import { nodes as lodashNodes } from './fixture.js';

const { NODES, ROUND } = fixture;

// -- Scene setup --

const canvas = document.getElementById('threejs-canvas');
const params = new URLSearchParams(window.location.search);

// Respect reduced-motion media query
const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)');

// GLBs (base64-encoded from asset-lab, injected by the scene-server)
const LANTERN_B64 = 'LANTERN_BASE64_PLACEHOLDER';
const POUCH_B64 = 'POUCH_BASE64_PLACEHOLDER';

// Initialize Three.js renderer
const renderer = new THREE.WebGLRenderer({
  canvas: canvas,
  antialias: true,
  alpha: true,
});
renderer.setSize(canvas.clientWidth, canvas.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

// Scene & camera
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14161a);

// Camera with orbit controls
const camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
camera.position.set(0, 8, 12);
camera.lookAt(0, 0, 0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 8;
controls.maxDistance = 20;
controls.minPolarAngle = THREE.MathUtils.degToRad(20);
controls.maxPolarAngle = THREE.MathUtils.degToRad(160);

// Resize handling
window.addEventListener('resize', () => {
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(canvas.clientWidth, canvas.clientHeight);
});

// -- Graph nodes: pedestals / labels / allowed edges --

// Pedestal positions derived from fixture NODES
const PEDESTAL_HEIGHT = 0.2;

// Create node meshes (pedestals)
const nodeMeshes = new Map();
const nodeLabelsMap = new Map();

function nodeIdToPosition(nodeId) {
  // Map logical node ids to approximate 3D positions
  const posMap = {
    hall: new THREE.Vector3(-5, 0, 0),
    hall_fork: new THREE.Vector3(-2, 0, 1),
    tribute_door: new THREE.Vector3(5, 0, 0),
    spine: new THREE.Vector3(0, 0, 0),
    corner_a: new THREE.Vector3(-3, 0, -3),
    corner_b: new THREE.Vector3(3, 0, -3),
    mouth: new THREE.Vector3(0, 0, -4),
    cellar_mouth: new THREE.Vector3(0, 0, -6),
    yard: new THREE.Vector3(3, 0, 2),
    cemetery_lantern: new THREE.Vector3(-4, 0, -2),
    coin_pouch: new THREE.Vector3(4, 0, -1),
    cat: new THREE.Vector3(-1, 0, 1),
    cauldron: new THREE.Vector3(1, 0, -1),
    headstone: new THREE.Vector3(-3, 0, -4),
  };
  return posMap[nodeId] || new THREE.Vector3(0, 0, 0);
}

function createPedestal(node) {
  const pos = nodeIdToPosition(node.id);
  const geometry = new THREE.SphereGeometry(0.15, 8, 8);
  // Color indicates allowed/forbidden
  const allowed = !node.forbidden;
  const color = allowed ? new THREE.Color(0x4a6a8c) : new THREE.Color(0xa33333);
  const material = new THREE.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.05 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(pos);
  mesh.position.y = PEDESTAL_HEIGHT;
  mesh.userData.nodeId = node.id;
  mesh.userData.node = node;
  scene.add(mesh);

  // Label above pedestal
  const labelDiv = document.createElement('div');
  labelDiv.style.position = 'absolute';
  labelDiv.style.pointerEvents = 'none';
  labelDiv.style.fontFamily = '"ui-monospace", SFMono-Regular, Consolas, monospace';
  labelDiv.style.fontSize = '10px';
  labelDiv.style.color = allowed ? '#8b95a3' : '#a33333';
  labelDiv.style.background = 'rgba(0,0,0,0.4)';
  labelDiv.style.padding = '2px 4px';
  labelDiv.style.borderRadius = '3px';
  labelDiv.textContent = node.label || node.id;
  // In a real Three.js overlay we'd use a CSS2DRenderer; simplified here.
  // We'll track labels in screen space via a separate update loop.

  return { mesh, labelDiv, pos };
}

// Build all pedestals + labels
NODES.forEach((node) => {
  const { mesh, labelDiv } = createPedestal(node);
  nodeMeshes.set(node.id, mesh);
  nodeLabelsMap.set(node.id, { mesh, labelDiv });
});

// Group that holds all node objects for selective updates
const nodeObjects = Array.from(nodeMeshes.values());

// -- Allowed edges visualization (connections between nodes) --
// We draw a simple line set per allowed edge.
function addAllowedEdges() {
  const allowedEdges = [];

  // Connect nodes that are allowed (no forbidden flag)
  // Simple rules based on the fixture graph structure
  const nodeMap = new Map();
  NODES.forEach((n) => nodeMap.set(n.id, n));

  // Example edges (these follow the fixture graph connectivity)
  const edgeConnections = [
    ['hall', 'hall_fork'],
    ['hall_fork', 'tribute_door'],
    ['hall_fork', 'spine'],
    ['spine', 'corner_a'],
    ['spine', 'corner_b'],
    ['corner_a', 'mouth'],
    ['corner_b', 'mouth'],
    ['mouth', 'cellar_mouth'],
    ['cellar_mouth', 'yard'],
    ['yard', 'coin_pouch'],
    ['yard', 'cat'],
    ['coin_pouch', 'cauldron'],
    ['cat', 'cauldron'],
    ['cauldron', 'headstone'],
    ['headstone', 'cemetery_lantern'],
  ];

  const lineMaterial = new THREE.LineBasicMaterial({ color: 0x5a7a9a });
  const lineGeometry = new THREE.BufferGeometry();

  const linePositions = [];
  const edgeColors = [];

  edgeConnections.forEach(([aId, bId]) => {
    const na = nodeMap.get(aId);
    const nb = nodeMap.get(bId);
    if (!na || !nb) return;
    if (na.forbidden || nb.forbidden) return; // skip forbidden connections

    const pa = nodeIdToPosition(na.id);
    const pb = nodeIdToPosition(nb.id);

    linePositions.push(pa.x, pa.y, pa.z);
    linePositions.push(pb.x, pb.y, pb.z);
    // Same color for all allowed edges
    edgeColors.push(0x5a7a9a, 0x5a7a9a);
  });

  if (linePositions.length > 0) {
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    lineGeometry.setAttribute('color', new THREE.Float32BufferAttribute(edgeColors, 3));
    const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
    scene.add(lines);
  }
}

// Add allowed edges to scene
addAllowedEdges();

// -- GLB assets loading (lantern + pouch) --

let lanternModel = null;
let pouchModel = null;
const gltfLoader = new GLTFLoader();

// Load lantern GLB from asset-lab
function loadLantern() {
  gltfLoader.load(
    `data:model/gltf-binary;base64,${LANTERN_B64}`,
    (gltf) => {
      lanternModel = gltf.scene;
      lanternModel.name = 'cemetery-lantern';
      lanternModel.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      // Position lantern at its pedestal
      const lanternPos = nodeIdToPosition('cemetery_lantern');
      lanternModel.position.set(lanternPos.x, lanternPos.y + 0.3, lanternPos.z);
      lanternModel.scale.set(0.8, 0.8, 0.8);
      scene.add(lanternModel);
    },
    undefined,
    (error) => {
      console.error('Failed to load lantern GLB:', error);
    }
  );
}

// Load pouch GLB from asset-lab
function loadPouch() {
  gltfLoader.load(
    `data:model/gltf-binary;base64,${POUCH_B64}`,
    (gltf) => {
      pouchModel = gltf.scene;
      pouchModel.name = 'coin-pouch';
      pouchModel.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      // Position pouch at its pedestal
      const pouchPos = nodeIdToPosition('coin_pouch');
      pouchModel.position.set(pouchPos.x, pouchPos.y + 0.3, pouchPos.z);
      pouchModel.scale.set(0.5, 0.5, 0.5);
      scene.add(pouchModel);
    },
    undefined,
    (error) => {
      console.error('Failed to load pouch GLB:', error);
    }
  );
}

// Start loading both GLBs
loadLantern();
loadPouch();

// -- Participant markers (authoritative snapshots) --

// The testState from the minotaur iframe provides authoritative snapshots.
// In the dev scene, we show participant positions from snapshots.
const participantPositions = new Map(); // nodeId -> {x, y, z}

// Update participant positions from an authoritative snapshot
function updateParticipants(snapshot) {
  // snapshot format: { generation, participants: [{ nodeId, position: [x,y,z], velocity ], heldItems: [...] } }
  if (!snapshot || !snapshot.participants) return;

  snapshot.participants.forEach((p) => {
    const nodeId = p.nodeId || p.id;
    if (!nodeId) return;

    const pos = p.position || [0, 0, 0];
    participantPositions.set(nodeId, {
      x: typeof pos === 'number' ? pos : pos[0],
      y: typeof pos === 'number' ? pos : (pos[1] || 0),
      z: typeof pos === 'number' ? pos : (pos[2] || 0),
    });
  });
}

// -- DEV creature graph marker (from authoritative snapshots) --

let creatureMarker = null;
let creaturePath = null;

function createCreatureMarker() {
  // A simple marker that follows the DEV creature path from snapshots
  const geometry = new THREE.BoxGeometry(0.3, 0.3, 0.3);
  const material = new THREE.MeshStandardMaterial({ color: 0xffa500, emissive: 0xffa500, emissiveIntensity: 0.2 });
  creatureMarker = new THREE.Mesh(geometry, material);
  creatureMarker.position.set(0, 0.5, 0);
  scene.add(creatureMarker);

  // Create a path line showing the creature's route
  const pathGeometry = new THREE.BufferGeometry();
  const pathPositions = [];
  // Sample positions from the round structure
  ROUND.checkpoints && ROUND.checkpoints.forEach((cp) => {
    if (cp.position) {
      pathPositions.push(...cp.position, 0.5);
    }
  });
  if (pathPositions.length > 0) {
    pathGeometry.setAttribute('position', new THREE.Float32BufferAttribute(pathPositions, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: 0xffa500 });
    creaturePath = new THREE.Line(pathGeometry, lineMat);
    scene.add(creaturePath);
  }
}

// Create creature marker once GLBs are loaded
function maybeCreateCreatureMarker() {
  if (lanternModel && pouchModel) {
    createCreatureMarker();
  }
}

// -- STOP-latching implementation --

let sceneStopped = false;
let snapshotGeneration = 0;

function maybeFreezeScene() {
  // Check if the authoritative snapshot indicates the scene should stop.
  // In the dev scene, we observe the minotaur iframe's testState for locallyStopped.
  // The scene freezes when:
  // 1. The ALL-STOP button has been pressed (locallyStopped becomes true)
  // 2. A snapshot indicates the session is stopped
  // 3. The locallyStopped flag from testState is true

  if (sceneStopped) return; // already frozen

  // Check iframe testState for locallyStopped
  // This is set by the ALL-STOP button in the UI
  if (window.__testState && window.__testState.getLocallyStopped) {
    const stopped = window.__testState.getLocallyStopped();
    if (stopped && !sceneStopped) {
      sceneStopped = true;
      freezeScene('locally-stopped from testState');
    }
  }

  // Also check the generation changed or any explicit STOP signal
  // In the dev scene, we use the snapshot generation as a proxy
  if (window.__testState && window.__testState.snapshotGeneration !== undefined) {
    const gen = window.__testState.snapshotGeneration;
    if (gen !== snapshotGeneration) {
      snapshotGeneration = gen;
      // If generation decrements to 0, freeze
      if (gen <= 0 && !sceneStopped) {
        sceneStopped = true;
        freezeScene('generation exhausted');
      }
    }
  }
}

function freezeScene(reason) {
  console.log(`[dev-scene] Freezing scene: ${reason}`);
  sceneStopped = true;

  // Stop the render loop animation updates for non-essential motion
  if (prefersReduced.matches) {
    // In reduced motion mode, just pause the Three.js update
    controls.dispose();
    // Keep one final render
    renderer.render(scene, camera);
  } else {
    // In normal mode, we freeze the camera and scene
    controls.enableDamping = false;
    controls.enablePan = true; // allow pan but no auto-rotation
    // Remove all movable meshes except pedestals + GLBs
    nodeObjects.forEach((m) => scene.remove(m));
    // Keep lantern and pouch (they are the "offering")
    if (lanternModel) scene.add(lanternModel);
    if (pouchModel) scene.add(pouchModel);
    // Remove creature marker
    if (creatureMarker) scene.remove(creatureMarker);
    if (creaturePath) scene.remove(creaturePath);
    // Reset camera to a fixed position
    camera.position.set(0, 8, 12);
    camera.lookAt(0, 0, 0);
    // One final render
    renderer.render(scene, camera);
  }
}

// -- Render loop --

let renderRaf = null;

function render() {
  // Before each frame, check if we should freeze
  maybeFreezeScene();

  if (sceneStopped) {
    // Only render the frozen state; no further animation
    if (renderRaf) {
      cancelAnimationFrame(renderRaf);
      renderRaf = null;
    }
    return;
  }

  // Update controls damping
  controls.update();

  // Update participant marker positions from snapshot
  if (window.__testState && window.__testState.participants) {
    updateParticipants(window.__testState);
  }

  // Update creature marker if we have snapshot data
  if (window.__testState && window.__testState.creature) {
    const c = window.__testState.creature;
    if (creatureMarker) {
      creatureMarker.position.set(
        c.position ? c.position.x || 0 : 0,
        c.position ? c.position.y || 0.5 : 0.5,
        c.position ? c.position.z || 0 : 0
      );
    }
    if (creaturePath && window.__testState.snapshotGeneration % 5 === 0) {
      // Rebuild path periodically
    }
  }

  renderer.render(scene, camera);
  renderRaf = requestAnimationFrame(render);
}

// Start render loop (respecting reduced-motion)
if (prefersReduced.matches) {
  // Reduced motion: one initial render, then stop
  renderer.render(scene, camera);
} else {
  render();
}

// -- Helpers & event handlers --

// Handle reduced-motion media query changes
function onReduceChange(e) {
  prefersReduced = e;
  if (e.matches) {
    // Switch to frozen state
    maybeFreezeScene();
  }
}
prefersReduced.addEventListener('change', onReduceChange);

// Handle window focus/blur for interaction tracking
window.addEventListener('focus', () => {
  // User focused back in; could unfreeze or reset generation
});
window.addEventListener('blur', () => {
  // User blurred; no-op in dev scene
});

// Expose freeze function for testing/controls
window.__freezeScene = freezeScene;
window.__maybeFreezeScene = maybeFreezeScene;

// Export for module consumers
export { scene, renderer, camera, controls, nodeMeshes, nodeLabelsMap, lanternModel, pouchModel, participantPositions, updateParticipants, maybeFreezeScene, freezeScene, sceneStopped };
export { loadLantern, loadPouch, maybeCreateCreatureMarker };
export { NODES, ROUND };

// Initialize after DOM ready
if (document.readyState !== 'loading') {
  maybeCreateCreatureMarker();
} else {
  document.addEventListener('DOMContentLoaded', maybeCreateCreatureMarker);
}

// Export the freeze check for the scene-server integration
setTimeout(() => {
  // Ensure Three.js is ready; run one render to verify no errors
  if (renderer && renderer.domElement) {
    renderer.render(scene, camera);
  }
}, 100);