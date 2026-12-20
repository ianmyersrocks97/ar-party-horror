import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { DESKTOP_HTML, CAPTURE_HTML, PLAYER_HTML } from '../dist/desktop-pages.js';

const desktop = DESKTOP_HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
const endpoint = '/api/map-jobs/job-a/phone-pairing';
const packagePath = '/api/rooms/room-a/package';
const pairingUrl = 'https://test.invalid/#haunt-pair?setId=set-a&jobId=job-a&capability=test-grant';
const qrDataUrl = 'data:image/png;base64,AA==';
const calibration = {
  schemaVersion:'haunt-room-package/2.0', version:'2.0', roomId:'room-a', frameId:'map-a',
  setId:'set-a', jobId:'job-a', mapRevision:5,
  tracking:{ relocalizationMethod:'xfeat-lightglue-pnp', readiness:'pc_verified' },
};

async function openDesktop({ mismatch = false, pathname = '/host' } = {}) {
  const events = () => ({ addEventListener(name, fn) { this['on' + name] = fn; } });
  const elements = Object.fromEntries([...DESKTOP_HTML.matchAll(/id="([^"]+)"([^>]*)>/g)].map(([, id, attrs]) =>
    [id, { ...events(), classList:{ add() {}, remove() {} }, hidden:attrs.includes('hidden'),
      disabled:attrs.includes('disabled'), dataset:{}, removeAttribute(name) { delete this[name]; } }]));
  const document = { ...events(), hidden:false, body:{ classList:{ add() {} } },
    getElementById:id => elements[id], querySelector:() => ({}) };
  const requests = [], clipboard = [], storage = [], timers = new Set();
  const status = { ready:!mismatch, canInstall:true, phase:'LOBBY', localizationAvailable:true,
    setId:'set-a', jobId:'job-a', frameId:'map-a', activeFrameId:'map-a', roomId:'room-a', mapRevision:4 };
  const server = { etag:'"revision-4"', code:200, issue:() => ({ ...status, pairingUrl, qrDataUrl }) };
  const context = createContext({
    document, window:events(), location:{ pathname }, AbortController,
    localStorage:{ getItem:() => null, setItem:(_, value) => storage.push(value) },
    navigator:{ clipboard:{ writeText:value => clipboard.push(value) } },
    setTimeout:fn => { timers.add(fn); return fn; }, clearTimeout:fn => timers.delete(fn),
    fetch:async (path, options) => {
      const { method = 'GET', headers, body } = options;
      requests.push({ path, method, headers, body });
      let data;
      if (path === endpoint) {
        data = method === 'POST' ? await server.issue() : { ...status };
      } else if (path === packagePath) {
        if (method === 'PUT') Object.assign(status, { ready:true, canInstall:false, mapRevision:5, activeFrameId:'map-a' });
        data = { ...calibration, jobId:status.ready ? 'job-a' : 'prior-job', frameId:status.activeFrameId, mapRevision:status.mapRevision };
      } else throw new Error('Unexpected request to ' + path);
      const code = server.code === 200 && method === 'POST' ? 201 : server.code;
      return { ok:code < 400, status:code, headers:{ get:() => server.etag }, json:async () => data };
    },
  });
  await runInContext(desktop, context);
  runInContext("Object.assign(state, { controllerToken:'operator', partyId:'party', setId:'set-a', jobId:'job-a', jobStatus:'reconstruction_preview', phase:'lobby' }); previewJobId = state.jobId;", context);
  function open() {
    elements.phonePairing.open = true;
    return elements.phonePairing.ontoggle();
  }
  function choose(pkg) {
    elements.pairingFile.onclick();
    elements.pairingFile.files = [{ text:async () => JSON.stringify(pkg, null, 2) }];
    return elements.pairingFile.onchange();
  }
  return { elements, document, server, status, clipboard, storage, requests, timers, open, choose,
    poll:() => [...timers][0](), dispose:() => runInContext('disposePreview()', context),
    save:() => runInContext('saveState()', context) };
}

test('only the private desktop can request pairing and clipboard access is explicit', async () => {
  assert.doesNotMatch(CAPTURE_HTML + PLAYER_HTML, /phone-pairing|pairingUrl|pairingQr/);
  const ui = await openDesktop();
  const { elements:e, requests } = ui;
  assert.equal(requests.length, 0);
  await ui.open();
  await ui.poll();
  assert.ok(requests.every(r => r.method === 'GET' && r.path === endpoint));
  await e.pairingCreate.onclick();
  assert.deepEqual(requests.filter(r => r.method === 'POST').map(r => JSON.parse(r.body)), [{ frameId:'map-a', mapRevision:4 }]);
  assert.equal(e.pairingQr.src, qrDataUrl);
  assert.deepEqual(ui.clipboard, []);
  ui.save();
  assert.ok(!JSON.stringify([e, ui.storage, requests]).includes(pairingUrl));
  assert.ok(!JSON.stringify(ui.storage).includes(qrDataUrl));
  await e.pairingCopy.onclick();
  assert.deepEqual(ui.clipboard, [pairingUrl]);
  ui.status.mapRevision++;
  await e.pairingCopy.onclick();
  assert.deepEqual(ui.clipboard, [pairingUrl], 'refuse a stale copy even before the next poll');
  assert.equal(e.pairingQr.src, undefined);
  assert.equal(e.pairingCopy.disabled, true);
});

