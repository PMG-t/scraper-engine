/* Runtime Context inspector: an isolated UI backed by typed server snapshots. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const labels={variables:'Variables',outputs:'Outputs',inputs:'Inputs',nodeInputs:'Node inputs',loop:'Loop',history:'History'};
const scopes={variables:'ctx.variables',outputs:'ctx.outputs',inputs:'ctx.inputs',nodeInputs:'ctx.node_inputs',loop:'ctx.loops / ctx.debug_loops',history:'ctx.history'};
let bridge,section='variables',data=null,selection=null,expanded=new Set(),draft=null,fetching=false,retry=false,hasBeenVisible=false,mutation=false,lastKnownRevision=-1;
const keys=(item,parent=[])=>[...parent,item.ref||item.nameKey||item.id||item.key].map(String);
const id=path=>JSON.stringify(path);
function roots(){return data?.sections?.[section]||[];}
function display(value){
 if(value.children)return value.type==='dict'?'{'+value.size+' chiavi}':value.type==='list'?'['+value.size+' elementi]':value.type+'('+value.size+')';
 if(value.type==='str')return JSON.stringify(value.value)+(value.truncated?' …':'');
 return value.text??JSON.stringify(value.value);
}
// Keep Python float spelling (including 1.0) and string keys intact when editing.
function jsonText(value,depth=0){
 const indent='  '.repeat(depth),childIndent=indent+'  ';
 if(value.children){
  if(value.type==='dict'){
   const stringKeys=value.children.every(c=>c.dictKey!==null&&c.dictKey!==undefined);
   if(!stringKeys){
    const pairs=value.children.map(c=>'['+JSON.stringify(c.label)+', '+jsonText(c.value,depth+1)+']');
    return '{"$type":"dict","items":['+pairs.join(', ')+']}';
   }
   const lines=value.children.map(c=>childIndent+JSON.stringify(c.dictKey)+': '+jsonText(c.value,depth+1));
   return lines.length?'{\n'+lines.join(',\n')+'\n'+indent+'}':'{}';
  }
  const lines=value.children.map(c=>childIndent+jsonText(c.value,depth+1));
  return lines.length?'[\n'+lines.join(',\n')+'\n'+indent+']':'[]';
 }
 if(value.type==='float'&&value.jsonSafe)return value.text;
 if(Object.hasOwn(value,'value'))return JSON.stringify(value.value);
 return JSON.stringify(value.text??null);
}
function colorJSON(text){return esc(text).replace(/(&quot;(?:\\.|(?!&quot;).)*?&quot;)(\s*:)?|\b(-?\d+(?:\.\d+)?)\b|\b(true|false|null)\b/g,(m,string,colon,num,bool)=>string?'<span class="'+(colon?'ctx-key':'ctx-string')+'">'+string+'</span>'+(colon||''):num?'<span class="ctx-number">'+num+'</span>':'<span class="ctx-bool">'+bool+'</span>');}
function normalizeChild(child,parentRef){return {...child,name:child.label,ref:parentRef&&child.suffix!==null&&child.suffix!==undefined?parentRef+child.suffix:null,mutable:false};}
function flatten(items,parents=[],parentRef=null,level=0,out=[]){
 for(const raw of items){
  const item=level?normalizeChild(raw,parentRef):raw;
  const path=keys(item,parents),token=id(path);
  out.push({item,path,token,level});
  if(item.value.children)flatten(item.value.children,path,item.ref,level+1,out);
 }
 return out;
}
function allRows(){return flatten(roots());}
function getSelected(){return allRows().find(r=>r.token===selection);}
function viewEditable(){
 const state=bridge?.getState()||{};
 if(!data?.editable||mutation||state.notebookBusy)return false;
 if(state.busy&&!state.paused&&!['browser:snapshot','picker:state'].includes(state.job))return false;
 return true;
}
function rootEditable(row){return viewEditable()&&section==='variables'&&row?.level===0&&row.item.mutable;}
function renderTabs(){
 $('ctxTabs').innerHTML=Object.entries(labels).map(([k,label])=>'<button class="tab '+(k===section?'active':'')+'" role="tab" aria-selected="'+(k===section)+'" data-ctx-tab="'+k+'">'+label+' <small>'+ (data?.sections?.counts?.[k]??data?.sections?.[k]?.length??0)+'</small></button>').join('');
 $('ctxTabs').querySelectorAll('[data-ctx-tab]').forEach(b=>b.onclick=()=>{section=b.dataset.ctxTab;selection=null;draft=null;expanded.clear();$('ctxFilter').value='';selectDefault();render();});
}
function selectDefault(){if(!getSelected())selection=allRows()[0]?.token||null;}
function matches(item,query){return !query||item.name?.toLowerCase().includes(query)||String(display(item.value)).toLowerCase().includes(query)||item.value.children?.some(c=>matches(normalizeChild(c,item.ref),query));}
function visibleRows(){
 const query=$('ctxFilter').value.trim().toLowerCase(),out=[];
 function visit(items,parents=[],parentRef=null,level=0,parentMatch=false){
  for(const raw of items){
   const item=level?normalizeChild(raw,parentRef):raw;
   if(!parentMatch&&!matches(item,query))continue;
   const path=keys(item,parents),token=id(path),opened=expanded.has(token)||!!query;
   out.push({item,path,token,level,opened});
   if(item.value.children&&opened)visit(item.value.children,path,item.ref,level+1,parentMatch||!!(query&&item.name.toLowerCase().includes(query)));
  }
 }
 visit(roots());return out;
}
function renderTree(){
 const rows=visibleRows();
 $('ctxTree').innerHTML=rows.length?rows.map(({item,token,level,opened})=>{
  const v=item.value,coll=!!v.children;
  return '<div class="ctx-row '+(selection===token?'selected':'')+'" data-ctx-row="'+esc(token)+'" role="treeitem" tabindex="0" aria-selected="'+(selection===token)+'" '+(coll?'aria-expanded="'+opened+'"':'')+'><div class="ctx-name" style="padding-left:'+Math.min(7,level)*12+'px"><button class="ctx-twisty '+(coll?'':'empty')+'" data-ctx-expand="'+esc(token)+'" tabindex="-1" aria-label="'+(opened?'Collassa':'Espandi')+'">'+(opened?'▾':'▸')+'</button><span title="'+esc(item.id||item.name)+'">'+esc(item.name)+'</span></div><div><span class="ctx-type '+(coll?'collection':v.type)+'">'+esc(v.type)+'</span></div><div class="ctx-value '+esc(v.type)+'" title="'+esc(display(v))+'">'+esc(display(v))+(v.truncated?' <span class="ctx-truncated">…</span>':'')+'</div></div>';
 }).join(''):'<div class="ctx-empty">'+(data?'Nessun valore in questa sezione.':'Caricamento context…')+'</div>';
 $('ctxTree').querySelectorAll('[data-ctx-row]').forEach(row=>{
  function choose(){selection=row.dataset.ctxRow;draft=null;renderTree();renderDetail();}
  row.onclick=choose;row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}};
 });
 $('ctxTree').querySelectorAll('[data-ctx-expand]').forEach(b=>b.onclick=e=>{e.stopPropagation();const k=b.dataset.ctxExpand;if(expanded.has(k))expanded.delete(k);else expanded.add(k);renderTree();});
 const total=data?.sections?.counts?.[section]??roots().length;
 $('ctxCount').textContent=roots().length+(total>roots().length?'/'+total:'')+' valori · '+rows.length+' righe · '+scopes[section];
}
function valueTypeOptions(){return ['str','int','float','bool','list','dict','set','tuple','frozenset','NoneType'].map(t=>'<option>'+t+'</option>').join('');}
function parseEdit(type,raw){
 if(type==='str')return raw;
 if(type==='NoneType')return null;
 let value;try{value=JSON.parse(raw);}catch{throw Error('Inserisci JSON valido.');}
 if(type==='int'&&!Number.isSafeInteger(value)||type==='float'&&!(typeof value==='number'&&Number.isFinite(value))||type==='bool'&&typeof value!=='boolean'||['list','set','tuple','frozenset'].includes(type)&&!Array.isArray(value)||type==='dict'&&(value===null||typeof value!=='object'||Array.isArray(value)))throw Error('Valore incompatibile con '+type+'.');
 return value;
}
function renderDetail(){
 const row=getSelected();
 if(draft?.op==='add'){
  $('ctxDetail').innerHTML='<div class="ctx-detail-head"><strong>Nuova variabile</strong><span class="spacer"></span></div><div class="ctx-edit-form"><label>Nome<input id="ctxEditName" placeholder="max_pages" value="'+esc(draft.name||'')+'"></label><label>Tipo<select id="ctxEditType">'+valueTypeOptions()+'</select></label><label>Valore<textarea id="ctxEditText" spellcheck="false">'+esc(draft.text||'')+'</textarea></label><div class="ctx-form-actions"><button class="btn small primary" id="ctxSave">Aggiungi</button><button class="btn small" id="ctxCancel">Annulla</button></div><div id="ctxEditError" class="ctx-error"></div></div>';
  $('ctxEditType').value=draft.type||'str';$('ctxEditType').onchange=()=>{$('ctxEditText').value=({str:'',int:'0',float:'0.0',bool:'true',list:'[]',dict:'{}',set:'[]',tuple:'[]',frozenset:'[]',NoneType:'null'})[$('ctxEditType').value];};
  $('ctxCancel').onclick=()=>{draft=null;renderDetail();};
  $('ctxSave').onclick=()=>{try{const name=$('ctxEditName').value.trim(),type=$('ctxEditType').value,text=$('ctxEditText').value;if(!name)throw Error('Inserisci il nome.');draft={...draft,name,type,text};parseEdit(type,text);mutate({op:'add',name,type,text:type==='NoneType'?'null':text,revision:draft.revision});}catch(e){$('ctxEditError').textContent=e.message;}};
  $('ctxSave').disabled=!viewEditable();return;
 }
 if(!row){$('ctxDetail').innerHTML='<div class="ctx-empty">Seleziona un valore per ispezionarlo.</div>';return;}
 const {item,level}=row,v=item.value,editable=rootEditable(row),canEdit=editable&&v.editable;
 const editing=draft?.op==='edit'&&draft.token===row.token;
 $('ctxDetail').innerHTML='<div class="ctx-detail-head"><div class="ctx-detail-title"><strong>'+esc(item.name)+'</strong><span class="ctx-type '+(v.children?'collection':v.type)+'">'+esc(v.type)+'</span></div><div class="ctx-ref mono">'+esc(item.ref||'Riferimento non indicizzabile')+'</div><div class="ctx-detail-buttons"><button class="btn small" id="ctxCopy">Copia</button><button class="btn small" id="ctxCopyRef" '+(item.ref?'':'disabled')+'>Riferimento</button><button class="btn small" id="ctxEdit" '+(canEdit?'':'disabled')+'>Modifica</button><button class="btn small danger" id="ctxDelete" '+(editable?'':'disabled')+'>Elimina</button></div></div><div class="ctx-detail-meta"><span>Tipo <b class="mono">'+esc(v.type)+'</b></span><span>'+ (v.size!==undefined?'Dimensione <b>'+v.size+'</b>':'Valore scalare')+'</span></div><div class="ctx-value-view"><div class="ctx-view-label">'+(editing?'Modifica valore':'Anteprima valore')+(v.truncated?' · parziale':'')+'</div>'+ (editing?'<textarea id="ctxEditText" spellcheck="false">'+esc(draft.text)+'</textarea><div class="ctx-form-actions"><button class="btn small primary" id="ctxSave">Salva</button><button class="btn small" id="ctxCancel">Annulla</button></div><div id="ctxEditError" class="ctx-error"></div>':'<pre>'+colorJSON(jsonText(v))+'</pre>')+'<p class="ctx-hint">'+(v.truncated?'Anteprima limitata: la modifica è disabilitata per non perdere dati.':!v.editable&&section==='variables'?'Oggetto non convertibile in JSON senza perdita di tipo.':v.type==='set'||v.type==='tuple'||v.type==='frozenset'?'Anteprima come array; il tipo Python viene preservato.':section==='variables'?'Modifica disponibile per le variabili principali.':'Sezione di sola lettura.')+'</p></div>';
 $('ctxCopy').onclick=()=>copy(jsonText(v));$('ctxCopyRef').onclick=()=>item.ref&&copy(item.ref);
 $('ctxEdit').onclick=()=>{if(canEdit){draft={op:'edit',token:row.token,revision:data.revision,text:v.type==='str'?v.value:jsonText(v)};renderDetail();$('ctxEditText').focus();}};
 $('ctxDelete').onclick=()=>{if(editable&&confirm('Eliminare '+item.name+' da ctx.variables?'))mutate({op:'delete',name:item.nameKey,revision:data.revision});};
 if(editing){
  $('ctxEditText').oninput=()=>{draft.text=$('ctxEditText').value;};
  $('ctxCancel').onclick=()=>{draft=null;renderDetail();};
  $('ctxSave').disabled=!canEdit;
  $('ctxSave').onclick=()=>{try{draft.text=$('ctxEditText').value;parseEdit(v.type,draft.text);mutate({op:'edit',name:item.nameKey,type:v.type,text:v.type==='NoneType'?'null':draft.text,revision:draft.revision});}catch(e){$('ctxEditError').textContent=e.message;}};
 }
}
function renderStatus(){
 const state=bridge?.getState()||{};
 const editable=viewEditable();
 $('ctxState').textContent=state.notebookBusy?'Notebook · cella in esecuzione':state.paused?'In pausa · '+(state.pausedNode||'Wait for Enter'):state.busy&&!['browser:snapshot','picker:state'].includes(state.job)?'Esecuzione · snapshot precedente':'Runtime fermo';
 $('ctxRevision').textContent=data?'rev '+data.revision:'—';
 $('ctxAdd').disabled=!editable||section!=='variables';
 $('ctxAdd').title='Aggiungi variabile';
 $('ctxFooter').textContent=data?.sections?.notice||(!editable?'Sola lettura · attendi la pausa o la fine del runtime.':section!=='variables'?'Sola lettura · modifica consentita solo in Variables.':'Modificabile · Run pipeline / Run until iniziano un nuovo contesto.');
 $('panelContext').classList.toggle('ctx-running',!editable);
}
function render(){selectDefault();renderTabs();renderTree();renderDetail();renderStatus();}
async function copy(text){try{await navigator.clipboard.writeText(text);bridge.notify('Copiato.');}catch{bridge.notify('Clipboard non disponibile.');}}
async function fetchSnapshot(force=false){
 if(!bridge||!bridge.visible())return;
 if(fetching){retry=true;return;}
 const state=bridge.getState();
 if(!force&&data&&state.contextRevision!==undefined&&state.contextRevision===data.revision&&lastKnownRevision===state.revision)return;
 fetching=true;
 try{
  const fresh=await bridge.request('context');
  if(!data||fresh.revision>=data.revision){
   const changed=!data||fresh.revision!==data.revision||fresh.editable!==data.editable||fresh.paused!==data.paused;
   data=fresh;lastKnownRevision=state.revision;
   if(changed){
    // Do not discard an in-progress editor when a background snapshot arrives.
    if(draft){renderTree();renderStatus();const save=$('ctxSave');if(save)save.disabled=!viewEditable();}
    else render();
   }else renderStatus();
  }
 }catch(e){if(force)bridge.notify(e.message);}
 finally{fetching=false;if(retry){retry=false;fetchSnapshot();}}
}
async function mutate(payload){
 if(mutation||!viewEditable())return;
 mutation=true;renderStatus();
 try{
  const fresh=await bridge.request('context/variables',payload);data=fresh;draft=null;
  if(payload.op==='add'){const row=allRows().find(r=>r.level===0&&r.item.nameKey===payload.name);if(row)selection=row.token;}
  else if(payload.op==='delete')selection=null;
  bridge.notify('Context aggiornato.');await bridge.refreshState().catch(()=>{});
 }catch(e){bridge.notify(e.message);if($('ctxEditError'))$('ctxEditError').textContent=e.message;retry=true;}
 finally{mutation=false;if(!draft)render();else{renderStatus();if($('ctxSave'))$('ctxSave').disabled=!viewEditable();}if(retry){retry=false;fetchSnapshot(true);}}
}
let stateSignature='';
function stateChanged(state){
 if(!bridge||!bridge.visible())return;
 const signature=JSON.stringify([state.busy,state.paused,state.job,state.pausedNode,state.notebookBusy]);
 if(signature!==stateSignature){stateSignature=signature;renderStatus();if(!draft)renderDetail();else if($('ctxSave'))$('ctxSave').disabled=!viewEditable();}
 if(!data||(state.contextRevision??0)!==data.revision||state.paused!==data.paused||state.busy!==data.busy)fetchSnapshot();
}
function layoutChanged(){
 if(!bridge)return;
 const visible=bridge.visible();
 if(visible&&!hasBeenVisible)fetchSnapshot(true);
 hasBeenVisible=visible;
}
function init(connection){
 bridge=connection;
 $('ctxFilter').oninput=renderTree;
 $('ctxExpand').onclick=()=>{expanded=new Set(allRows().filter(r=>r.item.value.children).map(r=>r.token));renderTree();};
 $('ctxCollapse').onclick=()=>{expanded.clear();renderTree();};
 $('ctxRefresh').onclick=()=>{if(draft&&!confirm('Annullare le modifiche in corso e aggiornare lo snapshot?'))return;draft=null;fetchSnapshot(true);renderDetail();};
 $('ctxAdd').onclick=()=>{if(viewEditable()&&section==='variables'){draft={op:'add',revision:data.revision,name:'',type:'str',text:''};renderDetail();$('ctxEditName').focus();}};
 render();layoutChanged();
}
window.StudioContext={init,stateChanged,layoutChanged};
})();
