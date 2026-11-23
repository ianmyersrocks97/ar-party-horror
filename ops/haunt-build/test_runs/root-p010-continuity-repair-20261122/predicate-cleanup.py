from pathlib import Path
p=Path('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader.cjs');d=p.read_bytes();nl=b'\r\n' if b'\r\n' in d else b'\n'
def sub(a,b,n=1):
 global d
 a=a.encode().replace(b'\n',nl);b=b.encode().replace(b'\n',nl);assert d.count(a)==n,a[:80];d=d.replace(a,b)
sub('  if (current.byActor.get(auth.targetId) === auth) current.byActor.delete(auth.targetId);\n','')
sub('function matches(auth, rt, now = null) {','function matches(auth, rt, now = null, recordObservation = true) {')
sub('  if (hold !== auth.hold || hold.nodeRole !== auth.holdNodeRole || hold.lastAt < auth.lastAt) return false;','  if (hold !== auth.hold || hold.nodeRole !== auth.holdNodeRole || hold.lastAt < auth.lastAt\n    || hold.lastAt - auth.lastAt >= LEASE_MS) return false;')
sub('    auth.lastObservedAt = now;','    if (recordObservation) auth.lastObservedAt = now;')
sub('  auth.lastAt = hold.lastAt;','  if (recordObservation) auth.lastAt = hold.lastAt;')
sub('function begin(rt, { actorId, targetId, holdId, seq } = {}) {',"function revokeInvalidAttempts(rt) {\n  for (const auth of [...(RUNTIMES.get(rt)?.all || [])]) {\n    if (!matches(auth, rt, null, false)) { invalidate(auth); clearAttempt(auth); }\n  }\n}\n\nfunction begin(rt, { actorId, targetId, holdId, seq } = {}) {")
sub('  store.byActor.set(targetId, auth);\n','')
sub("    // A failed start is an input interruption, including clock callbacks that\n    // throw or change the live namespace before returning. Never revive it.\n    interrupt(rt, actorId, 'invalid-start');", "    // A rejected call cannot revive a gesture that crossed an invalid boundary.\n    // Check the whole pending predicate without consuming an observation.\n    revokeInvalidAttempts(rt);")
sub('    invalidate(auth); clearAttempt(auth);\n    throw error;', '    if (!matches(auth, rt, null, false)) { invalidate(auth); clearAttempt(auth); }\n    throw error;',2)
start=d.index(b'  try {'+nl+b'  const resetVersion',d.index(b'function begin('));end=d.index(b'  } catch (error) {',start)
lines=d[start:end].splitlines(keepends=True);d=d[:start]+lines[0]+b''.join(b'  '+line if line.strip() else line for line in lines[1:])+d[end:]
p.write_bytes(d)
print('Failure cleanup uses the complete pure pending predicate; native ownership is per actor.')
