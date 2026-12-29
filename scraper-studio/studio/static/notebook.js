/* Notebook document is independent of pipeline JSON. All execution is server-side. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KEY='scraperStudio.notebook.v1';
const editors=new Map();let lintTimer=null,lastContextRevision=-1;
let bridge, cells=[], serial=0, busy=false, active=null, accepted=false, home=null, side=true, sideWidth=390;
const newCell=(source='',kind='code')=>({id:'c'+(++serial),source,kind,outputs:[],count:null});
const byId=id=>cells.find(c=>c.id===id);
const codeCells=()=>cells.filter(c=>c.kind==='code');
function persist(){try{localStorage.setItem(KEY,JSON.stringify({cells:cells.map(({source,kind})=>({source,kind})),side,sideWidth}));}catch{}}
function readLocal(){
 try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');
  if(Array.isArray(saved?.cells)){cells=saved.cells.slice(0,200).map(c=>newCell(String(c.source??'').slice(0,250000),c.kind==='markdown'?'markdown':'code'));side=saved.side!==false;sideWidth=Number(saved.sideWidth)||390;}
 }catch{}
 if(!cells.length)cells=[newCell('# Ispeziona le variabili e gli output reali\nctx.variables')];
}
function message(text,error=false){$('nbMessage').textContent=text;$('nbMessage').classList.toggle('nb-error',error);}
function cellEl(id){return $('nbCells').querySelector('[data-cell="'+id+'"]');}
function destroyEditors(){
 if(lintTimer!==null){clearTimeout(lintTimer);lintTimer=null;}
 for(const {editor} of editors.values())editor.destroy();editors.clear();
}
function requestLint(){
 if(!$('notebookDialog').open||!editors.size)return;
 if(lintTimer!==null)clearTimeout(lintTimer);
 lintTimer=setTimeout(()=>{
  lintTimer=null;
  // Re-check visible cells, not 200 offscreen cells on every runtime event.
  for(const {editor,host} of editors.values()){
   const r=host.getBoundingClientRect?.(),dialog=$('notebookDialog').getBoundingClientRect?.();
   if(!r||!dialog||r.bottom>=dialog.top&&r.top<=dialog.bottom)editor.lint?.();
  }
 },350);
}
function previousCells(c){
 const result=[];let remaining=80000;
 for(let i=cells.indexOf(c)-1;i>=0&&result.length<32;i--){
  const other=cells[i];if(other.kind!=='code'||other.source.length>remaining)continue;
  result.unshift(other.source);remaining-=other.source.length;
 }
 return result;
}
function runShortcut(c,advance){
 if(busy)return;
 runCells([c]).then(ok=>{if(ok&&advance){const next=cells[cells.indexOf(c)+1];if(next)focusCell(next.id);else addCell(c.id);}});
}
function stateAllowed(state=bridge?.getState()||{}){return !state.notebookBusy&&(!state.busy||state.paused||['browser:snapshot','picker:state'].includes(state.job));}
function stateChanged(state){
 if(!bridge)return;
 $('nbStatus').textContent=state.notebookBusy||busy?'Cella in esecuzione':state.paused?'Pipeline in pausa · stesso runtime':state.busy&&!stateAllowed(state)?'Pipeline/Browser in esecuzione':'Runtime disponibile';
 const disabled=busy||!stateAllowed(state);
 $('nbRunAll').disabled=disabled||!codeCells().length;$('nbReset').disabled=disabled;
 $('nbAdd').disabled=$('nbAppend').disabled=$('nbLoad').disabled=busy;
 $('nbCells').querySelectorAll('[data-nb-run]').forEach(b=>b.disabled=disabled);
 $('nbCells').querySelectorAll('[data-nb-edit]').forEach(b=>b.disabled=busy);
 $('nbCells').querySelectorAll('textarea').forEach(t=>t.readOnly=busy);
 for(const {editor} of editors.values())editor.setReadOnly?.(busy);
 if(state.contextRevision!==undefined&&state.contextRevision!==lastContextRevision){
  lastContextRevision=state.contextRevision;requestLint();
 }
}
function outputMarkup(c){
 return c.outputs.map(o=>{
  const label=o.kind==='result'?'Out · '+(o.type||'value'):o.kind==='error'?(o.type||'Python error'):o.kind;
  let body='<pre class="'+(o.kind==='error'?'nb-error':'')+'">'+esc(o.text)+'</pre>';
  if(o.table?.columns?.length){
   const t=o.table;
   body='<table class="nb-table"><thead><tr>'+t.columns.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+t.rows.map(row=>'<tr>'+row.map(x=>'<td title="'+esc(x)+'">'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table><div class="tiny muted">'+t.rows.length+' / '+esc(t.total)+' righe</div><details><summary class="tiny muted">Rappresentazione Python</summary>'+body+'</details>';
  }
  return '<div class="nb-output-block"><div class="nb-output-label">'+esc(label)+'</div>'+body+'</div>';
 }).join('');
}
function updateOutput(c){
 const el=cellEl(c.id);if(!el)return;
 el.querySelector('.nb-output').innerHTML=outputMarkup(c);
 el.querySelector('.nb-prompt').textContent=c.id===active?'[*]':c.count===null?'[ ]':'['+c.count+']';
}
function paintEditor(el,c){
 const ta=el.querySelector('textarea'),mirror=el.querySelector('.nb-highlight');
 const rows=Math.max(1,Math.min(16,ta.value.split('\n').length));if(ta.rows!==rows)ta.rows=rows;
 if(c.kind==='code'){ta.classList.remove('nb-plain');mirror.innerHTML=bridge.highlight(ta.value)+'\n';mirror.scrollTop=ta.scrollTop;mirror.scrollLeft=ta.scrollLeft;}
 else{ta.classList.add('nb-plain');mirror.innerHTML='';}
}
function render(){
 destroyEditors();
 $('nbCells').innerHTML=cells.map((c,i)=>'<article class="nb-cell" data-cell="'+c.id+'"><div class="nb-cell-head"><span class="nb-prompt">'+(c.id===active?'[*]':c.count===null?'[ ]':'['+c.count+']')+'</span><select class="nb-cell-kind" data-nb-edit aria-label="Tipo di cella"><option value="code" '+(c.kind==='code'?'selected':'')+'>Python</option><option value="markdown" '+(c.kind==='markdown'?'selected':'')+'>Markdown</option></select>'+(c.kind==='code'?'<button class="btn small primary" data-nb-run title="Esegui cella (Ctrl+Enter)">▶ Run</button>':'')+'<span class="spacer"></span><button class="btn small" data-nb-edit data-move="-1" title="Sposta sopra" '+(i===0?'aria-disabled="true"':'')+'>↑</button><button class="btn small" data-nb-edit data-move="1" title="Sposta sotto" '+(i===cells.length-1?'aria-disabled="true"':'')+'>↓</button><button class="btn small" data-nb-edit data-add title="Aggiungi cella sotto">＋</button><button class="btn small" data-nb-edit data-delete title="Elimina cella">×</button></div><div class="nb-editor"><pre class="nb-highlight" aria-hidden="true"></pre><textarea aria-label="Contenuto cella '+(i+1)+'" spellcheck="false" wrap="off" rows="'+Math.max(1,Math.min(16,c.source.split('\n').length))+'">'+esc(c.source)+'</textarea></div><div class="nb-output">'+outputMarkup(c)+'</div></article>').join('');
 $('nbCells').querySelectorAll('[data-cell]').forEach(el=>{
  const c=byId(el.dataset.cell),ta=el.querySelector('textarea');
  const paint=()=>paintEditor(el,c);
  let modern=false;
  if(c.kind==='code'&&$('notebookDialog').open&&bridge.createEditor){
   const area=el.querySelector('.nb-editor'),host=document.createElement('div'),status=document.createElement('span');
   host.className='nb-ide-host';status.className='nb-ide-status';status.textContent='Python';
   const editor=bridge.createEditor(host,{
    value:c.source,notebook:true,readOnly:busy,
    onChange(value){c.source=value;persist();requestLint();},
    onRun:advance=>runShortcut(c,advance),
    report(text){status.textContent=text;status.title=text;},
    request:(action,code,cursor)=>bridge.analyze(action,code,cursor,previousCells(c))
   });
   if(editor){
    area.classList.add('nb-modern');area.replaceChildren(host);
    el.querySelector('.nb-cell-head').insertBefore(status,el.querySelector('.spacer'));
    editors.set(c.id,{editor,host});editor.refresh?.();
    host.addEventListener('focusin',()=>editor.lint?.());
    modern=true;
   }
  }
  if(!modern){
  if(c.kind==='code'){
   const status=document.createElement('span');status.className='nb-ide-status';status.textContent='Python · base editor';
   status.title='Esegui npm install && npm run build in scraper-studio per abilitare CodeMirror';
   el.querySelector('.nb-cell-head').insertBefore(status,el.querySelector('.spacer'));
  }
  ta.addEventListener('input',()=>{c.source=ta.value;paint();persist();});
  ta.addEventListener('scroll',paint);
  ta.addEventListener('keydown',e=>{
   if(e.key==='Enter'&&(e.ctrlKey||e.metaKey||e.shiftKey)&&c.kind==='code'){
    e.preventDefault();runShortcut(c,e.shiftKey);return;
   }
   if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey||busy||c.kind!=='code')return;
   let change=bridge.edit(ta.value,ta.selectionStart,ta.selectionEnd,e.key,e.shiftKey);
   if(!change&&e.key==='Tab'&&!e.shiftKey){const start=ta.selectionStart;change={insert:'    ',from:start,to:ta.selectionEnd,start:start+4,end:start+4};}
   if(!change&&e.key==='Enter'){const start=ta.selectionStart,line=ta.value.slice(0,start).split('\n').at(-1),indent=(line.match(/^\s*/)||[''])[0]+(line.trimEnd().endsWith(':')?'    ':'');const insert='\n'+indent;change={insert,from:start,to:ta.selectionEnd,start:start+insert.length,end:start+insert.length};}
   if(change){e.preventDefault();ta.setRangeText(change.insert,change.from,change.to,'end');ta.setSelectionRange(change.start,change.end);c.source=ta.value;paint();persist();}
  });
  paint();
  }
  const run=el.querySelector('[data-nb-run]');if(run)run.onclick=()=>runCells([c]);
  el.querySelector('.nb-cell-kind').onchange=e=>{c.kind=e.target.value;c.outputs=[];c.count=null;render();persist();};
  el.querySelector('[data-add]').onclick=()=>addCell(c.id);
  el.querySelector('[data-delete]').onclick=()=>{if(busy)return;cells=cells.filter(x=>x!==c);if(!cells.length)cells=[newCell()];render();persist();};
  el.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>{if(busy)return;const i=cells.indexOf(c),j=i+Number(b.dataset.move);if(j<0||j>=cells.length)return;[cells[i],cells[j]]=[cells[j],cells[i]];render();persist();focusCell(c.id);});
 });
 stateChanged(bridge.getState());
}
function focusCell(id){const el=cellEl(id),binding=editors.get(id);if(binding)binding.editor.focus?.();else el?.querySelector('textarea')?.focus();el?.scrollIntoView?.({block:'nearest'});}
function addCell(after){if(busy||cells.length>=200)return;const c=newCell(),index=after?cells.findIndex(x=>x.id===after)+1:cells.length;cells.splice(index,0,c);render();persist();focusCell(c.id);}
function trust(){if(accepted)return true;accepted=confirm('Il notebook esegue Python locale con accesso al computer e al browser attivo. Esegui solo codice che hai scritto o verificato. Continuare?');return accepted;}
async function runCells(list){
 if(busy||!stateAllowed()||!trust())return false;
 busy=true;let ok=true;stateChanged(bridge.getState());
 try{
  for(const c of list){
   if(c.kind!=='code')continue;
   active=c.id;c.outputs=[];updateOutput(c);message('Esecuzione cella…');
   try{
    const result=await bridge.request('execute',{source:c.source});
    c.count=result.executionCount;c.outputs=result.outputs||[];ok=result.ok;
   }catch(e){c.outputs=[{kind:'error',type:'Runtime',text:e.message}];ok=false;}
   active=null;updateOutput(c);
   if(!ok){message('Esecuzione interrotta: controlla l’output della cella.',true);break;}
  }
  if(ok)message('Esecuzione completata.');
  return ok;
 }finally{busy=false;active=null;stateChanged(bridge.getState());requestLint();}
}
async function resetNamespace(){
 if(busy||!stateAllowed()||!confirm('Azzera variabili locali e import del notebook? Il Context della pipeline rimane intatto.'))return;
 busy=true;stateChanged(bridge.getState());
 try{await bridge.request('reset',{});for(const c of cells){c.count=null;c.outputs=[];}render();message('Namespace azzerato.');}
 catch(e){message(e.message,true);}
 finally{busy=false;stateChanged(bridge.getState());}
}
function notebookJSON(){
 return {nbformat:4,nbformat_minor:5,metadata:{kernelspec:{name:'python3',language:'python',display_name:'Python 3'},language_info:{name:'python'}},cells:cells.map(c=>{
  const base={id:c.id,cell_type:c.kind,metadata:{},source:c.source};
  if(c.kind==='markdown')return base;
  return {...base,execution_count:c.count,outputs:c.outputs.map(o=>o.kind==='stdout'||o.kind==='stderr'?{output_type:'stream',name:o.kind,text:o.text}:o.kind==='error'?{output_type:'error',ename:o.type||'Error',evalue:o.text,traceback:[o.text]}:{output_type:'display_data',data:{'text/plain':o.text},metadata:{}})};
 })};
}
function save(){
 const url=URL.createObjectURL(new Blob([JSON.stringify(notebookJSON(),null,2)],{type:'application/json'})),a=document.createElement('a');
 a.href=url;a.download='scraper-studio.ipynb';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}
