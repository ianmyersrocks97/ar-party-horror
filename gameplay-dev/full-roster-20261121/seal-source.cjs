'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const prior=JSON.parse(fs.readFileSync(path.join(__dirname,'prior-source-manifest.json'),'utf8'));
const contentTests=Number(process.argv[2]);
if(!Number.isSafeInteger(contentTests)||contentTests<prior.contentTests)throw Error('Pass the reviewed total content test count');
const files=[...new Set([...prior.files.map(f=>f.path),
  'gameplay-dev/minotaur-scene/sandbox/content/full-roster.json',
  'gameplay-dev/minotaur-scene/sandbox/content/roster.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/roster-http.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/roster-compatibility.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/roster-controls.browser.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/support-items.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/professions.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/professions.test.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/routes.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/storage.cjs',
  'gameplay-dev/minotaur-scene/sandbox/content/storage.test.cjs',
  'gameplay-dev/full-roster-20261121/build-roster.cjs',
  'gameplay-dev/items-classes-20261121/verified-source-roster.json',
  'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md',
  'sim/part2/Build-Plan-Professions-Bodycam-Filter-20261111.md',
  'gameplay-dev/full-roster-20261121/Horror Assets Full List.md',
  'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md',
  'gameplay-dev/full-roster-20261121/integration-decisions.json',
  'tools/haunt-source.cjs'
])].sort().map(relative=>{const bytes=fs.readFileSync(path.join(root,relative));return {path:relative,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};});
const manifest={name:'full-roster-20261121',at:new Date().toISOString(),base:prior.name,branch:prior.branch,baseCommit:prior.baseCommit,contentTests,files};
fs.writeFileSync(path.join(__dirname,'source-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({files:files.length,contentTests}));
