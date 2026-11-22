// scene.mjs — Minotaur R1 LEARN visual development round
// Three.js via importmap, real GLBs from /lab/assets, camera rig from /lab/sources
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCameraRig } from '/lab/sources/camera-orbit-follow.js';

const NODE_POSITIONS = {
  'hall': [0, 0, 0],
  'hall-fork': [6, 0, 0],
  'tribute-door': [12, 0, 0],
  'spine': [6, 0, 6],
  'corner-a': [0, 0, 6],
  'corner-b': [0, 0, 12],
  'mouth': [12, 0, 6],
  'cellar-mouth': [18, 0, 6],
  'stairwell': [6, 0, 12],
  'yard': [0, 0, 18],
  'sealed': [12, 0, 12],
};
const COMPACT_LABELS = { hall: 'Hall', 'hall-fork': 'Fork', 'tribute-door': 'Door', spine: 'Spine', 'corner-a': 'Corner A', 'corner-b': 'Corner B', mouth: 'Dead End', 'cellar-mouth': 'Cellar', stairwell: 'Stairs', yard: 'Yard', sealed: 'Sealed' };

const LANTERN_URL = '/lab/assets/cemetery-lantern-post-fed352.glb';
const POUCH_URL = '/lab/assets/coin-pouch-be4dd8.glb';

let isDisposed = false;
let isStopped = false;
let stopLatched = false;
let animationId = null;
let lastTime = 0;
let dirty = true;

const canvas = document.createElement('canvas');
canvas.style.width = '100%';
canvas.style.height = '100%';
canvas.style.display = 'block';

const stage = document.getElementById('stage');
stage.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(stage.clientWidth, stage.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x182029);

const camera = new THREE.PerspectiveCamera(50, stage.clientWidth / stage.clientHeight, 0.01, 100);

const groundGeo = new THREE.PlaneGeometry(100, 100);
const groundMat = new THREE.ShadowMaterial({ opacity: 0.18, color: 0x000000 });
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.position.y = 0;
ground.receiveShadow = true;
scene.add(ground);

const hemi = new THREE.HemisphereLight(0xffffff, 0x1a1a1a, 1.4);
hemi.position.set(0, 20, 0);
scene.add(hemi);

const dir = new THREE.DirectionalLight(0xffffff, 1.8);
dir.position.set(4, 10, 6);
dir.castShadow = true;
dir.shadow.mapSize.width = 2048;
dir.shadow.mapSize.height = 2048;
dir.shadow.camera.near = 0.5;
dir.shadow.camera.far = 30;
dir.shadow.camera.left = -8;
dir.shadow.camera.right = 8;
dir.shadow.camera.top = 8;
dir.shadow.camera.bottom = -8;
dir.shadow.bias = -0.0005;
dir.shadow.normalBias = 0.02;
scene.add(dir);

const fill = new THREE.DirectionalLight(0xffffff, 0.4);
fill.position.set(-3, 5, -4);
scene.add(fill);

const limits = { minPolarDeg: 10, maxPolarDeg: 80, minDist: 8, maxDist: 100 };
const baseViews = {
  home: { position: [15, 12, 15], target: [6, 0, 6] },
  door: { position: [12, 8, 0], target: [12, 0, 0] },
  top: { position: [6, 25, 6], target: [6, 0, 6] },
};

const invalidate = () => { dirty = true; };

const rig = createCameraRig({ camera, canvas, limits, views: baseViews, invalidate: invalidate });

const labelsContainer = document.getElementById('labels');

const nodeMeshes = new Map();
const nodeLabels = new Map();
const edgeLines = new Map();
const participantMarkers = new Map();
const offeringMarkers = new Map();
const renderedAssets = new Set();
let renderCount = 0;
let creatureMarker = null;

let lanternModel = null;
let pouchModel = null;
let lanternLoaded = false;
let pouchLoaded = false;
let loadGeneration = 0;

