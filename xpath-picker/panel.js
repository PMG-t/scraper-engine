(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const STORE_KEY='xpathMapper.entries.v1';
  let tabId=null,connected=false,lastState=null,entries=[],editingId=null,attachment=0,validationEpoch=0,validationTimer,verifiedXPath='',verifiedResult=null,panelPort=null,saving=false;
  function setConnected(value, text){
    connected=value;
    $('connection').className='connection '+(value?'ready':'error');
    $('connection').replaceChildren(el('span'),document.createTextNode(' '+text));
    $('togglePick').disabled=!value;
    $('validate').disabled=!value||!$('xpath').value.trim();
    updateSave();
  }
  async function send(type,data={}){
    if(tabId===null)throw new Error('Nessuna scheda attiva.');
    const reply=await chrome.tabs.sendMessage(tabId,{type:'mapper:'+type,...data},{frameId:0});
    if(!reply?.ok)throw new Error(reply?.error||'Pagina non disponibile.');
    return reply.result;
  }
  async function attach(){
    const seq=++attachment;
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if(seq!==attachment)return;
    const old=tabId;
    if(panelPort){panelPort.disconnect();panelPort=null;}
    if(old!==null&&old!==tab?.id)chrome.tabs.sendMessage(old,{type:'mapper:hide'},{frameId:0}).catch(()=>{});
    tabId=tab?.id??null;
    $('url').textContent=tab?.url||'—';
    $('url').title=tab?.url||'';
    lastState=null;resetValidation();renderState({picking:false,selected:[],candidates:[]});
    if(!tab?.id||!/^https?:/.test(tab.url||'')){setConnected(false,'Pagina non supportata');return;}
    try{
      let state;
      try{state=await send('get');}
      catch {
        // Existing tabs may need injection after extension installation/reload.
        await chrome.scripting.executeScript({target:{tabId:tab.id},files:['xpath.js','content.js']});
        state=await send('get');
      }
      if(seq!==attachment)return;
      panelPort=chrome.tabs.connect(tab.id,{name:'mapper:panel',frameId:0});
      panelPort.onDisconnect.addListener(()=>{void chrome.runtime.lastError;});
      setConnected(true,'Pagina collegata');
      renderState(state);
      if($('xpath').value.trim())validate();
      else if(state.candidates.length&&!editingId)setXPath(state.candidates[0].xpath);
    }catch(e){if(seq===attachment)setConnected(false,'Impossibile collegarsi alla pagina');}
  }
  function renderState(state){
    lastState=state;
    if(state.url){$('url').textContent=state.url;$('url').title=state.url;}
    const pick=$('togglePick');pick.classList.toggle('active',state.picking);
    pick.textContent=state.picking?'■ Termina selezione (Esc)':'⌖ Seleziona elementi';
    $('pickHint').textContent=state.picking?'Clicca per aggiungere o rimuovere elementi. Premi Esc per tornare alla navigazione.':'Attiva la selezione, poi clicca gli elementi della pagina.';
    $('selectionCount').textContent=state.selected.length;
    $('clear').disabled=!state.selected.length;
    const selected=$('selectedList');selected.replaceChildren();
    selected.className=state.selected.length?'list':'empty';
    if(!state.selected.length)selected.textContent='Nessun elemento selezionato.';
    state.selected.forEach((s,i)=>{
      const row=el('div','selected-item'), main=el('div','item-main');
      main.append(el('div','item-name','<'+s.tag+(s.id?' #'+s.id:'')+'>'),el('div','item-description',s.text||s.absolute));
      const b=el('button','remove','×');b.title='Rimuovi elemento';b.setAttribute('aria-label','Rimuovi elemento '+(i+1));
      b.addEventListener('click',()=>command('remove',{index:i},true));
      row.append(main,b);selected.append(row);
    });
    const list=$('candidateList');list.replaceChildren();list.className=state.candidates.length?'list':'empty';
    $('candidateCount').textContent=state.candidates.length?state.candidates.length+' alternative':'';
    if(!state.candidates.length)list.textContent=state.selected.length?'Nessun XPath compatibile.':'Seleziona almeno un elemento.';
    for(const c of state.candidates){
      const b=el('button','candidate'+(c.xpath===$('xpath').value?' chosen':''));b.dataset.xpath=c.xpath;
      const top=el('div','candidate-top');
      top.append(el('span','',c.kind),el('span','match-count '+(c.extra?'extra':'exact'),(c.selectedMatches??state.selected.length)+'/'+(c.selectedCount??state.selected.length)+' selezionati · '+c.extra+' extra'));
      b.append(top,el('code','',c.xpath));
      b.addEventListener('click',()=>{setXPath(c.xpath);renderState(lastState);});
      list.append(b);
    }
    updateSave();
  }
  function resetValidation(){
    ++validationEpoch;clearTimeout(validationTimer);verifiedXPath='';verifiedResult=null;
    $('validation').className='hint';$('validation').textContent=$('xpath').value.trim()?'XPath da verificare.':'Inserisci o scegli un XPath.';
    $('preview').hidden=true;$('samples').replaceChildren();updateSave();
  }
  function setXPath(xpath){$('xpath').value=xpath;for(const b of $('candidateList').querySelectorAll('button.candidate'))b.classList.toggle('chosen',b.dataset.xpath===xpath);resetValidation();$('validate').disabled=!connected||!xpath.trim();if(connected)validate();}
  async function validate(){
    const xpath=$('xpath').value.trim();const epoch=++validationEpoch, id=tabId;
    if(!connected||!xpath){resetValidation();return;}
    $('validation').className='hint';$('validation').textContent='Verifica…';
    $('preview').hidden=true;verifiedXPath='';verifiedResult=null;updateSave();
    try{
      const r=await send('validate',{xpath});
      if(epoch!==validationEpoch||id!==tabId)return;
      verifiedXPath=xpath;verifiedResult=r;
      const misses=r.selectedCount-r.selectedMatches,extra=r.count-r.selectedMatches;
      $('validation').className='hint '+(r.error||!r.count||misses?'invalid':r.selectedCount&&extra?'warning':'valid');
      $('validation').textContent=r.error||r.count+' elementi corrispondenti'+(r.selectedCount?' · '+r.selectedMatches+'/'+r.selectedCount+' selezionati · '+extra+' extra':'');
      $('samples').replaceChildren();
      for(const s of r.samples)$('samples').append(el('li','',s.text||'<'+s.tag+(s.id?' #'+s.id:'')+'>'));
      $('preview').hidden=!r.samples.length;
    } catch(e){if(epoch===validationEpoch){$('validation').className='hint invalid';$('validation').textContent='Pagina non disponibile. Ricollega la scheda.';}}
    updateSave();
  }
  function updateSave(){
    const xpath=$('xpath').value.trim();
    $('copyXPath').disabled=!xpath;
    $('save').disabled=saving||!connected||!xpath||!$('label').value.trim()||verifiedXPath!==xpath||!verifiedResult||!!verifiedResult.error||(!editingId&&(!verifiedResult.count||verifiedResult.selectedMatches!==verifiedResult.selectedCount));
  }
  function feedback(message,error=false){
    $('feedback').hidden=!message;$('feedback').textContent=message||'';$('feedback').className='feedback '+(error?'invalid':'valid');
  }
  async function command(type,data={},selectBest=false){
    try{
      const state=await send(type,data);renderState(state);
      if(selectBest){if(!editingId)setXPath(state.candidates[0]?.xpath||'');else if($('xpath').value.trim())validate();}
      return state;
    }catch(e){setConnected(false,'Pagina non disponibile');feedback('Aggiorna la connessione alla pagina.',true);}
  }
  function renderSaved(){
    $('savedCount').textContent=entries.length;
    $('export').disabled=!entries.length;$('copyJSON').disabled=!entries.length;
    const list=$('savedList');list.replaceChildren();list.className=entries.length?'list':'empty';
    if(!entries.length)list.textContent='Le mappature salvate appariranno qui.';
    const grouped=Map.groupBy?Map.groupBy(entries,e=>e.group):entries.reduce((m,e)=>(m.set(e.group,[...(m.get(e.group)||[]),e]),m),new Map());
    $('groups').replaceChildren();
    for(const [group,items] of grouped){
      if(group){const option=el('option');option.value=group;$('groups').append(option);}
      list.append(el('div','group-heading',group||'Senza gruppo'));
      for(const entry of items){
        const row=el('div','saved-item'), main=el('div','item-main');
        const xp=el('code','item-description',entry.xpath);xp.title=entry.xpath;
        main.append(el('div','item-name',entry.label),xp);
        const edit=el('button','text-button','Modifica');edit.addEventListener('click',()=>editEntry(entry));
        const remove=el('button','remove','×');remove.title='Elimina '+entry.label;remove.addEventListener('click',async()=>{
          if(!confirm('Eliminare '+(entry.group?entry.group+'.':'')+entry.label+'?'))return;
          try{const current=(await chrome.storage.local.get(STORE_KEY))[STORE_KEY]||[];await chrome.storage.local.set({[STORE_KEY]:current.filter(e=>e.id!==entry.id)});if(editingId===entry.id)exitEdit();}catch(e){feedback(e.message,true);}
        });
        row.append(main,edit,remove);list.append(row);
      }
    }
  }
  function editEntry(entry){
    editingId=entry.id;$('editorTitle').textContent='Modifica mappatura';$('cancelEdit').hidden=false;
    $('save').textContent='Salva modifiche';$('group').value=entry.group;$('label').value=entry.label;setXPath(entry.xpath);feedback('');
    $('xpath').scrollIntoView({block:'center',behavior:'smooth'});
  }
  function exitEdit(){
    editingId=null;$('editorTitle').textContent='Nuova mappatura';$('cancelEdit').hidden=true;$('save').textContent='Salva mappatura';
    $('label').value='';setXPath(lastState?.candidates[0]?.xpath||'');feedback('');
  }
  async function save(){
    if(saving)return;
    saving=true;updateSave();
    const xpath=$('xpath').value.trim(),group=$('group').value.trim().split('.').map(x=>x.trim()).join('.'),label=$('label').value.trim();
    try{
      const source=(await chrome.storage.local.get(STORE_KEY))[STORE_KEY]||[];
      const record={id:editingId||crypto.randomUUID(),group,label,xpath,url:lastState?.url||'',updatedAt:new Date().toISOString()};
      const next=editingId?source.map(x=>x.id===editingId?record:x):[...source,record];
      if(editingId&&!source.some(x=>x.id===editingId))throw new Error('Mappatura non più presente.');
      MapperConfig.toJSON(next);
      await chrome.storage.local.set({[STORE_KEY]:next});
      entries=next;renderSaved();
      editingId=null;$('editorTitle').textContent='Nuova mappatura';$('cancelEdit').hidden=true;$('save').textContent='Salva mappatura';
      $('label').value='';
      // Keep group and selection mode; each mapping starts with a clean selection.
      await command('clear',{},true);
      feedback('Mappatura salvata: '+(group?group+'.':'')+label);
      updateSave();
    }catch(e){feedback(e.message,true);}
    finally{saving=false;updateSave();}
  }
  function exportText(){return JSON.stringify(MapperConfig.toJSON(entries),null,2)+'\n';}
  $('togglePick').addEventListener('click',()=>command('pick',{enabled:!lastState?.picking}));
  $('clear').addEventListener('click',()=>command('clear',{},true));
  $('refresh').addEventListener('click',attach);
  $('validate').addEventListener('click',validate);
  $('copyXPath').addEventListener('click',async()=>{
    const xpath=$('xpath').value.trim();
    if(!xpath)return;
    try{await navigator.clipboard.writeText(xpath);feedback('XPath copiato.');}catch(e){feedback('Copia non riuscita: seleziona il testo dell’XPath.',true);}
  });
  $('xpath').addEventListener('input',()=>{resetValidation();$('validate').disabled=!connected||!$('xpath').value.trim();validationTimer=setTimeout(validate,250);if(lastState)renderState(lastState);});
  $('label').addEventListener('input',updateSave);
  $('save').addEventListener('click',save);
  $('cancelEdit').addEventListener('click',exitEdit);
  $('export').addEventListener('click',()=>{
    try{const url=URL.createObjectURL(new Blob([exportText()],{type:'application/json'}));const a=el('a');a.href=url;a.download='xpaths.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){feedback(e.message,true);}
  });
  $('copyJSON').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(exportText());feedback('JSON copiato.');}catch(e){feedback('Copia non riuscita: usa Esporta JSON.',true);}});
  chrome.runtime.onMessage.addListener((message,sender)=>{
    if(message.type==='mapper:state'&&sender.tab?.id===tabId&&sender.frameId===0){
      const previous=lastState?.selected?.map(x=>x.absolute).join('|');
      renderState(message.state);setConnected(true,'Pagina collegata');
      if(message.state.selected.map(x=>x.absolute).join('|')!==previous){
        if(!editingId)setXPath(message.state.candidates[0]?.xpath||'');else if($('xpath').value.trim())validate();
      }
    }
  });
  chrome.tabs.onActivated.addListener(attach);
  chrome.tabs.onUpdated.addListener((id,change)=>{if(id===tabId&&change.status==='complete')attach();});
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes[STORE_KEY]){entries=changes[STORE_KEY].newValue||[];renderSaved();}});
  window.addEventListener('pagehide',()=>{if(tabId!==null)chrome.tabs.sendMessage(tabId,{type:'mapper:hide'},{frameId:0}).catch(()=>{});});
  chrome.storage.local.get(STORE_KEY).then(r=>{entries=r[STORE_KEY]||[];renderSaved();});
  attach();
})();
