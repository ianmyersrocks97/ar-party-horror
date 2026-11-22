'use strict';

// Rebuild the bounded source roster from the copied list and verified source roster.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const sourceFile = 'gameplay-dev/full-roster-20261121/Horror Assets Full List.md';
const verifiedFile = 'gameplay-dev/items-classes-20261121/verified-source-roster.json';
const outputFile = 'gameplay-dev/minotaur-scene/sandbox/content/full-roster.json';
const auditFile = 'gameplay-dev/full-roster-20261121/roster-audit.json';
const rulesFile = 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md';
const lines = fs.readFileSync(path.join(root, sourceFile), 'utf8').split(/\r?\n/);
const verified = JSON.parse(fs.readFileSync(path.join(root, verifiedFile), 'utf8'));
const rulesLines = fs.readFileSync(path.join(root, rulesFile), 'utf8').split(/\r?\n/);
const lineOf = text => lines.findIndex(line => line.includes(text)) + 1;
const lineRange = (start, end) => lines.map((line, i) => ({ line, number: i + 1 })).filter(x => x.number >= start && x.number <= end);
const source = (file, line) => ({ file, line });
const clean = text => text.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const entry = (kind, id, name, sources, designStatus, gaps = [], extra = {}) => ({
  kind, id, name: name || null, designStatus, gaps, sources, ...extra
});

const itemRows = [];
function numberedNames(start, end, targetFamily, status = 'NAMED IN SOURCE; DESIGN STATUS VARIES') {
  for (const { line, number } of lineRange(start, end)) {
    const content = line.slice(line.indexOf(':') + 1);
    const matches = [...content.matchAll(/\b(D\d{2,3}|S\d{2,3}|E\d{2}|COM-\d{2})\s+([^\u00b7|]+?)(?=\s*\u00b7\s*(?:D\d{2,3}|S\d{2,3}|E\d{2}|COM-\d{2})\s|$)/g)];
    for (const match of matches) {
      const id = match[1];
      if (familyFor(id) === targetFamily) itemRows.push(entry('item', id, clean(match[2]), [source(sourceFile, number)], status, ['Roster inclusion does not establish implementation or playability.'], { family: familyFor(id) }));
    }
  }
}