let currentSnapshot = null;
let currentPlayerId = null;

const reducedMotionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');

function createNodePedestal(nodeId, label, forbidden, connections) {
  const pos = NODE_POSITIONS[nodeId];
  if (!pos) return;

  const group = new THREE.Group();
  group.position.set(...pos);

  const pedestalGeo = new THREE.CylinderGeometry(0.6, 0.7, 0.3, 16);
  const pedestalMat = new THREE.MeshStandardMaterial({
    color: forbidden ? 0x5a272b : 0x42677d,
    roughness: 0.8,
    metalness: 0.1,
  });
  const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  pedestal.position.y = 0.15;
  group.add(pedestal);

  const ringGeo = new THREE.RingGeometry(0.65, 0.85, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: forbidden ? 0xb34a4a : 0x79b7d4,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.7,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.31;
  group.add(ring);

  if (forbidden) {
    const crossGeo = new THREE.BoxGeometry(1.2, 0.1, 1.2);
    const crossMat = new THREE.MeshBasicMaterial({ color: 0x8b2a2a, transparent: true, opacity: 0.6 });
    const cross = new THREE.Mesh(crossGeo, crossMat);
    cross.rotation.x = -Math.PI / 2;
    cross.position.y = 0.32;
    group.add(cross);
  }

  scene.add(group);
  nodeMeshes.set(nodeId, group);

  const labelDiv = document.createElement('div');
  labelDiv.className = 'node-label';
  labelDiv.textContent = label.replace(/\s*\(DEV[^)]*\)/, '');
  labelDiv.title = label;
  labelDiv.style.color = forbidden ? '#ff8888' : '#e7edf2';
  labelsContainer.appendChild(labelDiv);
  nodeLabels.set(nodeId, labelDiv);

  for (const targetId of connections) {
    const targetPos = NODE_POSITIONS[targetId];
    if (!targetPos) continue;
    const edgeKey = [nodeId, targetId].sort().join('-');
    if (edgeLines.has(edgeKey)) continue;

    const points = [
      new THREE.Vector3(pos[0], 0.2, pos[2]),
      new THREE.Vector3(targetPos[0], 0.2, targetPos[2]),
    ];
    const edgeGeo = new THREE.BufferGeometry().setFromPoints(points);
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x618c9d,
      transparent: true,
      opacity: 0.8,
    });
    const edge = new THREE.Line(edgeGeo, edgeMat);
    scene.add(edge);
    edgeLines.set(edgeKey, edge);
  }
}

