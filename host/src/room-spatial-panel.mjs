export async function mountSpatialPanel(container, { request, manifest, getEdits, getEditsRevision, isDirty }) {
  const status = document.createElement('div');
  status.setAttribute('role','status');
  status.dataset.spatialStatus = 'idle';
  status.style.cssText = 'padding: 12px; background: #161b25; color: #eee; font-size: 13px;';
  container.appendChild(status);

  const panel = document.createElement('div');
  panel.style.cssText = 'padding: 8px; background: #1a222c; color: #eee; font-size: 12px;';
  container.appendChild(panel);

  // Frame ID display
  const frameDisplay = document.createElement('div');
  frameDisplay.dataset.spatialFrame = '';
  frameDisplay.textContent = 'Frame ID: loading…';
  panel.appendChild(frameDisplay);
  const note=document.createElement('p');
  note.textContent='GPS identifies the site. Indoor positions use the room map; phone alignment is not yet verified. Optional scale calibration uses the distance between two estimated object centers.';
  panel.appendChild(note);
  frameDisplay.style.overflowWrap='anywhere';
  const unitsDisplay=document.createElement('div');
  unitsDisplay.dataset.spatialUnits='reconstruction';
  panel.appendChild(unitsDisplay);

  // Object selector
  const objectSelectLabel = document.createElement('label');
  objectSelectLabel.textContent = 'Spatial object';
  objectSelectLabel.style.display = 'grid';
  objectSelectLabel.style.gap = '4px';
  const objectSelect = document.createElement('select');
  objectSelect.setAttribute('aria-label', 'Spatial object');
  objectSelect.style.cssText = 'max-width: 100%; min-height: 38px; font: inherit; color: #eee; background: #101826; border: 1px solid #52637d; border-radius: 4px;';
  objectSelect.innerHTML = '<option value="">Select an object</option>';
  objectSelectLabel.appendChild(objectSelect);
  panel.appendChild(objectSelectLabel);

  // Position display (reconstruction units)
  const positionDisplay = document.createElement('div');
  positionDisplay.dataset.spatialPosition = '';
  positionDisplay.textContent = 'Position: select an object';
  panel.appendChild(positionDisplay);

  // Calibration point A selector
  const calPointALabel = document.createElement('label');
  calPointALabel.textContent = 'Calibration point A (estimated center)';
  calPointALabel.style.display = 'grid';
  calPointALabel.style.gap = '4px';
  const calPointASelect = document.createElement('select');
  calPointASelect.setAttribute('aria-label', 'Calibration point A');
  calPointASelect.style.cssText = 'max-width: 100%; min-height: 38px; font: inherit; color: #eee; background: #101826; border: 1px solid #52637d; border-radius: 4px;';
  calPointASelect.innerHTML = '<option value="">Select first object</option>';
  calPointALabel.appendChild(calPointASelect);
  panel.appendChild(calPointALabel);

  // Calibration point B selector
  const calPointBLabel = document.createElement('label');
  calPointBLabel.textContent = 'Calibration point B (estimated center)';
  calPointBLabel.style.display = 'grid';
  calPointBLabel.style.gap = '4px';
  const calPointBSelect = document.createElement('select');
  calPointBSelect.setAttribute('aria-label', 'Calibration point B');
  calPointBSelect.style.cssText = 'max-width: 100%; min-height: 38px; font: inherit; color: #eee; background: #101826; border: 1px solid #52637d; border-radius: 4px;';
  calPointBSelect.innerHTML = '<option value="">Select second object</option>';
  calPointBLabel.appendChild(calPointBSelect);
  panel.appendChild(calPointBLabel);

  // Measured distance input
  const distanceLabel = document.createElement('label');
  distanceLabel.textContent = 'Measured distance (meters)';
  distanceLabel.style.display = 'grid';
  distanceLabel.style.gap = '4px';
  const distanceInput = document.createElement('input');
  distanceInput.type = 'number';
  distanceInput.min = '0.001';
  distanceInput.step = '0.001';
  distanceInput.placeholder = 'e.g. 2.5';
  distanceInput.setAttribute('aria-label', 'Measured distance (meters)');
  distanceInput.style.cssText = 'max-width: 100%; min-height: 38px; font: inherit; color: #eee; background: #101826; border: 1px solid #52637d; border-radius: 4px;';
  distanceInput.disabled = true;
  distanceLabel.appendChild(distanceInput);
  panel.appendChild(distanceLabel);

  // Calibration status
  const calStatus = document.createElement('div');
  calStatus.textContent = 'Calibration: not calibrated';
  panel.appendChild(calStatus);

  // Save scale button
  const saveScaleBtn = document.createElement('button');
  saveScaleBtn.textContent = 'Save measured scale';
  saveScaleBtn.style.cssText = 'margin-top: 8px; padding: 4px 8px;';
  saveScaleBtn.disabled = true;
  panel.appendChild(saveScaleBtn);

  // GPS button (explicit, no overlay)
  const gpsBtn = document.createElement('button');
  gpsBtn.textContent = 'Use this device location';
  gpsBtn.style.cssText = 'margin-top: 8px; padding: 4px 8px;';
  panel.appendChild(gpsBtn);

  // GPS status display
  const gpsDisplay = document.createElement('div');
  gpsDisplay.dataset.spatialGps = '';
  gpsDisplay.textContent = 'GPS: not available';
  gpsDisplay.style.color = '#888';
  panel.appendChild(gpsDisplay);

  // Export button
  const exportBtn = document.createElement('button');
  exportBtn.textContent = 'Download spatial map';
  exportBtn.style.cssText = 'margin-top: 8px; padding: 4px 8px;';
  exportBtn.disabled = true;
  panel.appendChild(exportBtn);

  // Reload button
  const reloadBtn = document.createElement('button');
  reloadBtn.textContent = 'Reload spatial data';
  reloadBtn.style.cssText = 'margin-top: 8px; padding: 4px 8px;';
  panel.appendChild(reloadBtn);

  // State
  let revision = 0;
  let frameId = '';
  let calibration = null;
  let geolocation = null;
  let scaleCalibrated = false;
  let metersPerUnit = null;
  let writeInProgress = false;
  let ready=false, conflicted=false, disposed=false;
  const calibrationInput=value=>value?{pointA:value.pointA,pointB:value.pointB,distanceMeters:value.distanceMeters}:null;
  function adopt(data){
    revision=data.revision;frameId=data.frameId;
    calibration=data.calibration??null;geolocation=data.geolocation??null;
    metersPerUnit=calibration?.metersPerUnit??null;scaleCalibrated=metersPerUnit!==null;
    frameDisplay.textContent='Frame ID: '+frameId;frameDisplay.dataset.spatialFrame=frameId;
    calStatus.textContent=calibration?'Calibration: '+metersPerUnit.toFixed(6)+' meters per reconstruction unit':'Calibration: not calibrated';
    gpsDisplay.textContent=geolocation?`Site GPS: ${geolocation.latitude.toFixed(5)}, ${geolocation.longitude.toFixed(5)}; reported accuracy ${geolocation.accuracyMeters.toFixed(2)} meters; ${geolocation.capturedAt}`:'Site GPS: not saved';
    gpsDisplay.dataset.spatialGps=geolocation?'available':'unavailable';
    ready=true;updateUnitsDisplay();updateSelectionDisplay();
  }
  function failed(error,prefix){
    if(disposed)return;
    if(error.status===409)conflicted=true;
    status.textContent=prefix+': '+error.message+(conflicted?' Reload spatial data before saving.':'');
    status.dataset.spatialStatus='error';
  }

  // Populate object selectors from manifest
  function populateObjectSelectors() {
    const options = manifest.objects.map(o => {
      const edit = getEdits()[o.id] || {};
      const label = edit.label || o.label;
      return { id: o.id, label };
    });

    [objectSelect, calPointASelect, calPointBSelect].forEach(select => {
      const currentValue = select.value;
      select.innerHTML = select === objectSelect
        ? '<option value="">Select an object</option>'
        : '<option value="">Select object</option>';
      options.forEach(({ id, label }) => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = label;
        select.appendChild(opt);
      });
      select.value = currentValue;
    });
  }

  async function loadSpatial() {
    const resp=await request('/spatial'), data=await resp.json();
    if(disposed)return;
    adopt(data);conflicted=false;populateObjectSelectors();updateControlStates();
  }

  function updateUnitsDisplay() {
    if (scaleCalibrated && metersPerUnit != null) {
      unitsDisplay.dataset.spatialUnits = 'meters';
      unitsDisplay.textContent = `Units: meters (measured scale: ${metersPerUnit.toFixed(6)} m/unit)`;
      calStatus.textContent = `Calibration: calibrated (${metersPerUnit.toFixed(6)} m/unit)`;
    } else {
      unitsDisplay.dataset.spatialUnits = 'reconstruction';
      unitsDisplay.textContent = 'Units: reconstruction (uncalibrated)';
    }
  }

  function getSelectedObject() {
    const id = objectSelect.value;
    return manifest.objects.find(o => o.id === id) || null;
  }

  function getCalPointA() {
    const id = calPointASelect.value;
    return manifest.objects.find(o => o.id === id) || null;
  }

  function getCalPointB() {
    const id = calPointBSelect.value;
    return manifest.objects.find(o => o.id === id) || null;
  }

  function updateSelectionDisplay() {
    const obj = getSelectedObject();
    if (obj) {
      const change=getEdits()[obj.id]||{};
      const pos=obj.center.map((value,index)=>value+(change.position?.[index]||0));
      if (scaleCalibrated && metersPerUnit != null) {
        const calibrated = pos.map(v => v * metersPerUnit);
        positionDisplay.textContent = `Selected: ${obj.id} pos=[${pos.join(', ')}] recon | [${calibrated.map(v => v.toFixed(3)).join(', ')}] m`;
      } else {
        positionDisplay.textContent = `Selected: ${obj.id} pos=[${pos.join(', ')}] reconstruction units`;
      }
      positionDisplay.dataset.spatialPosition = JSON.stringify(pos);
    } else {
      positionDisplay.textContent = 'Position: select an object';
      positionDisplay.dataset.spatialPosition = '';
    }
  }

  function updateControlStates() {
    const hasCalPoints = calPointASelect.value !== '' && calPointBSelect.value !== '' && calPointASelect.value !== calPointBSelect.value;
    const distanceValid = distanceInput.value !== '' && Number(distanceInput.value) > 0;
    const dirty = isDirty ? isDirty() : false;
    const blocked=!ready||conflicted||disposed||writeInProgress;

    saveScaleBtn.disabled = !hasCalPoints || !distanceValid || blocked || dirty;
    distanceInput.disabled = !hasCalPoints || blocked;
    exportBtn.disabled = dirty || blocked;
    calPointASelect.disabled = blocked;
    calPointBSelect.disabled = blocked;
    objectSelect.disabled = blocked;
    gpsBtn.disabled = blocked;
    reloadBtn.disabled = writeInProgress||disposed;
  }

  async function handleSaveScale() {
    if (writeInProgress||disposed||conflicted||!ready||isDirty?.()) return;
    const pointA = getCalPointA();
    const pointB = getCalPointB();
    const distanceM = Number(distanceInput.value);

    if (!pointA || !pointB) {
      status.textContent = 'Select two distinct objects for calibration.';
      status.dataset.spatialStatus = 'error';
      return;
    }
    if (pointA.id === pointB.id) {
      status.textContent = 'Calibration points must be different objects.';
      status.dataset.spatialStatus = 'error';
      return;
    }
    if (!Number.isFinite(distanceM) || distanceM <= 0) {
      status.textContent = 'Enter a valid positive distance in meters.';
      status.dataset.spatialStatus = 'error';
      return;
    }

    writeInProgress = true;
    updateControlStates();
    status.textContent = 'Saving calibration…';
    status.dataset.spatialStatus = 'saving';

    try {
      const putResp = await request('/spatial', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision,
          frameId,
          calibration: {
            pointA: pointA.center,
            pointB: pointB.center,
            distanceMeters: distanceM
          },
          geolocation
        }),
      });

      if (!putResp.ok) {
        const err = await putResp.json().catch(() => ({ error: `HTTP ${putResp.status}` }));
        throw new Error(err.error || `Calibration save failed (${putResp.status})`);
      }

      const putData = await putResp.json();
      if(disposed)return;
      adopt(putData);

      status.textContent = `Calibration saved. Scale: ${metersPerUnit.toFixed(6)} m/unit`;
      status.dataset.spatialStatus = 'success';
    } catch (e) {
      failed(e,'Calibration failed');
    } finally {
      writeInProgress = false;
      updateControlStates();
    }
  }

  async function handleGPS() {
    if (writeInProgress||disposed||conflicted||!ready) return;
    if (!window.isSecureContext) {
      status.textContent='Device location requires HTTPS or localhost. Indoor map positions remain available.';
      status.dataset.spatialStatus='error';return;
    }
    if (!navigator.geolocation) {
      gpsDisplay.textContent = 'GPS: not supported in this browser';
      gpsDisplay.style.color = '#888';
      gpsDisplay.dataset.spatialGps = 'unsupported';
      status.textContent='Device location is not supported in this browser.';
      return;
    }

    writeInProgress = true;
    updateControlStates();
    gpsDisplay.textContent = 'Requesting GPS…';
    gpsDisplay.style.color = '#fff';
    gpsDisplay.dataset.spatialGps = 'requesting';

    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          pos => resolve({ coords: pos.coords, timestamp: pos.timestamp }),
          err => reject(err),
          { timeout: 10000, enableHighAccuracy: true }
        );
      });

      const { coords, timestamp } = position;
      if(disposed)return;
      const lat = coords.latitude;
      const lon = coords.longitude;
      const acc = coords.accuracy;
      const alt = coords.altitude ?? null;

      if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(acc) || acc < 0) {
        throw new Error('Invalid GPS data received');
      }

      gpsDisplay.textContent = `GPS: ${lat.toFixed(5)}, ${lon.toFixed(5)} (acc: ${acc.toFixed(1)}m)`;
      gpsDisplay.style.color = '#afa';
      gpsDisplay.dataset.spatialGps = 'available';

      const putResp = await request('/spatial', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision,
          frameId,
            calibration:calibrationInput(calibration),
          geolocation: {
            latitude: lat,
            longitude: lon,
            accuracyMeters: acc,
            altitudeMeters: alt,
            capturedAt: new Date(timestamp).toISOString()
          }
        }),
      });

      if (!putResp.ok) {
        const err = await putResp.json().catch(() => ({ error: `HTTP ${putResp.status}` }));
        throw new Error(err.error || `GPS save failed (${putResp.status})`);
      }

      const putData = await putResp.json();
      if(disposed)return;
      adopt(putData);

      status.textContent = 'GPS saved.';
      status.dataset.spatialStatus = 'success';
    } catch (e) {
      if (typeof e.code==='number') {
        if (e.code === 1) {
          gpsDisplay.textContent = 'GPS: permission denied';
        } else if (e.code === 2) {
          gpsDisplay.textContent = 'GPS: position unavailable';
        } else if (e.code === 3) {
          gpsDisplay.textContent = 'GPS: request timed out';
        } else {
          gpsDisplay.textContent = `GPS: error (${e.message})`;
        }
        gpsDisplay.style.color = '#fbb';
        gpsDisplay.dataset.spatialGps = 'denied';
      } else {
        gpsDisplay.textContent = `GPS: error - ${e.message || e}`;
        gpsDisplay.style.color = '#fbb';
        gpsDisplay.dataset.spatialGps = 'error';
      }
      failed(e,'GPS failed');
    } finally {
      writeInProgress = false;
      updateControlStates();
    }
  }

  async function handleExport() {
    if (writeInProgress||disposed||conflicted||!ready||isDirty?.()) return;
    try {
      const resp = await request('/spatial-map');
      const data = await resp.json();
      if(disposed||isDirty?.())return;

      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `spatial-map-${frameId}-rev${revision}.json`;
      a.textContent = 'Download';
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);

      status.textContent = 'Spatial map downloaded (saved coordinates).';
      status.dataset.spatialStatus = 'success';
    } catch (e) {
      status.textContent = `Export failed: ${e.message || e}`;
      status.dataset.spatialStatus = 'error';
    }
  }

  async function handleReload() {
    if (writeInProgress||disposed) return;
    writeInProgress=true;updateControlStates();
    status.textContent = 'Reloading…';
    status.dataset.spatialStatus = 'loading';
    try{await loadSpatial();if(!disposed){status.textContent='Reloaded.';status.dataset.spatialStatus='success';}}
    catch(error){ready=false;failed(error,'Reload failed');}
    finally{writeInProgress=false;updateControlStates();}
  }

  // Event listeners
  objectSelect.onchange = updateSelectionDisplay;
  calPointASelect.onchange = updateControlStates;
  calPointBSelect.onchange = updateControlStates;
  distanceInput.oninput = updateControlStates;
  saveScaleBtn.onclick = handleSaveScale;
  gpsBtn.onclick = handleGPS;
  exportBtn.onclick = handleExport;
  reloadBtn.onclick = handleReload;

  // Initial load
  populateObjectSelectors();
  updateControlStates();
  await loadSpatial();

  return {
    refresh: async () => {
      if(disposed)return;
      populateObjectSelectors();updateSelectionDisplay();updateControlStates();
    },
    dispose: () => {
      disposed=true;
      container.innerHTML = '';
    }
  };
}
