export const MAP_VIEWER_JS = `import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCameraRig } from '/assets/camera-orbit-follow.js';

export async function downloadMap(sceneUrl, token, filename) {
  const res = await fetch(sceneUrl, { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) throw new Error('Map download failed (' + res.status + '). Retry.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function showMap(container, jobId, token, sceneUrl = '/api/map-jobs/' + encodeURIComponent(jobId) + '/scene') {
  const roomBase = sceneUrl.replace(/\\/scene$/, '/room');
  const roomResponse = await fetch(roomBase + '/manifest', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
  if (roomResponse.ok) {
    const manifest = await roomResponse.json();
    if (manifest.representation === 'mesh') {
      const { showMeshRoomEditor } = await import('/assets/room-mesh-editor.mjs');
      return showMeshRoomEditor(container, sceneUrl, roomBase, token, manifest);
    }
    const { showRoomEditor } = await import('/assets/room-editor.mjs');
    return showRoomEditor(container, roomBase, token, manifest);
  }
  if (roomResponse.status !== 404) throw new Error('Could not load room (' + roomResponse.status + ').');
  const res = await fetch(sceneUrl, {
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch scene: ' + res.status);
  }
  const buffer = await res.arrayBuffer();
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buffer, '');
  const model = gltf.scene;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', '3D room preview');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a1a1a);
  scene.add(model);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(3, 6, 4);
  scene.add(light);

  const camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.1, 1000);
  camera.position.set(0, 1.6, 5);

  const box = new THREE.Box3().setFromObject(model);
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  const finite = Number.isFinite(sphere.radius) && sphere.radius > 0 && sphere.center.toArray().every(Number.isFinite);
  if (!finite) { renderer.dispose(); renderer.domElement.remove(); throw new Error('The reconstructed scene has no usable bounds.'); }
  if (finite) {
    const center = sphere.center;
    const radius = sphere.radius;
    camera.position.copy(center).add(new THREE.Vector3(0, radius * 0.3, radius * 2.5));
    camera.lookAt(center);
    camera.near = Math.max(0.01, radius * 0.01);
    camera.far = radius * 50;
    camera.updateProjectionMatrix();
  }

  const rig = createCameraRig({
    camera,
    canvas: renderer.domElement,
    limits: { minPolarDeg: 1, maxPolarDeg: 179, minDist: finite ? sphere.radius * 0.2 : 0.5, maxDist: finite ? sphere.radius * 20 : 50 },
    views: { home: { position: camera.position.toArray(), target: finite ? sphere.center.toArray() : [0, 0, 0] } },
    invalidate: () => { needsRender = true; },
  });
  rig.controls.enablePan = true;

  let needsRender = true;
  rig.reset();
  let lastTime = performance.now();
  function animate(time) {
    const dt = (time - lastTime) / 1000;
    lastTime = time;
    const moving = rig.update(dt);
    if (moving || needsRender) {
      renderer.render(scene, camera);
      needsRender = false;
    }
    rafId = requestAnimationFrame(animate);
  }
  let rafId = requestAnimationFrame(animate);

  const ro = new ResizeObserver(() => {
    if (!container.isConnected) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w > 0 && h > 0) {
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needsRender = true;
    }
  });
  ro.observe(container);

  let meshCount = 0, vertexCount = 0;
  model.traverse(obj => {
    if (obj.isMesh) {
      meshCount++;
      const geom = obj.geometry;
      if (geom.attributes.position) vertexCount += geom.attributes.position.count;
    }
  });

  renderer.render(scene, camera);
  container.dataset.state = 'loaded';
  container.dataset.meshCount = String(meshCount);
  container.dataset.vertexCount = String(vertexCount);

  return {
    reset: () => { rig.reset(); needsRender = true; },
    dispose: () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      rig.dispose();
      model.traverse(obj => {
        if (obj.isMesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach(m => { for (const value of Object.values(m)) if (value && value.isTexture) value.dispose(); m.dispose(); });
          } else if (obj.material) {
            for (const value of Object.values(obj.material)) if (value && value.isTexture) value.dispose();
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}`;