function createParticipantMarker(playerId, color = 0x4aa5f5) {
  const geometry = new THREE.SphereGeometry(0.4, 16, 16);
  const material = new THREE.MeshStandardMaterial({
    color,
    emissive: new THREE.Color(color).multiplyScalar(0.3),
    roughness: 0.3,
    metalness: 0.2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.playerId = playerId;
  mesh.userData.kind = 'participant';
  mesh.castShadow = true;
  mesh.position.y = 1.0;
  scene.add(mesh);

  const labelDiv = document.createElement('div');
  labelDiv.className = 'node-label';
  labelDiv.textContent = playerId;
  labelDiv.style.background = '#101820db';
  labelDiv.style.color = '#4aa5f5';
  labelsContainer.appendChild(labelDiv);

  participantMarkers.set(playerId, { mesh, label: labelDiv });
}

function removeParticipantMarker(playerId) {
  const marker = participantMarkers.get(playerId);
  if (marker) {
    scene.remove(marker.mesh);
    marker.mesh.geometry.dispose();
    marker.mesh.material.dispose();
    marker.label.remove();
    participantMarkers.delete(playerId);
  }
}

function createCreatureMarker() {
  const geometry = new THREE.ConeGeometry(0.5, 1.2, 8);
  const material = new THREE.MeshStandardMaterial({
    color: 0xcc3333,
    emissive: 0x441111,
    roughness: 0.4,
    metalness: 0.3,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.kind = 'creature';
  mesh.castShadow = true;
  mesh.position.y = 1.0;
  mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);

  const labelDiv = document.createElement('div');
  labelDiv.className = 'node-label';
  labelDiv.textContent = 'DEV creature';
  labelDiv.style.background = '#2a1010db';
  labelDiv.style.color = '#ff6666';
  labelDiv.style.border = '1px solid #8b2a2a';
  labelsContainer.appendChild(labelDiv);

  creatureMarker = { mesh, label: labelDiv };
}

function updateLabels() {
  const width = stage.clientWidth;
  const height = stage.clientHeight;

  for (const [nodeId, labelDiv] of nodeLabels) {
    const pos = NODE_POSITIONS[nodeId];
    if (!pos) continue;
    const vector = new THREE.Vector3(...pos);
    labelDiv.textContent = width < 500 ? COMPACT_LABELS[nodeId] : labelDiv.title.replace(/\s*\(DEV[^)]*\)/, '');
    vector.project(camera);
    const x = (vector.x * 0.5 + 0.5) * width;
    const y = (-vector.y * 0.5 + 0.5) * height;
    labelDiv.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
    labelDiv.style.display = vector.z < 1 ? 'block' : 'none';
  }

  for (const [playerId, marker] of participantMarkers) {
    if (marker.mesh.position) {
      const vector = marker.mesh.position.clone().project(camera);
      const x = (vector.x * 0.5 + 0.5) * width;
      const y = (-vector.y * 0.5 + 0.5) * height;
      marker.label.style.transform = `translate(-50%, -100%) translate(${x}px, ${y - 20}px)`;
      marker.label.style.display = vector.z < 1 ? 'block' : 'none';
    }
  }

  if (creatureMarker && creatureMarker.mesh.position) {
    const vector = creatureMarker.mesh.position.clone().project(camera);
    const x = (vector.x * 0.5 + 0.5) * width;
    const y = (-vector.y * 0.5 + 0.5) * height;
    creatureMarker.label.style.transform = `translate(-50%, -100%) translate(${x}px, ${y - 20}px)`;
    creatureMarker.label.style.display = vector.z < 1 ? 'block' : 'none';
  }
}

async function loadGLB(url, loadGen) {
  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(url);
    if (isDisposed || isStopped || loadGen !== loadGeneration) {
      if (gltf.scene) disposeObject(gltf.scene);
      return null;
    }
    return gltf;
  } catch (err) {
    if (isDisposed || isStopped || loadGen !== loadGeneration) return null;
    console.error(`Failed to load ${url}:`, err);
    return null;
  }
}

function disposeObject(obj) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  obj.traverse((child) => {
    if (child.geometry) geometries.add(child.geometry);
    for (const material of (Array.isArray(child.material) ? child.material : [child.material])) {
      if (!material) continue;
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value?.isTexture) textures.add(value);
      }
    }
  });
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

function groundModel(model, height, url) {
  const box = new THREE.Box3().setFromObject(model);
  model.scale.multiplyScalar(height / Math.max(box.max.y - box.min.y, 0.001));
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  model.position.y -= box.min.y;
  model.userData.restY = model.position.y;
  model.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.userData.gltfUrl = url;
      child.onAfterRender = () => renderedAssets.add(url);
    }
  });
}

