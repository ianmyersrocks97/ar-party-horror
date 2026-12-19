// Unified Haunt Operator Console (desktop). DOM-safe: server data only ever reaches textContent.
// Secrets: controller token is read via getToken() per request and sent only in Authorization headers;
// the host secret lives in a password input, is sent only in X-Haunt-Host-Secret on resume, and is always cleared.
const SAFE_ROOM_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

function isSafeRoomId(id) {
  return typeof id === 'string' && SAFE_ROOM_ID_RE.test(id);
}

export function mountUnifiedPanel(
  container,
  { getToken, fetchImpl, pollMs = 2000, roomId, doc, nowFn = () => Date.now() } = {},
) {
  const documentRef = doc || globalThis.document;
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const el = (tag, text, cls) => {
    const n = documentRef.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  const badge = (text, kind) => el('span', text, 'ub ub-' + kind);
  const inputStyle = 'padding:8px 12px;background:#222;border:1px solid #444;border-radius:4px;color:#eee;';

  let latest = null;
  let lastGoodAt = null;
  let loadedPackage = null;
  let loadedEtag = null;
  let timer = null;
  let disposed = false;
  let refreshSeq = 0;
  let lastRenderedSeq = 0;

  const banner = el('div', '', 'status err');
  banner.dataset.unifiedBanner = '';
  banner.hidden = true;
  const summary = el('div');
  summary.dataset.unifiedSummary = '';
  const playersBox = el('div');
  playersBox.dataset.unifiedPlayers = '';
  const msg = el('div', '', 'status info');
  msg.dataset.unifiedMessage = '';
  msg.hidden = true;
  const say = (text, type, kind) => {
    msg.textContent = text;
    msg.className = 'status ' + (type || 'info');
    if (kind !== undefined) msg.dataset.kind = kind;
    msg.hidden = !text;
  };

  // ALL-STOP
  const stopBtn = el('button', 'ALL-STOP (unified)', 'danger');
  stopBtn.type = 'button';
  stopBtn.dataset.unifiedAllStop = '';

  // Resume (host only)
  const secret = el('input');
  secret.type = 'password';
  secret.autocomplete = 'new-password';
  secret.placeholder = 'Host secret (never stored)';
  secret.setAttribute('aria-label', 'Host secret');
  secret.style.cssText = inputStyle;
  secret.dataset.unifiedHostSecret = '';
  const resumeBtn = el('button', 'Host-only resume');
  resumeBtn.type = 'button';
  resumeBtn.disabled = true;
  resumeBtn.dataset.unifiedResume = '';

  // RoomPackage v2
  const pkgInfo = el('pre', 'Room package: not loaded');
  pkgInfo.dataset.unifiedPackage = '';
  pkgInfo.style.cssText =
    'white-space:pre-wrap;overflow-wrap:anywhere;max-height:220px;overflow:auto;background:#161b25;padding:8px;border-radius:4px;font-size:12px;';
  const loadPkgBtn = el('button', 'Load package');
  loadPkgBtn.type = 'button';
  loadPkgBtn.dataset.unifiedLoadPackage = '';
  const copyPkgBtn = el('button', 'Copy current into editor (rev+1)');
  copyPkgBtn.type = 'button';
  copyPkgBtn.disabled = true;
  copyPkgBtn.dataset.unifiedCopyPackage = '';
  const upload = el('textarea');
  upload.rows = 6;
  upload.placeholder = 'RoomPackage v2 JSON (mapRevision must exceed current; Load package first for If-Match ETag)';
  upload.setAttribute('aria-label', 'RoomPackage v2 JSON');
  upload.style.cssText = inputStyle + 'width:100%;font-family:monospace;font-size:12px;';
  upload.dataset.unifiedUpload = '';
  const putBtn = el('button', 'Upload / update package', 'primary');
  putBtn.type = 'button';
  putBtn.disabled = true;
  putBtn.dataset.unifiedPutPackage = '';

  const row = (...kids) => {
    const r = el('div', undefined, 'row');
    kids.forEach((k) => r.appendChild(k));
    return r;
  };
  const style = el(
    'style',
    '.ub{display:inline-block;padding:2px 8px;margin:0 6px 4px 0;border-radius:10px;font-size:12px;background:#333}.ub-bad{background:#7f1d1d}.ub-ok{background:#064e3b}.ub-warn{background:#78350f}',
  );
  container.replaceChildren(
    style,
    banner,
    summary,
    playersBox,
    msg,
    row(stopBtn),
    row(secret, resumeBtn),
    el('h3', 'RoomPackage v2'),
    pkgInfo,
    row(loadPkgBtn, copyPkgBtn),
    upload,
    row(putBtn),
  );

  function getHeaderValue(res, name) {
    if (!res || !res.headers) return null;
    if (typeof res.headers.get === 'function') return res.headers.get(name);
    const lower = name.toLowerCase();
    for (const [k, v] of Object.entries(res.headers)) {
      if (k.toLowerCase() === lower) return v;
    }
    return null;
  }

  function buildHeaders(extra, hasBody) {
    const h = { ...extra };
    if (hasBody) h['Content-Type'] = 'application/json';
    const t = getToken && getToken();
    if (t) h.Authorization = 'Bearer ' + t;
    return h;
  }

  async function call(method, path, body, extra) {
    const tok = getToken && getToken();
    if (!tok) {
      const e = new Error('No controller session: create a room session first');
      e.status = 0;
      throw e;
    }
    const hasBody = body !== undefined;
    const res = await doFetch(path, {
      method,
      headers: buildHeaders(extra, hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error((data && (data.detail || data.error)) || res.statusText || 'Request failed');
      e.status = res.status;
      e.data = data;
      e.etag = getHeaderValue(res, 'etag');
      throw e;
    }
    return { data, etag: getHeaderValue(res, 'etag'), status: res.status };
  }

  function syncButtonStates() {
    resumeBtn.disabled = !(latest && latest.stopped === true);
    putBtn.disabled = !(latest && latest.phase === 'LOBBY');
    copyPkgBtn.disabled = !loadedPackage;
  }

  function render(s) {
    latest = s;
    lastGoodAt = nowFn();
    banner.hidden = !s.stopped;
    banner.textContent = s.stopped
      ? 'ALL-STOP LATCHED — stopGeneration ' + s.stopGeneration + ' (host must resume)'
      : '';
    const counts = s.players.reduce(
      (a, p) => {
        a[p.connected ? 0 : 1] += 1;
        return a;
      },
      [0, 0],
    );
    const roundText = s.round != null ? 'R' + s.round : '—';
    const tributesText =
      s.tributes && typeof s.tributes === 'object'
        ? (s.tributes.delivered ?? 0) + '/' + (s.tributes.target ?? 10)
        : (s.tributes ?? '—');
    const lines = [
      'Phase: ' + s.phase + (s.hostPaused ? ' (host paused)' : ''),
      'Round: ' + roundText,
      'Tributes: ' + tributesText,
      'Players: ' + counts[0] + ' active / ' + counts[1] + ' disconnected (' + s.connectedClients + ' sockets)',
      'stopGeneration: ' + s.stopGeneration,
      'Room: ' +
        s.roomId +
        ' · mapRevision ' +
        s.mapRevision +
        ' · landmarks ' +
        s.landmarkCount +
        ' · nodeBindings ' +
        s.nodeBindingCount,
    ];
    summary.replaceChildren(...lines.map((l) => el('div', l)));
    playersBox.replaceChildren(
      ...s.players.map((p) => {
        const d = el('div');
        d.appendChild(el('strong', String(p.name || p.id) + ' '));
        d.appendChild(badge(p.connected ? 'connected' : 'disconnected', p.connected ? 'ok' : 'bad'));
        if (p.downed) d.appendChild(badge('downed', 'bad'));
        if (p.trackingState && p.trackingState !== 'tracking') {
          d.appendChild(badge('tracking ' + p.trackingState, p.trackingState === 'lost' ? 'bad' : 'warn'));
        }
        if (p.trackingImmune) d.appendChild(badge('immunity armed', 'warn'));
        return d;
      }),
    );
    syncButtonStates();
  }

  async function refresh() {
    if (disposed) return;
    const tok = getToken && getToken();
    if (!tok) {
      if (!latest) {
        summary.replaceChildren(el('div', 'Start a desktop room session to inspect live unified haunt status.'));
        playersBox.replaceChildren();
        syncButtonStates();
      }
      if (msg.dataset.kind === 'poll') say('', 'info', 'poll');
      return;
    }
    const seq = ++refreshSeq;
    try {
      const { data: s } = await call('GET', '/api/unified/status');
      if (disposed || seq < lastRenderedSeq) return;
      lastRenderedSeq = seq;
      if (!Array.isArray(s.players)) s.players = [];
      render(s);
      if (msg.dataset.kind === 'poll') say('', 'info', 'poll');
    } catch (e) {
      if (disposed || seq < lastRenderedSeq) return;
      lastRenderedSeq = seq;
      // Never hide a latched ALL-STOP safety banner on poll failure.
      const staleSuffix = lastGoodAt != null ? ' (stale since ' + new Date(lastGoodAt).toISOString() + ')' : '';
      const text =
        e.status === 401
          ? 'Status unauthorized: controller token rejected' + staleSuffix
          : 'Status unknown' + staleSuffix + ': ' + e.message;
      say(text, 'err', 'poll');
    }
  }

  stopBtn.onclick = async () => {
    stopBtn.disabled = true;
    try {
      const { data: r } = await call('POST', '/api/unified/all-stop', { reason: 'desktop-all-stop' });
      if (r && r.ok === false) {
        say('ALL-STOP already active or declined (stopGeneration ' + r.stopGeneration + ')', 'info', 'action');
      } else {
        say('ALL-STOP sent (stopGeneration ' + r.stopGeneration + ')', 'ok', 'action');
      }
    } catch (e) {
      say('ALL-STOP failed: ' + e.message, 'err', 'action');
    }
    stopBtn.disabled = false;
    await refresh();
  };

  resumeBtn.onclick = async () => {
    const hostSecret = secret.value.trim();
    if (!hostSecret) return say('Enter the host secret to resume', 'err', 'action');
    if (!latest || !Number.isInteger(latest.stopGeneration)) {
      secret.value = '';
      return say('No status yet; wait for the next refresh', 'err', 'action');
    }
    resumeBtn.disabled = true;
    try {
      const { data: r } = await call(
        'POST',
        '/api/unified/resume',
        { stopGeneration: latest.stopGeneration },
        { 'X-Haunt-Host-Secret': hostSecret },
      );
      say('Resumed (phase ' + r.phase + ')', 'ok', 'action');
    } catch (e) {
      if (e.status === 403) {
        say('Forbidden: resume is host-only; the controller token cannot resume', 'err', 'action');
      } else if (e.status === 409) {
        say('Stale or rejected resume (' + e.message + '); status refreshed, try again', 'err', 'action');
      } else {
        say('Resume failed: ' + e.message, 'err', 'action');
      }
    } finally {
      secret.value = '';
      syncButtonStates();
    }
    await refresh();
  };

  async function loadPackage({ quiet = false } = {}) {
    const rid = roomId || (latest && latest.roomId);
    if (!rid) return say('Room id unknown until status loads', 'err', 'action');
    if (!isSafeRoomId(rid)) return say('Invalid room id format: ' + rid, 'err', 'action');
    try {
      const { data: p, etag } = await call('GET', '/api/rooms/' + encodeURIComponent(rid) + '/package');
      loadedPackage = p;
      loadedEtag = etag;
      const fc = (p.nodeBindings || []).filter((n) => n.forbidden).length;
      pkgInfo.textContent = [
        'roomId: ' + p.roomId,
        'mapRevision: ' + p.mapRevision,
        'etag: ' + (etag || 'none'),
        'frameId: ' + p.frameId,
        'landmarks: ' + (p.landmarks || []).length,
        'nodeBindings: ' + (p.nodeBindings || []).length,
        'forbidden nodes: ' + fc,
      ].join('\n');
      syncButtonStates();
      if (!quiet) say('Package loaded', 'ok', 'action');
    } catch (e) {
      say('Package load failed: ' + e.message, 'err', 'action');
    }
  }
  loadPkgBtn.onclick = () => loadPackage();

  copyPkgBtn.onclick = () => {
    if (!loadedPackage) return say('Load the current package first', 'err', 'action');
    const nextRev = Number.isSafeInteger(loadedPackage.mapRevision) ? loadedPackage.mapRevision + 1 : 1;
    upload.value = JSON.stringify({ ...loadedPackage, mapRevision: nextRev }, null, 2);
    say('Copied current package into editor with mapRevision ' + nextRev, 'info', 'action');
  };

  putBtn.onclick = async () => {
    const rid = roomId || (latest && latest.roomId);
    if (!rid) return say('Room id unknown until status loads', 'err', 'action');
    if (!isSafeRoomId(rid)) return say('Invalid room id format: ' + rid, 'err', 'action');
    if (!loadedEtag) return say('Load the current package first so If-Match ETag is verified', 'err', 'action');
    let body;
    try {
      body = JSON.parse(upload.value);
    } catch (e) {
      return say('Invalid JSON: ' + e.message, 'err', 'action');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return say('Package must be a JSON object', 'err', 'action');
    }
    if (latest && (!Number.isSafeInteger(body.mapRevision) || body.mapRevision <= latest.mapRevision)) {
      return say('mapRevision in the JSON must be greater than current ' + latest.mapRevision, 'err', 'action');
    }
    putBtn.disabled = true;
    try {
      const { data: p, etag } = await call('PUT', '/api/rooms/' + encodeURIComponent(rid) + '/package', body, {
        'If-Match': loadedEtag,
      });
      loadedPackage = p;
      loadedEtag = etag;
      await loadPackage({ quiet: true });
      say('Package updated to mapRevision ' + p.mapRevision, 'ok', 'action');
    } catch (e) {
      if (e.status === 412) {
        say('Upload rejected (412): package changed on server; reload package before saving', 'err', 'action');
      } else {
        say('Upload rejected (' + e.status + '): ' + e.message, 'err', 'action');
      }
    } finally {
      syncButtonStates();
    }
    await refresh();
  };

  function schedule() {
    if (disposed) return;
    timer = setTimeout(async () => {
      if (!disposed && !documentRef.hidden) {
        await refresh();
      }
      schedule();
    }, pollMs);
  }

  refresh().then(schedule);
  return {
    refresh,
    loadPackage,
    getState: () => ({ latest, loadedEtag, loadedPackage }),
    dispose() {
      disposed = true;
      clearTimeout(timer);
      timer = null;
      container.replaceChildren();
    },
  };
}
