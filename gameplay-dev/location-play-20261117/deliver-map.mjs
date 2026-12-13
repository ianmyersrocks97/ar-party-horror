import {readFileSync,writeFileSync,mkdirSync,copyFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {handleSpatialMapGet} from '../../host/.room-mapper/dist/room-spatial.js';
const source='D:/AR-Party-Horror/reconstruction/output/map-m2b76n/output';
const destination='D:/outputs/haunt-room-384TGS-20261117';mkdirSync(destination,{recursive:true});
const manifest=JSON.parse(readFileSync(join(source,'room/scene-index.json'))),result=JSON.parse(readFileSync(join(source,'result.json')));
const edits=JSON.parse(readFileSync(join(source,'room/edits.json')));
const map=await handleSpatialMapGet(join(source,'room'),manifest,edits);
if(map.frameId!==manifest.sourcePlySha256||map.phoneAligned!==false)throw new Error('Invalid delivery map identity.');
const files=[['scene.glb','room-map.glb'],['training-room/scene.ply','room-splats.ply'],['localization-index.npz','localization-index.npz'],['cameras.json','room-cameras.json']];
const hashes={};
for(const [from,to] of files){const input=join(source,from),output=join(destination,to);copyFileSync(input,output);const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
 const sha256=hash(input);if(sha256!==hash(output))throw new Error('Map delivery copy differs.');hashes[to]={bytes:statSync(output).size,sha256};}
const verification=JSON.parse(readFileSync(new URL('./localizer-verification.json',import.meta.url)));
writeFileSync(join(destination,'room-map.json'),JSON.stringify({...map,source:'Ian submitted room video',sourceJob:result.jobId,gaussianCount:result.gaussianCount,cameraViews:result.frameCount,
 localization:{method:'OpenCV SIFT + PnP RANSAC',index:'localization-index.npz',descriptorCount:verification.descriptorCount,
 recordedViewsMatched:verification.queries.filter(q=>q.localized).length,recordedViewsChecked:verification.queries.length,physicalPhoneQualified:false}},null,2));
writeFileSync(join(destination,'checksums.json'),JSON.stringify(hashes,null,2));
writeFileSync(join(destination,'READ-ME.txt'),[
 'HAUNT — MAP FROM YOUR SUBMITTED ROOM VIDEO','',
 'room-map.glb: native/browser 3D mesh of room384TGS.',
 'room-splats.ply: trained Gaussian room, used by the interactive mapper.',
 'room-map.json: saved object IDs, positions/bounds, frame identity and coordinate transform.',
 'room-cameras.json + localization-index.npz: camera references and CPU visual-localization index.',
 '',
 'Source: one submitted video; 64 camera views; 642,176 Gaussians; 11 object groups.',
 'Estimated scale and labels. Not a surveyed collision map. No GPS site coordinates were invented.',
 'Recorded image localization passed 3 of 5 test views; unrecognized views were rejected.',
 'Physical-phone alignment and AR camera orientation still require real-device qualification.',
 '',
 'PC: Start Room Mapper.cmd, then open the saved room on localhost:61469/map.',
 'Set location cues in the room editor. The v6 location test APK adds Track this phone in room.',
 'Look around the same physical room and slowly move sideways to establish shared scale.',
 'GPS is optional and separately enabled. Stop tracking leaves the map; ALL STOP ends the room.',
 'The v6 test build is not a claim of a fully qualified AR game or an updated public release.'
 ].join('\n'));
console.log(JSON.stringify({destination,frameId:map.frameId,objects:map.objects.length,hashes}));