async function loadAssets() {
  const thisGen = ++loadGeneration;

  const [lanternGltf, pouchGltf] = await Promise.all([
    loadGLB(LANTERN_URL, thisGen),
    loadGLB(POUCH_URL, thisGen),
  ]);

  if (isDisposed || isStopped || thisGen !== loadGeneration) {
    for (const gltf of [lanternGltf, pouchGltf]) if (gltf?.scene) disposeObject(gltf.scene);
    return;
  }

  if (lanternGltf?.scene) {
    lanternModel = lanternGltf.scene;
    groundModel(lanternModel, 3.5, LANTERN_URL);
    lanternModel.position.x = -1.8;
    lanternModel.traverse(child => { child.userData.gltfUrl = LANTERN_URL; });
    scene.add(lanternModel);
    lanternLoaded = true;
  }

  if (pouchGltf?.scene) {
    pouchModel = pouchGltf.scene;
    groundModel(pouchModel, 1.2, POUCH_URL);
    pouchModel.position.x = 1.2;
    pouchModel.traverse(child => { child.userData.gltfUrl = POUCH_URL; });
    scene.add(pouchModel);
    pouchLoaded = true;
  }
  if (currentSnapshot) updateOfferings(currentSnapshot);
  dirty = true;
}

function updateOfferings(snapshot) {
  snapshot.offerings.forEach((offering, index) => {
    let marker = offeringMarkers.get(offering.id);
    if (!marker) {
      marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshStandardMaterial({ color: 0xdcb574 }));
      marker.userData.offeringId = offering.id;
      scene.add(marker); offeringMarkers.set(offering.id, marker);
    }
    const carrier = snapshot.players.find(p => p.id === offering.carriedBy);
    const nodeId = carrier?.nodeId || offering.nodeId;
    const pos = NODE_POSITIONS[nodeId];
    marker.visible = offering.state !== 'DELIVERED' && !!pos;
    if (pos) marker.position.set(pos[0] + 0.45 + (index % 3) * 0.35, carrier ? 1.65 : 0.6, pos[2] + 0.4);
    marker.userData.state = offering.state;
    marker.userData.nodeId = nodeId;
  });
  if (pouchModel) {
    const offering = snapshot.offerings.find(o => o.id === snapshot.you?.carryingOfferingId) || snapshot.offerings.find(o => o.state === 'STAGED');
    const marker = offering && offeringMarkers.get(offering.id);
    pouchModel.visible = !!marker?.visible && !snapshot.round.complete;
    if (marker) {
      pouchModel.position.x = marker.position.x;
      pouchModel.position.z = marker.position.z;
      pouchModel.position.y = pouchModel.userData.restY + (offering.state === 'CARRIED' ? 1.25 : 0);
      pouchModel.userData.offeringId = offering.id;
    }
  }
}

function updateFromSnapshot(snapshot) {
  if (!snapshot || isDisposed || stopLatched) return;

  currentSnapshot = snapshot;
  const me = snapshot.you;
  const nodes = snapshot.nodes;
  const players = snapshot.players;
  const creature = snapshot.creature;
  const stopped = snapshot.stop.stopped;

  if (stopped && !stopLatched) {
    latchStop();
    return;
  }

  if (me) {
    currentPlayerId = me.id;
  }

  for (const node of nodes) {
    if (!nodeMeshes.has(node.id)) {
      createNodePedestal(node.id, node.label, node.forbidden, node.forbidden ? [] : node.connections.filter(id => !nodes.find(n => n.id === id)?.forbidden));
    }
  }

  for (const player of players) {
    if (!participantMarkers.has(player.id) && player.connected) {
      createParticipantMarker(player.id);
    }
    if (participantMarkers.has(player.id) && !player.connected) {
      removeParticipantMarker(player.id);
    }

    const marker = participantMarkers.get(player.id);
    if (marker && player.connected) {
      const pos = NODE_POSITIONS[player.nodeId];
      if (pos) {
        marker.mesh.position.set(pos[0], 1.0, pos[2]);
        marker.mesh.userData.playerId = player.id;
      }
    }
  }

  if (!creatureMarker) {
    createCreatureMarker();
  }

  if (creatureMarker && creature.nodeId) {
    const pos = NODE_POSITIONS[creature.nodeId];
    if (pos) {
      creatureMarker.mesh.position.set(pos[0], 1.0, pos[2]);
    }
  }

  updateOfferings(snapshot);
  stopBtn.disabled = !me;
  statusEl.textContent = `${snapshot.round.state} · ${snapshot.round.deliveries} / ${snapshot.round.target} offerings · ${players.filter(p => p.connected).length} connected`;
  dirty = true;
}

