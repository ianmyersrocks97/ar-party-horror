export function mountRoomLocationPanel(container,{base,token,manifest,getEdits,isDirty}) {
  const root=document.createElement('section');root.style.cssText='padding:14px;background:#111c2a;color:#edf2fa;display:grid;gap:9px';
  root.setAttribute('aria-label','Location gameplay');
  const title=document.createElement('strong');title.textContent='Location gameplay';root.append(title);
  const note=document.createElement('p');note.textContent='Connect a phone with the native app to locate it in this room. Cues pause when room tracking is lost. Room distances use estimated map units; GPS zones use meters and reported GPS accuracy.';root.append(note);
  const status=document.createElement('div');status.setAttribute('role','status');status.dataset.locationStatus='loading';root.append(status);
  const form=document.createElement('fieldset');form.style.cssText='display:grid;gap:8px;min-width:0';const legend=document.createElement('legend');legend.textContent='Add a location cue';form.append(legend);root.append(form);
  const field=(label,control)=>{const wrap=document.createElement('label');wrap.style.cssText='display:grid;gap:4px';wrap.textContent=label;control.setAttribute('aria-label',label);wrap.append(control);form.append(wrap);return control;};
  const select=(label,options)=>{const c=field(label,document.createElement('select'));for(const [value,name] of options){const o=document.createElement('option');o.value=value;o.textContent=name;c.append(o);}return c;};
  const input=(label,type,value='')=>{const c=field(label,document.createElement('input'));c.type=type;c.value=value;if(type==='number')c.step='any';return c;};
  const mode=select('Location cue type',[['room','Room object proximity'],['geo','GPS area']]);
  const object=select('Location cue object',manifest.objects.map(o=>[o.id,o.label]));
  const label=input('Location cue name','text','Room cue');label.maxLength=80;
  const radius=input('Room cue radius (map units)','number','0.5');radius.min='0.01';
  const latitude=input('GPS cue latitude','number'),longitude=input('GPS cue longitude','number');
  const geoRadius=input('GPS cue radius (meters)','number','50'),accuracy=input('GPS maximum error (meters)','number','15');
  const add=document.createElement('button');add.type='button';add.textContent='Save location cue';form.append(add);
  const list=document.createElement('div');list.dataset.locationTriggers='';root.append(list);
  const phones=document.createElement('div');phones.dataset.locationPhones='';root.append(phones);
  const events=document.createElement('div');events.dataset.locationEvents='';root.append(events);
  const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Reload location cues';root.append(refresh);
  container.append(root);
  let documentState=null,disposed=false,writing=false,timer=null,loadGeneration=0;
  const url=base.replace(/\/room\/?$/,'')+'/tracking';
  const request=async(path='',options={})=>{const response=await fetch(url+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers},cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Location request failed.');return data;};
  function changeMode(){for(const c of [object,radius])c.parentElement.hidden=mode.value!=='room';for(const c of [latitude,longitude,geoRadius,accuracy])c.parentElement.hidden=mode.value!=='geo';}
  mode.onchange=changeMode;changeMode();
  function render(data){
    documentState=data;
    if(!writing){status.textContent=data.localizationAvailable?'Room is ready for phone localization.':'Visual localization data is unavailable for this map.';status.dataset.locationStatus=data.localizationAvailable?'ready':'unavailable';}
    list.replaceChildren();
    for(const cue of data.triggers){const row=document.createElement('div');row.style.cssText='display:flex;gap:10px;align-items:center';const text=document.createElement('span');text.textContent=cue.label+' — '+(cue.kind==='room'?cue.radius+' map units':cue.radiusMeters+' m GPS area');row.append(text);const remove=document.createElement('button');remove.type='button';remove.textContent='Remove '+cue.label;remove.onclick=()=>save(data.triggers.filter(t=>t.id!==cue.id));row.append(remove);list.append(row);}
    phones.replaceChildren();
    for(const phone of data.trackers){const row=document.createElement('div');row.textContent=phone.name+': '+phone.status+(phone.position?' ('+phone.position.map(v=>v.toFixed(2)).join(', ')+')':'');phones.append(row);}
    if(!data.trackers.length)phones.textContent='No phones are tracking this room.';
    events.replaceChildren();for(const cue of data.events.slice(-5)){const row=document.createElement('div');row.textContent='Cue: '+cue.label;events.append(row);}
  }
  async function load(){if(disposed||writing)return;const generation=++loadGeneration;try{const data=await request();if(!disposed&&generation===loadGeneration)render(data);}catch(error){if(!disposed&&generation===loadGeneration){status.textContent=error.message;status.dataset.locationStatus='error';}}}
  async function save(triggers){if(disposed||writing||!documentState)return;writing=true;loadGeneration++;add.disabled=true;try{const saved=await request('/triggers',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:1,frameId:documentState.frameId,revision:documentState.revision,triggers})});documentState={...documentState,...saved};status.textContent='Location cues saved to PC.';status.dataset.locationStatus='saved';render(documentState);}catch(error){status.textContent=error.message;status.dataset.locationStatus='error';}finally{writing=false;add.disabled=false;}}
  add.onclick=()=>{
    if(isDirty()){status.textContent='Save object changes before adding a location cue.';return;}
    if(!documentState)return;
    const common={id:crypto.randomUUID(),label:label.value.trim(),event:'locationCue',enabled:true,cooldownMs:10000};
    if(!common.label){status.textContent='Enter a location cue name.';return;}
    if(mode.value==='room'){
      const source=manifest.objects.find(o=>o.id===object.value),change=getEdits()[object.value]||{};
      if(!source||change.hidden){status.textContent='Choose a visible room object.';return;}
      const r=Number(radius.value);if(!Number.isFinite(r)||r<=0){status.textContent='Enter a positive room radius.';return;}
      save([...documentState.triggers,{...common,kind:'room',center:source.center.map((v,i)=>v+(change.position||[0,0,0])[i]),radius:r,exitPadding:r*.2}]);
    }else{
      if(!latitude.value||!longitude.value){status.textContent='Enter the actual GPS coordinates for this cue.';return;}
      save([...documentState.triggers,{...common,kind:'geo',latitude:Number(latitude.value),longitude:Number(longitude.value),radiusMeters:Number(geoRadius.value),maxAccuracyMeters:Number(accuracy.value),exitPaddingMeters:5}]);
    }
  };
  refresh.onclick=load;
  const poll=async()=>{await load();if(!disposed)timer=setTimeout(poll,1500);};poll();
  return {dispose(){disposed=true;clearTimeout(timer);root.remove();}};
}
