import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url),root=process.cwd();
if(root.replaceAll('\\','/').toLowerCase()!=='d:/ar-party-horror')throw Error('Wrong workspace');
const D=require(path.join(root,'gameplay-dev/minotaur-scene/sandbox/content/dressing/storage.cjs'));
const C=require(path.join(root,'gameplay-dev/minotaur-scene/sandbox/contract.cjs'));
const THREE=await import(pathToFileURL(path.join(root,'gameplay-dev/asset-lab/vendor/three/build/three.module.js')));
const room=structuredClone(C.layouts[0]);room.revision=1;room.anchors.find(a=>a.id==='hall').position=[1,0,1];
const fixture=D.fixture(room),stamped={...fixture,roomRevision:room.revision};
const routeFixture=D.fixture(C.layouts[0]),route={...routeFixture,objects:[{...routeFixture.objects[0],nodeRole:'hall',offsetMeters:[1.5,0,0],sizeMeters:.55}]};
const texture=new THREE.Texture({width:1,height:1}),material=new THREE.MeshBasicMaterial({map:texture}),mesh=new THREE.Mesh(new THREE.BoxGeometry(),material),clone=mesh.clone(true),textureClone=texture.clone();
const rows=D.registry.entries,robots=rows.filter(r=>r.name.includes('robot')&&r.texturePixels===67108864);
const gate=(active,heavyActive,candidateHeavy)=>!(active>=(candidateHeavy?1:2)||(candidateHeavy&&heavyActive));
const result={at:new Date().toISOString(),cwd:root,node:process.version,kind:'pure module/ownership probes; no HTTP or browser',
 fixtureCurrent:D.revalidate(fixture,room.roomId,room),fixtureStamped:D.revalidate(stamped,room.roomId,room),
 canonicalOffsetsUnchanged:JSON.stringify(stamped.objects)===JSON.stringify(D.fixture(C.layouts[0]).objects),
 firstBounds:D.bounds(room,stamped.objects[0]),route:D.revalidate(route,route.roomId,C.layouts[0]),
 counts:{entries:rows.length,ready:rows.filter(r=>r.readiness==='ready-local').length,conversion:rows.filter(r=>r.readiness==='requires-conversion').length,maxSource:Math.max(...rows.map(r=>r.bytes))},
 robots:robots.map(({id,name,bytes,activeBytes,texturePixels})=>({id,name,bytes,activeBytes,texturePixels})),
 threeClone:{revision:THREE.REVISION,sharesGeometry:clone.geometry===mesh.geometry,sharesMaterialBeforeCustomClone:clone.material===mesh.material,textureSharesSource:textureClone.source===texture.source,textureSharesImage:textureClone.image===texture.image},
 serverCurrentGate:{heavyThenSmallAdmitted:gate(1,1,false),smallThenHeavyAdmitted:gate(1,0,true),thirdSmallAdmitted:gate(2,0,false)},
 limits:'No actual WebGL allocation, parse/load concurrency, HTTP status, lifecycle, restart, reconnect or test-suite execution is established by this probe.'};
console.log(JSON.stringify(result,null,2));
