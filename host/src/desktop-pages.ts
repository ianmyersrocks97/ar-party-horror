export const DESKTOP_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AR Party Horror - Desktop Control</title>
  <script type="importmap">{"imports":{"three":"/assets/three/build/three.module.js","three/addons/":"/assets/three/examples/jsm/"}}</script>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #111; color: #eee; line-height: 1.5; }
    .container { max-width: 800px; margin: 0 auto; }
    h1 { font-size: 1.5rem; margin-bottom: 1rem; }
    .section { background: #1a1a1a; border: 1px solid #333; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .section h2 { margin-top: 0; font-size: 1.1rem; color: #aaa; }
    .row { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 12px; }
    label { font-weight: 500; min-width: 120px; }
    input[type="text"], input[type="number"], select { flex: 1; min-width: 200px; padding: 8px 12px; background: #222; border: 1px solid #444; border-radius: 4px; color: #eee; }
    button { padding: 10px 16px; background: #333; border: 1px solid #555; border-radius: 4px; color: #eee; cursor: pointer; font-size: 0.9rem; }
    button:hover { background: #444; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    button.primary { background: #2563eb; border-color: #3b82f6; }
    button.primary:hover { background: #1d4ed8; }
    button.danger { background: #dc2626; border-color: #ef4444; }
    button.danger:hover { background: #b91c1c; }
    .qr { display: inline-block; margin: 8px 0; }
    .qr svg { max-width: 100%; height: auto; }
    .status { padding: 8px 12px; border-radius: 4px; font-size: 0.9rem; margin: 8px 0; }
    .status.ok { background: #064e3b; border: 1px solid #10b981; color: #6ee7b7; }
    .status.err { background: #7f1d1d; border: 1px solid #ef4444; color: #fca5a5; }
    .status.info { background: #1e3a5f; border: 1px solid #3b82f6; color: #93c5fd; }
    .clips-list { display: grid; gap: 8px; }
    .clip-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: #222; border: 1px solid #444; border-radius: 4px; }
    .clip-info { display: flex; flex-direction: column; gap: 2px; }
    .clip-name { font-weight: 500; }
    .clip-meta { font-size: 0.8rem; color: #888; }
    .progress-bar { height: 4px; background: #333; border-radius: 2px; overflow: hidden; margin-top: 8px; }
    .progress-fill { height: 100%; background: #3b82f6; transition: width 0.2s; }
    .hidden { display: none !important; }
    .code { font-family: monospace; background: #222; padding: 2px 6px; border-radius: 3px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    body.mapper #joinQRRow, body.mapper #openPlayerBtn, body.mapper #unifiedSection { display: none !important; }
    @media (max-width: 600px) { .grid-2 { grid-template-columns: 1fr; } }
    .upload-area { border: 2px dashed #444; border-radius: 8px; padding: 24px; text-align: center; margin: 12px 0; }
    .upload-area.drag { border-color: #3b82f6; background: #1e3a5f; }
    .token-display { font-family: monospace; font-size: 0.8rem; background: #222; padding: 8px; border-radius: 4px; word-break: break-all; }
    #phonePairing { margin-top: 12px; padding: 10px 12px; border: 1px solid #444; border-radius: 6px; }
    #phonePairing summary { cursor: pointer; font-weight: 600; }
    #phonePairing p { margin: 8px 0; font-size: 0.9rem; color: #ccc; }
    #phonePairing .row { margin: 10px 0 0; }
    #pairingFile { max-width: 100%; }
    #pairingQr { display: block; max-width: 100%; height: auto; margin: 12px auto; }
    @media print { #phonePairing { display: none; } }
  </style>
</head>
<body>
  <div class="container">
    <h1>AR Party Horror — Desktop Control</h1>
    
    <!-- tv-setup -->
    <div class="section" id="session-section">
      <h2>1. Start Session</h2>
      <div class="row" id="startRow">
        <label for="hostName">Session name</label>
        <input type="text" id="hostName" maxlength="20" value="My room" placeholder="My room">
        <button id="startBtn" class="primary">Start Session</button>
      </div>
      <div id="sessionInfo" class="hidden">
        <div class="row">
          <label>Room Code</label>
          <span class="code" id="roomCode">—</span>
        </div>
        <div class="row">
          <label>Controller ID</label>
          <span class="code" id="controllerId">—</span>
        </div>
        <div class="row">
          <label>Controller Token</label>
          <div class="token-display" id="controllerToken">—</div>
        </div>
        <div class="row" id="joinQRRow">
          <label>Join QR</label>
          <div class="qr" id="joinQR"></div>
        </div>
        <div class="row">
          <button id="openPlayerBtn" class="hidden">Open Second Player</button>
          <button id="newSessionBtn">Start a new session</button>
        </div>
      </div>
      <div id="sessionStatus" class="status info hidden" role="status"></div>
    </div>

    <div class="section hidden" id="capture-section">
      <h2>2. Capture Videos</h2>
      <div class="row">
        <button id="createCaptureBtn" class="primary">Prepare video uploads</button>
      </div>
      <div id="captureInfo" class="hidden">
        <div class="row">
          <label>Set ID</label>
          <span class="code" id="setId">—</span>
        </div>
        <div class="row">
          <label>Upload Token</label>
          <div class="token-display" id="uploadToken">—</div>
        </div>
        <div class="row">
          <label>Upload QR</label>
          <div class="qr" id="uploadQR"></div>
        </div>
        <p style="font-size:0.9rem;color:#888;">Scan upload QR with phone, or use the upload area below.</p>
        <p><a id="uploadLink" target="_blank" rel="noreferrer" style="color:#93c5fd">Open phone upload page</a></p>
      </div>
      
      <div class="upload-area" id="uploadArea">
        <input type="file" id="fileInput" accept="video/*" multiple hidden>
        <p id="uploadText">Click or drag videos here</p>
        <button id="pickFilesBtn" type="button">Pick Files</button>
      </div>
      
      <div id="uploadQueue" class="hidden">
        <h3>Upload Queue</h3>
        <div class="clips-list" id="clipsList"></div>
        <div class="row">
          <label>Uploaded</label>
          <span id="uploadedCount">0</span>
        </div>
        <div class="row">
          <label>Total Bytes</label>
          <span id="totalBytes">0</span>
        </div>
      </div>
    </div>

    <div class="section hidden" id="map-section">
      <h2>3. Request Map</h2>
      <div class="row">
        <button id="requestMapBtn" class="primary" disabled>Request Map</button>
        <span id="mapStatus" class="status info hidden">Videos saved on this PC. Room reconstruction is not connected yet.</span>
      </div>
      <div id="jobInfo" class="hidden">
        <div class="row">
          <label>Job ID</label>
          <span class="code" id="jobId">—</span>
        </div>
        <div class="row">
          <label>Status</label>
          <span id="jobStatus">awaiting_backend</span>
        </div>
        <div class="row">
          <button id="cancelJobBtn" class="danger">Cancel Job</button>
          <button id="retryJobBtn">Retry Job</button>
        </div>
      </div>
      <div id="previewPanel" class="hidden">
        <h3 style="margin-top:0;">Room Preview</h3>
        <div id="mapPreview" style="width:100%;height:420px;background:#1a1a1a;border:1px solid #333;border-radius:4px;position:relative;"></div>
        <div class="row" style="margin-top:8px;">
          <button id="resetMapView" type="button">Reset View</button>
          <button id="downloadPcMap" type="button">Download 3D map (.glb)</button>
          <span id="previewStatus" class="status info" style="flex:1;"></span>
        </div>
        <p style="font-size:0.85rem;color:#888;margin:8px 0;">Preview only. Room scale and phone alignment still need validation. Drag to rotate, scroll to zoom.</p>
        <details id="phonePairing">
          <summary>Pair gameplay phone</summary>
          <p>Use Pair Room in the phone lobby. Share only with a trusted player. Keep the code and link off shared screens and recordings.</p>
          <div id="pairingStatus" class="status info" role="status"></div>
          <div id="pairingPackage" hidden>
            <label for="pairingFile">Calibrated RoomPackage v2 JSON</label>
            <p>Use the calibration for this map. Check scale, boundaries and walking space before play. Installing replaces the active gameplay map for everyone.</p>
            <div class="row">
              <input type="file" id="pairingFile" accept=".json,application/json" disabled>
              <button type="button" id="pairingInstall" disabled>Install package</button>
            </div>
          </div>
          <div id="pairingCode" hidden>
            <img id="pairingQr" alt="Private gameplay phone pairing code">
            <p>Scan in the app. If AR is using the camera, copy the link and use Paste &amp; Pair on the phone.</p>
          </div>
          <div class="row">
            <button type="button" class="primary" id="pairingCreate" disabled>Show pairing code</button>
            <button type="button" id="pairingCopy" hidden disabled>Copy link</button>
            <button type="button" id="pairingHide">Hide</button>
            <button type="button" id="pairingRevoke">Revoke phone links</button>
          </div>
        </details>
      </div>
    </div>

    <div class="section">
      <h2>4. Emergency Stop</h2>
      <div class="row">
        <input type="text" id="stopReason" placeholder="Reason (max 200 chars)" maxlength="200">
        <button id="stopBtn" class="danger">ALL STOP</button>
      </div>
      <div id="stopStatus" class="hidden"></div>
    </div>

    <div class="section" id="unifiedSection">
      <h2>5. Unified Haunt Operator Console</h2>
      <div id="unifiedMount"></div>
    </div>
  </div>

  <script>
    const API = (window.__ORIGIN || '') + '/api';
    let state = {
      partyId: null,
      controllerId: null,
      controllerToken: null,
      setId: null,
      uploadToken: null,
      jobId: null,
      clips: [],
      uploadedBytes: 0,
      backendConfigured: false,
    };

    function $(id) { return document.getElementById(id); }
    if (location.pathname === '/map') {
      document.body.classList.add('mapper');
      document.title = 'Haunt Room Mapper';
      document.querySelector('h1').textContent = 'Haunt Room Mapper';
      document.querySelector('#session-section h2').textContent = '1. Create a room map';
      document.querySelector('#capture-section h2').textContent = '2. Scan the upload QR with your phone';
      document.querySelector('#map-section h2').textContent = '3. Your 3D map';
      $('startBtn').textContent = 'Create room map';
      $('newSessionBtn').textContent = 'New room map';
    }
    function show(el) { el.classList.remove('hidden'); }
    function hide(el) { el.classList.add('hidden'); }
    function setStatus(el, msg, type='info') { el.textContent = msg; el.className = 'status ' + type; show(el); }
    function clearStatus(el) { hide(el); el.textContent = ''; }

    function loadState() {
      try {
        const saved = localStorage.getItem('ar-party-desktop');
        if (saved) { state = { ...state, ...JSON.parse(saved) }; }
      } catch {}
    }
    function saveState() {
      localStorage.setItem('ar-party-desktop', JSON.stringify(state));
    }
    function restoreUI() {
      if (state.partyId) {
        hide($('startRow'));
        show($('sessionInfo'));

        $('roomCode').textContent = state.partyId;
        $('controllerId').parentNode.classList.add('hidden');
        $('controllerToken').parentNode.classList.add('hidden');
        $('joinQR').parentNode.classList.remove('hidden');
        $('joinQR').innerHTML = state.joinQR || '';
        show($('capture-section'));

        // Hide credential rows in normal UI; keep values in JS/localStorage
        if (state.setId) {
          show($('capture-section'));
          show($('captureInfo'));
          // Hide setId and uploadToken rows
          const setIdRow = $('setId').parentNode;
          const uploadTokenRow = $('uploadToken').parentNode;
          if (setIdRow) setIdRow.classList.add('hidden');
          if (uploadTokenRow) uploadTokenRow.classList.add('hidden');
          $('uploadQR').innerHTML = (location.pathname === '/map' && state.nativeUploadQR ? state.nativeUploadQR : state.uploadQR) || '';
          $('uploadLink').href = state.uploadUrl || '#';
          hide($('createCaptureBtn'));
        }

        show($('map-section'));

        if (state.setId) {
          show($('captureInfo'));
        }
        if (state.jobId) {
          show($('jobInfo'));
          // Hide jobId row
          const jobIdRow = $('jobId').parentNode;
          if (jobIdRow) jobIdRow.classList.add('hidden');
        }
        updateMapStatus();
        if (state.clips.length > 0) {
          show($('uploadQueue'));
          renderClips();
        }
        updateRequestButton();
        if (state.partyId) {
          $('openPlayerBtn').classList.remove('hidden');
        }
      }
    }

    async function api(path, opts={}) {
      const headers = { 'Content-Type': 'application/json', ...opts.headers };
      if (state.controllerToken && !opts.noAuth) {
        headers.Authorization = 'Bearer ' + state.controllerToken;
      }
      if (state.uploadToken && opts.uploadAuth) {
        headers.Authorization = 'Bearer ' + state.uploadToken;
      }
      const { withEtag, ...request } = opts;
      const res = await fetch(API + path, { ...request, headers });
      if ((res.status === 401 || res.status === 403) && !opts.signal?.aborted) closePhonePairing();
      const data = await res.json().catch(()=>({}));
      if (!res.ok) {
        const error = new Error(data.error || res.statusText);
        error.status = res.status;
        throw error;
      }
      return withEtag ? { data, etag:res.headers.get('ETag') } : data;
    }

    $('startBtn').onclick = async () => {
      const name = $('hostName').value.trim();
      if (!name) return alert('Enter host name');
      try {
        const data = await api('/desktop/parties', { method:'POST', body:JSON.stringify({hostName:name}) });
        state.partyId = data.partyId;
        state.controllerId = data.controllerId;
        state.controllerToken = data.controllerToken;
        state.joinQR = data.joinQR;
        saveState();
        restoreUI();
        $('joinQR').innerHTML = data.joinQR || '';
        show($('capture-section'));
        await createCapture();
      } catch(e) { alert('Failed: ' + e.message); }
    };

    async function createCapture() {
      if (!state.partyId) return;
      try {
        const data = await api('/desktop/parties/' + state.partyId + '/captures', { method:'POST' });
        state.setId = data.setId;
        state.uploadToken = data.uploadToken;
        state.uploadQR = data.uploadQR;
        state.uploadUrl = data.uploadUrl;
        state.nativeUploadQR = data.nativeUploadQR;
        state.clips = [];
        state.uploadedBytes = 0;
        state.jobId = null;
        state.jobStatus = null;
        state.jobRevision = null;
        disposePreview();
        saveState();
        restoreUI();
        startCapturePolling();
      } catch(e) { alert('Failed: ' + e.message); }
    }

    $('createCaptureBtn').onclick = createCapture;

    function renderClips() {
      const el = $('clipsList');
      el.replaceChildren();
      for (const clip of state.clips) {
        const row = document.createElement('div');
        row.className = 'clip-item';
        row.textContent = clip.filename + ' - ' + formatBytes(clip.byteLength) + ' - Saved on PC';
        el.appendChild(row);
      }
      $('uploadedCount').textContent = state.clips.length;
      $('totalBytes').textContent = formatBytes(state.uploadedBytes);
    }

    function formatBytes(b) {
      if (b < 1024) return b + ' B';
      if (b < 1024*1024) return (b/1024).toFixed(1) + ' KB';
      return (b/1024/1024).toFixed(1) + ' MB';
    }
    function escapeHtml(s) { return s.replace(/[&<>"]/g,c=>({'&':'&','<':'<','>':'>','"':'"'}[c])); }

    let pollingId;
    let refreshing = false;
    async function refreshCapture() {
      if (!state.setId || refreshing) return;
      refreshing = true;
      try {
        const data = await api('/captures/' + state.setId, { uploadAuth:true, noAuth:true });
        state.uploadedBytes = data.byteLength || 0;
        state.clips = data.clips || [];
        state.captureRevision = data.revision;
        if (data.latestJob) {
          if (previewJobId && (previewJobId !== data.latestJob.jobId || data.latestJob.status !== 'reconstruction_preview')) disposePreview();
          state.jobId = data.latestJob.jobId;
          state.jobStatus = data.latestJob.status;
          state.jobRevision = data.latestJob.revision;
          show($('jobInfo'));
          hide($('jobId').parentNode);
        }
        saveState();
        renderClips();
        show($('uploadQueue'));
        const session = await api('/desktop/parties/' + state.partyId);
        state.phase = session.room.phase;
        state.backendConfigured = !!session.backendConfigured;
        updateRequestButton();
        if (state.phase === 'ended') disposePreview();
        if (state.phase === 'ended') setStatus($('stopStatus'), 'Session stopped. All players have been notified.', 'ok');
        if (state.jobId) await updateJobStatus(state.jobId);
      } catch(e) {
        setStatus($('sessionStatus'), 'Connection interrupted: ' + e.message, 'err');
      } finally { refreshing = false; }
    }
    async function validateSession() {
      if (state.partyId) {
        try {
          const data = await api('/desktop/parties/' + state.partyId);
          state.phase = data.room.phase;
          state.backendConfigured = data.backendConfigured || false;
        } catch(e) {
          if (e.status !== 401 && e.status !== 404) {
            setStatus($('sessionStatus'), 'Cannot reach PC host: ' + e.message, 'err');
            return;
          }
          // Session expired - reset state
          state = {
            partyId: null,
            controllerId: null,
            controllerToken: null,
            setId: null,
            uploadToken: null,
            jobId: null,
            clips: [],
            uploadedBytes: 0,
            backendConfigured: false,
            joinQR: null,
          };
          saveState();
          // Reload will start fresh
          location.reload();
        }
      }
    }
    function startCapturePolling() {
      clearInterval(pollingId);
      refreshCapture();
      pollingId = setInterval(refreshCapture, 2000);
    }

    const uploadArea = $('uploadArea');
    const fileInput = $('fileInput');
    ['dragenter','dragover'].forEach(e=>uploadArea.addEventListener(e,(ev)=>{ev.preventDefault();uploadArea.classList.add('drag');}));
    ['dragleave','drop'].forEach(e=>uploadArea.addEventListener(e,(ev)=>{ev.preventDefault();uploadArea.classList.remove('drag');}));
    uploadArea.addEventListener('drop',(ev)=>{ev.preventDefault();uploadArea.classList.remove('drag');handleFiles(ev.dataTransfer.files);});
    $('pickFilesBtn').onclick=()=>fileInput.click();
    fileInput.onchange=(ev)=>handleFiles(ev.target.files);

    async function handleFiles(files) {
      if (!state.setId || !state.uploadToken) return alert('Prepare video uploads first');
      for (const file of files) {
        if (!file.type.startsWith('video/')) continue;
        await uploadClip(file);
      }
    }

    async function uploadClip(file) {
      $('uploadText').textContent = 'Uploading ' + file.name + '...';
      try {
        const res = await fetch(API + '/captures/' + state.setId + '/clips', {
          method: 'POST',
          body: file,
          headers: {
            'Content-Type': file.type,
            'X-Filename': encodeURIComponent(file.name),
            'Authorization': 'Bearer ' + state.uploadToken,
          },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || res.statusText);
        $('uploadText').textContent = 'Saved ' + file.name + ' on this PC';
      } catch(e) {
        $('uploadText').textContent = 'Upload failed: ' + e.message;
      }
      await refreshCapture();
    }

    $('requestMapBtn').onclick = async () => {
      if (!state.setId) return;
      if (state.phase === 'ended' || ['awaiting_backend', 'running'].includes(state.jobStatus)) return;
      const clipCount = state.clips.length;
      if (clipCount === 0) return alert('No accepted clips to reconstruct');
      if (state.backendConfigured && clipCount > 3) {
        return alert('Use up to 3 overlapping videos for this room preview.');
      }
      try {
        disposePreview();
        $('requestMapBtn').disabled = true;
        const data = await api('/desktop/parties/' + state.partyId + '/map-jobs', { method:'POST', body:JSON.stringify({setId:state.setId,rebuild:state.jobStatus==='reconstruction_preview'}) });
        state.jobId = data.jobId;
        state.jobStatus = data.status;
        state.jobRevision = data.revision;
        saveState();
        show($('jobInfo'));
        hide($('jobId').parentNode);
        await updateJobStatus(state.jobId);
        $('mapStatus').classList.remove('hidden');
      } catch(e) { alert('Failed: ' + e.message); updateRequestButton(); }
    };

    async function updateJobStatus(jobId) {
      try {
        const data = await api('/map-jobs/' + jobId);
        if (jobId !== state.jobId) return;
        state.backendConfigured = data.backendConfigured || false;
        state.jobStatus = data.status;
        state.jobRevision = data.revision;
        saveState();
        updateJobStatusDisplay(data);
        if (data.status === 'reconstruction_preview' && state.phase !== 'ended') {
          showPreviewPanel(jobId);
        } else if (previewJobId) {
          disposePreview();
        }
      } catch(e) { setStatus($('mapStatus'), 'Could not refresh reconstruction: ' + e.message, 'err'); }
    }

    function updateRequestButton() {
      const busy = ['awaiting_backend', 'running'].includes(state.jobStatus);
      const sameRevision = state.jobId && state.jobRevision === state.captureRevision;
      $('requestMapBtn').disabled = !state.clips.length || state.phase === 'ended' || busy;
      $('requestMapBtn').textContent = state.jobStatus === 'reconstruction_preview' ? 'Rebuild saved videos' : 'Request Map';
    }

    function updateJobStatusDisplay(data) {
      const status = data.status;
      const labels = {
        awaiting_backend: state.backendConfigured ? 'Queued for reconstruction on this PC' : 'Videos saved. Reconstruction is not connected.',
        running: 'Building your room preview on this PC...',
        failed: 'Failed: ' + (data.error || 'Unknown error'),
        cancelled: 'Job cancelled',
        reconstruction_preview: '3D room preview ready',
      };
      const label = labels[status] || status;
      $('jobStatus').textContent = label;
      if (status === 'awaiting_backend') {
        $('mapStatus').classList.remove('hidden');
        $('mapStatus').textContent = label;
        $('mapStatus').className = 'status ' + (state.backendConfigured ? 'info' : 'info');
      } else {
        $('mapStatus').classList.add('hidden');
      }
      // Enable/disable cancel/retry based on valid states
      $('cancelJobBtn').disabled = !['awaiting_backend', 'running'].includes(status);
      $('retryJobBtn').disabled = !['failed', 'cancelled'].includes(status);
      if (state.phase === 'ended') { $('cancelJobBtn').disabled = true; $('retryJobBtn').disabled = true; }
      updateRequestButton();
    }

    function updateMapStatus() {
      if (!state.jobId) return;
      updateJobStatus(state.jobId);
    }

    let previewLoaded = false;
    let previewController = null;
    let previewJobId = null;
    let previewGeneration = 0;
    let previewLoading = false;

    // Pairing credentials live only in this open preview. Never attach them to saved desktop state.
    const closePhonePairing = (() => {
      const panel = $('phonePairing'), status = $('pairingStatus'), image = $('pairingQr');
      const create = $('pairingCreate'), copy = $('pairingCopy'), file = $('pairingFile'), install = $('pairingInstall');
      let session = null;

      function clearCode(s) {
        s.url = null;
        image.removeAttribute('src');
        $('pairingCode').hidden = copy.hidden = copy.disabled = true;
      }

      function clearPackage(s) {
        s.etag = s.candidate = null;
        file.value = '';
        file.disabled = install.disabled = $('pairingPackage').hidden = true;
      }

      function close() {
        const s = session;
        session = null;
        if (s) {
          clearTimeout(s.timer);
          s.request?.abort();
          clearCode(s);
          clearPackage(s);
        }
        panel.open = false;
        create.disabled = true;
        clearStatus(status);
      }

      function valid(s) {
        return s && session === s && panel.open && !document.hidden && state.phase !== 'ended' &&
          state.jobStatus === 'reconstruction_preview' && previewJobId === s.jobId && state.jobId === s.jobId &&
          state.setId === s.setId && state.partyId === s.partyId && state.controllerToken === s.controller;
      }

      function render(s) {
        create.hidden = !!s.url || !s.ready;
        create.disabled = s.busy || !s.ready;
        copy.disabled = s.busy || !s.url;
        $('pairingPackage').hidden = !s.etag;
        file.disabled = s.busy || !s.etag;
        install.disabled = s.busy || !s.candidate;
      }

      async function choose(s, selected) {
        s.candidate = null;
        if (!selected) return;
        if (s.pickerTag && s.pickerTag !== s.etag) return 'The map changed during selection. Choose the package again.';
        if (selected.size > 2 * 1024 * 1024) return 'Choose a package no larger than 2 MB.';
        const text = await selected.text();
        if (!valid(s) || selected !== file.files[0]) return;
        let pkg;
        try { pkg = JSON.parse(text); } catch { return 'Choose a valid JSON file.'; }
        const p = s.status;
        if (pkg?.schemaVersion !== 'haunt-room-package/2.0' || pkg.version !== '2.0')
          return 'Choose a calibrated RoomPackage v2 JSON file.';
        if (pkg.reconstructionBackend === 'sandbox-synthetic' || pkg.tracking?.relocalizationMethod === 'simulated' ||
            pkg.tracking?.readiness === 'simulated')
          return 'This package uses simulated tracking. Choose a calibration from the physical room.';
        if (!['pc_verified','physical_qualified'].includes(pkg.tracking?.readiness) || pkg.tracking?.relocalizationMethod == null)
          return 'This package is not calibrated. Verify tracking on the PC or in the physical room first.';
        if (pkg.roomId !== p.roomId || pkg.frameId !== p.frameId ||
            (pkg.setId != null && pkg.setId !== p.setId) || (pkg.jobId != null && pkg.jobId !== p.jobId))
          return 'This package belongs to another room or reconstruction. Choose the calibration for this preview.';
        if (!Number.isSafeInteger(pkg.mapRevision) || pkg.mapRevision <= p.mapRevision)
          return 'Choose a package with a revision newer than ' + p.mapRevision + '.';
        s.candidate = text;
        setStatus(status, 'Ready to replace revision ' + p.mapRevision + ' with revision ' + pkg.mapRevision + ' for ' + p.roomId + '.', 'info');
      }

      async function run(action) {
        const s = session;
        if (!valid(s) || s.busy) return;
        clearTimeout(s.timer);
        // A user action supersedes a background check. A stale response can never reopen a code.
        s.request?.abort();
        s.request = new AbortController();
        const signal = s.request.signal;
        const current = () => valid(s) && !signal.aborted;
        const request = (path, options) => api(path, { signal, cache:'no-store', ...options });
        const path = '/map-jobs/' + encodeURIComponent(s.jobId) + '/phone-pairing';
        s.busy = !!action;
        render(s);

        async function check() {
          const p = await request(path);
          if (!current()) return false;
          if (p.jobId !== s.jobId || p.setId !== s.setId || !p.roomId || !Number.isSafeInteger(p.mapRevision))
            throw new Error();
          const changed = !s.status || ['roomId','frameId','activeFrameId','mapRevision','phase','ready','canInstall','localizationAvailable']
            .some(key => p[key] !== s.status[key]);
          s.status = p;
          s.ready = p.ready && p.phase === 'LOBBY' && p.localizationAvailable && p.frameId === p.activeFrameId;
          if (changed) {
            clearCode(s);
            clearPackage(s);
            setStatus(status, p.reason || (s.ready ? 'Ready to pair.' : 'Waiting for the active room.'), 'info');
          }
          if (!s.etag && p.canInstall && !p.ready) {
            s.packagePath = '/rooms/' + encodeURIComponent(p.roomId) + '/package';
            const { data, etag } = await request(s.packagePath, { withEtag:true });
            if (!current()) return false;
            if (!etag || data.roomId !== p.roomId || data.frameId !== p.activeFrameId || data.mapRevision !== p.mapRevision)
              throw new Error();
            // Pin this before enabling the file picker. Never substitute a later ETag at installation.
            s.etag = etag;
          }
          return !changed;
        }

        try {
          if (action === 'revoke') {
            await request(path, { method:'DELETE' });
            if (current()) {
              clearCode(s);
              setStatus(status, 'Phone links revoked. Paired phones need a new code.', 'ok');
            }
            return;
          }
          if (!await check() || !current()) return;
          const p = s.status;
          if (action === 'create' && s.ready && !s.url) {
            const result = await request(path, { method:'POST', body:JSON.stringify({ frameId:p.frameId, mapRevision:p.mapRevision }) });
            if (!current() || !await check() || !current()) return;
            if (['jobId','setId','frameId','roomId','mapRevision'].some(key => result[key] !== p[key]) ||
                typeof result.pairingUrl !== 'string' || !result.pairingUrl ||
                typeof result.qrDataUrl !== 'string' || !result.qrDataUrl.startsWith('data:image/png;base64,'))
              throw new Error();
            s.url = result.pairingUrl;
            image.src = result.qrDataUrl;
            $('pairingCode').hidden = copy.hidden = false;
            setStatus(status, 'Private pairing code ready. Hiding keeps links valid; revoke phone links when finished.', 'ok');
          } else if (action === 'copy' && s.ready && s.url) {
            try {
              await navigator.clipboard.writeText(s.url);
              if (current()) setStatus(status, 'Link copied. Share privately and clear the clipboard after pairing.', 'ok');
            } catch {
              if (current()) setStatus(status, 'Clipboard access failed. Allow clipboard access on this PC or scan the code in the app.', 'err');
            }
          } else if (action === 'choose' && s.etag) {
            const problem = await choose(s, file.files[0]);
            if (current() && problem) {
              file.value = '';
              setStatus(status, problem, 'err');
            }
          } else if (action === 'install' && s.etag && s.candidate) {
            const { etag } = await request(s.packagePath, { withEtag:true });
            if (!current()) return;
            if (etag !== s.etag) throw Object.assign(new Error(), { status:412 });
            if (!await check() || !current()) return;
            await request(s.packagePath, { method:'PUT', headers:{'If-Match':s.etag}, body:s.candidate });
            if (!current()) return;
            clearPackage(s);
            await check();
          }
        } catch (error) {
          if (!current()) return;
          clearCode(s);
          clearPackage(s);
          s.status = null;
          s.ready = false;
          const message = error.status === 412 || error.status === 409 ? 'The room changed. Check the current map and choose the package again.'
            : action === 'install' ? 'Could not install the package. Check calibration, room bindings and revision.'
            : 'Pairing unavailable. Check the PC connection and current room.';
          setStatus(status, message, 'err');
        } finally {
          if (current()) {
            s.busy = false;
            render(s);
            s.timer = setTimeout(() => run(), 2000);
          }
        }
      }

      panel.ontoggle = () => {
        if (!panel.open) return close();
        if (session) return;
        session = { jobId:previewJobId, setId:state.setId, partyId:state.partyId, controller:state.controllerToken };
        if (!valid(session) || !session.controller || !session.jobId) return close();
        setStatus(status, 'Checking room tracking…', 'info');
        return run();
      };
      create.onclick = () => run('create');
      copy.onclick = () => run('copy');
      file.onclick = () => { if (valid(session)) session.pickerTag = session.etag; };
      file.onchange = () => run('choose');
      install.onclick = () => run('install');
      $('pairingHide').onclick = close;
      $('pairingRevoke').onclick = () => run('revoke');
      window.addEventListener('pagehide', close);
      document.addEventListener('visibilitychange', () => { if (document.hidden) close(); });
      $('unifiedMount').addEventListener('click', event => {
        if (event.target.closest('[data-unified-put-package],[data-unified-all-stop],[data-unified-switch-haunt],[data-role="btn-begin"]')) close();
      }, true);
      return close;
    })();

    $('downloadPcMap').onclick = async () => {
      $('downloadPcMap').disabled = true;
      try {
        const viewer = await import('/assets/map-viewer.mjs');
        await viewer.downloadMap('/api/map-jobs/' + encodeURIComponent(state.jobId) + '/scene', state.controllerToken, 'haunt-room-' + state.partyId + '.glb');
      } catch(e) { setPreviewStatus(e.message, 'err'); }
      finally { $('downloadPcMap').disabled = false; }
    };

    function showPreviewPanel(jobId) {
      if (previewJobId === jobId) return;
      disposePreview();
      show($('previewPanel'));
      previewJobId = jobId;
      loadPreview(jobId, previewGeneration);
    }

    function disposePreview() {
      closePhonePairing();
      previewGeneration++;
      if (previewController) {
        previewController.dispose();
        previewController = null;
      }
      previewLoaded = false;
      previewJobId = null;
      previewLoading = false;
      hide($('previewPanel'));
      $('previewStatus').textContent = '';
      $('previewStatus').className = 'status info';
      const container = $('mapPreview');
      container.innerHTML = '';
      container.dataset.state = '';
      delete container.dataset.vertexCount;
      delete container.dataset.meshCount;
    }

    async function loadPreview(jobId, generation) {
      if (!state.controllerToken) {
        setPreviewStatus('Reconnect to the PC session to load the preview.', 'err');
        return;
      }
      if (previewLoading || (previewLoaded && previewJobId === jobId)) return;
      previewLoading = true;
      $('resetMapView').disabled = true;
      try {
        setPreviewStatus('Loading preview...', 'info');
        const module = await import('/assets/map-viewer.mjs');
        if (generation !== previewGeneration) return;
        const container = $('mapPreview');
        const controller = await module.showMap(container, jobId, state.controllerToken);
        if (generation !== previewGeneration || state.jobId !== jobId || state.phase === 'ended') { controller.dispose(); return; }
        previewController = controller;
        previewLoaded = true;
        $('resetMapView').textContent = 'Reset View';
        setPreviewStatus('Preview loaded. Drag to rotate, scroll to zoom.', 'ok');
      } catch(e) {
        if (generation !== previewGeneration) return;
        setPreviewStatus('Failed to load preview: ' + e.message, 'err');
        $('resetMapView').textContent = 'Retry preview';
      } finally {
        if (generation === previewGeneration) { previewLoading = false; $('resetMapView').disabled = false; }
      }
    }

    function setPreviewStatus(msg, type) {
      const el = $('previewStatus');
      el.textContent = msg;
      el.className = 'status ' + type;
    }

    $('resetMapView').onclick = () => {
      if (previewController && previewController.reset) {
        previewController.reset();
      } else if (previewJobId) {
        loadPreview(previewJobId, previewGeneration);
      }
    };

    $('cancelJobBtn').onclick = async () => {
      if (!state.jobId) return;
      try {
        const data = await api('/map-jobs/' + state.jobId + '/cancel', { method:'POST' });
        await updateJobStatus(state.jobId);
        disposePreview();
      } catch(e) { alert('Failed: ' + e.message); }
    };

    $('retryJobBtn').onclick = async () => {
      if (!state.jobId) return;
      try {
        const data = await api('/map-jobs/' + state.jobId + '/retry', { method:'POST' });
        await updateJobStatus(state.jobId);
      } catch(e) { alert('Failed: ' + e.message); }
    };

    $('stopBtn').onclick = async () => {
      const reason = $('stopReason').value.trim() || 'Manual stop';
      if (!state.partyId) return;
      closePhonePairing();
      try {
        const data = await api('/desktop/parties/' + state.partyId + '/stop', { method:'POST', body:JSON.stringify({reason}) });
        setStatus($('stopStatus'), 'Party ended: ' + reason, 'ok');
        $('requestMapBtn').disabled = true;
        state.phase = 'ended';
        disposePreview();
        saveState();
      } catch(e) { setStatus($('stopStatus'), 'Failed: ' + e.message, 'err'); }
    };

    $('newSessionBtn').onclick = async () => {
      try {
        disposePreview();
        await api('/desktop/parties/' + state.partyId + '/stop', { method:'POST', body:JSON.stringify({reason:'Starting a new session'}) });
        localStorage.removeItem('ar-party-desktop');
        location.reload();
      } catch(e) { setStatus($('sessionStatus'), e.message, 'err'); }
    };

    $('openPlayerBtn').onclick = () => {
      if (state.partyId) window.open('/player/' + state.partyId, '_blank');
    };

    loadState();
    validateSession().then(() => {
      restoreUI();
      if (state.setId) startCapturePolling();
    });
  </script>
  <script type="module">
    import { mountUnifiedPanel } from '/assets/unified-panel.mjs';
    if (location.pathname !== '/map') {
      const panel = mountUnifiedPanel(document.getElementById('unifiedMount'), { getToken: () => state.controllerToken });
      window.addEventListener('beforeunload', () => panel.dispose(), { once: true });
    }
  </script>
</body>
</html>`;

export const CAPTURE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Haunt Room Mapper</title>
  <script type="importmap">{"imports":{"three":"/assets/three/build/three.module.js","three/addons/":"/assets/three/examples/jsm/"}}</script>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #111; color: #eee; line-height: 1.5; min-height: 100vh; }
    .container { max-width: 600px; margin: 0 auto; }
    h1 { font-size: 1.3rem; margin-bottom: 1rem; }
    .section { background: #1a1a1a; border: 1px solid #333; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .row { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 12px; }
    label { font-weight: 500; min-width: 100px; }
    button { padding: 10px 16px; background: #333; border: 1px solid #555; border-radius: 4px; color: #eee; cursor: pointer; font-size: 0.9rem; }
    button:hover { background: #444; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    button.primary { background: #2563eb; border-color: #3b82f6; }
    button.primary:hover { background: #1d4ed8; }
    .status { padding: 8px 12px; border-radius: 4px; font-size: 0.9rem; margin: 8px 0; }
    .status.ok { background: #064e3b; border: 1px solid #10b981; color: #6ee7b7; }
    .status.err { background: #7f1d1d; border: 1px solid #ef4444; color: #fca5a5; }
    .status.info { background: #1e3a5f; border: 1px solid #3b82f6; color: #93c5fd; }
    .clips-list { display: grid; gap: 8px; }
    .clip-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: #222; border: 1px solid #444; border-radius: 4px; }
    .clip-info { display: flex; flex-direction: column; gap: 2px; }
    .clip-name { font-weight: 500; font-size: 0.9rem; }
    .clip-meta { font-size: 0.8rem; color: #888; }
    .progress-bar { height: 4px; background: #333; border-radius: 2px; overflow: hidden; margin-top: 8px; width: 100%; }
    .progress-fill { height: 100%; background: #3b82f6; transition: width 0.2s; }
    .hidden { display: none !important; }
    .upload-area { border: 2px dashed #444; border-radius: 8px; padding: 24px; text-align: center; margin: 12px 0; }
    .upload-area.drag { border-color: #3b82f6; background: #1e3a5f; }
    .code { font-family: monospace; background: #222; padding: 2px 6px; border-radius: 3px; font-size: 0.85rem; }
  </style>
</head>
<body>
  <div class="container">
    <h1>Turn your room video into a 3D map</h1>
    <p><a id="openNativeApp" style="color:#93c5fd;font-weight:600;">Open in Haunt app</a> · <a href="https://mominc.online/download/haunt/" style="color:#93c5fd;">Install Android APK</a></p>
    <div id="status" class="status info" role="status">Connecting to your PC...</div>
    <p>Walk slowly around the room while recording. Include the floor, walls, and furniture from overlapping angles. Select 1 to 3 videos, then upload to build your map. Your PC processes the videos locally.</p>
    <div class="section">
      <div class="row">
        <label>Room</label>
        <span class="code" id="roomCode">—</span>
      </div>
    </div>
    
    <div class="section">
      <div class="upload-area" id="uploadArea">
        <input type="file" id="fileInput" accept="video/*" multiple hidden>
        <input type="file" id="cameraInput" accept="video/*" capture="environment" hidden>
        <p id="uploadText">Tap to select or record videos</p>
        <div class="row" style="justify-content:center;">
          <button id="pickFilesBtn" type="button">Pick Files</button>
          <button id="recordBtn" type="button">Record Video</button>
        </div>
      </div>
    </div>
    
    <div class="section hidden" id="queueSection">
      <h3 style="margin-top:0;">Selected Videos</h3>
      <div class="clips-list" id="clipsList"></div>
      <div class="row">
        <label>Total</label>
        <span id="totalCount">0</span>
      </div>
      <div class="row">
        <label>Size</label>
        <span id="totalSize">0 B</span>
      </div>
      <button id="uploadAllBtn" class="primary" style="width:100%;margin-top:12px;">Upload &amp; build 3D map</button>
    </div>
    
    <div class="section hidden" id="progressSection">
      <h3 style="margin-top:0;">Uploading</h3>
      <div class="clips-list" id="progressList"></div>
      <div class="row">
        <button id="cancelUploadBtn" type="button">Cancel</button>
      </div>
    </div>
    
    <div class="section hidden" id="resultSection">
      <h3 style="margin-top:0;">Uploaded</h3>
      <div class="clips-list" id="resultList"></div>
      <div class="row">
        <label>Clips</label>
        <span id="resultCount">0</span>
      </div>
      <div class="row">
        <label>Bytes</label>
        <span id="resultBytes">0</span>
      </div>
      <button id="doneBtn" class="primary" style="width:100%;margin-top:12px;">Done</button>
    </div>
    <div class="section hidden" id="mapSection">
      <h2 style="margin-top:0;font-size:1.2rem;">Your 3D map</h2>
      <div id="mapStatus" class="status info" role="status"></div>
      <button id="buildMapBtn" class="primary" type="button">Build 3D map</button>
      <div id="mapPreview" class="hidden" style="height:360px;width:100%;position:relative;touch-action:none;"></div>
      <div id="previewStatus" role="status"></div>
      <div class="row" style="margin-top:12px;">
        <button id="viewMapBtn" class="hidden" type="button">View 3D map</button>
        <button id="downloadMapBtn" class="hidden" type="button">Download 3D map (.glb)</button>
      </div>
      <p style="font-size:0.85rem;color:#aaa;">Drag to rotate, pinch to zoom. Inspect the room coverage; measurements are estimates. You can also open this map on the PC.</p>
    </div>
  </div>

  <script>
    function $(id) { return document.getElementById(id); }
    function show(el) { el.classList.remove('hidden'); }
    function hide(el) { el.classList.add('hidden'); }
    function setStatus(msg, type='info') { $('status').textContent=msg; $('status').className='status '+type; }
    function formatBytes(b) { return b<1024 ? b+' B' : b<1048576 ? (b/1024).toFixed(1)+' KB' : (b/1048576).toFixed(1)+' MB'; }
    const url=new URL(location.href);
    const setId=url.pathname.split('/').pop();
    const token=new URLSearchParams(url.hash.slice(1)).get('token');
    $('openNativeApp').href='hauntmapper://capture?url='+encodeURIComponent(url.href);
    const API='/api';
    let files=[], uploading=false, activeXHR=null;
    let capture=null, building=false, refreshing=false, preview=null, previewKey=null, previewGeneration=0, previewLoading=false;
    const mimeByExtension={mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm',avi:'video/x-msvideo',mkv:'video/x-matroska','3gp':'video/3gpp','3g2':'video/3gpp2'};
    const allowed=new Set(Object.values(mimeByExtension));
    function mime(file) { return file.type || mimeByExtension[file.name.split('.').pop().toLowerCase()] || ''; }
    async function refreshTotals() {
      const res=await fetch(API+'/captures/'+setId,{headers:{Authorization:'Bearer '+token}});
      const data=await res.json();
      if(!res.ok) throw new Error(data.error || 'Upload link is invalid. Scan the upload QR again.');
      $('roomCode').textContent=data.partyId;
      $('resultCount').textContent=data.clipCount;
      $('resultBytes').textContent=formatBytes(data.byteLength);
      capture=data;
      renderMap();
      return data;
    }
    function renderList(id,entries,remove=false) {
      const list=$(id); list.replaceChildren();
      for(const entry of entries) {
        const row=document.createElement('div'); row.className='clip-item';
        const text=document.createElement('span');
        text.textContent=entry.file.name+' - '+formatBytes(entry.file.size)+' - '+entry.status+(entry.status==='uploading' ? ' '+Math.round(entry.progress)+'%' : '');
        row.appendChild(text);
        if(remove && entry.status!=='done') {
          const button=document.createElement('button');button.textContent='Remove';
          button.onclick=()=>{files=files.filter(f=>f!==entry);renderQueue();};row.appendChild(button);
        }
        list.appendChild(row);
      }
    }
    function renderQueue() {
      renderList('clipsList',files,true);
      $('totalCount').textContent=files.length;
      $('totalSize').textContent=formatBytes(files.reduce((n,e)=>n+e.file.size,0));
      $('uploadAllBtn').disabled=uploading || !token || capture?.phase==='ended' || !files.some(e=>e.status!=='done');
      if(files.length) show($('queueSection')); else hide($('queueSection'));
    }
    function handleFiles(selected) {
      if(uploading) return;
      for(const file of selected) {
        if((capture?.clipCount || 0)+files.filter(e=>e.status!=='done').length>=3) {setStatus('Use up to 3 videos for one room.','err');break;}
        if(!allowed.has(mime(file))) {setStatus('Unsupported video: '+file.name,'err');continue;}
        if(!file.size || file.size>512*1024*1024) {setStatus('Choose a nonempty video under 512 MB: '+file.name,'err');continue;}
        files.push({file,status:'pending',progress:0});
      }
      renderQueue();
    }
    const fileInput=$('fileInput'),cameraInput=$('cameraInput'),uploadArea=$('uploadArea');
    $('pickFilesBtn').onclick=()=>fileInput.click();
    $('recordBtn').onclick=()=>cameraInput.click();
    fileInput.onchange=()=>{handleFiles(fileInput.files);fileInput.value='';};
    cameraInput.onchange=()=>{handleFiles(cameraInput.files);cameraInput.value='';};
    ['dragenter','dragover'].forEach(e=>uploadArea.addEventListener(e,ev=>{ev.preventDefault();uploadArea.classList.add('drag');}));
    ['dragleave','drop'].forEach(e=>uploadArea.addEventListener(e,ev=>{ev.preventDefault();uploadArea.classList.remove('drag');}));
    uploadArea.addEventListener('drop',ev=>handleFiles(ev.dataTransfer.files));
    function upload(entry) {
      return new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();activeXHR=xhr;
        xhr.open('POST',API+'/captures/'+setId+'/clips');
        xhr.setRequestHeader('Content-Type',mime(entry.file));
        xhr.setRequestHeader('X-Filename',encodeURIComponent(entry.file.name));
        xhr.setRequestHeader('Authorization','Bearer '+token);
        xhr.timeout=600000;
        xhr.upload.onprogress=e=>{if(e.lengthComputable)entry.progress=e.loaded/e.total*100;renderList('progressList',files);};
        xhr.onload=()=>{
          let data={};try{data=JSON.parse(xhr.responseText);}catch{}
          if(xhr.status>=200 && xhr.status<300) resolve(data);
          else reject(new Error(data.error || 'PC rejected upload ('+xhr.status+')'));
        };
        xhr.onerror=()=>reject(new Error('Connection lost. Retry this video.'));
        xhr.ontimeout=()=>reject(new Error('Upload timed out. Retry this video.'));
        xhr.onabort=()=>reject(new Error('cancelled'));
        xhr.send(entry.file);
      });
    }
    $('uploadAllBtn').onclick=async()=>{
      if(uploading) return;
      if(!token) return setStatus('Scan the upload QR on your PC to get a valid upload link.','err');
      uploading=true;renderQueue();hide($('queueSection'));show($('progressSection'));hide($('resultSection'));
      for(const entry of files) {
        if(!uploading) break;
        if(entry.status==='done') continue;
        entry.status='uploading';entry.progress=0;renderList('progressList',files);
        try {await upload(entry);entry.status='done';entry.progress=100;}
        catch(e){entry.status=e.message==='cancelled'?'cancelled':'error: '+e.message;}
        finally{activeXHR=null;renderList('progressList',files);}
      }
      uploading=false;hide($('progressSection'));show($('resultSection'));
      renderList('resultList',files.filter(e=>e.status==='done'));
      try{
        await refreshTotals();
        if(files.every(e=>e.status==='done')) {
          setStatus('Videos saved on your PC. Building your 3D map.');
          await buildMap();
        } else setStatus('Some videos were not saved. Retry the remaining videos.','err');
      }
      catch(e){setStatus(e.message,'err');}
      renderQueue();
      $('uploadAllBtn').textContent='Retry remaining videos';
    };
    $('cancelUploadBtn').onclick=()=>{uploading=false;if(activeXHR)activeXHR.abort();};
    $('doneBtn').onclick=()=>{files=files.filter(e=>e.status!=='done');hide($('resultSection'));renderQueue();};

    function clearPreview() {
      previewGeneration++;
      if(preview) preview.dispose();
      preview=null;previewKey=null;previewLoading=false;
      $('mapPreview').replaceChildren();
      $('mapPreview').dataset.state='';
      delete $('mapPreview').dataset.vertexCount;
      hide($('mapPreview'));
      $('previewStatus').textContent='';
    }
    function sceneUrl() {
      return API+'/captures/'+encodeURIComponent(setId)+'/map-jobs/'+encodeURIComponent(capture.latestJob.jobId)+'/scene';
    }
    function renderMap() {
      if(!capture) return;
      show($('mapSection'));
      const job=capture.latestJob;
      const ended=capture.phase==='ended';
      const busy=job && ['awaiting_backend','running'].includes(job.status);
      const ready=!ended && job?.status==='reconstruction_preview';
      const current=job?.revision===capture.revision;
      const key=ready ? job.jobId+':'+job.updatedAt : null;
      if(previewKey && previewKey!==key) clearPreview();
      const labels={awaiting_backend:'Queued on your PC...',running:'Building your 3D map on the PC. You can keep this page open.',failed:'Map failed: '+(job?.error || 'Please retry.'),cancelled:'Map cancelled. You can retry.',reconstruction_preview:'Your 3D map is ready.'};
      $('mapStatus').textContent=ended?'Session ended. Scan a new room QR on the PC.':!capture.backendConfigured?'Room mapping is unavailable. Start Room Mapper on the PC, then retry.':!capture.clipCount?'Record or select a room video to begin.':ready&&!current?'More video saved. Build the updated map.':job?(labels[job.status] || job.status):'Video saved. Ready to build your 3D map.';
      $('mapStatus').className='status '+(ended || job?.status==='failed' || !capture.backendConfigured?'err':ready?'ok':'info');
      $('buildMapBtn').disabled=building || uploading || ended || !capture.backendConfigured || !capture.clipCount || capture.clipCount>3 || busy;
      $('buildMapBtn').textContent=job && ['failed','cancelled'].includes(job.status)?'Retry map':ready&&current?'Rebuild saved videos':ready&&!current?'Build updated map':'Build 3D map';
      for(const id of ['viewMapBtn','downloadMapBtn']) ready?show($(id)):hide($(id));
      if(!uploading && ready) setStatus('Your 3D map is ready. View it below or download it.','ok');
      if(ended) setStatus('Session ended. Scan a new room QR on the PC.','err');
      if(ready && !previewKey) loadMap();
      if(ended) renderQueue();
    }
    async function buildMap() {
      if(building || uploading) return;
      building=true;renderMap();
      try {
        const res=await fetch(API+'/captures/'+setId+'/map-jobs',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({rebuild:capture?.latestJob?.status==='reconstruction_preview'})});
        const job=await res.json();
        if(!res.ok) throw new Error(job.error || 'Could not start map.');
        capture.latestJob=job;
        setStatus('Video saved. Your PC is building the 3D map.','ok');
      } catch(e) {setStatus(e.message,'err');}
      finally {building=false;renderMap();}
    }
    async function loadMap() {
      if(previewLoading || capture?.phase==='ended' || capture?.latestJob?.status!=='reconstruction_preview') return;
      if(preview) {preview.reset();return;}
      const job=capture.latestJob;
      const generation=previewGeneration;
      previewKey=job.jobId+':'+job.updatedAt;
      previewLoading=true;
      show($('mapPreview'));
      $('previewStatus').textContent='Loading 3D map...';
      $('viewMapBtn').disabled=true;
      try {
        const viewer=await import('/assets/map-viewer.mjs');
        if(generation!==previewGeneration) return;
        const controller=await viewer.showMap($('mapPreview'),job.jobId,token,API+'/captures/'+encodeURIComponent(setId)+'/map-jobs/'+encodeURIComponent(job.jobId)+'/scene');
        if(generation!==previewGeneration) {controller.dispose();return;}
        preview=controller;
        $('previewStatus').textContent='Map loaded. Drag to rotate; pinch to zoom.';
        $('viewMapBtn').textContent='Reset view';
      } catch(e) {
        if(generation!==previewGeneration) return;
        $('previewStatus').textContent='Could not display map: '+e.message+'. You can retry or download the map.';
        $('viewMapBtn').textContent='Retry 3D view';
      } finally {if(generation===previewGeneration){previewLoading=false;$('viewMapBtn').disabled=false;}}
    }
    $('buildMapBtn').onclick=buildMap;
    $('viewMapBtn').onclick=loadMap;
    $('downloadMapBtn').onclick=async()=>{
      $('downloadMapBtn').disabled=true;
      try {
        const viewer=await import('/assets/map-viewer.mjs');
        await viewer.downloadMap(sceneUrl(),token,'haunt-room-'+capture.partyId+'.glb');
        $('previewStatus').textContent='3D map download started.';
      } catch(e) {$('previewStatus').textContent=e.message;}
      finally {$('downloadMapBtn').disabled=false;}
    };
    async function pollMap() {
      if(refreshing || uploading || document.hidden) return;
      refreshing=true;
      try{await refreshTotals();}
      catch(e){setStatus('Connection interrupted: '+e.message+'. Reconnecting...','err');}
      finally{refreshing=false;}
    }
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollMap();});
    window.addEventListener('pagehide',clearPreview);
    if(!token) {setStatus('Scan the upload QR on your PC to get a valid upload link.','err');$('uploadAllBtn').disabled=true;}
    else {
      refreshTotals().then(()=>{if(!capture.latestJob && capture.phase!=='ended')setStatus('Connected to your PC. Select or record room videos.');}).catch(e=>setStatus(e.message,'err'));
      setInterval(pollMap,2000);
    }
  </script>
</body>
</html>`;

export const PLAYER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AR Party Horror - Player</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #111; color: #eee; line-height: 1.5; min-height: 100vh; }
    .container { max-width: 500px; margin: 0 auto; }
    h1 { font-size: 1.3rem; margin-bottom: 1rem; }
    .section { background: #1a1a1a; border: 1px solid #333; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    .row { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; margin-bottom: 12px; }
    label { font-weight: 500; }
    input[type="text"] { flex: 1; min-width: 200px; padding: 8px 12px; background: #222; border: 1px solid #444; border-radius: 4px; color: #eee; }
    button { padding: 10px 16px; background: #333; border: 1px solid #555; border-radius: 4px; color: #eee; cursor: pointer; font-size: 0.9rem; }
    button:hover { background: #444; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    button.primary { background: #2563eb; border-color: #3b82f6; }
    button.primary:hover { background: #1d4ed8; }
    button.danger { background: #dc2626; border-color: #ef4444; }
    button.danger:hover { background: #b91c1c; }
    .status { padding: 8px 12px; border-radius: 4px; font-size: 0.9rem; margin: 8px 0; }
    .status.ok { background: #064e3b; border: 1px solid #10b981; color: #6ee7b7; }
    .status.err { background: #7f1d1d; border: 1px solid #ef4444; color: #fca5a5; }
    .status.info { background: #1e3a5f; border: 1px solid #3b82f6; color: #93c5fd; }
    .hidden { display: none !important; }
    .code { font-family: monospace; background: #222; padding: 2px 6px; border-radius: 3px; }
    #playersList { display: grid; gap: 6px; }
    .player-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: #222; border: 1px solid #444; border-radius: 4px; font-size: 0.9rem; }
    .player-you { border-color: #3b82f6; }
  </style>
</head>
<body>
  <div class="container">
    <div id="connectionStatus" class="status info" role="status">Connecting...</div>
    <h1>AR Party Horror — Player</h1>
    
    <div class="section" id="joinSection">
      <h2 style="margin-top:0;">Join Room</h2>
      <div class="row">
        <label for="playerName">Your Name</label>
        <input type="text" id="playerName" maxlength="20" placeholder="Enter name">
      </div>
      <div class="row">
        <label>Room Code</label>
        <span class="code" id="roomCode">—</span>
      </div>
      <button id="joinBtn" class="primary" style="width:100%;">Join</button>
    </div>
    
    <div class="section hidden" id="lobbySection">
      <h2 style="margin-top:0;">Lobby</h2>
      <div class="row">
        <label>Room</label>
        <span class="code" id="lobbyRoomCode">—</span>
      </div>
      <div class="row">
        <label>Phase</label>
        <span id="phase">lobby</span>
      </div>
      <div id="playersList"></div>
      <button id="readyBtn" class="primary" style="width:100%;margin-top:12px;" disabled>I'm Ready</button>
      <p>Waiting for the PC room map and phone alignment.</p>
      <button id="lobbyStopBtn" class="danger" style="width:100%;margin-top:8px;">ALL STOP</button>
      <button id="leaveBtn" style="width:100%;margin-top:8px;">Leave</button>
    </div>
    
    <div class="section hidden" id="playSection">
      <h2 style="margin-top:0;">In Game</h2>
      <div class="row">
        <label>Room</label>
        <span class="code" id="playRoomCode">—</span>
      </div>
      <div class="row">
        <label>Phase</label>
        <span id="playPhase">play</span>
      </div>
      <div class="status info">Phone alignment and map-backed play are not connected yet.</div>
      <button id="allStopBtn" class="danger" style="width:100%;margin-top:12px;">ALL STOP</button>
      <button id="leavePlayBtn" style="width:100%;margin-top:8px;">Leave</button>
    </div>
    
    <div class="section hidden" id="endedSection">
      <h2 style="margin-top:0;">Session Ended</h2>
      <div class="status ok">The host has ended the session.</div>
      <button id="endedLeaveBtn" class="primary" style="width:100%;">Back to Join</button>
    </div>
  </div>

  <script src="/socket.io/socket.io.js"></script>
  <script>
    // A camera-app scan of a pairing QR lands here; keep the capability out of browser history.
    if (location.hash.startsWith('#haunt-pair')) history.replaceState(null, '', location.pathname);
    function $(id) {return document.getElementById(id);}
    function show(el) {el.classList.remove('hidden');}
    function hide(el) {el.classList.add('hidden');}
    function status(text,type='info') {$('connectionStatus').textContent=text;$('connectionStatus').className='status '+type;}
    const partyId=location.pathname.split('/').pop();
    const socket=io({transports:['websocket','polling']});
    let myPlayerId=null,myToken=null,currentPhase='lobby',players=[];
    for(const id of ['roomCode','lobbyRoomCode','playRoomCode']) $(id).textContent=partyId;
    function updatePhaseUI() {
      for(const id of ['joinSection','lobbySection','playSection','endedSection']) hide($(id));
      if(!myPlayerId) show($('joinSection'));
      else if(currentPhase==='ended') show($('endedSection'));
      else if(currentPhase==='play') show($('playSection'));
      else show($('lobbySection'));
      $('phase').textContent=currentPhase;
      $('playPhase').textContent=currentPhase;
      $('readyBtn').disabled=!myPlayerId || !socket.connected || currentPhase!=='lobby';
    }
    function renderPlayers() {
      const list=$('playersList');list.replaceChildren();
      for(const p of players) {
        const row=document.createElement('div');row.className='player-item';
        row.textContent=p.name+(p.id===myPlayerId?' (You)':'')+' - '+(p.ready?'Ready':'Not ready');
        if(p.id===myPlayerId) row.classList.add('player-you');list.appendChild(row);
      }
    }
    socket.on('connect',()=>{status('Connected to PC','ok');updatePhaseUI();});
    socket.on('connect_error',()=>status('Cannot reach the PC. Check that both devices use the same network.','err'));
    socket.on('disconnect',()=>{
      myPlayerId=null;myToken=null;players=[];currentPhase='lobby';updatePhaseUI();renderPlayers();
      status('Disconnected. Join again when the PC is available.','err');
    });
    socket.on('error',data=>status(data.message || data.error || 'Request failed','err'));
    socket.on('roomState',room=>{currentPhase=room.phase;players=room.players || [];updatePhaseUI();renderPlayers();});
    socket.on('phaseChanged',data=>{currentPhase=data.to;updatePhaseUI();});
    socket.on('readyUpdate',data=>{const p=players.find(p=>p.id===data.playerId);if(p)p.ready=data.ready;renderPlayers();});
    socket.on('allStop',data=>{currentPhase='ended';updatePhaseUI();status('ALL STOP: '+data.reason,'ok');});
    socket.on('joined',data=>{
      $('joinBtn').disabled=false;
      if(!data.ok) return status(data.error || 'Could not join','err');
      myPlayerId=data.playerId;myToken=data.token;currentPhase=data.room.phase;players=data.room.players;
      updatePhaseUI();renderPlayers();status('Joined the PC session','ok');
    });
    $('joinBtn').onclick=()=>{
      const name=$('playerName').value.trim();if(!name)return status('Enter your name first.','err');
      $('joinBtn').disabled=true;
      if(!socket.connected) socket.connect();
      socket.emit('join',{partyId,playerName:name,frontCameraOptIn:false});
    };
    $('readyBtn').onclick=()=>{if(myPlayerId && myToken)socket.emit('ready',{playerId:myPlayerId,token:myToken,ready:true});};
    function leave() {socket.disconnect();myPlayerId=null;myToken=null;currentPhase='lobby';players=[];$('joinBtn').disabled=false;updatePhaseUI();renderPlayers();}
    for(const id of ['leaveBtn','leavePlayBtn','endedLeaveBtn']) $(id).onclick=leave;
    function stop() {if(myPlayerId)socket.emit('allStop',{reason:'Player stop',triggeredBy:myPlayerId,timestamp:Date.now()});}
    $('allStopBtn').onclick=stop;$('lobbyStopBtn').onclick=stop;
    updatePhaseUI();
  </script>
</body>
</html>`;
