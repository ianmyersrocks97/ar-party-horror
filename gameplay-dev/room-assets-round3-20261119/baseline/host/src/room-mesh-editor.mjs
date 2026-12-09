import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCameraRig } from '/assets/camera-orbit-follow.js';
import { mountRoomLocationPanel } from '/assets/room-location-panel.mjs';

export async function showMeshRoomEditor(container, sceneUrl, roomBase, token, manifest) {
  const transform = manifest?.reconstructionToGlb;
  const matrixRowsValid = Array.isArray(transform) && transform.length === 4 && transform.every(row => Array.isArray(row) && row.length === 4 && row.every(Number.isFinite));
  const flatTransform = matrixRowsValid ? transform.flat() : [];
  const rotation = matrixRowsValid ? [transform[0].slice(0, 3), transform[1].slice(0, 3), transform[2].slice(0, 3)] : [];
  const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
  const det = matrixRowsValid ? rotation[0][0] * (rotation[1][1] * rotation[2][2] - rotation[1][2] * rotation[2][1]) - rotation[0][1] * (rotation[1][0] * rotation[2][2] - rotation[1][2] * rotation[2][0]) + rotation[0][2] * (rotation[1][0] * rotation[2][1] - rotation[1][1] * rotation[2][0]) : 0;
  const rigid = matrixRowsValid && [0, 1, 2].every(i => Math.abs(dot(rotation[i], rotation[i]) - 1) < 1e-4) &&
    Math.abs(dot(rotation[0], rotation[1])) < 1e-4 && Math.abs(dot(rotation[0], rotation[2])) < 1e-4 && Math.abs(dot(rotation[1], rotation[2])) < 1e-4 &&
    Math.abs(det - 1) < 1e-4 && transform[3].every((value, index) => Math.abs(value - (index === 3 ? 1 : 0)) < 1e-6);
  if (manifest?.representation !== 'mesh' || !/^[a-f\d]{64}$/i.test(manifest.frameId || '') ||
      !rigid) throw new Error('The mesh room manifest is invalid.');

  const headers = { Authorization: 'Bearer ' + token };
  let disposed = false, dirty = false, anchorBusy = false, anchors = [], savedAnchors = [], revision = 0, anchorsLoaded = false;
  let sceneLoadError = '', anchorLoadError = '';
  let model = null, scene = null, renderer = null, camera = null, rig = null, resizeObserver = null, raf = 0;
  let panel = null, anchorGeneration = 0, sceneGeneration = 0;
  const originalStyle = { height: container.style.height, maxWidth: container.style.maxWidth, overflowX: container.style.overflowX };
  const reconstructionToGlb = new THREE.Matrix4().set(...flatTransform);
  const glbToReconstruction = reconstructionToGlb.clone().invert();

  container.style.height = 'auto';
  container.style.maxWidth = '100%';
  container.style.overflowX = 'hidden';
  container.innerHTML = '<div data-mesh-viewport style="height:clamp(360px,60vh,680px);position:relative;touch-action:none;overflow:hidden;background:#111820;border-radius:6px"></div>' +
    '<section data-mesh-controls aria-label="Mesh room anchors" style="box-sizing:border-box;width:100%;max-width:100%;padding:12px;background:#161b25;color:#eee;display:grid;gap:10px;overflow-wrap:anywhere">' +
    '<strong>Room anchors</strong><label style="display:grid;gap:4px">Anchor name <input data-anchor-label maxlength="80" aria-label="Anchor name" style="box-sizing:border-box;width:100%;max-width:100%;min-height:38px;font:inherit;color:#eee;background:#101826;border:1px solid #52637d;border-radius:4px"></label>' +
    '<div style="display:flex;flex-wrap:wrap;gap:8px"><button data-place type="button">Place anchor</button><button data-save type="button" disabled>Save anchors</button><button data-reload type="button">Reload anchors</button><button data-reset type="button">Reset view</button></div>' +
    '<div data-anchor-status role="status" aria-live="polite">Loading mesh and saved anchors…</div><div data-anchor-list role="list" aria-label="Saved room anchors"></div></section>';
  const viewport = container.querySelector('[data-mesh-viewport]');
  const controls = container.querySelector('[data-mesh-controls]');
  const status = container.querySelector('[data-anchor-status]');
  const list = container.querySelector('[data-anchor-list]');
  const placeButton = container.querySelector('[data-place]');
  const saveButton = container.querySelector('[data-save]');
  const reloadButton = container.querySelector('[data-reload]');
  const labelInput = container.querySelector('[data-anchor-label]');
  placeButton.disabled = true;
  const setStatus = (message) => { if (!disposed) status.textContent = message; };
  function setBusy(value) {
    anchorBusy = value;
    labelInput.disabled = anchorBusy;
    placeButton.disabled = anchorBusy || !renderer || !anchorsLoaded;
    saveButton.disabled = anchorBusy || !dirty;
    reloadButton.disabled = anchorBusy;
    for (const control of list.querySelectorAll('[data-anchor-action]')) control.disabled = anchorBusy;
  }
  const refreshLoadStatus = () => {
    if (sceneLoadError) setStatus(sceneLoadError + ' Use Retry mesh to try again.');
    else if (anchorLoadError) setStatus(anchorLoadError + ' Retry with Reload anchors.');
    else if (anchorsLoaded && renderer) setStatus('Mesh and saved anchors loaded. Place an anchor on the reconstructed surface.');
    else if (anchorsLoaded) setStatus('Saved anchors loaded. Waiting for the mesh…');
  };
  for (const button of controls.querySelectorAll('button')) Object.assign(button.style, { minHeight: '38px', maxWidth: '100%', font: 'inherit' });
  const request = async (url, options = {}) => {
    const response = await fetch(url, { ...options, headers: { ...headers, ...options.headers }, cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || 'Room request failed (' + response.status + ').');
      error.status = response.status;
      throw error;
    }
    return data;
  };

  function setDirty(value) {
    dirty = value;
    saveButton.disabled = anchorBusy || !dirty;
    container.dataset.roomDirty = String(dirty);
  }
  function markerPoint(anchor) {
    return new THREE.Vector3(...anchor.position).applyMatrix4(reconstructionToGlb);
  }
  function drawAnchors() {
    if (!scene) return;
    for (const child of [...scene.children]) if (child.userData.roomAnchorMarker) {
      scene.remove(child); child.geometry.dispose(); child.material.dispose();
    }
    const radius = Math.max(0.018, (new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere()).radius || 1) * 0.009);
    for (const anchor of anchors) {
      const marker = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), new THREE.MeshStandardMaterial({ color: savedAnchors.some(saved => saved.id === anchor.id) ? 0x66e6a3 : 0xffb347, roughness: 0.55 }));
      marker.userData.roomAnchorMarker = true;
      marker.position.copy(markerPoint(anchor));
      scene.add(marker);
    }
    invalidate();
  }
  function renderList() {
    list.replaceChildren();
    if (!anchors.length) { list.textContent = 'No saved anchors yet.'; return; }
    for (const anchor of anchors) {
      const row = document.createElement('div');
      row.setAttribute('role', 'listitem');
      row.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:6px;align-items:center;margin-top:6px;min-width:0';
      const label = document.createElement('span'); label.textContent = anchor.label; label.style.overflowWrap = 'anywhere';
      const rename = document.createElement('button'); rename.type = 'button'; rename.textContent = 'Rename'; rename.setAttribute('aria-label', 'Rename ' + anchor.label); rename.dataset.anchorAction = '';
      rename.onclick = () => {
        if (anchorBusy) return;
        const input = document.createElement('input'); input.type = 'text'; input.maxLength = 80; input.value = anchor.label; input.setAttribute('aria-label', 'New label for ' + anchor.label);
        input.dataset.anchorAction = '';
        const saveRename = document.createElement('button'); saveRename.type = 'button'; saveRename.textContent = 'Apply name'; saveRename.onclick = () => {
          if (anchorBusy) return;
          const next = input.value.trim(); if (!next) { setStatus('Anchor labels cannot be empty.'); return; }
          anchor.label = next; setDirty(true); renderList(); drawAnchors(); setStatus('Unsaved anchor changes. Save or reload to continue.');
        };
        saveRename.dataset.anchorAction = '';
        row.replaceChildren(input, saveRename);
        input.focus();
      };
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Delete'; remove.setAttribute('aria-label', 'Delete ' + anchor.label); remove.dataset.anchorAction = '';
      remove.onclick = () => { if (anchorBusy) return; anchors = anchors.filter(item => item.id !== anchor.id); setDirty(true); renderList(); drawAnchors(); setStatus('Unsaved anchor changes. Save or reload to continue.'); };
      row.append(label, rename, remove); list.append(row);
    }
  }
  function replaceSaved(data) {
    if (!data || data.version !== 1 || data.frameId !== manifest.frameId || !Number.isSafeInteger(data.revision) || !Array.isArray(data.anchors) || data.anchors.length > 64) throw new Error('Saved anchors do not match this mesh frame.');
    const seen = new Set();
    for (const anchor of data.anchors) {
      if (!anchor || typeof anchor.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(anchor.id) || ['__proto__', 'constructor', 'prototype'].includes(anchor.id) || seen.has(anchor.id) || typeof anchor.label !== 'string' || !anchor.label.trim() || anchor.label.trim().length > 80 || !Array.isArray(anchor.position) || anchor.position.length !== 3 || !anchor.position.every(Number.isFinite)) throw new Error('Saved anchors contain invalid data.');
      seen.add(anchor.id);
    }
    revision = data.revision; savedAnchors = data.anchors.map(a => ({ id: a.id, label: a.label.trim(), position: [...a.position] }));
    anchors = savedAnchors.map(a => ({ ...a, position: [...a.position] }));
    anchorsLoaded = true; anchorLoadError = '';
    setDirty(false); renderList(); drawAnchors();
    container.dataset.anchorRevision = String(revision);
  }
  function mountPanel() {
    panel?.dispose(); panel = null;
    if (disposed) return;
    panel = mountRoomLocationPanel(container, {
      base: roomBase, token,
      manifest: { frameId: manifest.frameId, objects: savedAnchors.map(a => ({ id: a.id, label: a.label, center: [...a.position] })) },
      getEdits: () => ({}), isDirty: () => dirty || anchorBusy
    });
  }
  async function loadAnchors({ confirmDiscard = false } = {}) {
    if (disposed || anchorBusy) return;
    if (dirty && confirmDiscard && !window.confirm('Discard unsaved anchor changes and reload saved anchors?')) return;
    const generation = ++anchorGeneration;
    setBusy(true);
    try {
      const data = await request(roomBase + '/anchors');
      if (disposed || generation !== anchorGeneration) return;
      replaceSaved(data); mountPanel();
      refreshLoadStatus();
    } catch (error) {
      if (!disposed && generation === anchorGeneration) { anchorLoadError = error.status === 409 ? 'Anchor frame is stale. Reload the mesh room before placing anchors.' : error.message; refreshLoadStatus(); }
    } finally { if (!disposed && generation === anchorGeneration) setBusy(false); }
  }
  async function retryScene() {
    if (disposed || renderer) return;
    const generation = ++sceneGeneration;
    setStatus('Loading mesh…');
    try {
      const response = await fetch(sceneUrl, { headers, cache: 'no-store' });
      if (!response.ok) throw new Error('Map download failed (' + response.status + '). Retry.');
      const buffer = await response.arrayBuffer();
      if (disposed || generation !== sceneGeneration) return;
      const gltf = await new GLTFLoader().parseAsync(buffer, '');
      if (disposed || generation !== sceneGeneration) { disposeModel(gltf.scene); return; }
      model = gltf.scene;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model), sphere = box.getBoundingSphere(new THREE.Sphere());
      if (!Number.isFinite(sphere.radius) || sphere.radius <= 0 || !sphere.center.toArray().every(Number.isFinite)) { disposeModel(model); model = null; throw new Error('The reconstructed scene has no usable bounds.'); }
      scene = new THREE.Scene(); scene.background = new THREE.Color(0x1a1a1a); scene.add(model);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2));
      const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(3, 6, 4); scene.add(light);
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); viewport.append(renderer.domElement);
      renderer.domElement.setAttribute('aria-label', '3D mesh room anchor editor'); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; renderer.domElement.style.display = 'block';
      camera = new THREE.PerspectiveCamera(60, 1, Math.max(0.01, sphere.radius * .01), sphere.radius * 50);
      camera.position.copy(sphere.center).add(new THREE.Vector3(0, sphere.radius * .3, sphere.radius * 2.5)); camera.lookAt(sphere.center);
      rig = createCameraRig({ camera, canvas: renderer.domElement, limits: { minPolarDeg: 1, maxPolarDeg: 179, minDist: sphere.radius * .2, maxDist: sphere.radius * 20 }, views: { home: { position: camera.position.toArray(), target: sphere.center.toArray() } }, invalidate });
      rig.controls.enablePan = true; rig.reset();
      resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container); resize();
      drawAnchors(); startRender();
      container.dataset.state = 'loaded'; container.dataset.meshCount = String(countMeshes(model));
      placeButton.disabled = anchorBusy || !anchorsLoaded;
      controls.querySelector('[data-retry-scene]')?.remove();
      sceneLoadError = ''; refreshLoadStatus();
    } catch (error) {
      if (!disposed && generation === sceneGeneration) {
        sceneLoadError = error.message; refreshLoadStatus();
        container.dataset.state = 'error';
        if (!controls.querySelector('[data-retry-scene]')) { const retry = document.createElement('button'); retry.type = 'button'; retry.dataset.retryScene = ''; retry.textContent = 'Retry mesh'; retry.onclick = retryScene; controls.querySelector('[data-reset]').before(retry); }
      }
    }
  }
  function countMeshes(root) { let count = 0; root.traverse(object => { if (object.isMesh) count++; }); return count; }
  function disposeModel(root) {
    root?.traverse(object => { if (object.isMesh) { object.geometry?.dispose(); for (const material of (Array.isArray(object.material) ? object.material : [object.material])) if (material) { for (const value of Object.values(material)) if (value?.isTexture) value.dispose(); material.dispose(); } } });
  }
  function resize() {
    if (!renderer || !camera || disposed) return;
    const width = Math.max(1, viewport.clientWidth), height = Math.max(1, viewport.clientHeight);
    renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); invalidate();
  }
  function invalidate() { if (!disposed) renderer && renderer.render(scene, camera); }
  function startRender() {
    let last = performance.now();
    const animate = time => { if (disposed || !renderer) return; const moving = rig?.update((time - last) / 1000); last = time; if (moving) renderer.render(scene, camera); raf = requestAnimationFrame(animate); };
    raf = requestAnimationFrame(animate);
  }
  function hitAt(event) {
    if (!camera || !model) return null;
    const rect = viewport.getBoundingClientRect();
    const raycaster = new THREE.Raycaster(); raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height * 2 - 1)), camera);
    model.updateMatrixWorld(true);
    const hit = raycaster.intersectObject(model, true).find(item => item.object.isMesh);
    return hit?.point || null;
  }
  let armed = false, pointerStart = null;
  placeButton.onclick = () => {
    if (anchorBusy) return;
    armed = !armed; placeButton.setAttribute('aria-pressed', String(armed));
    setStatus(armed ? 'Anchor placement armed. Tap or click the mesh surface.' : 'Anchor placement cancelled.');
  };
  viewport.addEventListener('pointerdown', event => { pointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId }; });
  viewport.addEventListener('pointerup', event => {
    const start = pointerStart; pointerStart = null;
    if (!start || start.id !== event.pointerId || !armed || anchorBusy || !anchorsLoaded || !model || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    const label = labelInput.value.trim();
    if (!label || label.length > 80) { setStatus('Enter an anchor name up to 80 characters before placing it.'); labelInput.focus(); return; }
    if (anchors.length >= 64) { setStatus('This room already has the maximum of 64 anchors.'); return; }
    const hit = hitAt(event);
    if (!hit) { setStatus('No mesh surface was hit. Tap a visible reconstructed surface.'); return; }
    const position = hit.clone().applyMatrix4(glbToReconstruction).toArray();
    if (!position.every(Number.isFinite)) { setStatus('The surface hit could not be converted to the room frame.'); return; }
    anchors.push({ id: crypto.randomUUID().replaceAll('-', ''), label, position });
    armed = false; placeButton.setAttribute('aria-pressed', 'false'); setDirty(true); renderList(); drawAnchors();
    setStatus('Unsaved anchor changes. Save anchors to make them available for cues.');
  });
  saveButton.onclick = async () => {
    if (disposed || anchorBusy || !dirty) return;
    const snapshot = anchors.map(anchor => ({ id: anchor.id, label: anchor.label, position: [...anchor.position] }));
    const generation = ++anchorGeneration;
    setBusy(true);
    try {
      const data = await request(roomBase + '/anchors', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ frameId: manifest.frameId, revision, anchors: snapshot }) });
      if (disposed || generation !== anchorGeneration) return;
      replaceSaved(data); mountPanel(); setStatus('Anchors saved to PC. Saved anchors are available for location cues.');
    } catch (error) {
      if (disposed || generation !== anchorGeneration) return;
      setStatus(error.status === 409 ? 'Saved anchors changed or this mesh frame is stale. Reload anchors to review the current saved version.' : error.message + ' Your unsaved anchors are still here; retry Save anchors.');
    } finally { if (!disposed && generation === anchorGeneration) setBusy(false); }
  };
  reloadButton.onclick = () => loadAnchors({ confirmDiscard: true });
  container.querySelector('[data-reset]').onclick = () => { rig?.reset(); invalidate(); };
  await Promise.all([retryScene(), loadAnchors()]);
  return {
    reset: () => { rig?.reset(); invalidate(); },
    dispose: () => {
      if (disposed) return;
      disposed = true; ++anchorGeneration; ++sceneGeneration; cancelAnimationFrame(raf); resizeObserver?.disconnect();
      panel?.dispose(); rig?.dispose();
      if (scene) for (const child of [...scene.children]) if (child.userData.roomAnchorMarker) { scene.remove(child); child.geometry.dispose(); child.material.dispose(); }
      disposeModel(model); renderer?.dispose(); renderer?.domElement.remove();
      container.replaceChildren(); container.style.height = originalStyle.height; container.style.maxWidth = originalStyle.maxWidth; container.style.overflowX = originalStyle.overflowX;
    }
  };
}
