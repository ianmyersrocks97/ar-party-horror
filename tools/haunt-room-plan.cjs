'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { layouts, clone } = require('../gameplay-dev/minotaur-scene/sandbox/contract.cjs');
const roomStore = require('../gameplay-dev/minotaur-scene/sandbox/storage.cjs');
const dressing = require('../gameplay-dev/minotaur-scene/sandbox/content/dressing/storage.cjs');

const repo = path.resolve(__dirname, '..');
const planDir = path.join(repo, 'gameplay-dev', 'room-assets-round3-20261119');
const planFile = path.join(planDir, 'ROOM-CRAFTING-PLAN.validation.json');
const artifactBase = path.join(repo, 'gameplay-dev', 'overseer-20261120', 'room-plan');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const json = value => JSON.stringify(value);

function sourceEvidence(plan) {
  const inputs = Object.entries(plan.sourceInputs).map(([relative, expected]) => {
    const actual = sha(fs.readFileSync(path.join(repo, relative)));
    return { file: relative, expected, actual, matches: expected === actual };
  });
  const models = new Map(plan.models.map(model => [model.id, model]));
  const selected = new Map();
  for (const room of plan.rooms) for (const object of room.sidecar.objects) {
    const model = models.get(object.assetId);
    if (!model) throw new Error(`Plan model missing for ${object.assetId}`);
    selected.set(model.id, model);
  }
  const assets = [...selected.values()].map(model => {
    const entry = dressing.assets.get(model.id);
    if (!entry) throw new Error(`Current registry missing ${model.id}`);
    const actual = sha(fs.readFileSync(entry.sourcePath));
    return { id: model.id, file: model.file, expected: model.sha256, registry: entry.sha256, actual, matchesPlan: actual === model.sha256, matchesRegistry: actual === entry.sha256 };
  });
  return { inputs, assets, inputHashesAllMatch: inputs.every(x => x.matches), assetHashesAllMatch: assets.every(x => x.matchesPlan && x.matchesRegistry) };
}

