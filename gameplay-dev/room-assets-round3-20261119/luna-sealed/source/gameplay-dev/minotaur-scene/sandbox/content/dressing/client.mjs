import { GLTFLoader } from '/lab/vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { swapBudget } from './budget.mjs';

const cache = new Map();
const cloneResources = (THREE, root) => {
  const copy = root.clone(true);
  const originals=[];root.traverse(o=>originals.push(o));const clones=[];copy.traverse(o=>clones.push(o));const bySourceUuid=new Map(originals.map((o,i)=>[o.uuid,clones[i]]));
  copy.traverse(o=>{if(o.isSkinnedMesh){const index=clones.indexOf(o),source=originals[index],s=source.skeleton,bones=s.bones.map(b=>bySourceUuid.get(b.uuid));if(bones.some(b=>!b))throw Error('Skinned model clone lost a rest-pose bone');o.bind(new THREE.Skeleton(bones,s.boneInverses),source.bindMatrix);}});
  copy.traverse(o => { if (o.isMesh) { const cloneMaterial=m=>{const c=m.clone();for(const [k,v]of Object.entries(c))if(v?.isTexture)c[k]=v.clone();return c;};o.material = Array.isArray(o.material) ? o.material.map(cloneMaterial) : cloneMaterial(o.material); } });
  return copy;
};
const disposeTree = root => root?.traverse(o => { if (o.isSkinnedMesh) o.skeleton?.dispose(); if (o.isMesh) { o.geometry?.dispose(); for (const m of (Array.isArray(o.material) ? o.material : [o.material])) { if(!m)continue;for(const v of Object.values(m))if(v?.isTexture){v.dispose();if(v.image?.close)v.image.close();}m.dispose(); } } });
const disposeCloneTree = root => root?.traverse(o => { if (o.isSkinnedMesh) o.skeleton?.dispose(); if (o.isMesh) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) { if(!m)continue;for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose(); } });