function latchStop() {
  if (stopLatched || isDisposed) return;
  stopLatched = true;
  isStopped = true;
  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }
  loadGeneration++;
  rig.controls.enabled = false;
  stopBtn.disabled = true;
  stopBtn.textContent = 'STOPPED';
  resetBtn.disabled = true;
  statusEl.textContent = 'STOPPED · scene latched; remote receipt may be delayed';
}

function renderLoop(time) {
  animationId = null;
  if (isDisposed || isStopped) return;
  pollIframeSnapshot();
  if (isStopped) return;

  const dt = Math.min((time - lastTime) / 1000, 0.1);
  lastTime = time;

  let needsRender = rig.update(dt) || dirty;

  if (needsRender) {
    renderer.render(scene, camera);
    renderCount++;
    updateLabels();
    dirty = false;
  }
  animationId = requestAnimationFrame(renderLoop);
}

function startLoop() {
  if (animationId !== null || isDisposed || isStopped) return;
  lastTime = performance.now();
  animationId = requestAnimationFrame(renderLoop);
}

function onResize() {
  if (isDisposed) return;
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  fitCamera();
  invalidate();
}

const ro = new ResizeObserver(onResize);
ro.observe(stage);

const resetBtn = document.getElementById('reset');
function onReset() {
  if (!isStopped) {
    rig.setView('home');
  }
}
resetBtn.addEventListener('click', onReset);

const stopBtn = document.getElementById('stop');
const controlsIframe = document.getElementById('controls');

function invokeOuterStop() {
  if (stopLatched) return;
  latchStop();
  stopBtn.disabled = true;
  stopBtn.textContent = 'STOPPED';

  if (controlsIframe.contentWindow && controlsIframe.contentWindow.document) {
    const allStopBtn = controlsIframe.contentWindow.document.getElementById('all-stop');
    if (allStopBtn && !allStopBtn.disabled) {
      allStopBtn.click();
    }
  }
}

stopBtn.addEventListener('click', invokeOuterStop);

function handleReducedMotionChange(e) {
  rig.controls.enableDamping = !e.matches;
  dirty = true;
}
reducedMotionMQ.addEventListener('change', handleReducedMotionChange);

function pollIframeSnapshot() {
  if (isDisposed || stopLatched) return;
  if (controlsIframe.contentWindow && controlsIframe.contentWindow.__testState) {
    const snapshot = controlsIframe.contentWindow.__testState.getSnapshot();
    const locallyStopped = controlsIframe.contentWindow.__testState.getLocallyStopped();
    if (locallyStopped || snapshot?.stop.stopped) {
      latchStop();
      return;
    }
    if (snapshot && snapshot !== currentSnapshot) updateFromSnapshot(snapshot);
  }
}

const statusEl = document.getElementById('status');
function fitCamera() {
  const box = new THREE.Box3(new THREE.Vector3(-3, 0, -1), new THREE.Vector3(19, 4, 19));
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const halfVertical = THREE.MathUtils.degToRad(camera.fov / 2);
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * camera.aspect);
  const direction = new THREE.Vector3(0, 2.3, 1.5).normalize();
  let low = sphere.radius * 1.01, high = sphere.radius / Math.sin(Math.min(halfVertical, halfHorizontal)) * 2;
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
  // Fit projected scene bounds rather than leaving the large empty margins
  // of a sphere around the flat graph. Fifteen percent also protects labels.
  for (let i = 0; i < 24; i++) {
    const candidate = (low + high) / 2;
    camera.position.copy(sphere.center).addScaledVector(direction, candidate);
    camera.lookAt(sphere.center); camera.updateMatrixWorld(true);
    const fits = corners.every(corner => {
      const p = corner.clone().project(camera);
      return Math.abs(p.x) <= 0.85 && Math.abs(p.y) <= 0.85 && p.z > -1 && p.z < 1;
    });
    if (fits) high = candidate; else low = candidate;
  }
  const distance = high;
  const position = sphere.center.clone().addScaledVector(direction, distance);
  baseViews.home.position = position.toArray(); baseViews.home.target = sphere.center.toArray();
  rig.controls.minDistance = sphere.radius * 0.8; rig.controls.maxDistance = distance * 2.5;
  camera.far = distance + sphere.radius * 5; camera.updateProjectionMatrix();
  if (!isStopped) rig.reset();
}