test('a map replacement during QR generation never displays the previous code or copies its grant', async () => {
  const ui = await openDesktop();
  await ui.open();
  const old = ui.server.issue();
  ui.server.issue = () => {
    ui.status.mapRevision++;
    return old;
  };
  await ui.elements.pairingCreate.onclick();
  assert.equal(ui.elements.pairingQr.src, undefined);
  assert.equal(ui.elements.pairingCopy.disabled, true);
  assert.deepEqual(ui.clipboard, []);
  assert.equal(ui.elements.pairingCreate.disabled, false, 'the operator can request a new code');
});


test('closing and reopening cannot publish a delayed code from the prior preview', async () => {
  const ui = await openDesktop({ pathname:'/map' });
  const { elements:e, server } = ui;
  await ui.open();
  const result = server.issue();
  let release;
  const requested = new Promise(resolve => {
    server.issue = () => new Promise(done => { release = done; resolve(); });
  });
  const pending = e.pairingCreate.onclick();
  await requested;
  e.pairingHide.onclick();
  assert.equal(ui.timers.size, 0);
  await ui.open();
  release(result);
  await pending;
  assert.equal(e.pairingQr.src, undefined);
  assert.equal(e.pairingCopy.disabled, true);
  assert.equal(ui.timers.size, 1);
});

test('hide, tab backgrounding, preview disposal and loss of controller access remove the QR and stop polling', async () => {
  for (const end of [ui => ui.elements.pairingHide.onclick(), ui => {
    ui.document.hidden = true;
    ui.document.onvisibilitychange();
  }, ui => ui.dispose(), ui => { ui.server.code = 403; return ui.poll(); }]) {
    const ui = await openDesktop();
    await ui.open();
    await ui.elements.pairingCreate.onclick();
    assert.equal(ui.elements.pairingQr.src, qrDataUrl);
    await end(ui);
    assert.equal(ui.elements.pairingQr.src, undefined);
    assert.equal(ui.elements.phonePairing.open, false);
    assert.equal(ui.timers.size, 0);
    await ui.elements.pairingCopy.onclick();
    assert.deepEqual(ui.clipboard, []);
  }
});

test('simulated tracking cannot replace the physical room or leave a previous selection armed', async () => {
  const ui = await openDesktop({ mismatch:true });
  await ui.open();
  for (const simulation of [
    { reconstructionBackend:'sandbox-synthetic' },
    { tracking:{ relocalizationMethod:'simulated' } },
    { tracking:{ readiness:'simulated' } },
    { tracking:{ relocalizationMethod:'xfeat-lightglue-pnp', readiness:'unqualified' } },
    { tracking:{ relocalizationMethod:null, readiness:'pc_verified' } },
  ]) {
    await ui.choose({ ...calibration, reconstructionBackend:'manual', setId:null, jobId:null });
    assert.equal(ui.elements.pairingInstall.disabled, false);
    await ui.choose({ ...calibration, ...simulation });
    assert.equal(ui.elements.pairingInstall.disabled, true);
    assert.match(ui.elements.pairingStatus.textContent, /simulated tracking|not calibrated/);
    await ui.elements.pairingInstall.onclick();
  }
  assert.ok(ui.requests.every(r => r.method === 'GET'));
});


test('a new job can reuse the same frame, with the exact operator-selected calibration and original ETag', async () => {
  const ui = await openDesktop({ mismatch:true });
  await ui.open();
  assert.equal(ui.elements.pairingFile.disabled, false);
  for (const wrong of [{ roomId:'other' }, { jobId:'other' }, { setId:'other' }, { frameId:'other' }, { mapRevision:4 }]) {
    await ui.choose({ ...calibration, ...wrong });
    assert.equal(ui.elements.pairingInstall.disabled, true);
  }
  await ui.choose(calibration);
  assert.equal(ui.elements.pairingInstall.disabled, false);
  assert.ok(ui.requests.every(r => r.method === 'GET'));
  await ui.elements.pairingInstall.onclick();
  const installs = ui.requests.filter(r => r.method === 'PUT');
  assert.equal(installs.length, 1);
  assert.equal(installs[0].path, packagePath);
  assert.equal(installs[0].headers['If-Match'], ui.server.etag);
  assert.equal(installs[0].headers.Authorization, 'Bearer operator');
  assert.equal(installs[0].body, JSON.stringify(calibration, null, 2));
  assert.equal(ui.requests.at(-1).path, endpoint);
  assert.equal(ui.elements.pairingCreate.disabled, false);
  assert.ok(!ui.requests.some(r => r.method === 'POST'));
});

test('an intervening package edit or map change forces a new file selection', async () => {
  for (const change of [ui => { ui.server.etag = '"different"'; }, ui => { ui.status.activeFrameId = 'different'; }]) {
    const ui = await openDesktop({ mismatch:true });
    await ui.open();
    await ui.choose(calibration);
    assert.equal(ui.elements.pairingInstall.disabled, false);
    change(ui);
    await ui.elements.pairingInstall.onclick();
    assert.ok(!ui.requests.some(r => r.method === 'PUT'));
    assert.equal(ui.elements.pairingInstall.disabled, true);
  }
});
