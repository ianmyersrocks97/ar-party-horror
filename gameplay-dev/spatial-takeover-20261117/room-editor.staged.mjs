import * as THREE from 'three';
import { Viewer, SceneFormat } from '/assets/gaussian-splats-3d.module.js';

import { recolorPly } from '/assets/room-paint.mjs';
import { mountSpatialPanel } from '/assets/room-spatial-panel.mjs';

export async function showRoomEditor(container, base, token, manifest) {
  const headers={Authorization:'Bearer '+token};
  const request=async(path,options={}) => {
    const response=await fetch(base+path,{...options,headers:{...headers,...options.headers},cache:'no-store'});
    if(!response.ok) { const detail=await response.json().catch(()=>({}));const error=new Error(detail.error || 'Room request failed ('+response.status+').');error.status=response.status;throw error; }
    return response;
  };
  const saved=await (await request('/edits')).json();
  let revision=saved.revision, edits=saved.objects, viewer=null, selectionHelper=null, disposed=false, loading=false, selected='', unsaved=false;
  const buffers=new Map(), objectIndexes=new Map(), rendered=new Map();
  const originalHeight=container.style.height;
  container.style.height='auto';
  container.innerHTML='<div class="room-scene-viewport" style="height:clamp(360px,60vh,680px);position:relative;touch-action:none;"></div><div class="room-edit-panel" style="padding:12px;background:#161b25;color:#eee;display:grid;gap:10px;"><div data-room-summary></div><label>Viewpoint <select data-viewpoint aria-label="Viewpoint"></select></label><label>Room object <select data-object aria-label="Room object"><option value="">Select an object</option></select></label><fieldset data-fields disabled style="border:1px solid #46556c;display:grid;gap:9px;"><legend>Edit selected object</legend><label>Object ID <input data-id aria-label="Object ID" readonly></label><label>Name <input data-name aria-label="Object name" maxlength="100"></label><label><input data-hidden aria-label="Hide object" type="checkbox"> Hide object</label><div style="display:flex;flex-wrap:wrap;gap:8px;">'+['X','Y','Z'].map(axis=>'<label>Move '+axis+' <input style="width:5em;" data-move="'+axis.toLowerCase()+'" aria-label="Move '+axis+'" type="number" min="-10000" max="10000" step="0.05" value="0"></label>').join('')+'</div><label>Rotation <input data-rotation aria-label="Object rotation" type="range" min="0" max="360" step="5" value="0"></label><label>Size <input data-scale aria-label="Object size" type="number" min="0.01" max="100" step="0.05" value="1"></label><label>Recolor <input data-color aria-label="Object color" type="color" value="#bbbbbb"></label><label>Replace with room object <select data-replacement aria-label="Replace with room object"><option value="">Original object</option></select></label><button data-reset-object type="button">Reset object</button></fieldset><div style="display:flex;flex-wrap:wrap;gap:8px;"><button data-save type="button" disabled>Save changes to PC</button><button data-home type="button">Reset viewpoint</button><button data-fullscreen type="button">Full screen</button></div><div data-room-status role="status">Loading room...</div><small>Geometry and labels are estimates. Changes are saved on your PC.</small></div>';
  const $=selector=>container.querySelector(selector), viewport=$('.room-scene-viewport'), status=$('[data-room-status]');
  const spatialContainer=document.createElement('section');
  spatialContainer.setAttribute('aria-label','Room location');
  container.appendChild(spatialContainer);
  let spatial=null;
  const refreshSpatial=()=>{if(spatial)Promise.resolve(spatial.refresh()).catch(error=>{spatialContainer.textContent='Location controls: '+error.message;});};
  for(const label of container.querySelectorAll('.room-edit-panel label'))Object.assign(label.style,{display:'grid',gap:'4px',minWidth:'0'});
  for(const control of container.querySelectorAll('.room-edit-panel select,.room-edit-panel input')) {
    Object.assign(control.style,{maxWidth:'100%',minHeight:'38px',font:'inherit',color:'#eee',background:'#101826',border:'1px solid #52637d',borderRadius:'4px'});
  }
  $('[data-hidden]').parentElement.style.display='flex';
  $('[data-fields]').style.minWidth='0';
  const up=new THREE.Vector3(...manifest.camera.up).normalize();
  const objects=new Map(manifest.objects.map(o=>[o.id,o]));
  const setStatus=message=>{status.textContent=message;};
  const getEdit=id=>edits[id] || {};
  const edit=()=>edits[selected] ||= {};
  const option=(select,value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);};
  for(const object of manifest.objects) option($('[data-object]'),object.id,getEdit(object.id).label || object.label);
  manifest.cameras.forEach((camera,index)=>option($('[data-viewpoint]'),String(index),'View '+(index+1)));
  $('[data-viewpoint]').value=String(Math.floor(manifest.cameras.length/2));
  $('[data-room-summary]').textContent=manifest.objects.length+' labeled room parts';

  async function asset(filename) {
    if(!buffers.has(filename)) buffers.set(filename,await (await request('/assets/'+encodeURIComponent(filename))).arrayBuffer());
    return buffers.get(filename);
  }
  const apply=(scene,object,change) => {
    scene.position.fromArray(object.center).add(new THREE.Vector3(...(change.position || [0,0,0])));
    scene.quaternion.fromArray(change.rotation || [0,0,0,1]);
    scene.scale.fromArray(change.scale || [1,1,1]);
    const source=rendered.get(object.id);
    if(source && source!==object) {
      const sizes=object.bounds.max.map((v,i)=>v-object.bounds.min[i]);
      const other=source.bounds.max.map((v,i)=>v-source.bounds.min[i]);
      scene.scale.multiplyScalar(Math.max(...sizes)/Math.max(...other));
    }
    scene.opacity=change.hidden ? 0 : 1;
    scene.updateMatrixWorld(true);
  };
  function refreshSelection() {
    if(!selectionHelper)return;
    selectionHelper.visible=!!selected && !getEdit(selected).hidden;
    if(!selected)return;
    const source=rendered.get(selected), center=new THREE.Vector3(...source.center);
    const scene=viewer.getSplatScene(objectIndexes.get(selected));scene.updateMatrixWorld(true);
    selectionHelper.box.set(new THREE.Vector3(...source.bounds.min).sub(center),new THREE.Vector3(...source.bounds.max).sub(center)).applyMatrix4(scene.matrixWorld);
  }
  async function rebuild() {
    if(loading || disposed)return;
    loading=true;$('[data-fields]').disabled=true;
    const urls=[];
    try {
      const pose=viewer?.camera && viewer?.controls ? {position:viewer.camera.position.toArray(),target:viewer.controls.target.toArray()} : manifest.camera;
      if(selectionHelper){selectionHelper.geometry.dispose();selectionHelper.material.dispose();selectionHelper=null;}
      const previous=viewer;viewer=null;
      if(previous)await previous.dispose();
      viewport.replaceChildren();objectIndexes.clear();rendered.clear();
      viewer=new Viewer({rootElement:viewport,cameraUp:manifest.camera.up,initialCameraPosition:pose.position,
        initialCameraLookAt:pose.target,dynamicScene:true,enableOptionalEffects:true,
        sharedMemoryForWorkers:window.crossOriginIsolated===true,ignoreDevicePixelRatio:true,
        sphericalHarmonicsDegree:2,gpuAcceleratedSort:false});
      const sceneOptions=[];
      const add=async(filename,color)=>{
        const original=await asset(filename);
        const buffer=color ? recolorPly(original,color,manifest.colorBasis) : original;
        const url=URL.createObjectURL(new Blob([buffer],{type:'application/octet-stream'}));urls.push(url);
        sceneOptions.push({path:url,format:SceneFormat.Ply,splatAlphaRemovalThreshold:5});
        return sceneOptions.length-1;
      };
      if(manifest.background)await add(manifest.background);
      for(const object of manifest.objects) {
        const change=getEdit(object.id), source=objects.get(change.replacement) || object;
        const index=await add(source.ply,change.color);
        objectIndexes.set(object.id,index);rendered.set(object.id,source);
      }
      await viewer.addSplatScenes(sceneOptions,false);
      if(disposed){await viewer.dispose();return;}
      for(const object of manifest.objects) {
        const change=getEdit(object.id), source=rendered.get(object.id), scene=viewer.getSplatScene(objectIndexes.get(object.id));
        apply(scene,object,change);
      }
      viewer.start();
      selectionHelper=new THREE.Box3Helper(new THREE.Box3(),0x6dffa0);
      viewer.threeScene.add(selectionHelper);refreshSelection();
      viewer.renderer.domElement.setAttribute('aria-label','Editable 3D room');
      container.dataset.state='loaded';container.dataset.gaussianCount=String(manifest.gaussianCount);
      container.dataset.objectCount=String(manifest.objects.length);
      container.dataset.roomRevision=String(revision);
      setStatus(unsaved ? 'Unsaved changes. Save them to your PC.' : 'Room loaded. Choose an object to edit.');
    } finally {
      urls.forEach(url=>URL.revokeObjectURL(url));loading=false;
      $('[data-fields]').disabled=!selected;
    }
  }
  function applySelected() {
    if(!selected || loading)return;
    apply(viewer.getSplatScene(objectIndexes.get(selected)),objects.get(selected),getEdit(selected));
    refreshSelection();
    unsaved=true;$('[data-save]').disabled=false;setStatus('Unsaved changes. Save them to your PC.');
    refreshSpatial();
  }
  function select(id) {
    selected=id;container.dataset.selectedObject=id;
    refreshSelection();
    $('[data-object]').value=id;$('[data-fields]').disabled=!id;
    if(!id)return;
    const object=objects.get(id), change=getEdit(id);
    $('[data-id]').value=id;$('[data-name]').value=change.label || object.label;
    $('[data-hidden]').checked=!!change.hidden;
    [...container.querySelectorAll('[data-move]')].forEach((input,i)=>input.value=String((change.position || [0,0,0])[i]));
    const q=new THREE.Quaternion(...(change.rotation || [0,0,0,1]));
    const angle=2*Math.atan2(new THREE.Vector3(q.x,q.y,q.z).dot(up),q.w)*180/Math.PI;
    $('[data-rotation]').value=String((angle+360)%360);
    $('[data-scale]').value=String(change.scale?.[0] || 1);$('[data-color]').value=change.color || '#bbbbbb';
    $('[data-replacement]').replaceChildren();option($('[data-replacement]'),'','Original object');
    manifest.objects.filter(o=>o.id!==id).forEach(o=>option($('[data-replacement]'),o.id,getEdit(o.id).label || o.label));
    $('[data-replacement]').value=change.replacement || '';
  }
  $('[data-object]').onchange=e=>select(e.target.value);
  $('[data-hidden]').onchange=e=>{edit().hidden=e.target.checked;applySelected();};
  $('[data-name]').onchange=e=>{
    edit().label=e.target.value.trim() || objects.get(selected).label;
    $('[data-object]').selectedOptions[0].textContent=edit().label;applySelected();
  };
  for(const input of container.querySelectorAll('[data-move]'))input.onchange=()=>{
    const position=[...container.querySelectorAll('[data-move]')].map(i=>Number(i.value));
    if(position.some(n=>!Number.isFinite(n) || Math.abs(n)>10000)){setStatus('Enter valid move coordinates.');return;}
    edit().position=position;applySelected();
  };
  $('[data-rotation]').oninput=e=>{edit().rotation=new THREE.Quaternion().setFromAxisAngle(up,Number(e.target.value)*Math.PI/180).toArray();applySelected();};
  $('[data-scale]').onchange=e=>{const scale=Number(e.target.value);if(!Number.isFinite(scale)||scale<.01||scale>100)return;edit().scale=[scale,scale,scale];applySelected();};
  const rebuildChange=async()=>{unsaved=true;$('[data-save]').disabled=false;refreshSpatial();try{await rebuild();}catch(error){setStatus(error.message);}};
  $('[data-color]').onchange=async e=>{edit().color=e.target.value;await rebuildChange();};
  $('[data-replacement]').onchange=async e=>{edit().replacement=e.target.value || null;await rebuildChange();};
  $('[data-reset-object]').onclick=async()=>{delete edits[selected];select(selected);await rebuildChange();};
  async function save() {
    $('[data-save]').disabled=true;
    try {
      const response=await request('/edits',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,objects:edits})});
      const result=await response.json();revision=result.revision;edits=result.objects;unsaved=false;
      container.dataset.roomRevision=String(revision);setStatus('Changes saved to PC.');
      refreshSpatial();
    }catch(error){$('[data-save]').disabled=false;setStatus(error.message);}
  }
  $('[data-save]').onclick=save;
  function cameraView(index) {
    if(!viewer || loading)return;
    const camera=manifest.cameras[index];
    viewer.camera.position.fromArray(camera.pos);viewer.camera.up.fromArray(camera.up);
    viewer.controls.target.copy(new THREE.Vector3(...camera.pos).add(new THREE.Vector3(...camera.forward)));
    viewer.camera.lookAt(viewer.controls.target);viewer.controls.update();
    $('[data-viewpoint]').value=String(index);
  }
  $('[data-viewpoint]').onchange=e=>cameraView(Number(e.target.value));
  const reset=()=>cameraView(Math.floor(manifest.cameras.length/2));
  $('[data-home]').onclick=reset;
  $('[data-fullscreen]').onclick=()=>viewport.requestFullscreen?.().catch(error=>setStatus(error.message));
  let pointerStart=null;
  viewport.addEventListener('pointerdown',event=>{pointerStart=[event.clientX,event.clientY];});
  viewport.addEventListener('pointerup',event=>{
    if(!pointerStart || loading || !viewer || Math.hypot(event.clientX-pointerStart[0],event.clientY-pointerStart[1])>6)return;
    const bounds=viewport.getBoundingClientRect(), ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((event.clientX-bounds.left)/bounds.width*2-1,-(event.clientY-bounds.top)/bounds.height*2+1),viewer.camera);
    let closest=null, distance=Infinity;
    for(const object of manifest.objects) {
      if(getEdit(object.id).hidden)continue;
      const source=rendered.get(object.id), center=new THREE.Vector3(...source.center);
      const box=new THREE.Box3(new THREE.Vector3(...source.bounds.min).sub(center),new THREE.Vector3(...source.bounds.max).sub(center));
      const scene=viewer.getSplatScene(objectIndexes.get(object.id));scene.updateMatrixWorld(true);box.applyMatrix4(scene.matrixWorld);
      const point=ray.ray.intersectBox(box,new THREE.Vector3());
      if(point && point.distanceTo(ray.ray.origin)<distance){closest=object.id;distance=point.distanceTo(ray.ray.origin);}
    }
    if(closest)select(closest);
  });
  try{await rebuild();}catch(error){if(viewer)await viewer.dispose();container.replaceChildren();container.style.height=originalHeight;throw error;}
  try{spatial=await mountSpatialPanel(spatialContainer,{request,manifest,getEdits:()=>edits,getEditsRevision:()=>revision,isDirty:()=>unsaved});}
  catch(error){spatialContainer.textContent='Location controls unavailable: '+error.message;}
  return {reset,dispose:()=>{disposed=true;spatial?.dispose();buffers.clear();if(selectionHelper){selectionHelper.geometry.dispose();selectionHelper.material.dispose();}if(viewer)Promise.resolve(viewer.dispose()).catch(()=>{});container.replaceChildren();container.style.height=originalHeight;}};
}
