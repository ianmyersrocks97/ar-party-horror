'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),path=require('node:path');
test('source permits cover asynchronous completion, isolate heavy jobs and drain after failures',async()=>{
 const {createLoadScheduler}=await import(pathToFileURL(path.join(__dirname,'budget.mjs')).href),s=createLoadScheduler(),started=[],releases=[];
 const add=(id,bytes)=>s.run(bytes,()=>new Promise((resolve,reject)=>{started.push(id);releases[id]={resolve,reject};}));
 const a=add('a',1),b=add('b',1),heavy=add('heavy',33*1024*1024),c=add('c',1);await new Promise(setImmediate);assert.deepEqual(started,['a','b']);assert.deepEqual(s.getState(),{active:2,heavy:0,queued:2});
 releases.a.resolve();await a;await new Promise(setImmediate);assert.deepEqual(started,['a','b']);releases.b.resolve();await b;await new Promise(setImmediate);assert.deepEqual(started,['a','b','heavy']);assert.equal(s.getState().heavy,1);
 releases.heavy.resolve();await heavy;await new Promise(setImmediate);assert.deepEqual(started,['a','b','heavy','c']);releases.c.reject(Error('decode'));await assert.rejects(c,/decode/);await new Promise(setImmediate);assert.deepEqual(s.getState(),{active:0,heavy:0,queued:0});s.close();
});

test('source byte boundary remains separate from decoded resource estimate',async()=>{
 const {swapBudget}=await import(pathToFileURL(path.join(__dirname,'budget.mjs')).href),cap=96*1024*1024,id='synthetic',row={readiness:'ready-local',bytes:cap,activeBytes:cap+200*1024*1024},rows=new Map([[id,row]]),objects=[{assetId:id}];assert.equal(swapBudget(objects,new Map(),rows).staged,row.activeBytes);rows.set(id,{...row,bytes:cap+1});assert.throws(()=>swapBudget(objects,new Map(),rows),/96 MiB/);rows.set(id,{...row,activeBytes:NaN});assert.throws(()=>swapBudget(objects,new Map(),rows),/unavailable/);
});

test('closing a scheduler cancels queued work and retains active permit until settlement',async()=>{
 const {createLoadScheduler}=await import(pathToFileURL(path.join(__dirname,'budget.mjs')).href),s=createLoadScheduler();let release,ran=false;const held=s.run(33*1024*1024,()=>new Promise(r=>release=r)),queued=s.run(1,()=>{ran=true;});const rejected=assert.rejects(queued,/disposed/);await new Promise(setImmediate);assert.deepEqual(s.getState(),{active:1,heavy:1,queued:1});s.close();await rejected;assert.equal(ran,false);assert.deepEqual(s.getState(),{active:1,heavy:1,queued:0});release();await held;await new Promise(setImmediate);assert.deepEqual(s.getState(),{active:0,heavy:0,queued:0});const retry=createLoadScheduler();assert.equal(await retry.run(1,()=>42),42);retry.close();
});
