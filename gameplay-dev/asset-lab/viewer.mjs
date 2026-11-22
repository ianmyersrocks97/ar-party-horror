// viewer.mjs — Asset Lab viewer. Three.js r0.169.0 via importmap. Polyfork CC BY 4.0 assets.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCameraRig } from './sources/camera-orbit-follow.js';
import { installViewer } from './sources/viewer-contract.js';
import { minJerk, spring } from './motion.mjs';

const ASSETS = [
  { id: 'arched-black-cat-407cf6', name: 'Arched Black Cat', file: 'arched-black-cat-407cf6.glb', credit: 'Black Cat by Polyfork', url: 'https://polyfork.dev/asset/arched-black-cat-407cf6' },
  { id: 'bubbling-tripod-cauldron-124e15', name: 'Bubbling Tripod Cauldron', file: 'bubbling-tripod-cauldron-124e15.glb', credit: 'Bubbling Tripod Cauldron by Polyfork', url: 'https://polyfork.dev/asset/bubbling-tripod-cauldron-124e15' },
  { id: 'carved-headstone-09d9f8', name: 'Carved Headstone', file: 'carved-headstone-09d9f8.glb', credit: 'Carved Headstone by Polyfork', url: 'https://polyfork.dev/asset/carved-headstone-09d9f8' },
  { id: 'cemetery-lantern-post-fed352', name: 'Cemetery Lantern Post', file: 'cemetery-lantern-post-fed352.glb', credit: 'Cemetery Lantern Post by Polyfork', url: 'https://polyfork.dev/asset/cemetery-lantern-post-fed352' },
  { id: 'coffin-prop-d62082', name: 'Coffin Prop', file: 'coffin-prop-d62082.glb', credit: 'Coffin Prop by Polyfork', url: 'https://polyfork.dev/asset/coffin-prop-d62082' },
  { id: 'coin-pouch-be4dd8', name: 'Coin Pouch', file: 'coin-pouch-be4dd8.glb', credit: 'Coin Pouch by Polyfork', url: 'https://polyfork.dev/asset/coin-pouch-be4dd8' },
  { id: 'copper-coin-b4ebbb', name: 'Copper Coin', file: 'copper-coin-b4ebbb.glb', credit: 'Copper Coin by Polyfork', url: 'https://polyfork.dev/asset/copper-coin-b4ebbb' },
  { id: 'giant-yard-skeleton-770f04', name: 'Giant Yard Skeleton', file: 'giant-yard-skeleton-770f04.glb', credit: 'Giant Yard Skeleton by Polyfork', url: 'https://polyfork.dev/asset/giant-yard-skeleton-770f04' },
];

const CC_BY_4 = 'https://creativecommons.org/licenses/by/4.0/';
const CATALOG_COMMIT = '2415051f2dcb4d7dac8c4e6c83379514fd6ceab3';

const PREVIEW_DURATION = 1.2;
const PREVIEW_SPRING = { stiffness: 60, damping: 8 };

