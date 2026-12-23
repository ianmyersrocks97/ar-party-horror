import {Router,type Express,type Request,type Response} from 'express';
import {createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync,unlinkSync,realpathSync,statSync} from 'node:fs';
import {join,relative,isAbsolute} from 'node:path';
import {z} from 'zod';
import {readRoomMarker,saveRoomMarker,learnMarker,snapFromMarker,markerError,MARKER_HOLD_MS,MARKER_SAMPLES,ROOM_MARKER_PAGE,type MarkerSample} from './room-marker.js';
import {ALIGNMENT_HOLD_MS,RoomLocationRuntime,LocationTriggerSchema,LocationSampleSchema,type LocationTrigger} from './location-runtime.js';
import {deriveRoomAlignment,isRigidPose,type AlignmentObservation,type RoomAlignmentResult} from './location-alignment.js';
import {RoomLocalizerProcess,type LocalizationResult} from './room-localizer.js';
import {roomFrameId,roomReconstructionToGlb} from './room-frame.js';
import {readRoomAnchors} from './room-anchors.js';

type ResolvedMap={output:string;partyId:string};
type MapResolver=(req:Request,res:Response,authorize:boolean)=>ResolvedMap|null;
type Localizer={locate:(sample:Record<string,unknown>,playerId?:string)=>Promise<LocalizationResult>;close:()=>void};
interface Session {id:string;name:string;hash:Buffer;lastSeen:number;lastLocalization:number;localSequence:number;observations:AlignmentObservation[];generation:number;metersPerUnit?:number;live?:()=>boolean;
  visual?:{alignment:RoomAlignmentResult;at:number};markerSamples:MarkerSample[];lastMarker:number}
interface Triggers {version:1;frameId:string;revision:number;triggers:LocationTrigger[]}
interface Entry {output:string;partyId:string;frameId:string;runtime:RoomLocationRuntime;sessions:Map<string,Session>;localizer:Localizer|null;events:unknown[]}
const tokenHash=(value:string)=>createHash('sha256').update(value).digest();
const nameSchema=z.object({name:z.string().trim().min(1).max(40)}).strict();
const frameSchema=z.object({frameId:z.string().max(100),sequence:z.number().int().nonnegative().safe(),sampledAtMs:z.number().finite(),
  jpegBase64:z.string().min(4).max(1400000).regex(/^[A-Za-z0-9+/]*={0,2}$/),width:z.number().int().min(96).max(960),height:z.number().int().min(96).max(960),
  intrinsics:z.array(z.number().finite()).length(9),arCameraMatrix:z.array(z.number().finite()).length(16),
  sensorRotationDegreesCW:z.union([z.literal(0),z.literal(90),z.literal(180),z.literal(270)]).optional()}).strict();