export function createDressing({ THREE, layer, camera, renderer, elements, onChange }) {
  const loader = new GLTFLoader(), raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const live = new Map(), rows = new Map(), roomCache = new Map();
  let draft = null, room = null, active = null, selectedId = null, generation = 0, closed = false;
  let pendingCandidate = null, revalidation={stale:false,valid:true,currentRoomRevision:null}, recovery=false;
  const $ = id => elements[id];
  const rowsReady = (async()=>{let offset=0,total=Infinity;while(offset<total){const r=await fetch(`/sandbox/content/api/dressing/catalog?limit=100&offset=${offset}`),j=await r.json();if(!r.ok)throw Error(j.error);total=j.total;for(const row of j.items)rows.set(row.id,row);offset+=j.items.length;if(!j.items.length)break;}renderCatalog('');$('dressingRole').replaceChildren(...['hall','hall-fork','tribute-door','spine','corner-a','corner-b','mouth'].map(x=>new Option(x,x)));})();
  function renderCatalog(query){const needle=query.toLowerCase(),items=[...rows.values()].filter(x=>!needle||`${x.name} ${x.id} ${x.readiness} ${x.rightsStatus}`.toLowerCase().includes(needle)).slice(0,100);$('dressingAsset').replaceChildren(...items.map(x=>new Option(`${x.name} · ${x.readiness==='ready-local'?'local DEV':x.readiness}`,x.id)));}
  function bounds(source) { source.updateMatrixWorld(true); return new THREE.Box3().setFromObject(source,true); }
  function pinnedAsset(item,run){const current=rows.get(item.assetId);if(!current)throw Error(`Unknown dressing asset ${item.assetId}`);if(!run)return current;const pinned=active?.catalog?.[item.id];if(!pinned||pinned.id!==item.assetId)throw Error(`Frozen run metadata missing or mismatched for object ${item.id}`);if(pinned.sha256!==current.sha256||pinned.bytes!==current.bytes||JSON.stringify(pinned.sourceBounds)!==JSON.stringify(current.sourceBounds))throw Error(`Frozen run asset ${item.assetId} differs from the local catalog (run ${pinned.sha256}, local ${current.sha256})`);return pinned;}
  async function template(id) {
    if (!cache.has(id)) cache.set(id, loader.loadAsync(`/sandbox/content/api/dressing/asset/${encodeURIComponent(id)}`).then(g => {
      const root = g.scene, box = bounds(root), size = box.getSize(new THREE.Vector3());
      if (![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite) || size.toArray().some(n => n <= 0)) throw Error(`Invalid source bounds for ${id}`);
      const measured={min:box.min.toArray(),max:box.max.toArray(),size:size.toArray()}, expected=rows.get(id).sourceBounds;
      if(expected&&['min','max','size'].some(k=>measured[k].some((v,i)=>Math.abs(v-expected[k][i])>.001)))throw Error(`Measured bounds changed for ${id}`);
      return { root, box, size, max: Math.max(size.x, size.y, size.z), source: measured };
    }));
    try{return await cache.get(id);}catch(error){cache.delete(id);throw error;}
  }
  function resolved(object, source, roomData) {
    const anchorId = roomData.placements?.[object.nodeRole], anchor = roomData.anchors?.find(a => a.id === anchorId);
    if (!anchor) throw Error(`Missing role ${object.nodeRole} in ${roomData.roomId}`);
    const scale = object.sizeMeters / source.max, s = source.size, c = Math.cos(object.yawRadians), sn = Math.sin(object.yawRadians);
    const width = Math.abs(c * s.x * scale) + Math.abs(sn * s.z * scale), depth = Math.abs(sn * s.x * scale) + Math.abs(c * s.z * scale), height = s.y * scale;
    return { position: [anchor.position[0] + object.offsetMeters[0], 0, anchor.position[2] + object.offsetMeters[2]], size: [width, height, depth], scale, source };
  }
  function disposeClone(o) { if(!o)return;o.group.parent?.remove(o.group);disposeCloneTree(o.group);o.footprint.geometry.dispose();o.footprint.material.dispose();o.blob.geometry.dispose();o.blob.material.dispose(); }
  function disposeLive(items=live) { for (const o of items.values()) disposeClone(o); items.clear(); }
  function disposeStaged(items,staging){for(const o of items.values())disposeClone(o);items.clear();while(staging.children.length){const child=staging.children[0];staging.remove(child);child.geometry?.dispose();child.material?.dispose();}}
  function clearLayer() { while (layer.children.length) layer.remove(layer.children[0]); }
  async function draw() {
    if (closed) return;
    const run = $('sceneView')?.value === 'run', showRoom = run ? active?.room || room : room, dressing = run ? active?.dressing : draft;
    const operation = ++generation;
    if (!showRoom || !dressing) { disposeLive();clearLayer();return; }
    await rowsReady;
    if(closed||operation!==generation)return;
    const staged=new Map(),staging=new THREE.Group(),usedAssets=new Set(),budgetRows=new Map(rows);let metadataRows;try{metadataRows=dressing.objects.map(o=>pinnedAsset(o,run));for(const row of metadataRows)budgetRows.set(row.id,row);}catch(e){$('dressingMessage').textContent=e.message;return;}
    const {staged:desiredBudget,visible:visibleBudget}=swapBudget(dressing.objects,live,budgetRows),budget=desiredBudget+visibleBudget;
    if(budget>536870912){$('dressingMessage').textContent=`Scene swap budget exceeded (${Math.ceil(budget/1048576)} MiB of 512 MiB for current and staged props). Remove objects first or choose smaller models.`;return;}
      let drawError=false;const invalidObjects=new Set((!run&&dressing===draft?(revalidation.diagnostics||[]):[]).map(x=>x.diagnostic?.objectId).filter(Boolean));if(!run&&!recovery&&dressing===draft&&dressing.objects.length){try{await validateDraft(dressing.objects);}catch(e){drawError=true;for(const d of e.diagnostics||[])if(d.diagnostic?.objectId)invalidObjects.add(d.diagnostic.objectId);if(e.diagnostic?.objectId)invalidObjects.add(e.diagnostic.objectId);$('dressingMessage').textContent=`Draft placement needs repair: ${e.message}${e.diagnostic?` · ${e.diagnostic.objectId}: ${e.diagnostic.reason} (${e.diagnostic.blocker})`:''}`;}}if(closed||operation!==generation)return;
    for (const item of dressing.objects) {
      try {
        usedAssets.add(item.assetId);
        const src = await template(item.assetId); if (closed || operation !== generation) { disposeStaged(staged,staging);if(closed){for(const promise of cache.values())promise.then(x=>disposeTree(x.root)).catch(()=>{});cache.clear();}return; }
        const transform = resolved(item, src, showRoom), group = new THREE.Group();
        const model = cloneResources(THREE,src.root), normalized = new THREE.Group(); normalized.add(model); normalized.scale.setScalar(transform.scale);
        const center = src.box.getCenter(new THREE.Vector3()); model.position.set(-center.x, -src.box.min.y, -center.z);
        group.add(normalized); group.position.set(...transform.position); group.rotation.y = item.yawRadians; group.userData.dressingInstance = item.id;
        group.traverse(n => { if (n.isMesh) n.userData.dressingInstance = item.id; }); staging.add(group);
        const box = bounds(group), actualSize = box.getSize(new THREE.Vector3()), groundError = Math.abs(box.min.y);
        const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({ color: 0x080a0b, transparent: true, opacity: .62, depthWrite: false }));
        blob.rotation.x = -Math.PI / 2; blob.position.set(transform.position[0], .004, transform.position[2]); blob.scale.set(Math.max(.12, transform.size[0] * .62), Math.max(.12, transform.size[2] * .62), 1); staging.add(blob);
        const footprint = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: invalidObjects.has(item.id)?0xff3344:(item.id === selectedId ? 0x60e0ff : 0x84a4b2), transparent: true, opacity: invalidObjects.has(item.id)?.25:(item.id === selectedId ? .18 : .08), side: THREE.DoubleSide, depthWrite: false }));
        footprint.rotation.x = -Math.PI / 2; footprint.position.set(transform.position[0], .008, transform.position[2]); footprint.scale.set(transform.size[0], transform.size[2], 1); staging.add(footprint);
        staged.set(item.id, { group, normalized, blob, footprint, transform, box, actualSize, groundError, assetId:item.assetId, assetMetadata:pinnedAsset(item,run) });
      } catch (error) { disposeStaged(staged,staging); if (!closed && operation === generation) { drawError=true;$('dressingMessage').textContent = `Could not load ${item.assetId}: ${error.message}`;const keep=new Set([...live.values()].map(o=>o.assetId));for(const [id,p]of cache)if(!keep.has(id)){p.then(x=>disposeTree(x.root)).catch(()=>{});cache.delete(id);} } return; }
    }
    if(operation!==generation||closed){disposeStaged(staged,staging);return;}disposeLive();clearLayer();for(const child of [...staging.children]){staging.remove(child);layer.add(child);}for(const [id,o]of staged)live.set(id,o);for(const [id,p]of cache)if(!usedAssets.has(id)){p.then(x=>disposeTree(x.root)).catch(()=>{});cache.delete(id);}if(!drawError&&!$('dressingMessage').textContent.trim())$('dressingMessage').textContent = `${dressing.objects.length} visual props · ${dressing.roomId} · saved rev ${dressing.revision}${run ? ' (pinned run)' : ' (Author preview)'}`; refreshList(); renderer.render(layer.parent, camera);
  }
  function refreshList() {
    const isRun = $('sceneView')?.value === 'run', data = (isRun ? active?.dressing : draft) || { objects: [] }, select = $('dressingObject');
    select.replaceChildren(...data.objects.map(o => new Option(`${rows.get(o.assetId)?.name || o.assetId} · ${o.nodeRole} · ${o.id}`, o.id)));
    if (selectedId && data.objects.some(o => o.id === selectedId)) select.value = selectedId; else selectedId = select.value || data.objects[0]?.id || null;
    const item = data.objects.find(o => o.id === selectedId), liveItem = live.get(selectedId);
    for (const el of ['dressingRole','dressingX','dressingZ','dressingYaw','dressingSize','dressingApply','dressingDuplicate','dressingRemove']) $(el).disabled = !item || isRun;
    for (const el of ['dressingAdd','dressingSave','dressingReload','dressingAsset','dressingSearch','dressingReview']) $(el).disabled = isRun;
    if (!item) { $('dressingCredit').textContent = 'No props in this room. Add a local asset to begin.'; return; }
    $('dressingRole').value = item.nodeRole; $('dressingX').value = item.offsetMeters[0]; $('dressingZ').value = item.offsetMeters[2]; $('dressingYaw').value = (item.yawRadians * 180 / Math.PI).toFixed(1); $('dressingSize').value = item.sizeMeters;
    const asset = isRun?(active?.catalog?.[item.id]||rows.get(item.assetId)):rows.get(item.assetId), size = liveItem?.actualSize;
    const source=asset.url?` · <a target="_blank" rel="noopener" href="${asset.url}">Source</a>`:'';const license=asset.licenseUrl?` · <a target="_blank" rel="noopener" href="${asset.licenseUrl}">${asset.rightsStatus||asset.license||'License'}</a>`:` · ${asset.rightsStatus||'User-local source; commercial clearance not established'}`;
    $('dressingCredit').innerHTML = `${asset.credit||asset.name}${source}${license}<br>${asset.id} · W/H/D ${size ? size.toArray().map(n => `${n.toFixed(3)}m`).join(' / ') : 'loading bounds'} · ${liveItem ? `floor error ${liveItem.groundError.toFixed(4)}m` : ''}`;
  }
  function select(id) { selectedId = id; refreshList(); for (const [key, o] of live) o.footprint.material.color.setHex(key === id ? 0x60e0ff : 0x84a4b2); }
  function current() { return draft?.objects.find(o => o.id === selectedId); }
  function readForm() { const item = current(); if (!item) return; return {...item,nodeRole:$('dressingRole').value,offsetMeters:[Number($('dressingX').value),0,Number($('dressingZ').value)],yawRadians:Number($('dressingYaw').value)*Math.PI/180,sizeMeters:Number($('dressingSize').value)}; }
  async function validateDraft(objects = draft.objects) { const r = await fetch('/sandbox/content/api/dressing/validate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...draft, objects }) }), j = await r.json(); if (!r.ok) throw Object.assign(Error(j.error||j.diagnostics?.[0]?.message||'Dressing placement is invalid'), { diagnostic: j.diagnostics?.[0]?.diagnostic||j.diagnostic, diagnostics:j.diagnostics||[] }); return j; }
  async function loadRoom(id, roomData) {
    if(room&&draft&&room.roomId!==id&&JSON.stringify(draft)!==JSON.stringify(roomCache.get(room.roomId)?.draft)&&!confirm('Discard unsaved dressing edits and switch rooms?'))return false;
    const op = ++generation, response = await fetch(`/sandbox/content/api/dressing?roomId=${encodeURIComponent(id)}`), data = await response.json(); if (!response.ok) throw Error(data.error);
    if (closed || op !== generation) return;
    room = roomData; draft = structuredClone(data.dressing);revalidation=data.revalidation||{stale:false,valid:true,currentRoomRevision:roomData.revision,diagnostics:[]};recovery=!!revalidation.stale||!revalidation.valid;roomCache.set(id, { room: structuredClone(roomData), draft: structuredClone(draft) }); selectedId = draft.objects[0]?.id || null;await draw();if(recovery)$('dressingMessage').textContent=`Saved dressing needs review: saved room rev ${draft.roomRevision}, current room rev ${revalidation.currentRoomRevision}. ${revalidation.diagnostics?.length||0} placement diagnostic(s); no data was changed.`;return true;
  }
  async function save() {
    if (!draft || !$('sceneView') || $('sceneView').value !== 'author') return;
    if(pendingCandidate){$('dressingMessage').textContent='Apply the selected candidate before saving.';return;}if(recovery){$('dressingMessage').textContent='Review the current room revision and resolve every footprint diagnostic before saving.';return;}const savedRoom = draft.roomId, savedDraft = structuredClone(draft), op = generation;
    try { await validateDraft(savedDraft.objects);if(closed||op!==generation||room?.roomId!==savedRoom)return;const r = await fetch('/sandbox/content/api/dressing', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(savedDraft) }), j = await r.json(); if (!r.ok) throw Object.assign(Error(j.error), { diagnostic: j.diagnostic });
      if (closed || room?.roomId !== savedRoom || op !== generation) return;
      const newer = draft.objects !== savedDraft.objects && JSON.stringify(draft.objects) !== JSON.stringify(savedDraft.objects);
      if (!newer) draft = j; else draft.revision = j.revision;recovery=false;revalidation={stale:false,valid:true,currentRoomRevision:room.revision};
      roomCache.set(savedRoom, { room: structuredClone(room), draft: structuredClone(j) }); $('dressingMessage').textContent = `Saved dressing revision ${j.revision}`; onChange?.(); await draw();
    } catch (e) { if (!closed && room?.roomId === savedRoom) { $('dressingMessage').textContent = `${e.message}${e.diagnostic ? ` · ${e.diagnostic.objectId}: ${e.diagnostic.reason} (${e.diagnostic.blocker})` : ''}`; markInvalid(); } }
  }
  function markInvalid(ids=null) { const invalid=ids?new Set(ids):null;for (const [id,o] of live) if(!invalid||invalid.has(id))o.footprint.material.color.setHex(0xff3344); }
  $('dressingObject').onchange = () => select($('dressingObject').value);
  for (const id of ['dressingRole','dressingX','dressingZ','dressingYaw','dressingSize']) $(id).oninput = () => { const item=readForm();if(!item)return;pendingCandidate=item;drawCandidate(item);validateDraft(draft.objects.map(o=>o.id===item.id?item:o)).then(()=>{if(pendingCandidate!==item)return;const v=live.get(item.id)?.footprint.material;if(v)v.color.setHex(item.id===selectedId?0x60e0ff:0x84a4b2);$('dressingMessage').textContent='Valid candidate preview';}).catch(e=>{if(pendingCandidate!==item)return;const v=live.get(item.id)?.footprint.material;if(v)v.color.setHex(0xff3344);$('dressingMessage').textContent=`${e.message}${e.diagnostic?` · ${e.diagnostic.objectId}: ${e.diagnostic.reason} (${e.diagnostic.blocker})`:''}`;}); };
  function drawCandidate(item) { const liveItem = live.get(item.id); if (!liveItem || !room) return; try { const t=resolved(item,liveItem.transform.source,room);liveItem.normalized.scale.setScalar(t.scale);liveItem.group.position.set(...t.position);liveItem.group.rotation.y=item.yawRadians;liveItem.transform=t;liveItem.group.updateMatrixWorld(true);liveItem.box=bounds(liveItem.group);liveItem.actualSize=liveItem.box.getSize(new THREE.Vector3());liveItem.groundError=Math.abs(liveItem.box.min.y);liveItem.footprint.position.set(t.position[0],.008,t.position[2]);liveItem.footprint.scale.set(t.size[0],t.size[2],1);liveItem.blob.position.set(t.position[0],.004,t.position[2]);liveItem.blob.scale.set(Math.max(.12,t.size[0]*.62),Math.max(.12,t.size[2]*.62),1);const asset=rows.get(item.assetId);$('dressingCredit').innerHTML=`${asset.credit||asset.name}<br>${asset.id} · W/H/D ${liveItem.actualSize.toArray().map(n=>`${n.toFixed(3)}m`).join(' / ')} · floor error ${liveItem.groundError.toFixed(4)}m`;renderer.render(layer.parent,camera);}catch{} }
  $('dressingApply').onclick = async () => { try { const item=pendingCandidate||readForm(), objects=draft.objects.map(o=>o.id===item?.id?item:o);await validateDraft(recovery?[item]:objects);draft.objects=objects;pendingCandidate=null;$('dressingMessage').textContent = recovery?'Repair kept in the local recovery draft. Resolve remaining diagnostics before saving.':'Applied to Author preview. Visual only; collision and occlusion are unchanged.'; await draw(); onChange?.(); } catch(e) { $('dressingMessage').textContent = `${e.message}${e.diagnostic ? ` · ${e.diagnostic.objectId}: ${e.diagnostic.reason} (${e.diagnostic.blocker})` : ''}`; markInvalid(); } };
  $('dressingReview').onclick = async () => { if(!draft||$('sceneView').value==='run')return;draft.roomRevision=revalidation.currentRoomRevision??room.revision;recovery=true;pendingCandidate=null;try{await draw();await validateDraft(draft.objects);recovery=false;revalidation={stale:false,valid:true,currentRoomRevision:room.revision,diagnostics:[]};$('dressingMessage').textContent=`Reviewed against room rev ${room.revision}. Save will remain blocked until all placements validate.`;}catch(e){revalidation={stale:false,valid:false,currentRoomRevision:room.revision,diagnostics:e.diagnostics||[]};$('dressingMessage').textContent=`Reviewed against room rev ${room.revision}; repair draft: ${e.message}${e.diagnostics?.length?` · ${e.diagnostics.length} placement diagnostics`:''}`;recovery=true;markInvalid(e.diagnostics?.map(d=>d.diagnostic?.objectId).filter(Boolean));} };
  $('dressingSearch').oninput = () => renderCatalog($('dressingSearch').value);
  $('dressingAdd').onclick = () => { const id = $('dressingAsset').value, role = $('dressingRole').value || 'hall'; if (draft.objects.length >= 32) { $('dressingMessage').textContent = 'Object limit reached (32).'; return; } const asset = rows.get(id);if(!asset||asset.readiness!=='ready-local'){$('dressingMessage').textContent=`${asset?.name||id} is indexed as ${asset?.readiness||'unavailable'} and cannot be selected.`;return;} const next = { id: `dress-${crypto.randomUUID()}`, assetId: id, nodeRole: role, offsetMeters: [0,0,0], yawRadians: 0, sizeMeters: .4 }; draft.objects.push(next); selectedId = next.id; refreshList(); $('dressingMessage').textContent = 'New object is an editable candidate. Set its role-relative position, then Apply.'; draw(); };
  $('dressingDuplicate').onclick = () => { const old = current(); if (!old) return; if (draft.objects.length >= 32) { $('dressingMessage').textContent = 'Object limit reached (32).'; return; } const next = structuredClone(old); next.id = `dress-${crypto.randomUUID()}`; next.offsetMeters[0] = Math.min(3, next.offsetMeters[0] + .5); draft.objects.push(next); selectedId = next.id; refreshList(); $('dressingMessage').textContent = 'Duplicate is an editable candidate. Resolve its footprint before Apply or Save.'; draw(); };
  $('dressingRemove').onclick = () => { draft.objects = draft.objects.filter(o => o.id !== selectedId); selectedId = draft.objects[0]?.id || null; pendingCandidate=null; refreshList(); draw(); onChange?.(); };
  $('dressingSave').onclick = save;
  $('dressingReload').onclick = async () => { if (room && JSON.stringify(draft) !== JSON.stringify(roomCache.get(room.roomId)?.draft) && !confirm('Discard unsaved dressing edits and reload the saved room?')) return; try { await loadRoom(room.roomId, room); } catch(e) { $('dressingMessage').textContent = e.message; } };
  $('sceneView').addEventListener('change', () => { if ($('sceneView').value === 'run') { active = window.__contentRunDressing || null; draw(); } else { draw(); } });
  const onPick = e => { const rect = renderer.domElement.getBoundingClientRect(); pointer.set(((e.clientX-rect.left)/rect.width)*2-1,-((e.clientY-rect.top)/rect.height)*2+1); raycaster.setFromCamera(pointer,camera); const hits=raycaster.intersectObjects(layer.children,true), hit=hits.find(h=>h.object.userData.dressingInstance); if(hit) select(hit.object.userData.dressingInstance); };
  renderer.domElement.addEventListener('pointerdown', onPick);
  async function setActive(value) { active = value; if ($('sceneView').value === 'run') await draw(); }
  function setDraft(value) { draft = structuredClone(value); refreshList(); draw(); }
  function dispose() { if(closed)return; closed=true;generation++;renderer.domElement.removeEventListener('pointerdown',onPick);for(const id of ['dressingObject','dressingAdd','dressingApply','dressingDuplicate','dressingRemove','dressingSave','dressingReload','dressingReview'])$(id).onchange=$('dressingObject').onclick=$('dressingAdd').onclick=$('dressingApply').onclick=$('dressingDuplicate').onclick=$('dressingRemove').onclick=$('dressingSave').onclick=$('dressingReload').onclick=$('dressingReview').onclick=null;for(const id of ['dressingRole','dressingX','dressingZ','dressingYaw','dressingSize','dressingSearch'])$(id).oninput=null;disposeLive();clearLayer();for(const promise of cache.values())promise.then(x=>disposeTree(x.root)).catch(()=>{});cache.clear(); }
  return { loadRoom, setActive, setDraft, getDraft:()=>structuredClone(draft), getLive:()=>[...live].map(([id,o])=>({id,assetId:draft?.objects.find(x=>x.id===id)?.assetId,position:o.group.position.toArray(),size:o.actualSize.toArray(),worldBounds:{min:o.box.min.toArray(),max:o.box.max.toArray()},sourceBounds:o.transform.source.source,footprintSize:o.transform.size,groundError:o.groundError,meshes:(()=>{let n=0;o.group.traverse(x=>{if(x.isMesh)n++});return n})(),skinnedMeshes:(()=>{let n=0;o.group.traverse(x=>{if(x.isSkinnedMesh)n++});return n})(),skeletonIds:(()=>{const ids=[];o.group.traverse(x=>{if(x.isSkinnedMesh&&x.skeleton)ids.push(x.skeleton.uuid)});return ids})()})), dispose };
}
