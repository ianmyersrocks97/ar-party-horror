import {spawn,type ChildProcessWithoutNullStreams} from 'node:child_process';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';

export interface LocalizationResult { localized:boolean;frameId?:string;worldFromCamera?:number[];inliers?:number;reason?:string;medianReprojectionPixels?:number }
export class RoomLocalizerProcess {
  private child:ChildProcessWithoutNullStreams|null=null;
  private pending=new Map<string,{resolve:(value:LocalizationResult)=>void;reject:(error:Error)=>void;timer:NodeJS.Timeout}>();
  constructor(private python:string,private script:string,private index:string){}
  async locate(sample:Record<string,unknown>):Promise<LocalizationResult> {
    if(this.pending.size)throw new Error('Another camera localization is in progress.');
    if(!this.child) {
      const child=spawn(this.python,[this.script,'serve','--index',this.index],{windowsHide:true,stdio:'pipe'});
      this.child=child;
      const fail=()=>{if(this.child!==child)return;this.child=null;for(const request of this.pending.values()){clearTimeout(request.timer);request.reject(new Error('Room localization is unavailable.'));}this.pending.clear();};
      child.on('error',fail);child.on('exit',fail);
      child.stderr.resume();
      const lines=createInterface({input:child.stdout});
      lines.on('line',line=>{try {const result=JSON.parse(line);const request=this.pending.get(result.requestId);if(request){clearTimeout(request.timer);this.pending.delete(result.requestId);request.resolve(result);}}catch{/* Ignore diagnostics, never treat them as poses. */}});
    }
    const child=this.child,id=randomUUID();
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('Room localization timed out.'));this.close();},15000);
      this.pending.set(id,{resolve,reject,timer});
      child.stdin.write(JSON.stringify({...sample,requestId:id})+'\n',error=>{if(error){clearTimeout(timer);this.pending.delete(id);reject(new Error('Room localization is unavailable.'));this.close();}});
    });
  }
  close(){const child=this.child;this.child=null;if(child)child.kill();for(const request of this.pending.values()){clearTimeout(request.timer);request.reject(new Error('Room localization stopped.'));}this.pending.clear();}
}