const markerSchema=z.object({frameId:z.string().max(100),sampledAtMs:z.number().finite(),arMarkerMatrix:z.array(z.number().finite()).length(16)}).strict();
const triggerDocument=z.object({version:z.literal(1),frameId:z.string().max(100),revision:z.number().int().nonnegative().safe(),triggers:z.array(LocationTriggerSchema).max(64)}).strict();
function jsonFile(output:string,name:string,maxBytes=512*1024) {
  const file=realpathSync(join(output,name)),root=realpathSync(output),rel=relative(root,file);
  if(!rel||rel.startsWith('..')||isAbsolute(rel)||statSync(file).size>maxBytes)throw new Error('Map metadata is unavailable.');
  return JSON.parse(readFileSync(file,'utf8'));
}
// Pairing and tracker registration must agree on the reconstruction identity.
export function readTrackingFrame(output:string):string|null {
  const manifest=jsonFile(output,'room/scene-index.json');
  const frameId=roomFrameId(manifest);
  if(frameId)roomReconstructionToGlb(manifest);
  return frameId;
}
function readTriggers(entry:Entry):Triggers {
  if(!existsSync(join(entry.output,'room/location-triggers.json')))return {version:1,frameId:entry.frameId,revision:0,triggers:[]};
  const document=triggerDocument.parse(jsonFile(entry.output,'room/location-triggers.json'));
  if(document.frameId!==entry.frameId)throw new Error('Saved triggers belong to another reconstruction.');
  return document;
}
export function registerRoomLocationRoutes(app:Express,options:{resolveMap:MapResolver;appRoot:string;python?:string;stopParty:(partyId:string)=>void;routePrefixes?:string[];
  phoneRegistrationFrame?:(req:Request)=>{frameId:string;live:()=>boolean}|undefined;
  localizerFactory?:(output:string)=>Localizer;now?:()=>number}) {
  const entries=new Map<string,Entry>(),now=options.now??Date.now;
  function entryFor(req:Request,res:Response,authorize:boolean):Entry|null {
    const map=options.resolveMap(req,res,authorize);if(!map)return null;
    const frameId=readTrackingFrame(map.output);
    if(!frameId){res.status(409).json({error:'Rebuild this room to retain a shared map identity.'});return null;}
    let entry=entries.get(map.output);
    if(entry&&entry.frameId!==frameId){entry.runtime.stop();entry.localizer?.close();entries.delete(map.output);entry=undefined;}
    if(!entry){
      entry={...map,frameId,runtime:new RoomLocationRuntime(frameId,now),sessions:new Map(),localizer:null,events:[]};
      entry.runtime.setTriggers(readTriggers(entry).triggers);entries.set(map.output,entry);
    }
    for(const session of entry.sessions.values())if(now()-session.lastSeen>60000){entry.runtime.remove(session.id);entry.sessions.delete(session.id);}
    if(entry.sessions.size===0&&entry.localizer){entry.localizer.close();entry.localizer=null;}
    return entry;
  }
  const route=(fn:(req:Request,res:Response)=>unknown)=>(req:Request,res:Response)=>Promise.resolve().then(()=>fn(req,res)).catch(error=>{
    if(!res.headersSent)res.status(error instanceof z.ZodError?400:503).json({error:error instanceof z.ZodError?'Invalid location request.':'Location service is unavailable. Retry or reconnect.'});
  });
  const router=Router({mergeParams:true});
  router.use((_req,res,next)=>{res.set({'Cache-Control':'no-store, private','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});next();});
  function tracker(req:Request,res:Response):{entry:Entry;session:Session}|null {
    const entry=entryFor(req,res,false);if(!entry)return null;
    const session=entry.sessions.get(req.params.trackerId??''),auth=req.headers.authorization;
    if(!session||!auth?.startsWith('Bearer ')||!timingSafeEqual(session.hash,tokenHash(auth.slice(7)))){res.status(401).json({error:'Reconnect this phone to start a location session.'});return null;}
    if(session.live&&!session.live()){entry.runtime.remove(session.id);entry.sessions.delete(session.id);res.status(401).json({error:'Reconnect this phone to start a location session.'});return null;}
    session.lastSeen=now();return {entry,session};
  }
  function alignedResponse(entry:Entry,alignment:RoomAlignmentResult,holdMs:number,inliers?:number,medianReprojectionPixels?:number) {
    const geometry=jsonFile(entry.output,'room/scene-index.json');
    const edits=existsSync(join(entry.output,'room/edits.json'))?jsonFile(entry.output,'room/edits.json',128*1024).objects:{};
    const objectMarkers=(Array.isArray(geometry.objects)?geometry.objects:[]).filter((object:any)=>!edits?.[object.id]?.hidden&&
      Array.isArray(object.center)&&object.center.length===3&&object.center.every(Number.isFinite)).slice(0,32).map((object:any)=>{
        const edit=edits?.[object.id]??{};return {id:object.id,label:edit.label??object.label,position:object.center.map((v:number,i:number)=>v+(edit.position?.[i]??0))};
      });
    const savedAnchors=readRoomAnchors(join(entry.output,'room'),entry.frameId);
    const roomMarkers=[...savedAnchors.anchors,...objectMarkers.filter((object:any)=>!savedAnchors.anchors.some(anchor=>anchor.id===object.id))].slice(0,64);
    return {localized:true,status:'tracking',frameId:entry.frameId,frameConvention:'opencv-rh-y-down',anchorsRevision:savedAnchors.revision,worldFromAr:alignment.roomFromAr,
      unityWorldFromAr:alignment.worldFromAr,arFromUnityRoom:alignment.arFromUnityRoom,roomFromAr:alignment.roomFromAr,quaternion:alignment.quaternion,
      metersPerUnit:alignment.metersPerUnit,holdMs,inliers,
      roomMarkers,medianReprojectionPixels,physicalPhoneQualified:false,serverTimeMs:now()};
  }
  router.get('/tracking',route((req,res)=>{
    const entry=entryFor(req,res,true);if(!entry)return;
    res.json({units:'reconstruction',physicalPhoneQualified:false,localizationAvailable:existsSync(join(entry.output,'localization-index.npz')),
      trackers:entry.runtime.snapshot().map(state=>({...state,name:entry.sessions.get(state.id)?.name??'Phone'})),events:entry.events.slice(-20),...readTriggers(entry)});
  }));
  router.put('/tracking/triggers',route((req,res)=>{
    const entry=entryFor(req,res,true);if(!entry)return;
    const next=triggerDocument.parse(req.body),previous=readTriggers(entry);
    if(next.frameId!==entry.frameId||next.revision!==previous.revision){res.status(409).json({error:'Map or triggers changed. Reload before saving.'});return;}
    if(new Set(next.triggers.map(t=>t.id)).size!==next.triggers.length){res.status(400).json({error:'Trigger IDs must be unique.'});return;}
    const document={...next,revision:previous.revision+1},file=join(entry.output,'room/location-triggers.json'),temp=file+'.'+randomUUID()+'.tmp';
    try{writeFileSync(temp,JSON.stringify(document,null,2),{flag:'wx'});renameSync(temp,file);}finally{if(existsSync(temp))unlinkSync(temp);}
    entry.runtime.setTriggers(document.triggers);res.json(document);
  }));
  router.post('/tracking/sessions',route((req,res)=>{
    // A gameplay pairing grants only session creation on the matching capture.
    // Every other controller, upload and tracker endpoint retains its own auth.
    const grant=options.phoneRegistrationFrame?.(req),frame=grant?.frameId;
    const entry=entryFor(req,res,!frame);if(!entry)return;
    if(frame&&(entry.frameId!==frame||!existsSync(join(entry.output,'localization-index.npz')))){
      res.status(409).json({error:'Reconnect to the active room map.'});return;
    }
    const {name}=nameSchema.parse(req.body);
    if(entry.sessions.size>=16){res.status(429).json({error:'This room already has 16 location sessions.'});return;}
    const id=randomUUID(),token=randomBytes(32).toString('base64url');
    entry.sessions.set(id,{id,name,hash:tokenHash(token),lastSeen:now(),lastLocalization:0,localSequence:-1,observations:[],generation:0,live:grant?.live,markerSamples:[],lastMarker:0});
    entry.runtime.register(id);res.status(201).json({trackerId:id,token,frameId:entry.frameId,serverTimeMs:now(),localizationAvailable:existsSync(join(entry.output,'localization-index.npz'))});
  }));
  router.post('/tracking/all-stop',route((req,res)=>{const entry=entryFor(req,res,true);if(!entry)return;options.stopParty(entry.partyId);res.json({stopped:true,serverTimeMs:now()});}));
  router.post('/tracking/:trackerId/pose',route((req,res)=>{
    const auth=tracker(req,res);if(!auth)return;const {entry,session}=auth;
    const sample=LocationSampleSchema.parse(req.body);
    if(sample.trackingState!=='tracking'){session.observations=[];session.markerSamples=[];session.visual=undefined;session.generation++;entry.runtime.invalidate(session.id,'Phone tracking was interrupted. Look around to locate again.');}
    const update=entry.runtime.update(session.id,sample);
    entry.events.push(...update.events);entry.events=entry.events.slice(-20);
    res.json({...update,serverTimeMs:now()});
  }));
  router.post('/tracking/:trackerId/localize',route(async(req,res)=>{
    const auth=tracker(req,res);if(!auth)return;const {entry,session}=auth;
    const sample=frameSchema.parse(req.body),time=now();
    if(sample.frameId!==entry.frameId){res.status(409).json({error:'This phone has an older room map. Reconnect.'});return;}
    if(sample.sampledAtMs<time-10000||sample.sampledAtMs>time+1000||sample.sequence<=session.localSequence||!isRigidPose(sample.arCameraMatrix)){res.status(400).json({error:'Camera sample is stale, duplicated or invalid.'});return;}
    if(time-session.lastLocalization<950){res.status(429).json({error:'Wait for the next camera localization sample.'});return;}
    session.lastLocalization=time;session.localSequence=sample.sequence;
    if(!existsSync(join(entry.output,'localization-index.npz'))){res.status(409).json({error:'This map has no visual localization data. Rebuild it on the PC.'});return;}
    if(!entry.localizer){
      if(options.localizerFactory)entry.localizer=options.localizerFactory(entry.output);
      else if(options.python)entry.localizer=new RoomLocalizerProcess(options.python,join(options.appRoot,'reconstruction/localize_room.py'),join(entry.output,'localization-index.npz'));
      else {res.status(503).json({error:'PC visual localization is not configured.'});return;}
    }
    const localizerSample = sample.sensorRotationDegreesCW !== undefined
      ? { ...sample, rotationDegrees: sample.sensorRotationDegreesCW }
      : sample;
    const generation=session.generation,result=await entry.localizer.locate(localizerSample,session.id);
    // STOP, pause, a map replacement or a deleted phone revokes an in-flight result.
    const stillCurrent=entryFor(req,res,false);if(!stillCurrent)return;
    if(stillCurrent!==entry||session.generation!==generation||!entry.sessions.has(session.id)||now()-sample.sampledAtMs>10000){res.status(409).json({error:'Tracking changed while locating. Look around again.'});return;}
    if(result.superseded){res.json({localized:false,status:'superseded',reason:result.reason??'Superseded by a newer camera frame.',serverTimeMs:now()});return;}
    if(!result.localized||result.frameId!==entry.frameId||!isRigidPose(result.worldFromCamera)){res.json({localized:false,status:'unlocalized',reason:result.reason??'Look toward the saved room.',serverTimeMs:now()});return;}
    session.observations=session.observations.filter(o=>time-o.sampledAtMs<30000);
    session.observations.push({worldFromCamera:result.worldFromCamera,arCameraMatrix:sample.arCameraMatrix,sampledAtMs:sample.sampledAtMs});
    session.observations=session.observations.slice(-12);
    const alignment=deriveRoomAlignment(session.observations);
    if(!alignment){res.json({localized:false,status:'calibrating',reason:'Move the phone slowly sideways while looking at the room to establish shared scale.',serverTimeMs:now()});return;}
    session.metersPerUnit=alignment.metersPerUnit;session.visual={alignment,at:now()};
    entry.runtime.align(session.id,alignment.roomFromAr,sample.sampledAtMs,readRoomMarker(entry.output,entry.frameId)?MARKER_HOLD_MS:ALIGNMENT_HOLD_MS);
    res.json(alignedResponse(entry,alignment,readRoomMarker(entry.output,entry.frameId)?MARKER_HOLD_MS:ALIGNMENT_HOLD_MS,result.inliers,result.medianReprojectionPixels));
  }));
  // The printed room marker. A phone the camera has already located teaches the PC where the marker hangs; afterwards any phone
  // that sees the marker snaps to the room from it, also when the room is too dark for the camera to recognise.
  router.post('/tracking/:trackerId/marker',route((req,res)=>{
    const auth=tracker(req,res);if(!auth)return;const {entry,session}=auth;
    const sample=markerSchema.parse(req.body),time=now();
    if(sample.frameId!==entry.frameId){res.status(409).json({error:'This phone has an older room map. Reconnect.'});return;}
    if(sample.sampledAtMs<time-3000||sample.sampledAtMs>time+1000||!isRigidPose(sample.arMarkerMatrix)){res.status(400).json({error:'Marker sample is stale or invalid.'});return;}
    if(time-session.lastMarker<200){res.status(429).json({error:'Wait for the next marker sample.'});return;}
    session.lastMarker=time;
    const waiting=(reason:string)=>res.json({localized:false,status:'marker',reason,serverTimeMs:now()});
    session.markerSamples=[...session.markerSamples.filter(s=>time-s.at<5000&&markerError(s.pose,sample.arMarkerMatrix).ok),{pose:sample.arMarkerMatrix,at:time}].slice(-MARKER_SAMPLES);
    if(session.markerSamples.length<MARKER_SAMPLES){waiting('Hold the phone steady on the room marker.');return;}
    const saved=readRoomMarker(entry.output,entry.frameId);
    if(session.visual&&time-session.visual.at<10000){
      const seen=learnMarker(session.visual.alignment,session.markerSamples);
      if(!saved||!markerError(saved.unityRoomFromMarker,seen.unityRoomFromMarker,saved.metersPerUnit,0.25,12).ok)saveRoomMarker(entry.output,entry.frameId,seen);
      waiting('Room marker saved.');return;
    }
    if(!saved){waiting('Look around the lit room first so the PC can learn where the marker is.');return;}
    const alignment=snapFromMarker(saved,session.markerSamples);
    if(!alignment){waiting('Hold the phone steady on the room marker.');return;}
    entry.runtime.align(session.id,alignment.roomFromAr,sample.sampledAtMs,MARKER_HOLD_MS);
    res.json({...alignedResponse(entry,alignment,MARKER_HOLD_MS),source:'marker'});
  }));
  router.delete('/tracking/:trackerId',route((req,res)=>{const auth=tracker(req,res);if(!auth)return;auth.session.generation++;auth.entry.runtime.remove(auth.session.id);auth.entry.sessions.delete(auth.session.id);if(!auth.entry.sessions.size){auth.entry.localizer?.close();auth.entry.localizer=null;}res.json({stopped:true});}));
  app.get('/room-marker.png',(_req,res)=>{res.sendFile(join(options.appRoot,'host','assets','room-marker.png'));});
  app.get('/room-marker',(_req,res)=>{res.type('html').send(ROOM_MARKER_PAGE);});
  app.use(options.routePrefixes??['/api/captures/:setId/map-jobs/:jobId'],router);
  return {stopParty:(partyId:string)=>{for(const entry of entries.values())if(entry.partyId===partyId){entry.runtime.stop();entry.localizer?.close();entry.localizer=null;for(const session of entry.sessions.values())session.generation++;}},
    close:()=>{for(const entry of entries.values()){entry.runtime.stop();entry.localizer?.close();}entries.clear();}};
}
