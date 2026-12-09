import test from 'node:test';
import assert from 'node:assert/strict';
import {recolorPly} from '../src/room-paint.mjs';
test('painting retains Gaussian geometry and relative shading, and clears old view-dependent colors',()=>{
  const basis={shDC:0.28209479177387814,luminance:[.2126,.7152,.0722]};
  const names=['x','y','z','f_dc_0','f_dc_1','f_dc_2','f_rest_0','opacity','scale_0','rot_0'];
  const header=new TextEncoder().encode('ply\r\nformat binary_little_endian 1.0\r\nelement vertex 2\r\n'+names.map(n=>'property float '+n+'\r\n').join('')+'end_header\r\n');
  const buffer=new ArrayBuffer(header.length+2*names.length*4);new Uint8Array(buffer).set(header);
  const data=new DataView(buffer);
  for(let i=0;i<2;i++)for(let n=0;n<names.length;n++)data.setFloat32(header.length+(i*names.length+n)*4,n>=3&&n<=5?((i?.6:.2)-.5)/basis.shDC:10+i+n,true);
  const original=buffer.slice(0), painted=recolorPly(buffer,'#ff0000',basis), result=new DataView(painted);
  assert.deepEqual(buffer,original);
  for(let i=0;i<2;i++)for(let n=0;n<names.length;n++){
    const offset=header.length+(i*names.length+n)*4, value=result.getFloat32(offset,true);
    if(n===3)assert.ok(Math.abs((.5+basis.shDC*value)-(i?1.5:.5))<1e-5);
    else if(n===4||n===5)assert.ok(Math.abs(.5+basis.shDC*value)<1e-6);
    else if(n===6)assert.equal(value,0);
    else assert.equal(value,data.getFloat32(offset,true));
  }
  assert.throws(()=>recolorPly(buffer,'red',basis));
});
