'use strict';
// Frozen selection: new lane tests cannot inflate the established 308-check gate.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),{runJob}=require(path.join(root,'tools/haunt-regression.cjs'));
const manifest=require('./baseline_manifest.json'),source=require(path.join(root,'tools/haunt-source.cjs'));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function walk(dir){return fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('Evidence symlink refused');return e.isDirectory()?walk(p):/\.(png|json)$/.test(p)?[p]:[];}):[];}
async function main(){
  const output=fs.mkdtempSync(path.join(__dirname,'test_runs/baseline-'));
  const write=(name,value)=>fs.writeFileSync(path.join(output,name),JSON.stringify(value,null,2)+'\n');
  const files=manifest.files.filter(f=>f.path.startsWith('gameplay-dev/minotaur-scene/')&&f.path.endsWith('.test.cjs'));
  const drift=files.filter(f=>sha(path.join(root,f.path))!==f.sha256).map(f=>f.path);
  if(drift.length)throw Error('Frozen test drift: '+drift.join(','));
  const before=source.seals();write('seals-before.json',before);
  if(!before.passed)throw Error('Baseline source seal failed');
  const scene='gameplay-dev/minotaur-scene/',engine='gameplay-dev/minotaur/';
  const plan=[['engine',['engine.test.js','hold-protocol.test.js','transport.test.js','browser-safety.test.js'].map(f=>engine+f),52],
    ['scene',files.filter(f=>!f.path.includes('/sandbox/')).map(f=>f.path),14],
    ['sandbox',files.filter(f=>f.path.includes('/sandbox/')&&!f.path.includes('/content/')).map(f=>f.path),21],
    ['content',files.filter(f=>f.path.includes('/content/')).map(f=>f.path),221]];
  const dirs=['gameplay-dev/minotaur-scene/review-evidence','gameplay-dev/minotaur-scene/sandbox/evidence',
    'gameplay-dev/minotaur-scene/sandbox/content/dressing/evidence','gameplay-dev/content-round2-orchestration-20261118/evidence/terra-cycle2',
    'gameplay-dev/room-assets-round3-20261119/evidence/terra-cycle3'];
  const original=new Map(dirs.flatMap(d=>walk(path.join(root,d))).map(p=>[p,fs.readFileSync(p)]));
  for(const[p,b]of original){const dest=path.join(output,'prior-evidence',path.relative(root,p));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,b);}
  const results=[],deadline=Date.now()+1800000;
  write('run.json',{commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),plan,output});
  console.log(JSON.stringify({output,expected:308}));
  try{
    for(const[name,tests,expected]of plan){
      const r=await runJob({name,cwd:root,args:['--test','--test-reporter=tap','--test-concurrency=1',...tests],log:path.join(output,name+'.tap'),timeoutMs:Math.max(1,deadline-Date.now())});
      const tap=fs.readFileSync(r.log,'utf8');
      for(const key of ['tests','pass','fail','skipped','cancelled','todo'])r[key]=Number(tap.match(new RegExp('^# '+key+' (\\d+)$','m'))?.[1]??-1);
      r.expected=expected;r.accepted=r.exit===0&&r.tests===expected&&r.pass===expected&&['fail','skipped','cancelled','todo'].every(k=>r[k]===0);
      results.push(r);write('results.json',results);console.log(JSON.stringify(r));if(!r.accepted)break;
    }
  }finally{
    for(const p of dirs.flatMap(d=>walk(path.join(root,d)))){const dest=path.join(output,'current-evidence',path.relative(root,p));fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(p,dest);}
    for(const[p,b]of original)fs.writeFileSync(p,b);
    const after=source.seals(),preserved=[...original].every(([p,b])=>fs.readFileSync(p).equals(b));
    const result={accepted:results.length===4&&results.every(r=>r.accepted)&&after.passed&&preserved,passed:results.reduce((n,r)=>n+Math.max(0,r.pass),0),expected:308,preservedEvidenceFiles:original.size,preserved,output};
    write('seals-after.json',after);write('summary.json',result);console.log(JSON.stringify(result));process.exitCode=result.accepted?0:1;
  }
}
fs.mkdirSync(path.join(__dirname,'test_runs'),{recursive:true});
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
