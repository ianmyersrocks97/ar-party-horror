// Resource estimates are charged once for immutable shared template resources.
export function swapBudget(objects, live, rows) {
  const estimate = id => { const row=rows.get(id); if(!row || row.readiness!=="ready-local" || !Number.isFinite(row.bytes) || row.bytes<=0 || row.bytes>96*1024*1024 || !Number.isFinite(row.activeBytes) || row.activeBytes<=0) throw Error(`Asset ${id} is unavailable or exceeds the 96 MiB source limit`); return row.activeBytes; };
  const counts=items=>{const map=new Map();for(const o of items)map.set(o.assetId,(map.get(o.assetId)||0)+1);return map;};
  const visible=counts([...live.values()]), desired=counts(objects);
  return {visible:[...visible].reduce((n,[id,count])=>n+estimate(id)*count,0),staged:[...desired].reduce((n,[id,count])=>n+estimate(id)*Math.max(0,count-(visible.get(id)||0)),0)};
}
export function createLoadScheduler() {
  let active=0, heavy=0, closed=false; const queue=[];
  function pump(){while(!closed&&queue.length){const job=queue[0];if(heavy || (job.heavy ? active>0 : active>=2))return;queue.shift();active++;if(job.heavy)heavy++;Promise.resolve().then(job.work).then(job.resolve,job.reject).finally(()=>{active--;if(job.heavy)heavy--;pump();});}}
  return {run(bytes,work){if(closed)return Promise.reject(Error('Loader disposed'));return new Promise((resolve,reject)=>{queue.push({heavy:bytes>32*1024*1024,work,resolve,reject});pump();});},close(){closed=true;for(const job of queue.splice(0))job.reject(Error('Loader disposed'));},getState(){return {active,heavy,queued:queue.length};}};
}