function run(candidateRoot) {
  if (!candidateRoot) throw new Error('A new candidate data directory is required');
  const root = path.resolve(candidateRoot);
  const tempRoot = path.resolve(os.tmpdir());
  const within = (base, target) => target !== base && path.relative(base, target).split(path.sep)[0] !== '..' && !path.isAbsolute(path.relative(base, target));
  if (!within(artifactBase, root) && !within(tempRoot, root)) throw new Error('Candidate must be under owned room-plan artifacts or the OS temp directory');
  if (fs.existsSync(root)) throw new Error('Candidate data directory must not already exist');
  const realParent = fs.realpathSync(path.dirname(root));
  const realArtifactBase = fs.existsSync(artifactBase) ? fs.realpathSync(artifactBase) : artifactBase;
  const realTempRoot = fs.realpathSync(tempRoot);
  if (![realArtifactBase, realTempRoot].some(base => realParent === base || within(base, realParent))) throw new Error('Candidate parent resolves outside allowed directories');
  const plan = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  const evidence = sourceEvidence(plan);
  if (evidence.assets.length !== 14 || !evidence.assetHashesAllMatch) throw new Error('Selected asset hashes no longer match the plan and current registry');
  fs.mkdirSync(root, { recursive: false });
  const roomReports = [];
  const priorRoomHashes = new Map();
  for (const record of plan.rooms) {
    const baseRoom = layouts.find(room => room.roomId === record.roomId);
    if (!baseRoom) throw new Error(`Unknown planned room ${record.roomId}`);
    if (record.sidecar.objects.length !== 12 || record.sidecar.objects.slice(0, 8).some((o, i) => json(o) !== json(dressing.fixture(baseRoom).objects[i]))) throw new Error(`${record.roomId}: original eight fixture objects changed`);
    if (record.sidecar.objects.slice(8).length !== 4) throw new Error(`${record.roomId}: expected four additions`);
    const layoutInput = roomStore.readLayout(root, record.roomId);
    const savedLayout = roomStore.saveLayout(root, record.roomId, layoutInput);
    const sidecar = clone(record.sidecar);
    sidecar.roomRevision = savedLayout.revision;
    dressing.validate(sidecar, record.roomId, savedLayout);
    const savedDressing = dressing.save(root, record.roomId, sidecar, savedLayout);
    const layoutReadback = roomStore.readLayout(root, record.roomId);
    const dressingReadback = dressing.read(root, record.roomId, layoutReadback);
    if (json(dressingReadback) !== json(savedDressing) || json(layoutReadback) !== json(savedLayout)) throw new Error(`${record.roomId}: save/readback mismatch`);
    const layoutPath = path.join(root, `${record.roomId}.json`);
    const dressingPath = path.join(root, 'dressing', `${record.roomId}.json`);
    const before = [fs.readFileSync(layoutPath), fs.readFileSync(dressingPath)].map(sha);
    let staleDressingRejected = false;
    try { dressing.save(root, record.roomId, { ...savedDressing, revision: savedDressing.revision - 1 }, layoutReadback); } catch (error) { staleDressingRejected = error.code === 'CONFLICT'; }
    let invalidLayoutRejected = false;
    try { roomStore.saveLayout(root, record.roomId, { ...layoutReadback, revision: layoutReadback.revision - 1 }); } catch (error) { invalidLayoutRejected = error.code === 'CONFLICT'; }
    let invalidDressingRejected = false;
    try {
      const invalid = clone(savedDressing);
      invalid.objects[8].offsetMeters[1] = 0.25;
      dressing.save(root, record.roomId, invalid, layoutReadback);
    } catch (error) { invalidDressingRejected = error.code === 'INVALID'; }
    const after = [fs.readFileSync(layoutPath), fs.readFileSync(dressingPath)].map(sha);
    if (!staleDressingRejected || !invalidLayoutRejected || !invalidDressingRejected || json(before) !== json(after)) throw new Error(`${record.roomId}: rejected save changed candidate bytes or was accepted`);
    for (const [file, expected] of priorRoomHashes) if (sha(fs.readFileSync(file)) !== expected) throw new Error('Saving one room changed another room: ' + file);
    priorRoomHashes.set(layoutPath, after[0]); priorRoomHashes.set(dressingPath, after[1]);
    roomReports.push({ roomId: record.roomId, layoutRevision: layoutReadback.revision, dressingRevision: dressingReadback.revision, objectCount: dressingReadback.objects.length, originalEightRetainedExactly: dressingReadback.objects.slice(0, 8).every((o, i) => json(o) === json(dressing.fixture(baseRoom).objects[i])), readbackMatchesSaved: json(dressingReadback) === json(savedDressing), staleDressingRejected, staleLayoutRejected: invalidLayoutRejected, invalidDressingRejected, rejectedSavesPreservedBytes: json(before) === json(after), dataFiles: [path.relative(root, layoutPath), path.relative(root, dressingPath)] });
  }
  const independent = roomReports.length === 2 && roomReports[0].roomId !== roomReports[1].roomId && roomReports.every(r => r.dataFiles.length === 2);
  const report = { schema: 'haunt-room-plan-rehearsal/1', createdAt: new Date().toISOString(), candidateDirectory: root, sourceEvidence: evidence, rooms: roomReports, roomsIndependent: independent, visualAcceptance: false };
  if (!independent) throw new Error('Room data independence not established');
  return report;
}

if (require.main === module) {
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(5).toString('hex')}`;
  const runDir = path.join(artifactBase, 'runs', runId);
  const candidateRoot = path.join(runDir, 'data');
  fs.mkdirSync(path.dirname(runDir), { recursive: true });
  fs.mkdirSync(runDir, { recursive: false });
  try {
    const report = run(candidateRoot);
    const reportPath = path.join(runDir, 'report.json');
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
    process.stdout.write(`${JSON.stringify(report)}\n`);
  }
  catch (error) { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1; }
}

module.exports = { run, sourceEvidence };