function getState() {
  return {
    disposed: isDisposed,
    stopped: isStopped,
    stopLatched,
    snapshot: currentSnapshot,
    playerId: currentPlayerId,
    lanternLoaded,
    pouchLoaded,
    lanternUrl: LANTERN_URL,
    pouchUrl: POUCH_URL,
    renderedAssets: [...renderedAssets],
    renderCount,
    rafPending: animationId !== null,
    reducedMotion: reducedMotionMQ.matches,
    participants: Object.fromEntries([...participantMarkers].map(([id, marker]) => [id, marker.mesh.position.toArray()])),
    offerings: Object.fromEntries([...offeringMarkers].map(([id, marker]) => [id, { visible: marker.visible, state: marker.userData.state, nodeId: marker.userData.nodeId, position: marker.position.toArray() }])),
    participantCount: participantMarkers.size,
    creaturePosition: creatureMarker?.mesh?.position?.toArray() || null,
    renderStats: renderer.info.render,
  };
}

function dispose() {
  if (isDisposed) return;
  isDisposed = true;

  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }

  ro.disconnect();
  reducedMotionMQ.removeEventListener('change', handleReducedMotionChange);

  resetBtn.removeEventListener('click', onReset);
  stopBtn.removeEventListener('click', invokeOuterStop);

  for (const [nodeId, group] of nodeMeshes) {
    scene.remove(group);
    group.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach(m => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    });
  }
  nodeMeshes.clear();

  for (const [nodeId, labelDiv] of nodeLabels) {
    labelDiv.remove();
  }
  nodeLabels.clear();

  for (const [edgeKey, edge] of edgeLines) {
    scene.remove(edge);
    edge.geometry.dispose();
    edge.material.dispose();
  }
  edgeLines.clear();

  for (const [playerId, marker] of participantMarkers) {
    scene.remove(marker.mesh);
    marker.mesh.geometry.dispose();
    marker.mesh.material.dispose();
    marker.label.remove();
  }
  participantMarkers.clear();
  for (const marker of offeringMarkers.values()) { scene.remove(marker); disposeObject(marker); }
  offeringMarkers.clear();

  if (creatureMarker) {
    scene.remove(creatureMarker.mesh);
    creatureMarker.mesh.geometry.dispose();
    creatureMarker.mesh.material.dispose();
    creatureMarker.label.remove();
    creatureMarker = null;
  }

  if (lanternModel) {
    scene.remove(lanternModel);
    disposeObject(lanternModel);
    lanternModel = null;
  }

  if (pouchModel) {
    scene.remove(pouchModel);
    disposeObject(pouchModel);
    pouchModel = null;
  }

  rig.dispose();

  renderer.dispose();
  ground.geometry.dispose();
  ground.material.dispose();
  dir.shadow.dispose();
  scene.clear();

  canvas.remove();

}

const sceneAPI = {
  getScene: () => scene,
  getCamera: () => camera,
  getRenderer: () => renderer,
  getState,
  dispose,
};

window.__scene = sceneAPI;

rig.controls.enableDamping = !reducedMotionMQ.matches;
fitCamera();
statusEl.textContent = 'Loading scene props; connect the existing controls to join.';
startLoop();
loadAssets();