export function createAssetViewer(container) {
  if (!(container instanceof HTMLElement)) throw new Error('createAssetViewer requires a container element');

  // --- Three.js scene setup ---
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
  container.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0d0d);

  const camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.01, 100);
  camera.position.set(0, 2, 5);

  // Ground plane (dark readable)
  const groundGeo = new THREE.PlaneGeometry(100, 100);
  const groundMat = new THREE.ShadowMaterial({ opacity: 0.18, color: 0x000000 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  ground.receiveShadow = true;
  scene.add(ground);

  // Lighting
  const hemi = new THREE.HemisphereLight(0xffffff, 0x1a1a1a, 0.9);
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

  // Camera rig with limits and views
  const limits = { minPolarDeg: 10, maxPolarDeg: 160, minDist: 0.5, maxDist: 25 };
  const baseViews = {
    front: { position: [0, 1.5, 6], target: [0, 1, 0] },
    side: { position: [6, 1.5, 0], target: [0, 1, 0] },
    top: { position: [0, 10, 0], target: [0, 0, 0] },
    'three-quarter': { position: [4.2, 3.5, 4.2], target: [0, 1, 0] },
  };

  let dirty = true;
  let activeView = 'three-quarter';
  const invalidate = () => { dirty = true; };
  const rig = createCameraRig({ camera, canvas, limits, views: baseViews, invalidate: () => invalidate() });

  // Install viewer contract
  const { markReady } = installViewer({ camera, controls: rig.controls, views: baseViews, setView: (n) => { activeView = n; return rig.setView(n); }, invalidate });
  const captureContract = window.__viewer;

  // State
  let currentAsset = null;
  let currentModel = null;
  let currentMixer = null;
  let currentAnimations = [];
  let animationId = null;
  let lastTime = 0;
  let isPaused = false;
  let isDisposed = false;
  let isStopped = false;
  let previewActive = false;
  let previewElapsed = 0;
  let previewRest = 0;
  let previewSpring = null;
  let previewTarget = null;
  let loadGeneration = 0;
  let modelRendered = false;
  let statusEl = null;
  let previewBtn = null;
  let reducedMotionListener = null;
  let reducedMotionMQ = null;

  // Resize handler
  function onResize() {
    if (isDisposed) return;
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (currentModel) fitViews();
    invalidate();
  }
  const ro = new ResizeObserver(onResize);
  ro.observe(container);

  // Demand-driven render loop
  function renderLoop(time) {
    if (isDisposed) return;
    animationId = requestAnimationFrame(renderLoop);
    const dt = Math.min((time - lastTime) / 1000, 0.1);
    lastTime = time;

    let needsRender = rig.update(dt) || dirty;

    if (currentMixer && previewActive && !isPaused && !reducedMotionMQ.matches) {
      const hasPlayingAction = currentAnimations.some(a => a.isRunning());
      if (hasPlayingAction) {
        currentMixer.update(dt);
        needsRender = true;
      }
    }

    if (previewActive && previewSpring && currentModel && !isPaused && !reducedMotionMQ.matches) {
      previewElapsed += dt;
      const t = Math.min(previewElapsed / PREVIEW_DURATION, 1);
      previewSpring.step(Math.sin(Math.PI * minJerk(t)) * previewTarget, dt);
      currentModel.rotation.y = previewRest + previewSpring.x;
      needsRender = true;
      if (t >= 1) {
        finishPreview();
      }
    }

    if (needsRender) {
      renderer.render(scene, camera);
      dirty = false;
      if (currentModel && !modelRendered) {
        modelRendered = true;
        markReady();
      }
    }
  }

  function startLoop() {
    lastTime = performance.now();
    animationId = requestAnimationFrame(renderLoop);
  }

  function stopLoop() {
    if (animationId) { cancelAnimationFrame(animationId); animationId = null; }
  }

  // Status display
  function setStatus(msg, isError = false) {
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.style.color = isError ? '#ff6b6b' : '#aaa';
    }
  }

  function clearStatus() { if (statusEl) statusEl.textContent = ''; }

  function finishPreview() {
    if (previewActive && currentModel) {
      currentMixer?.stopAllAction();
      currentModel.rotation.y = previewRest;
    }
    previewActive = false;
    previewSpring = null;
    previewTarget = null;
    invalidate();
  }

  function disposeObject(model) {
    const geometries = new Set(), materials = new Set(), textures = new Set();
    model.traverse(obj => {
      if (obj.geometry) geometries.add(obj.geometry);
      for (const material of (Array.isArray(obj.material) ? obj.material : [obj.material])) {
        if (!material) continue;
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
    for (const texture of textures) texture.dispose();
    for (const material of materials) material.dispose();
    for (const geometry of geometries) geometry.dispose();
  }

  function fitViews() {
    if (!currentModel) return;
    const box = new THREE.Box3().setFromObject(currentModel);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 0.001);
    const verticalHalfFov = THREE.MathUtils.degToRad(camera.fov) / 2;
    const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * camera.aspect);
    // Bounding sphere fit keeps every named view inside both FOVs and the UI margins.
    const distance = radius / Math.sin(Math.min(verticalHalfFov, horizontalHalfFov)) * 1.5;
    camera.near = Math.max(radius / 1000, 0.0001);
    camera.far = distance * 10 + radius;
    camera.updateProjectionMatrix();
    rig.controls.minDistance = radius * 1.1;
    rig.controls.maxDistance = distance * 4;
    rig.controls.minPolarAngle = 0.001;
    rig.controls.maxPolarAngle = Math.PI * 0.49;
    for (const [name, direction] of Object.entries({ front: [0, 0.08, 1], side: [1, 0.08, 0], top: [0, 1, 0.001], 'three-quarter': [1, 0.7, 1] })) {
      baseViews[name] = { position: center.clone().addScaledVector(new THREE.Vector3(...direction).normalize(), distance).toArray(), target: center.toArray() };
    }
    rig.setView(activeView);
    invalidate();
  }

  // Dispose current model completely
  function disposeModel() {
    const modelToDispose = currentModel;
    if (modelToDispose) {
      scene.remove(modelToDispose);
      disposeObject(modelToDispose);
      currentModel = null;
    }
    if (currentMixer) {
      currentMixer.stopAllAction();
      if (modelToDispose) currentMixer.uncacheRoot(modelToDispose);
      currentMixer = null;
    }
    currentAnimations = [];
    previewActive = false;
    previewSpring = null;
    previewTarget = null;
    modelRendered = false;
    window.__sceneReady = false;
  }

  // Load GLB, fit bounds, ground it
  async function loadAsset(asset) {
    if (isDisposed || isStopped) return;
    const thisGen = ++loadGeneration;

    disposeModel();
    setStatus(`Loading ${asset.name}…`);

    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync(`assets/${asset.file}`);
      if (isDisposed || isStopped || thisGen !== loadGeneration) {
        if (gltf.scene) disposeObject(gltf.scene);
        return;
      }

      currentModel = gltf.scene;
      scene.add(currentModel);

      // Enable shadows
      currentModel.traverse((obj) => {
        if (obj.isMesh) { obj.castShadow = true; obj.receiveShadow = true; }
      });

      // Compute bounds and fit
      const box = new THREE.Box3().setFromObject(currentModel);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);

      // Ground the model (bottom at y=0)
      const offsetY = -box.min.y;
      currentModel.position.y = offsetY;

      fitViews();

      // Animations - DO NOT auto-play; only play during explicit preview if needed
      if (gltf.animations && gltf.animations.length) {
        currentMixer = new THREE.AnimationMixer(currentModel);
        currentAnimations = gltf.animations.map(clip => currentMixer.clipAction(clip));
        // Animations are created but NOT played - they wait for explicit preview trigger
      }

      currentAsset = asset;
      const select = container.querySelector('select');
      if (select) select.value = asset.id;
      updateCreditUI(asset);
      clearStatus();
    } catch (err) {
      if (err.name === 'AbortError' || isDisposed || isStopped || thisGen !== loadGeneration) return;
      console.error(err);
      setStatus(`Failed to load ${asset.name}: ${err.message}`, true);
    }
  }

  // Preview interaction: one finite spring-driven motion on button press
  function triggerPreview() {
    if (!currentModel || previewActive || isPaused || isStopped || reducedMotionMQ.matches) return;
    previewRest = currentModel.rotation.y;
    previewSpring = spring(PREVIEW_SPRING.stiffness, PREVIEW_SPRING.damping, 0);
    previewTarget = 0.24;
    previewElapsed = 0;
    previewActive = true;

    // If model has animations, play one clip during preview
    if (currentAnimations.length > 0) {
      const action = currentAnimations[0];
      action.reset().play();
      action.setLoop(THREE.LoopOnce);
      action.clampWhenFinished = true;
    }
  }

  // UI creation
  function buildUI() {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;font:13px/1.4 system-ui,sans-serif;color:#e0e0e0;pointer-events:none;';

    // Top bar: title + asset selector
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;gap:8px;align-items:center;padding:8px 12px;background:rgba(0,0,0,0.7);border-bottom:1px solid #222;pointer-events:auto;flex-wrap:wrap;';
    top.innerHTML = `<strong style="font-size:14px;">Asset Lab — Development / Unity integration pending</strong>`;

    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Asset');
    select.style.cssText = 'margin-left:auto;padding:4px 8px;background:#1a1a1a;border:1px solid #333;border-radius:4px;color:#e0e0e0;font:inherit;min-width:160px;';
    ASSETS.forEach(a => { const opt = document.createElement('option'); opt.value = a.id; opt.textContent = a.name; select.appendChild(opt); });
    select.addEventListener('change', () => loadAsset(ASSETS.find(a => a.id === select.value)));
    top.appendChild(select);

    // View buttons
    const viewBar = document.createElement('div');
    viewBar.style.cssText = 'display:flex;gap:4px;padding:0 12px 8px;pointer-events:auto;flex-wrap:wrap;';
    ['front', 'side', 'top', 'three-quarter'].forEach(name => {
      const btn = document.createElement('button');
      btn.textContent = name.charAt(0).toUpperCase() + name.slice(1).replace('-', ' ');
      btn.style.cssText = 'padding:4px 10px;background:#1a1a1a;border:1px solid #333;border-radius:4px;color:#e0e0e0;font:inherit;cursor:pointer;';
      btn.addEventListener('click', () => { activeView = name; rig.setView(name); });
      viewBar.appendChild(btn);
    });
    const resetBtn = document.createElement('button');
    resetBtn.textContent = 'Reset';
    resetBtn.style.cssText = 'margin-left:auto;padding:4px 10px;background:#1a1a1a;border:1px solid #333;border-radius:4px;color:#e0e0e0;font:inherit;cursor:pointer;';
    resetBtn.addEventListener('click', () => { activeView = 'three-quarter'; rig.setView(activeView); });
    viewBar.appendChild(resetBtn);
    top.appendChild(viewBar);

    wrap.appendChild(top);

    // Bottom bar: credit + controls
    const bottom = document.createElement('div');
    bottom.style.cssText = 'margin-top:auto;display:flex;flex-direction:column;gap:6px;padding:8px 12px;background:rgba(0,0,0,0.7);border-top:1px solid #222;pointer-events:auto;';

    const creditRow = document.createElement('div');
    creditRow.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:#aaa;';
    creditRow.innerHTML = `<span id="credit-name"></span><a id="credit-link" href="#" target="_blank" rel="noopener" style="color:#6aa;text-decoration:none;">Asset Page</a><a id="credit-license" href="${CC_BY_4}" target="_blank" rel="noopener" style="color:#6aa;text-decoration:none;">CC BY 4.0</a>`;
    bottom.appendChild(creditRow);

    const controlsRow = document.createElement('div');
    controlsRow.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12px;color:#888;';

    const pauseBtn = document.createElement('button');
    pauseBtn.textContent = 'Pause';
    pauseBtn.style.cssText = 'padding:4px 10px;background:#1a1a1a;border:1px solid #333;border-radius:4px;color:#e0e0e0;font:inherit;cursor:pointer;';
    pauseBtn.addEventListener('click', () => {
      if (isStopped) return;
      isPaused = !isPaused;
      pauseBtn.textContent = isPaused ? 'Resume' : 'Pause';
      if (!isPaused) lastTime = performance.now();
    });
    controlsRow.appendChild(pauseBtn);

    previewBtn = document.createElement('button');
    previewBtn.textContent = 'Preview Motion';
    previewBtn.style.cssText = 'padding:4px 10px;background:#1a1a1a;border:1px solid #333;border-radius:4px;color:#e0e0e0;font:inherit;cursor:pointer;';
    previewBtn.addEventListener('click', triggerPreview);
    controlsRow.appendChild(previewBtn);

    // Reduced motion handling
    reducedMotionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    function applyReducedMotion(matches) {
      if (previewBtn) {
        previewBtn.disabled = matches || isStopped;
        previewBtn.style.opacity = matches ? '0.5' : '1';
        previewBtn.title = matches ? 'Reduced motion enabled' : '';
      }
      if (matches) finishPreview();
    }
    applyReducedMotion(reducedMotionMQ.matches);
    reducedMotionListener = (e) => applyReducedMotion(e.matches);
    reducedMotionMQ.addEventListener('change', reducedMotionListener);

    const hint = document.createElement('span');
    hint.textContent = 'Drag to orbit • Scroll to zoom • Shift+Drag to pan (disabled)';
    hint.style.marginLeft = 'auto';
    controlsRow.appendChild(hint);

    bottom.appendChild(controlsRow);

    statusEl = document.createElement('div');
    statusEl.style.cssText = 'min-height:16px;font-size:11px;color:#aaa;';
    bottom.appendChild(statusEl);

    wrap.appendChild(bottom);
    container.appendChild(wrap);
  }

  function updateCreditUI(asset) {
    const nameEl = container.querySelector('#credit-name');
    const linkEl = container.querySelector('#credit-link');
    if (nameEl) nameEl.textContent = asset.credit;
    if (linkEl) linkEl.href = asset.url;
  }

  // Initialize
  buildUI();
  startLoop();

  // Load first asset
  loadAsset(ASSETS[0]);

  // API
  return {
    selectAsset(id) { const a = ASSETS.find(x => x.id === id); if (a) loadAsset(a); },
    setPaused(p) { if (isStopped) return; isPaused = !!p; const btn = Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Pause' || b.textContent === 'Resume'); if (btn) btn.textContent = isPaused ? 'Resume' : 'Pause'; if (!isPaused) lastTime = performance.now(); },
    stop() {
      isStopped = true;
      loadGeneration++;
      stopLoop();
      disposeModel();
      if (previewBtn) { previewBtn.disabled = true; previewBtn.style.opacity = '0.5'; }
    },
    dispose() {
      if (isDisposed) return;
      isDisposed = true;
      stopLoop();
      ro.disconnect();
      disposeModel();
      rig.dispose();
      renderer.dispose();
      ground.geometry.dispose(); ground.material.dispose();
      dir.shadow.dispose();
      scene.clear();
      if (reducedMotionMQ && reducedMotionListener) reducedMotionMQ.removeEventListener('change', reducedMotionListener);
      if (window.__viewer === captureContract) { delete window.__viewer; window.__sceneReady = false; }
      // Remove UI
      const ui = container.querySelector('div[style*="position:absolute"]');
      ui?.remove();
      canvas.remove();
    },
    status() {
      return {
        ready: !!currentModel && modelRendered,
        asset: currentAsset?.id || null,
        animations: currentAnimations.length,
        paused: isPaused,
        stopped: isStopped,
        disposed: isDisposed,
      };
    },
    // Expose renderer for test harness patching
    getRenderer() { return renderer; },
    getScene() { return scene; },
    getCamera() { return camera; },
  };
}
