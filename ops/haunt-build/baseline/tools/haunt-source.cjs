'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const expansionPath='gameplay-dev/full-roster-20261121/source-manifest.json';
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function seals(root=path.resolve(__dirname,'..')) {
  const round=path.join(root,'gameplay-dev/room-assets-round3-20261119');
  const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
  const source=read(path.join(round,'terra-cycle3/source-manifest.json')).files;
  const baseline=read(path.join(round,'baseline-manifest.json')).files;
  const inputs=read(path.join(round,'intake-input-hashes.json'));
  const expansion=fs.existsSync(path.join(root,expansionPath))?read(path.join(root,expansionPath)):null;
  const replacements=new Map((expansion?.files||[]).map(f=>[f.path,f]));
  const owned=new Set(source.map(f=>f.path));
  const check=(name,files,base,expected,replace=false)=>({name,count:files.length,expected,
    drift:files.filter(original=>{const f=replace?(replacements.get(original.path)||original):original;try{return sha(path.join(base,f.path))!==f.sha256;}catch{return true;}}).map(f=>f.path)});
  const groups=[
    check('source',source,root,17,true),
    check('protected',baseline.filter(f=>!owned.has(f.path)),root,107,true),
    check('inputs',inputs,round,7),
    check('prior-source-archive',source,path.join(round,'terra-cycle3/source'),17),
    check('previous-expansion-archive',read(path.join(root,'gameplay-dev/haunt-continuation-20261121/prior-source-manifest.json')).files,
      path.join(root,'gameplay-dev/haunt-continuation-20261121/before'),12),
    check('prior-continuation-archive',read(path.join(root,'gameplay-dev/items-classes-20261121/prior-source-manifest.json')).files,
      path.join(root,'gameplay-dev/items-classes-20261121/before'),15),
    check('prior-items-classes-archive',read(path.join(root,'gameplay-dev/full-roster-20261121/prior-source-manifest.json')).files,
      path.join(root,'gameplay-dev/full-roster-20261121/before'),20)
  ];
  if(expansion) groups.push(check('expansion',expansion.files,root,expansion.files.length));
  return {at:new Date().toISOString(),baseline:expansion?.name||'terra-cycle3',
    contentTests:expansion?.contentTests||146,passed:groups.every(g=>g.count===g.expected&&!g.drift.length),groups};
}
module.exports={seals,expansionPath};
