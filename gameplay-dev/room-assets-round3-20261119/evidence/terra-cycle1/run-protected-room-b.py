import pathlib, subprocess, datetime, json
root=pathlib.Path('D:/AR-Party-Horror'); legacy=root/'gameplay-dev/content-round2-orchestration-20261118/evidence/terra-cycle2';before={p.name:p.read_bytes() for p in legacy.glob('*.png')}; out=root/'gameplay-dev/room-assets-round3-20261119/evidence/terra-cycle1';cmd=['C:/Program Files/nodejs/node.exe','--test','--test-reporter=tap','--test-concurrency=1','--test-name-pattern=six class effects and three item effects through UI in minotaur-room-b','sandbox/content/browser.test.cjs'];start=datetime.datetime.now(datetime.timezone.utc).isoformat()
try:
 r=subprocess.run(cmd,cwd=root/'gameplay-dev/minotaur-scene',stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=180); (out/'protected-room-b-attempt1.tap').write_bytes(r.stdout); code=r.returncode
finally:
 for p in legacy.glob('*.png'):
  if p.name in before: p.write_bytes(before[p.name])
  else: p.unlink()
(out/'protected-room-b-attempt1.json').write_text(json.dumps({'started':start,'finished':datetime.datetime.now(datetime.timezone.utc).isoformat(),'command':cmd,'exit':code,'legacyPngCount':len(before)},indent=2))
