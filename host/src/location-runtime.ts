import {z} from 'zod';
import {randomUUID} from 'node:crypto';
const finite=z.number().finite(),point=z.tuple([finite,finite,finite]);
const identifier=z.string().min(1).max(100);
const geo=z.object({latitude:finite.min(-90).max(90),longitude:finite.min(-180).max(180),accuracyMeters:finite.min(0).max(100000),capturedAtMs:finite}).strict();
export const LocationSampleSchema=z.object({frameId:identifier,sequence:z.number().int().nonnegative().safe(),sampledAtMs:finite,
  trackingState:z.enum(['tracking','limited','unavailable']),arPosition:point,geo:geo.nullable().optional()}).strict();
const common={id:identifier,label:z.string().trim().min(1).max(80),cooldownMs:z.number().int().nonnegative().max(3600000),event:z.literal('locationCue'),enabled:z.boolean()};
export const LocationTriggerSchema=z.discriminatedUnion('kind',[
  z.object({...common,kind:z.literal('room'),center:point,radius:finite.positive().max(10000),exitPadding:finite.nonnegative().max(10000)}).strict(),
  z.object({...common,kind:z.literal('geo'),latitude:finite.min(-90).max(90),longitude:finite.min(-180).max(180),radiusMeters:finite.positive().max(100000),
    exitPaddingMeters:finite.nonnegative().max(10000),maxAccuracyMeters:finite.positive().max(10000)}).strict()
]);
export type LocationSample=z.infer<typeof LocationSampleSchema>;
export type LocationTrigger=z.infer<typeof LocationTriggerSchema>;
export interface LocationState {id:string;frameId:string;status:'unlocalized'|'tracking'|'limited'|'stale'|'stopped';position:[number,number,number]|null;sequence:number;sampledAtMs:number;reason?:string}
export interface LocationEvent {id:string;trackerId:string;triggerId:string;label:string;event:'locationCue';kind:'room'|'geo';timestamp:number;position?:[number,number,number]}
export interface LocationUpdate {state:LocationState;events:LocationEvent[]}
interface Occupancy {inside:boolean;lastFired:number}
interface Tracker {state:LocationState;alignment:number[]|null;alignedAt:number;holdMs:number;sequence:number;zones:Map<string,Occupancy>}
function validSimilarity(matrix:number[]) {
  if(matrix.length!==16||!matrix.every(Number.isFinite)||Math.abs(matrix[15]!-1)>1e-6||[12,13,14].some(i=>Math.abs(matrix[i]!)>1e-6))return false;
  const columns=[0,1,2].map(c=>[matrix[c]!,matrix[c+4]!,matrix[c+8]!]),norms=columns.map(v=>Math.hypot(...v)),scale=norms[0]!;
  if(scale<.001||scale>1000||norms.some(n=>Math.abs(n/scale-1)>1e-4))return false;
  return columns.every((a,i)=>columns.every((b,j)=>i===j||Math.abs(a.reduce((s,v,k)=>s+v*b[k]!,0))/(scale*scale)<1e-4));
}
function distanceMeters(a:{latitude:number;longitude:number},b:{latitude:number;longitude:number}){
  const rad=Math.PI/180,lat=(a.latitude-b.latitude)*rad,lon=(a.longitude-b.longitude)*rad;
  const h=Math.sin(lat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(lon/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
/** How long the phone's own motion tracking may carry a room lock before the camera must confirm it again. */
export const ALIGNMENT_HOLD_MS=30000;
export class RoomLocationRuntime {
  private trackers=new Map<string,Tracker>();private triggers:LocationTrigger[]=[];private stopped=false;
  constructor(public readonly frameId:string,private now:()=>number=Date.now){identifier.parse(frameId);}
  register(id:string){identifier.parse(id);if(this.stopped||this.trackers.has(id))throw new Error('Location session cannot be registered.');
    this.trackers.set(id,{state:{id,frameId:this.frameId,status:'unlocalized',position:null,sequence:0,sampledAtMs:0},alignment:null,alignedAt:0,holdMs:ALIGNMENT_HOLD_MS,sequence:-1,zones:new Map()});}
  private tracker(id:string){const t=this.trackers.get(id);if(!t)throw new Error('Unknown location session.');return t;}
  align(id:string,worldFromAr:number[],sampledAtMs:number,holdMs=ALIGNMENT_HOLD_MS){const t=this.tracker(id);if(this.stopped)return;
    if(!validSimilarity(worldFromAr)||!Number.isFinite(sampledAtMs)||this.now()-sampledAtMs>10000||sampledAtMs>this.now()+1000)throw new Error('Invalid or stale room alignment.');
    t.alignment=[...worldFromAr];t.alignedAt=sampledAtMs;t.holdMs=holdMs;}
  setTriggers(values:LocationTrigger[]){
    const next=z.array(LocationTriggerSchema).max(64).parse(values);
    if(new Set(next.map(t=>t.id)).size!==next.length)throw new Error('Duplicate location trigger.');
    const unchanged=new Set(next.filter(n=>this.triggers.some(p=>p.id===n.id&&JSON.stringify(p)===JSON.stringify(n))).map(t=>t.id));
    for(const tracker of this.trackers.values())for(const id of tracker.zones.keys())if(!unchanged.has(id))tracker.zones.delete(id);
    this.triggers=next;
  }
  update(id:string,input:LocationSample):LocationUpdate {
    const tracker=this.tracker(id),time=this.now();
    if(this.stopped)return {state:{...tracker.state,status:'stopped',position:null},events:[]};
    const sample=LocationSampleSchema.parse(input);
    if(sample.frameId!==this.frameId){this.invalidate(id,'Phone map does not match the active room.');return {state:{...tracker.state},events:[]};}
    if(sample.sequence<=tracker.sequence)return {state:this.current(tracker),events:[]};
    tracker.sequence=sample.sequence;
    const state:LocationState={id,frameId:this.frameId,status:'unlocalized',position:null,sequence:sample.sequence,sampledAtMs:sample.sampledAtMs};tracker.state=state;
    if(time-sample.sampledAtMs>3000||sample.sampledAtMs>time+1000){state.status='stale';state.reason='Phone position is stale.';return {state:{...state},events:[]};}
    if(sample.trackingState!=='tracking'){
      tracker.alignment=null;state.status='limited';state.reason='Look around to restore room tracking.';
    }else if(tracker.alignment&&time-tracker.alignedAt<=tracker.holdMs){
      const m=tracker.alignment,p=sample.arPosition;
      state.position=[0,1,2].map(r=>m[r*4]!*p[0]+m[r*4+1]!*p[1]+m[r*4+2]!*p[2]+m[r*4+3]!) as [number,number,number];state.status='tracking';
    }else if(tracker.alignment){state.status='stale';state.reason='Look at the room to refresh localization.';}
    const events:LocationEvent[]=[];
    for(const trigger of this.triggers){
      if(!trigger.enabled)continue;
      let enter:boolean,exit:boolean;
      if(trigger.kind==='room'){
        if(state.status!=='tracking'||!state.position)continue;
        const distance=Math.hypot(...state.position.map((v,i)=>v-trigger.center[i]!));
        enter=distance<=trigger.radius;exit=distance>trigger.radius+trigger.exitPadding;
      }else{
        const gps=sample.geo;
        if(!gps||time-gps.capturedAtMs>5000||gps.capturedAtMs>time+1000||gps.accuracyMeters>trigger.maxAccuracyMeters)continue;
        const distance=distanceMeters(gps,trigger);
        enter=distance+gps.accuracyMeters<=trigger.radiusMeters;
        exit=distance-gps.accuracyMeters>trigger.radiusMeters+trigger.exitPaddingMeters;
      }
      const occupancy=tracker.zones.get(trigger.id)??{inside:false,lastFired:-Infinity};tracker.zones.set(trigger.id,occupancy);
      if(occupancy.inside){if(exit)occupancy.inside=false;continue;}
      if(!enter)continue;
      occupancy.inside=true;
      if(time-occupancy.lastFired<trigger.cooldownMs)continue;
      occupancy.lastFired=time;
      events.push({id:randomUUID(),trackerId:id,triggerId:trigger.id,label:trigger.label,event:trigger.event,kind:trigger.kind,timestamp:time,
        ...(trigger.kind==='room'&&state.position?{position:[...state.position] as [number,number,number]}:{})});
    }
    return {state:{...state,position:state.position?[...state.position]:null},events};
  }
  invalidate(id:string,reason:string){const tracker=this.tracker(id);tracker.alignment=null;tracker.state={...tracker.state,status:this.stopped?'stopped':'unlocalized',position:null,reason};}
  remove(id:string){this.trackers.delete(id);}
  stop(){this.stopped=true;for(const tracker of this.trackers.values()){tracker.alignment=null;tracker.state={...tracker.state,status:'stopped',position:null,reason:'ALL STOP'};}}
  private current(tracker:Tracker):LocationState {
    const state={...tracker.state,position:tracker.state.position?[...tracker.state.position] as [number,number,number]:null};
    if(this.stopped)return {...state,status:'stopped',position:null};
    if(tracker.sequence>=0&&(this.now()-state.sampledAtMs>3000||(state.status==='tracking'&&this.now()-tracker.alignedAt>tracker.holdMs)))return {...state,status:'stale',position:null};
    return state;
  }
  snapshot(){return [...this.trackers.values()].map(tracker=>this.current(tracker));}
}