// The D-list is organized as code/name pairs in the attachment; dropped names remain historical entries.
for (const { line, number } of lineRange(119, 152).filter(x => x.number !== 143)) {
  for (const match of line.matchAll(/\b(D\d{2,3})\s+([^\u00b7;]+?)(?=\s*\u00b7\s*D\d{2,3}\b|\s*\u2014\s*plus\b|\s*\(|$)/g)) {
    const id = match[1];
    if (/^D29[0-4]$/.test(id) || id === 'D289') continue;
    let name = clean(match[2]).replace(/\s*\u2014\s*DROPPED.*$/i, "");
    if (/^D24[1-9]$|^D250$|^D25[1-9]$|^D260$/.test(id)) continue;
    const dropped = /DROPPED/i.test(match[0]);
    const status = dropped ? 'DROPPED' : id === 'D71' ? 'KEPT; SPECIFIC HAUNT ASSIGNMENT OPEN' : 'NAMED IN SOURCE; DESIGN STATUS VARIES';
    itemRows.push(entry('item', id, name, [source(sourceFile, number)], status, dropped ? ['Explicitly dropped; preserve as history and exclude from active content.'] : ['Roster inclusion does not establish implementation or playability.'], { family: 'D', ...(dropped ? { scope: 'dropped' } : {}) }));
  }
}
// D289â€“D294 are listed as late additions, not part of the sequential D01â€“D260 prose rows.
const lateLine = lineOf('Late additions:');
for (const match of lines[lateLine - 1].matchAll(/\b(D\d{3})\s+([^\u00b7;]+?)(?=\s*\u00b7\s*\*{0,2}D\d{3}\b|\s*\(|\s*\*\*|$)/g)) {
  const id = match[1], name = clean(match[2]);
  const status = ({ D289:'DRAFT; STANDS', D290:'PROPOSED', D291:'PROPOSED', D292:'LOCKED ITEM CONCEPT; NUMBERS DRAFT', D293:'LOCKED ITEM CONCEPT; SPECIAL ABILITY DRAFT', D294:'LOCKED CONCEPT; SALT INTERACTION OPEN' })[id] || 'NAMED IN SOURCE; DESIGN STATUS VARIES';
  itemRows.push(entry('item', id, name, [source(sourceFile, lateLine)], status, ['Roster inclusion does not establish implementation or playability.'], { family:'D' }));
}
// D241â€“D260 names and effects are absent from the attachment; recover them only from verified rows.
for (const row of verified.itemRows.filter(x => /^D24[1-9]$|^D250$|^D25[1-9]$|^D260$/.test(x.id))) {
  itemRows.push(entry('item', row.id, row.name, [source(row.sourceFile,row.sourceLine),{file:verifiedFile,recordId:row.id}], 'SUPPLEMENTAL NAME AND EFFECT FROM VERIFIED SOURCE ROSTER', ['Not named in the attached list; recovered from the verified source roster.', 'Roster inclusion does not establish implementation or playability.'], { family:'D', effectSource:row.effect }));
}

const familyFor = id => id.startsWith('COM-') ? 'COM' : id[0];
for (const {line,number} of lineRange(161,186)) {
  const group=line.match(/\bS(\d{2,3})\u2013S(\d{2,3}):\s*(.*)$/);
  if(!group) continue;
  const names=group[3].split('\u00b7').map(clean);
  for(let i=0;i<names.length;i++) itemRows.push(entry('item',`S${String(Number(group[1])+i).padStart(2,'0')}`,names[i],[source(sourceFile,number)],names[i].includes('PROPOSED')?'PROPOSED':'NAMED IN SOURCE; DESIGN STATUS VARIES',['Roster inclusion does not establish implementation or playability.'],{family:'S'}));
}
numberedNames(198, 204, 'COM'); // Common entries

// Original pool E01â€“E30: the source explicitly enumerates 27 items and leaves three names unmapped.
const originalE = lineRange(192,192).map(x => x.line).join(' ');
const firstOriginal = originalE.indexOf(':') + 1;
const originalNames = originalE.slice(firstOriginal).split('\u00b7').map(clean).filter(Boolean);
for (let i=0; i<30; i++) {
  const id = `E${String(i+1).padStart(2,'0')}`;
  if (i < 27) itemRows.push(entry('item', id, originalNames[i].replace(/\s*\(.*?\)\s*$/, m => m), [source(sourceFile,192)], 'NAMED IN EXPLICIT SOURCE ENUMERATION; EFFECT/IMPLEMENTATION UNVERIFIED', ['Roster inclusion does not establish implementation or playability.'], {family:'E'}));
  else itemRows.push(entry('item', id, null, [source(sourceFile,192)], 'UNRESOLVED: ID RANGE IS STATED, NAME-TO-ID MAPPING IS NOT', ['Laurel, Pyramid, and Rune Stone appear in rated/Tripo lists, but the source does not prove which name maps to this ID.'], {family:'E'}));
}
// E31â€“E66 are explicitly numbered in the source line.
for (const {line,number} of lineRange(194,194)) for (const m of line.matchAll(/\b(E\d{2})\s+(.+?)(?=\s*\u00b7\s*E\d{2}\b|$)/g)) itemRows.push(entry("item",m[1],clean(m[2]),[source(sourceFile,number)],"NAMED IN SOURCE; EFFECT/IMPLEMENTATION UNVERIFIED",["Roster inclusion does not establish implementation or playability."],{family:"E"}));

// D261â€“D286 are supplemental; D287â€“D288 are superseded and kept separate from the headline 546.
for (const row of verified.itemRows.filter(x => /^D2(6[1-9]|7[0-9]|8[0-6])$/.test(x.id) || /^D28[7-8]$/.test(x.id))) {
  const superseded = /^D28[7-8]$/.test(row.id);
  itemRows.push(entry('item',row.id,clean(row.name.replace(/\s*\u2014\s*\*\*SUPERSEDED.*$/i,'')),[source(row.sourceFile,row.sourceLine),{file:verifiedFile,recordId:row.id}],superseded?'SUPERSEDED':'DRAFT; SUPPLEMENTAL SOURCE ROW',['Outside the 546 headline roster.','Roster inclusion does not establish implementation or playability.'],{family:'D',scope:superseded?'superseded':'supplemental'}));
}

const verifiedRuleRows=verified.itemRows.filter(x=>/^D(?:20[1-9]|2[1-8][0-9]|29[0-3])$/.test(x.id));
if(verifiedRuleRows.length!==93) throw Error(`Expected 93 verified D201-D293 rows; got ${verifiedRuleRows.length}`);
for(const row of verifiedRuleRows) {
  const roster=itemRows.find(x=>x.id===row.id);
  if(!roster) throw Error(`Verified rule row has no roster entry: ${row.id}`);
  const superseded=/SUPERSEDED/i.test(row.sourceReference||'');
  const locked=/USER-LOCKED/i.test(row.effect||'');
  const status=superseded?'SUPERSEDED':row.id==='D289'?'DRAFT; STANDS':row.id==='D290'||row.id==='D291'?'PROPOSED':locked?'LOCKED MECHANIC; SOME DETAILS DRAFT':'DRAFT';
  roster.rules={id:row.id,name:clean(row.name.replace(/\s*\u2014\s*\*\*SUPERSEDED.*$/i,'')),belief:row.belief,primaryEffect:row.effect,uses:row.baseUsesText,durationCooldown:row.durationCooldownText,sanityCost:row.sanityCostText,primaryHaunt:row.hauntGenreArchetype,counterTarget:row.counterTarget,reskin:row.canonicalFamily,why:row.explanation,source:source(row.sourceFile,row.sourceLine),verifiedRecord:{file:verifiedFile,id:row.id,sourceReference:row.sourceReference},status};
  if(!roster.sources.some(s=>s.file===row.sourceFile&&s.line===row.sourceLine)) roster.sources.push(source(row.sourceFile,row.sourceLine));
  if(!roster.sources.some(s=>s.file===verifiedFile&&s.recordId===row.id)) roster.sources.push({file:verifiedFile,recordId:row.id});
  if(superseded) roster.designStatus='SUPERSEDED';
  else if(row.id==='D290'||row.id==='D291') roster.designStatus='PROPOSED';
  else if(locked) roster.designStatus='LOCKED MECHANIC; SOME DETAILS DRAFT';
  roster.gaps=roster.gaps.filter(g=>!g.startsWith('Roster inclusion does not establish'));
  roster.gaps.push(superseded?'Superseded source rule retained for audit; excluded from active content.':'Detailed draft rule is available; implementation and playability remain unverified.');
}

const beliefs = lineRange(50,75).flatMap(({line,number}) => {
  const m=line.match(/^\|\s*(\d+)\s*\|\s*([^|]+?)\s*\|/);
  return m ? [entry('belief',`belief-${m[1]}`,clean(m[2]),[source(sourceFile,number)],'NAMED IN SOURCE; DESIGN STATUS VARIES',['Belief identity does not establish implementation or playability.'])] : [];
});
const professions=[];
for (const {line,number} of lineRange(85,101)) {
  const m=line.match(/^\*\*[^*]+:\*\*\s*(.*)$/);
  if (!m) continue;
  for (const piece of m[1].split('\u00b7')) {
    const p=piece.trim().match(/^(\d+)\s+(.+)$/);
    if (!p) continue;
    const id=Number(p[1]), name=clean(p[2]);
    if (id<1||id>100) continue;
    professions.push(entry('profession',`profession-${id}`,name,[source(sourceFile,number)],id===1?'LOCKED IDENTITY; PASSIVE SOURCE SPECIFIED':id>=4&&id<=6?'PROPOSED IDENTITY/PASSIVE':id===59?'IDENTITY NAMED; PASSIVE NOT USER-LOCKED':id===61?'IDENTITY NAMED; MECHANIC USER-LOCKED; TIER DETAILS OPEN':'IDENTITY NAMED; PASSIVE USER-LOCKED (CONDITIONAL ON NO MOVEMENT-SPEED BUFFS)',['Profession name does not establish an implemented passive or playability.']));
  }
}
// Exact expansion names are present in the verified profession build plan; passives stay out of this roster.
const expansionPath='sim/part2/Build-Plan-Professions-Bodycam-Filter-20261111.md';
const expansionLines=fs.readFileSync(path.join(root,expansionPath),'utf8').split(/\r?\n/);
for (const m of expansionLines.map((line,i)=>({line,number:i+1})).filter(x=>/^#### 10[1-5]\./.test(x.line))) {
  const p=m.line.match(/^#### (10[1-5])\.\s+(.+?)\s+\u2014\s+C10[3-7]\b/);
  if (p) professions.push(entry('profession',`profession-${p[1]}`,clean(p[2]),[source(expansionPath,m.number)],'PROPOSED EXPANSION IDENTITY',['Expansion item; not part of the core 100.','Passive is proposed in the source and intentionally not imported.'],{scope:'expansion'}));
}

// The supplementary source supplies the 201 D-item rule rows and all 300 profession tiers.
const ruleItemRows=[];
for(let i=0;i<rulesLines.length;i++) {
  const line=rulesLines[i];
  if(!/^\| D\d{2,3} \|/.test(line)) continue;
  const c=line.split('|').slice(1,-1).map(x=>x.trim());
  if(c.length!==11) throw Error(`Expected 11 item columns at ${rulesFile}:${i+1}; got ${c.length}`);
  const [id,name,belief,primaryEffect,uses,durationCooldown,sanityCost,primaryHaunt,counterTarget,reskin,why]=c;
  const row={id,name,belief,primaryEffect,uses,durationCooldown,sanityCost,primaryHaunt,counterTarget,reskin,why,source:source(rulesFile,i+1),status:id==='D294'?'DRAFT numbers; locked concept':/USER-LOCKED/i.test(primaryEffect)?'USER-LOCKED effect; remaining fields DRAFT':'DRAFT proposal'};
  ruleItemRows.push(row);
  const roster=itemRows.find(x=>x.id===id);
  if(roster) {
    roster.rules=row;
    roster.sources.push(source(rulesFile,i+1));
    roster.gaps=roster.gaps.filter(g=>!g.startsWith('Roster inclusion does not establish'));
    roster.gaps.push('Detailed rule text is available; implementation and playability remain unverified.');
    if(id==='D294') roster.designStatus='DRAFT NUMBERS; LOCKED CONCEPT';
  }
}

const professionBlocks=[];
for(let i=0;i<rulesLines.length;i++) {
  const h=rulesLines[i].match(/^## (\d{1,3})\.\s+/);
  if(h&&Number(h[1])>=1&&Number(h[1])<=100) professionBlocks.push({id:Number(h[1]),start:i,end:rulesLines.length});
}
for(let i=0;i<professionBlocks.length-1;i++) professionBlocks[i].end=professionBlocks[i+1].start;
const professionsWithTiers=[];
for(const block of professionBlocks) {
  const rows=rulesLines.slice(block.start,block.end).map((line,offset)=>({line,number:block.start+offset+1})).filter(x=>x.line.startsWith('|'));
  let tiers=[];
  for(const row of rows) {
    const c=row.line.split('|').slice(1,-1).map(x=>x.trim());
    if(/^T[123]$/.test(c[0])) tiers.push({tier:Number(c[0][1]),name:c[1],effect:c[2],source:source(rulesFile,row.number)});
    else if(c.length>=5&&/Tier 1/.test(c[1])&&/Tier 2/.test(c[2])&&/Tier 3/.test(c[3])) {
      const data=rows.find(r=>{const cells=r.line.split('|').slice(1,-1).map(x=>x.trim());return r.number>row.number&&cells.length>=5&&cells[0]!=='Profession'&&!cells[0].startsWith('---');});
      if(data) {
        const d=data.line.split('|').slice(1,-1).map(x=>x.trim());
        tiers=[1,2,3].map((tier,index)=>{const raw=d[index+1].replace(/^\*\*|\*\*$/g,'');const split=raw.match(/^\*\*(.*?)\*\*\s*[^—]*—\s*(.*)$/)||raw.match(/^(.*?)\s*—\s*(.*)$/);return {tier,name:split?clean(split[1]):null,effect:split?clean(split[2]):clean(raw),source:source(rulesFile,data.number)};});
      }
      break;
    }
  }
  const unique=tiers.filter((t,i)=>tiers.findIndex(x=>x.tier===t.tier)===i);
  if(unique.length!==3||unique.some((t,i)=>t.tier!==i+1||!t.name||!t.effect)) continue;
  const roster=professions.find(x=>x.id===`profession-${block.id}`);
  const passiveStatus=block.id===4||block.id===5||block.id===6?'PROPOSED (replacement identity/passive)':block.id===59?'NOT USER-LOCKED':block.id===61?'USER-LOCKED MECHANIC; TIER DETAILS OPEN':'USER-LOCKED; conditional on no movement-speed buffs';
  const result={id:`profession-${block.id}`,tiers:unique,passiveStatus,source:source(rulesFile,block.start+1)};
  professionsWithTiers.push(result);
  if(roster) {
    roster.tiers=unique;
    roster.passiveStatus=passiveStatus;
    roster.designStatus=block.id===1?'LOCKED IDENTITY; PASSIVE SOURCE SPECIFIED':block.id>=4&&block.id<=6?'PROPOSED IDENTITY/PASSIVE':block.id===59?'IDENTITY NAMED; PASSIVE NOT USER-LOCKED':block.id===61?'IDENTITY NAMED; MECHANIC USER-LOCKED; TIER DETAILS OPEN':'IDENTITY NAMED; PASSIVE USER-LOCKED (CONDITIONAL ON NO MOVEMENT-SPEED BUFFS)';
    roster.sources.push(...unique.map(t=>t.source));
    roster.gaps=roster.gaps.filter(g=>!g.startsWith('Profession name does not establish'));
    roster.gaps.push('Tier rules are available; runtime implementation/playability remain unverified.');
  }
}

const droppedIds=['D43','D49','D59','D60','D64','D80','D144','D148'];
const expectUnique=(rows,label)=>{const ids=rows.map(x=>x.id);const dupes=ids.filter((id,i)=>ids.indexOf(id)!==i);if(dupes.length)throw Error(`${label}: duplicate IDs ${[...new Set(dupes)].join(', ')}`);};
expectUnique(itemRows,'items');expectUnique(beliefs,'beliefs');expectUnique(professions,'professions');
const core=itemRows.filter(x=>!['supplemental','superseded'].includes(x.scope));
const counts={D:core.filter(x=>x.family==='D').length,S:core.filter(x=>x.family==='S').length,E:core.filter(x=>x.family==='E').length,COM:core.filter(x=>x.family==='COM').length};
if (counts.D!==266||counts.S!==130||counts.E!==66||counts.COM!==84||core.length!==546) {
  const expectedD=[...Array.from({length:260},(_,i)=>`D${String(i+1).padStart(2,'0')}`),...Array.from({length:6},(_,i)=>`D${289+i}`)];
  throw Error(`Core coverage mismatch: ${JSON.stringify(counts)} (${core.length}); missing D ${expectedD.filter(id=>!core.some(x=>x.id===id)).join(', ')}`);
}
if (beliefs.length!==26||professions.filter(x=>!x.scope).length!==100||professions.filter(x=>x.scope==='expansion').length!==5) throw Error(`Belief/profession coverage mismatch: beliefs=${beliefs.length}, coreProfessions=${professions.filter(x=>!x.scope).length}, expansions=${professions.filter(x=>x.scope==='expansion').length}`);
if(ruleItemRows.length!==201) throw Error(`Expected 201 item rules; got ${ruleItemRows.length}`);
if(verifiedRuleRows.length!==93) throw Error(`Expected 93 supplemental verified item rules; got ${verifiedRuleRows.length}`);
for(const row of verifiedRuleRows) if(!itemRows.find(x=>x.id===row.id)?.rules?.verifiedRecord) throw Error(`Missing verified detail rule: ${row.id}`);
if(professionsWithTiers.length!==100||professionsWithTiers.some(p=>p.tiers.length!==3)) throw Error(`Expected 100 profession blocks with 3 tiers; got ${professionsWithTiers.length}; missing ${professions.filter(p=>!p.scope&&!p.tiers).map(p=>p.id).join(', ')}`);
for(const id of droppedIds) if(!itemRows.some(x=>x.id===id&&x.designStatus==='DROPPED'&&x.scope==='dropped')) throw Error(`Missing dropped history ${id}`);
if(itemRows.some(x=>droppedIds.includes(x.id)&&x.scope!=='dropped')) throw Error('Dropped entry incorrectly active');
for(const id of ['E28','E29','E30']) if(itemRows.find(x=>x.id===id)?.name!==null) throw Error(`${id} must remain unresolved`);
if(itemRows.filter(x=>x.scope==='supplemental').length!==26||itemRows.filter(x=>x.scope==='superseded').length!==2) throw Error('Supplemental/superseded coverage mismatch');

const unresolvedSourceNotes=[{id:null,name:'The Block Glock',sources:[source(sourceFile,147)],designStatus:'LOCKED CONCEPT; NO D-NUMBER IN SOURCE',gaps:['Belief 21 projectile concept is listed without a D identifier; do not invent one.']},{id:null,name:'LGBTQ+ belief weapon pair',sources:[source(sourceFile,68)],designStatus:'LOCKED CONCEPTS; NO D-NUMBERS IN SOURCE',gaps:['Weapon names are stated as concepts without D item IDs; do not invent identifiers.']},{id:null,name:'Laurel / Pyramid / Rune Stone',sources:[source(sourceFile,192)],designStatus:'ID MAPPING UNRESOLVED',gaps:['E28-E30 remain null because the source does not prove which item maps to each ID.']}];
unresolvedSourceNotes.push({id:'E02',name:'Obsidian Blade (Aztec)',sources:[source(sourceFile,192)],designStatus:'NAMED; MYTH TIE UNRESOLVED',gaps:['The source says it is untied and gives no documented case.']});
const referencedMasters=[{file:'hidden_files/item-buff-table-full-200-20261109.md',status:'reproduced in the supplied combined rules file'},{file:'hidden_files/profession-passives-master-20261109.md',status:'reproduced in the supplied combined rules file'},{file:'hidden_files/gap-lane-14-buff-table-additions-20261110.md',status:'93 verified D201-D293 detail rows imported with original line citations; draft lane remains outside headline count'}];
const result={version:'source-roster/1',headlineCount:546,items:itemRows,professions,beliefs,unresolvedSourceNotes,referencedMasters,summary:{headlineCount:546,headlineBreakdown:counts,headlineIncludesDropped:8,activeHeadlineIdCount:538,activeHeadlineNamedCount:535,activeDCount:258,droppedIds,supplementalCount:26,supersededCount:2,unresolvedPantheonIds:['E28','E29','E30'],expansionProfessionCount:5,itemRuleRows:ruleItemRows.length,verifiedItemRuleRows:verifiedRuleRows.length,totalDetailedRuleRows:ruleItemRows.length+verifiedRuleRows.length,professionBlocks:professionsWithTiers.length,professionTierRows:professionsWithTiers.reduce((n,p)=>n+p.tiers.length,0),playability:'Inventory index; runtime catalog merges playable state.'},sources:[{file:sourceFile,role:'copied source attachment'},{file:verifiedFile,role:'verified roster records; source file and line retained per recovered record'},{file:rulesFile,role:'201 item rules and 100 professions x 3 tiers'},{file:expansionPath,role:'explicit proposed profession names 101-105'}],missingReferencedMasters:[]};
const audit={generatedBy:'gameplay-dev/full-roster-20261121/build-roster.cjs',counts,headlineCount:core.length,headlineIncludesDropped:8,activeHeadlineNamedCount:core.filter(x=>x.designStatus!=='DROPPED'&&x.name!==null).length,beliefs:beliefs.length,professionsCore:professions.filter(x=>!x.scope).length,professionsExpansion:professions.filter(x=>x.scope==='expansion').length,itemRuleRows:ruleItemRows.length,verifiedItemRuleRows:verifiedRuleRows.length,totalDetailedRuleRows:ruleItemRows.length+verifiedRuleRows.length,professionBlocks:professionsWithTiers.length,professionTierRows:professionsWithTiers.reduce((n,p)=>n+p.tiers.length,0),supplemental:itemRows.filter(x=>x.scope==='supplemental').length,superseded:itemRows.filter(x=>x.scope==='superseded').length,droppedIds,unresolvedPantheonIds:['E28','E29','E30'],discrepancies:['D241-D260 names/effects recovered from verified-source-roster; absent from attachment.','E28-E30 remain unresolved: Laurel/Pyramid/Rune Stone names have no proven ID mapping.','Headline 546 includes eight dropped history rows; 538 IDs remain in the active lane, including three unresolved E names (535 named active rows).','D261-D286 supplemental and superseded D287-D288 are outside 546.','201 rows from the supplied full table plus 93 verified D201-D293 rows provide 294 detailed D rules; this is not a live/playable count.','All 300 profession tiers imported; #4-6 are proposed, Lawyer is not locked, and CEO section 61 supersedes the stale open-lock summary.','Roster rows do not establish playability; runtime merges catalog state.']};
fs.writeFileSync(path.join(root,outputFile),JSON.stringify(result,null,2)+'\n');
fs.writeFileSync(path.join(root,auditFile),JSON.stringify(audit,null,2)+'\n');
console.log(JSON.stringify({counts,headlineCount:core.length,beliefs:beliefs.length,professions:professions.length,itemRuleRows:ruleItemRows.length,verifiedItemRuleRows:verifiedRuleRows.length,totalDetailedRuleRows:ruleItemRows.length+verifiedRuleRows.length,professionBlocks:professionsWithTiers.length,professionTierRows:professionsWithTiers.reduce((n,p)=>n+p.tiers.length,0),supplemental:audit.supplemental,superseded:audit.superseded,unresolvedPantheonIds:audit.unresolvedPantheonIds},null,2));




