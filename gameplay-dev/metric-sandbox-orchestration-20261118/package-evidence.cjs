'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const parse = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const protectedFiles = parse(path.join(__dirname, 'protected-hashes.json'));
const protectedChanges = protectedFiles.filter(entry => !fs.existsSync(path.join(root,entry.path)) || sha(path.join(root,entry.path)) !== entry.sha256);
const modified = ['server.cjs','index.html','PREPARED.md'].map(file => 'gameplay-dev/minotaur-scene/' + file);
const sandboxRoot = path.join(root,'gameplay-dev/minotaur-scene/sandbox');
function sourceFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry => {
    if (['data','evidence','review-evidence'].includes(entry.name)) return [];
    const file = path.join(dir,entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.(cjs|mjs|js|html|css|json|md)$/.test(entry.name) ? [file] : [];
  });
}
const created = sourceFiles(sandboxRoot).map(file => path.relative(root,file).replaceAll('\\','/'));
const changes = [];
for (const file of modified) {
  const before = path.join(__dirname,'baseline',file), after = path.join(root,file);
  if (sha(before) === sha(after)) continue;
  const diff = spawnSync('git',['diff','--no-index','--',before,after],{encoding:'utf8',maxBuffer:8*1024*1024});
  if (![0,1].includes(diff.status)) throw new Error(diff.stderr || 'diff failed');
  changes.push(diff.stdout);
}
for (const file of created) {
  const contents = fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');
  const lines = contents.replace(/\n$/,'').split('\n');
  changes.push(`diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n@@ -0,0 +1,${lines.length} @@\n${lines.map(line=>'+'+line).join('\n')}\n`);
}
const files = [...modified,...created].map(file => ({path:file,sha256:sha(path.join(root,file))}));
const report = {generatedAt:new Date().toISOString(),baselineCommit:'4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76',baselineBranch:'master',interfaceVersion:'haunt-metric-sandbox/1',protectedFileCount:protectedFiles.length,protectedChanges,files};
fs.writeFileSync(path.join(__dirname,'source-diff.patch'),changes.join('\n'));
fs.writeFileSync(path.join(__dirname,'source-manifest.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({files:files.length,protectedFileCount:protectedFiles.length,protectedChanges},null,2));
if(protectedChanges.length) process.exitCode=1;