async function load(file){
 if(!file||busy)return;
 try{
  if(file.size>5_000_000)throw Error('Notebook troppo grande (massimo 5 MB).');
  const nb=JSON.parse(await file.text());
  if(nb.nbformat!==4||!Array.isArray(nb.cells)||nb.cells.length>200)throw Error('Notebook .ipynb versione 4, massimo 200 celle.');
  const next=nb.cells.filter(c=>['code','markdown','raw'].includes(c.cell_type)).map(c=>newCell((Array.isArray(c.source)?c.source.join(''):String(c.source??'')).slice(0,250000),c.cell_type==='code'?'code':'markdown'));
  if(!confirm('Sostituire le celle del notebook attuale? Il codice importato non verrà eseguito automaticamente.'))return;
  cells=next.length?next:[newCell()];accepted=false;render();persist();message('Notebook importato. Output precedenti non eseguiti né caricati.');
 }catch(e){message(e.message,true);}
}
function ownsContext(){return home!==null;}
function contextVisible(){return ownsContext()&&$('notebookDialog').open&&side;}
function setSide(value){
 side=value;$('nbSidebar').hidden=!side;$('nbSplitter').hidden=!side;$('nbLayout').classList.toggle('nb-no-side',!side);$('nbToggleContext').setAttribute('aria-pressed',String(side));bridge.syncLayout();for(const {editor} of editors.values())editor.refresh?.();persist();
}
function width(value){const max=Math.max(270,Math.min(850,$('nbLayout').clientWidth*.67));sideWidth=Math.max(270,Math.min(max,value));$('nbLayout').style.setProperty('--nb-side',sideWidth+'px');for(const {editor} of editors.values())editor.refresh?.();}
function open(){
 const dlg=$('notebookDialog');if(dlg.open)return;
 const panel=$('panelContext');home=panel.parentNode;$('nbContextHost').appendChild(panel);
 dlg.showModal();width(sideWidth);setSide(side);render();bridge.refreshState().catch(()=>{});
}
function restore(){
 destroyEditors();
 if(home){home.appendChild($('panelContext'));home=null;bridge.syncLayout();}
}
function init(connection){
 bridge=connection;readLocal();
 $('openNotebook').onclick=open;$('nbClose').onclick=()=>$('notebookDialog').close();
 $('notebookDialog').addEventListener('close',restore);
 $('nbAdd').onclick=$('nbAppend').onclick=()=>addCell();
 $('nbRunAll').onclick=()=>runCells(codeCells());
 $('nbReset').onclick=resetNamespace;$('nbSave').onclick=save;
 $('nbLoad').onclick=()=>$('nbFile').click();
 $('nbFile').onchange=e=>{load(e.target.files[0]);e.target.value='';};
 $('nbToggleContext').onclick=()=>setSide(!side);$('nbHideContext').onclick=()=>setSide(false);
 const split=$('nbSplitter');let start=null;
 split.addEventListener('pointerdown',e=>{e.preventDefault();start={x:e.clientX,width:sideWidth};split.setPointerCapture(e.pointerId);});
 split.addEventListener('pointermove',e=>{if(start)width(start.width+start.x-e.clientX);});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])split.addEventListener(type,()=>{start=null;persist();});
 split.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();width(sideWidth+(e.key==='ArrowLeft'?20:-20));persist();}});
 render();
}
window.StudioNotebook={init,stateChanged,contextVisible,ownsContext};
})();
