// The camera localizer uses OpenCV right-handed axes. Unity AR is left-handed.
// Estimate the missing uniform map scale from actual AR motion, never from GPS.
export interface AlignmentObservation { worldFromCamera: number[]; arCameraMatrix: number[]; sampledAtMs: number }
const index = (r: number,c: number) => r*4+c;
const position = (m:number[]) => [m[3]!,m[7]!,m[11]!];
const dot = (a:number[],b:number[]) => a.reduce((s,v,i)=>s+v*b[i]!,0);
const subtract = (a:number[],b:number[]) => a.map((v,i)=>v-b[i]!);
const multiplyVector = (m:number[],v:number[]) => [0,1,2].map(r=>[0,1,2].reduce((s,c)=>s+m[index(r,c)]!*v[c]!,0));
function rotation(observation:AlignmentObservation) {
  const world=observation.worldFromCamera, ar=observation.arCameraMatrix, result=new Array<number>(16).fill(0);
  for(let r=0;r<3;r++)for(let c=0;c<3;c++)
    for(let k=0;k<3;k++)result[index(r,c)]!+=world[index(r,k)]!*(k===1?-1:1)*ar[index(c,k)]!;
  result[15]=1;return result;
}
export function isRigidPose(value: unknown): value is number[] {
  if(!Array.isArray(value)||value.length!==16||!value.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<100000))return false;
  if(![12,13,14].every(i=>Math.abs(value[i])<1e-5)||Math.abs(value[15]-1)>1e-5)return false;
  const columns=[0,1,2].map(c=>[value[c],value[4+c],value[8+c]]);
  return columns.every((a,i)=>columns.every((b,j)=>Math.abs(dot(a,b)-(i===j?1:0))<.01)) &&
    Math.abs(value[0]*(value[5]*value[10]-value[6]*value[9])-value[1]*(value[4]*value[10]-value[6]*value[8])+value[2]*(value[4]*value[9]-value[5]*value[8])-1)<.02;
}
export function deriveRoomAlignment(observations:AlignmentObservation[], metersPerUnit?:number): {worldFromAr:number[];metersPerUnit:number}|null {
  const current=observations.at(-1);if(!current)return null;
  if(observations.some(o=>!isRigidPose(o.worldFromCamera)||!isRigidPose(o.arCameraMatrix)))return null;
  const basis=rotation(current), candidates:number[]=[];
  for(const prior of observations.slice(0,-1)) {
    const priorBasis=rotation(prior);
    const trace=[0,1,2].reduce((s,r)=>s+[0,1,2].reduce((v,c)=>v+basis[index(r,c)]!*priorBasis[index(r,c)]!,0),0);
    if(Math.acos(Math.max(-1,Math.min(1,(trace-1)/2)))>12*Math.PI/180)continue;
    const local=subtract(position(current.arCameraMatrix),position(prior.arCameraMatrix));
    const expected=multiplyVector(basis,local), measured=subtract(position(current.worldFromCamera),position(prior.worldFromCamera));
    const distance=Math.hypot(...local);if(distance<.25)continue;
    const scale=dot(measured,expected)/dot(expected,expected);
    if(scale<=.001||scale>1000||Math.hypot(...subtract(measured,expected.map(v=>v*scale)))>Math.max(.02,Math.hypot(...measured)*.2))continue;
    candidates.push(scale);
  }
  let scale:number;
  if(metersPerUnit!==undefined&&Number.isFinite(metersPerUnit)&&metersPerUnit>0)scale=1/metersPerUnit;
  else {
    if(candidates.length<2)return null;
    candidates.sort((a,b)=>a-b);scale=candidates[Math.floor(candidates.length/2)]!;
    if(candidates.some(s=>Math.abs(s/scale-1)>.2))return null;
  }
  for(let r=0;r<3;r++)for(let c=0;c<3;c++)basis[index(r,c)]!*=scale;
  const origin=position(current.worldFromCamera), offset=multiplyVector(basis,position(current.arCameraMatrix));
  for(let r=0;r<3;r++)basis[index(r,3)]=origin[r]!-offset[r]!;
  return {worldFromAr:basis,metersPerUnit:1/scale};
}
