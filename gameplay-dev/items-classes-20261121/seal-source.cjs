'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const prior=JSON.parse(fs.readFileSync(path.join(__dirname,'prior-source-manifest.json'),'utf8'));
const files=[...new Set([...prior.files.map(f=>f.path),
  'gameplay-dev/minotaur-scene/sandbox/content/lifecycle.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/controls.browser.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/browser.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/dressing/dressing.browser.test.cjs',
  'HAUNT-DEVELOPMENT.md'
])].sort().map(relative=>{const bytes=fs.readFileSync(path.join(root,relative));return {path:relative,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};});
const manifest={name:'items-classes-20261121',at:new Date().toISOString(),base:prior.name,branch:prior.branch,baseCommit:prior.baseCommit,contentTests:190,files};
fs.writeFileSync(path.join(__dirname,'source-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({files:files.length,contentTests:manifest.contentTests}));
