
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name)=>'<svg class="ui" aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const THEME_KEY='scraperStudio.theme.v1';
let theme='dark';
function setTheme(value){
 theme=value==='light'?'light':'dark';
 document.documentElement.dataset.theme=theme;
 const b=$('themeToggle');
 b.innerHTML=icon(theme==='light'?'moon':'sun');
 b.title=theme==='light'?'Passa al tema scuro':'Passa al tema chiaro';
 b.setAttribute('aria-label',b.title);
 b.setAttribute('aria-pressed',String(theme==='light'));
 try{localStorage.setItem(THEME_KEY,theme);}catch{}
 window.StudioPythonEditor?.themeAll?.(theme);
}
try{theme=localStorage.getItem(THEME_KEY)||'dark';}catch{}
setTheme(theme);
$('themeToggle').onclick=()=>setTheme(theme==='light'?'dark':'light');
const types={
 open:{name:'Open page',category:'Navigation',icon:'globe',color:'flow',output:'str'},
 read:{name:'Read',category:'Extract',icon:'read',color:'read',output:'list[str]'},
 click:{name:'Click',category:'Interaction',icon:'click',color:'interact',output:'None'},
 write:{name:'Write',category:'Interaction',icon:'write',color:'interact',output:'None'},
 scroll:{name:'Scroll',category:'Interaction',icon:'scroll',color:'interact',output:'None'},
 wait:{name:'Wait',category:'Interaction',icon:'clock',color:'interact',output:'None'},
 wait_enter:{name:'Wait for Enter',category:'Interaction',icon:'clock',color:'interact',output:'None'},
 key:{name:'Key press',category:'Interaction',icon:'write',color:'interact',output:'None'},
 hover:{name:'Hover',category:'Interaction',icon:'target',color:'interact',output:'None'},
 python:{name:'Python',category:'Control & logic',icon:'code',color:'code',output:'any'},
 procedure:{name:'Procedure',category:'Control & logic',icon:'box',color:'flow',output:'any'},
 iterated:{name:'Iterated',category:'Control & logic',icon:'loop',color:'code',output:'dict'},
 if:{name:'If / Else',category:'Control flow',icon:'box',color:'interact',output:'bool'},
 while:{name:'While',category:'Control flow',icon:'loop',color:'code',output:'dict'},
 foreach:{name:'For Each',category:'Control flow',icon:'loop',color:'code',output:'dict'},
 break:{name:'Break',category:'Control flow',icon:'arrow',color:'interact',output:'None'},
 continue:{name:'Continue',category:'Control flow',icon:'loop',color:'interact',output:'None'},
 end:{name:'End',category:'Control flow',icon:'check',color:'read',output:'list'}

};

let counter=6,chosen='node_03',tab='config',resultTab='table',picking=false,picked=[],zoom=.88,pan={x:22,y:16},armed=null,drag=null,preset='pagination',executionHistory={},logEntries=[],resultByNode={},rawByNode={};
const branchPorts=n=>n.type==='if'?['true','false']:['while','foreach','iterated'].includes(n.type)?['body','done']:['end','break','continue'].includes(n.type)?[]:['out'];
const isBranch=n=>branchPorts(n).length===2;
function makeNode(id,type,name,x,y,extra={}){
 let input=type==='open'?[{name:'url',type:'str',source:'manual',value:'/fixtures/catalog.html'}]:type==='python'?[{name:'items',type:'list',source:'manual',value:'[]'}]:type==='foreach'||type==='iterated'?[{name:'items',type:'list',source:'manual',value:'["Field Notes","Atlas desk lamp"]'},{name:'xpath',type:'str',source:'manual',value:"//h2[@class='product-title']"}]:type==='if'||type==='while'?[{name:'condition',type:'bool',source:'manual',value:'True'},{name:'xpath',type:'str',source:'manual',value:"//h2[@class='product-title']"}]:['end','break','continue','procedure','iterated','wait_enter'].includes(type)?[]:type==='wait'?[{name:'seconds',type:'float',source:'manual',value:'1'}]:[{name:'xpath',type:'str',source:'manual',value:"//h2[@class='product-title']"}];
 if(type==='write')input.push({name:'content',type:'str',source:'manual',value:''});
 if(type==='key')input.push({name:'key',type:'str',source:'manual',value:'ENTER'});
 if(type==='scroll')input.push({name:'times',type:'int',source:'manual',value:'1'});
 return {id,type,name,x,y,xpath:"//h2[@class='product-title']",multiple:true,safe:true,attribute:'text',url:'/fixtures/catalog.html',input,output:[{name:'result',type:types[type].output,source:'operation',value:''}],preInput:'def pre_input(inputs):\n    return inputs',preOutput:'def pre_output(result):\n    return result',python:'def run(inputs):\n    return inputs',conditionMode:'xpath',conditionCode:'def condition(ctx, inputs):\n    return bool(ctx.driver.find_elements("xpath", inputs["xpath"]))',sourceMode:type==='iterated'?'range':'input',iterableCode:'def iterable(ctx, inputs):\n    return inputs["items"]',loopVariable:'item',maxIterations:100,times:3,loopTarget:'',collectFrom:'',...extra};
}
let nodes=[],links=[],entryId=null,scopeStack=[],projectInputs={},xpathConfig={},pythonModules={files:[],roots:[],packages:[],env:[]},loading=false,rootName='catalog_scraper';
const edge=(from,to,fromPort='out',kind='control')=>({from,to,fromPort,kind});
function loadPreset(name){
 preset=name;$('flowPreset').value=name;counter=6;scopeStack=[];groups=[];resetGroupingSelection();entryId='node_01';rootName='catalog_scraper';projectInputs={};pythonModules={files:[],roots:[],packages:[],env:[]};lastImportedFiles=[];updateModuleCount();trustAccepted=false;executionHistory={};resultByNode={};rawByNode={};logEntries=[];
 const open=makeNode('node_01','open','open_catalog',20,10),read=makeNode('node_02','read','read_products',20,145),next=makeNode('node_04','click','next_page',276,145,{xpath:"//button[@aria-label='Next page']",multiple:false,safe:false}),end=makeNode('node_05','end','end',276,290,{collectFrom:'node_02'});
 if(name==='pagination'){
  nodes=[open,read,makeNode('node_03','if','has_next_page',20,290,{conditionMode:'xpath_enabled',xpath:"//button[@aria-label='Next page']",conditionCode:'def condition(ctx, inputs):\n    return any(e.is_enabled() for e in\n               ctx.driver.find_elements("xpath", inputs["xpath"]))'}),next,end];
  links=[edge('node_01','node_02'),edge('node_02','node_03'),edge('node_03','node_04','true'),edge('node_04','node_02'),edge('node_03','node_05','false')];
 }else if(name==='while'){
  nodes=[open,makeNode('node_03','while','while_page_available',20,145,{conditionMode:'pages',conditionCode:'def condition(ctx, inputs):\n    return ctx.page_available',maxIterations:10}),{...read,x:276,y:10},{...next,x:276,y:145},{...end,x:20,y:290}];
  links=[edge('node_01','node_03'),edge('node_03','node_02','body'),edge('node_02','node_04'),edge('node_04','node_03'),edge('node_03','node_05','done')];
 }else{
  nodes=[open,read,makeNode('node_03','foreach','for_each_product',20,290,{sourceMode:'input',input:[{name:'items',type:'list[str]',source:'node_02.output',value:''}],loopVariable:'product',maxIterations:100}),makeNode('node_04','python','normalize_product',276,145,{input:[{name:'product',type:'str',source:'loop.item',value:''},{name:'index',type:'int',source:'loop.index',value:''}],python:'def run(inputs):\n    return {"title": inputs["product"], "index": inputs["index"]}',output:[{name:'result',type:'dict',source:'operation',value:''}]}),{...end,collectFrom:'node_04'}];
  links=[edge('node_01','node_02'),edge('node_02','node_03'),edge('node_02','node_03','out','data'),edge('node_03','node_04','body'),edge('node_04','node_03'),edge('node_03','node_05','done')];
 }
 // Keep node operation inputs consistent with the authored target.
 nodes.forEach(n=>{const f=n.input.find(f=>f.name==='xpath');if(f)f.value=n.xpath});
 chosen='node_03';tab='config';resultTab='table';$('address').value='/fixtures/catalog.html';renderScope();renderLogs();persistLater();
}
const selected=()=>nodes.find(n=>n.id===chosen);
const token=document.querySelector('meta[name=studio-token]').content;
let apiState={busy:false,browser:{connected:false},picker:{active:false,selected:[],candidates:[]},revision:-1},pending=false,backgroundJob=null,renderRevision=-1,liveImage='',lastSync=0,trustAccepted=false,saveTimer;
async function api(path,body){
 const opt={headers:{'X-Studio-Token':token}};
 if(body!==undefined){opt.method='POST';opt.headers['Content-Type']='application/json';opt.body=JSON.stringify(body);}
 const response=await fetch('/api/'+path,opt);let data;try{data=await response.json()}catch{data={detail:response.statusText}}
 if(!response.ok){const error=Error(typeof data.detail==='string'?data.detail:JSON.stringify(data.detail||data));error.status=response.status;throw error;}
 return data;
}
function persistLater(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>{if(loading)return;try{localStorage.setItem('scraperStudio.project.v1',JSON.stringify(exportProject()));}catch{}},350);}
function graphHere(){return {name:scopeStack.length?scopeStack.at(-1).owner.name:rootName,entry:getEntry()?.id||null,nodes,links,groups};}
function syncScope(){if(scopeStack.length)scopeStack.at(-1).owner.subgraph=graphHere();}
function exportProject(){syncScope();let g=scopeStack.length?{name:rootName,nodes:scopeStack[0].nodes,links:scopeStack[0].links,groups:scopeStack[0].groups,entry:scopeStack[0].entryId||findEntry(scopeStack[0].nodes,scopeStack[0].links)?.id||null}:graphHere();return {format:'scraper-studio',version:1,...g,inputs:projectInputs,xpaths:xpathConfig,pythonModules};}
function openProcedure(n){
 if(!n.subgraph)n.subgraph={name:n.name,nodes:[],links:[],entry:null};
 syncScope();scopeStack.push({owner:n,nodes,links,groups,entryId,chosen});nodes=n.subgraph.nodes;links=n.subgraph.links;groups=n.subgraph.groups||[];resetGroupingSelection();entryId=n.subgraph.entry;chosen=nodes[0]?.id;tab='config';renderScope();
}
function renderScope(){ if(chosen){const g=collapsedGroup(chosen);if(g){chosen=null;chosenGroup=g.id;multiSelected=new Set(g.members);}}$('projectName').textContent=rootName;$('projectName').title=rootName;$('parentGraph').hidden=!scopeStack.length;$('graphName').textContent=scopeStack.length?scopeStack.at(-1).owner.name:'main';$('entryLabel').textContent=' / Procedure';renderNodes();renderInspector();renderResult();requestAnimationFrame(fit);}
function exitProcedure(){if(!scopeStack.length)return;syncScope();const p=scopeStack.pop();nodes=p.nodes;links=p.links;groups=p.groups||[];resetGroupingSelection();entryId=p.entryId;chosen=p.chosen;renderScope();}
$('parentGraph').onclick=exitProcedure;
function allNodes(graph){return (graph.nodes||[]).flatMap(n=>[n,...(n.subgraph?allNodes(n.subgraph):[])]);}
function validateGraphShape(graph,depth=0,allIds=new Set()){
  if(depth>12||!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.links))throw Error('Pipeline JSON non valida.');
  const ids=new Set();
  for(const n of graph.nodes){
   if(!n||typeof n.id!=='string'||!/^[A-Za-z0-9_-]+$/.test(n.id)||allIds.has(n.id)||!Object.hasOwn(types,n.type))throw Error('ID o tipo nodo non valido.');
   ids.add(n.id);allIds.add(n.id);n.x=Number.isFinite(Number(n.x))?Number(n.x):0;n.y=Number.isFinite(Number(n.y))?Number(n.y):0;n.status='';
   n.input=Array.isArray(n.input)?n.input.filter(f=>f&&typeof f==='object'):[];n.output=Array.isArray(n.output)?n.output.filter(f=>f&&typeof f==='object'):[];n.name=String(n.name||n.id);
   if(n.subgraph)validateGraphShape(n.subgraph,depth+1,allIds);
  }
  for(const l of graph.links)if(!l||!ids.has(l.from)||!ids.has(l.to)||!['control','data'].includes(l.kind))throw Error('Collegamento non valido.');
  if(graph.entry!=null&&!ids.has(graph.entry))throw Error('Entry node non valido.');
  validateGroups(graph);
 }
function hydrate(g){
 validateGraphShape(g);
 const modules=normalizeModules(g.pythonModules);
 loading=true;$('flowPreset').value='';scopeStack=[];nodes=g.nodes;links=g.links;groups=g.groups||[];resetGroupingSelection();entryId=g.entry||null;rootName=g.name||'pipeline';projectInputs=g.inputs||{};xpathConfig=g.xpaths||{};pythonModules=modules;lastImportedFiles=[];updateModuleCount();counter=Math.max(0,...allNodes(g).map(n=>Number(String(n.id).replace(/^node_/,''))||0))+1;chosen=nodes[0]?.id;tab='config';resultTab='table';trustAccepted=false;renderScope();loading=false;persistLater();
}

const opIcon=t=>'<span class="operation-icon '+types[t].color+'">'+icon(types[t].icon)+'</span>';
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,2800);}
function renderPalette(){
 const query=$('searchNodes').value.toLowerCase(),groups=[['Navigation',['open']],['Extract',['read']],['Interaction',['click','write','scroll','hover','key','wait','wait_enter']],['Control flow',['if','while','foreach','break','continue','end']],['Custom logic',['python','procedure','iterated']]];
 $('palette').innerHTML=groups.map(([group,keys])=>{let k=keys.filter(t=>types[t].name.toLowerCase().includes(query));return k.length?'<div class="palette-group"><h3>'+group+'</h3>'+k.map(t=>'<button class="palette-item" data-add="'+t+'" draggable="true">'+opIcon(t)+'<span class="label">'+types[t].name+'</span><span class="plus">+</span></button>').join('')+'</div>':''}).join('');
 document.querySelectorAll('[data-add]').forEach(b=>{b.onclick=()=>addNode(b.dataset.add);b.ondragstart=e=>e.dataTransfer.setData('text/plain',b.dataset.add)});
}
function nodeParam(n){
 if(n.type==='open')return ['URL',n.url];
 if(n.type==='read')return ['Target',n.xpath];
 if(n.type==='python')return ['Input',n.input[0]?.source||'manual'];
 if(n.type==='if'||n.type==='while')return ['Condition',n.conditionMode==='xpath'?'XPath exists':n.conditionMode==='xpath_enabled'?'XPath enabled':n.conditionMode==='pages'?'Page available':n.conditionMode==='input'?'Input is truthy':'Python'];
 if(n.type==='foreach')return ['Iterable',n.sourceMode==='xpath'?'Selenium elements':n.sourceMode==='range'?'range('+n.times+')':n.sourceMode==='python'?'Python iterable':n.input[0]?.source||'Input list'];
 if(n.type==='end')return ['Collect',nodes.find(x=>x.id===n.collectFrom)?.name||'Run results'];
 if(n.type==='break'||n.type==='continue')return ['Loop',n.loopTarget||'Current loop'];
 if(n.type==='procedure')return ['Body','Nested workflow'];
 if(n.type==='iterated')return ['Iterations',n.times||'3'];
 if(n.type==='wait')return ['Seconds',n.seconds||'1'];
 if(n.type==='wait_enter')return ['Resume','Manual'];
 return ['Target',n.xpath];
}
/* Composite groups are presentation-only. Every port resolves to an atomic node. */
let groups=[],multiSelected=new Set(),chosenGroup=null;
function groupById(id){return groups.find(g=>g.id===id);}
function groupMembers(g){return nodes.filter(n=>g.members.includes(n.id));}
function validateGroups(graph){
 const ids=new Set(graph.nodes.map(n=>n.id)),seen=new Set(),valid=[];
 for(const raw of Array.isArray(graph.groups)?graph.groups:[]){
  if(!raw||typeof raw.id!=='string'||!/^macro_[A-Za-z0-9_-]+$/.test(raw.id)||seen.has(raw.id)||ids.has(raw.id)||!Array.isArray(raw.members))throw Error('Macro-nodo non valido.');
  const members=[...new Set(raw.members)];
  if(!members.length||members.some(id=>!ids.has(id)))throw Error('Macro-nodo con nodi mancanti.');
  const set=new Set(members);
  for(const g of valid){const intersect=g.members.filter(id=>set.has(id)).length;if(intersect&&intersect!==members.length&&intersect!==g.members.length||intersect===members.length&&intersect===g.members.length)throw Error('I macro-nodi non possono sovrapporsi.');}
  seen.add(raw.id);valid.push({id:raw.id,name:String(raw.name||'Macro'),members,entry:members.includes(raw.entry)?raw.entry:null,collapsed:raw.collapsed!==false});
 }
 graph.groups=valid;
}
// Arm on the first *press*, not on click/dblclick (which fire after release).
// Native mousedown.detail is a second, independent source for mouse/trackpad.
const DOUBLE_CLICK_MS=750,DOUBLE_CLICK_DISTANCE=64,BACKGROUND_CLICK_SLOP=12;
let backgroundClick=null,backgroundClickTimer=null;
function cancelBackgroundClick(){
 if(backgroundClickTimer!==null)clearTimeout(backgroundClickTimer);
 backgroundClickTimer=null;backgroundClick=null;
}
function commitBackgroundClick(){
 const click=backgroundClick;cancelBackgroundClick();
 if(click?.clear)applySelection(new Set());
}
function canvasEventTime(e){return Number.isFinite(e.timeStamp)?e.timeStamp:Date.now();}
function armBackgroundPress(e){
 cancelBackgroundClick();
 backgroundClick={x:e.clientX,y:e.clientY,time:canvasEventTime(e),clear:false};
}
function rememberBackgroundClick(active,e){
 if(active.moved){cancelBackgroundClick();return;}
 if(!backgroundClick)armBackgroundPress(e);
 Object.assign(backgroundClick,{x:e.clientX,y:e.clientY,time:canvasEventTime(e),clear:active.clear});
 clearTimeout(backgroundClickTimer);
 backgroundClickTimer=setTimeout(commitBackgroundClick,DOUBLE_CLICK_MS);
}
function takeBackgroundDoubleClick(e){
 const previous=backgroundClick,elapsed=previous?canvasEventTime(e)-previous.time:Infinity;
 const isDouble=!!previous&&elapsed>=0&&elapsed<=DOUBLE_CLICK_MS&&Math.hypot(e.clientX-previous.x,e.clientY-previous.y)<=DOUBLE_CLICK_DISTANCE;
 cancelBackgroundClick();
 return isDouble;
}
// Optional diagnostic: captures only canvas event metadata, never page data.
let canvasTrace=null;
window.scraperStudioCanvasDebug=(enable=true)=>{
 if(enable&&canvasTrace===null)canvasTrace=[];
 if(!enable){const trace=canvasTrace||[];canvasTrace=null;return trace;}
 return canvasTrace.slice();
};
function traceCanvas(e,phase=e.type){
 if(!canvasTrace)return;
 canvasTrace.push({phase,t:Math.round(canvasEventTime(e)),detail:e.detail,button:e.button,buttons:e.buttons,pointerType:e.pointerType,x:e.clientX,y:e.clientY,shift:!!e.shiftKey,drag:drag?.kind||null,armed:!!backgroundClick});
 if(canvasTrace.length>80)canvasTrace.shift();
}
function resetGroupingSelection(){cancelBackgroundClick();multiSelected.clear();chosenGroup=null;}
// Selection always refers to atomic nodes. A visible collapsed macro is
// selected/moved/deleted as a unit, never as a second copy of its members.
function selectionIds(){
 const ids=new Set(multiSelected);
 if(chosen)ids.add(chosen);
 const g=groupById(chosenGroup);if(g)g.members.forEach(id=>ids.add(id));
 return new Set(nodes.filter(n=>ids.has(n.id)).map(n=>n.id));
}
function paintSelection(ids,primary=null,groupId=null){
 document.querySelectorAll('.node').forEach(el=>{
  const g=groupById(el.dataset.macroId),included=g?g.members.every(id=>ids.has(id)):ids.has(el.dataset.node);
  el.classList.toggle('selected',g?groupId===g.id:primary===el.dataset.node);
  el.classList.toggle('multi-selected',included&&!(primary===el.dataset.node));
 });
 document.querySelectorAll('[data-frame]').forEach(el=>el.classList.toggle('selected',el.dataset.frame===groupId));
}
function applySelection(ids,preferredGroup=null){
 cancelBackgroundClick();
 const next=new Set(nodes.filter(n=>ids.has(n.id)).map(n=>n.id));
 // A collapsed macro cannot contain a partial, invisible selection.
 for(const g of visibleGroups().filter(g=>g.collapsed))if(g.members.some(id=>next.has(id)))g.members.forEach(id=>next.add(id));
 const g=groupById(preferredGroup);
 const exact=g&&g.members.length===next.size&&g.members.every(id=>next.has(id))?g:
  visibleGroups().find(g=>g.collapsed&&g.members.length===next.size&&g.members.every(id=>next.has(id)));
 const primary=!exact&&next.size===1?[...next][0]:null;
 if(picking&&chosen!==primary)setPicking(false);
 chosen=primary;chosenGroup=exact?.id||null;
 multiSelected=next.size>1||exact?next:new Set();
 paintSelection(next,chosen,chosenGroup);
 updateGroupTools();renderInspector();renderResult();highlight();drawMinimap();
}
function toggleSelectionMembers(ids){
 const next=selectionIds(),remove=ids.every(id=>next.has(id));
 for(const id of ids)remove?next.delete(id):next.add(id);
 applySelection(next);
}
function focusCanvas(){ $('viewport').focus?.({preventScroll:true}); }
function beginNodeDrag(e,ids,groupId=null){
 if(e.button!==0||e.target.closest('button')||drag&&drag.kind!=='background')return;
 if(drag?.kind==='background')drag=null;
 cancelBackgroundClick();e.preventDefault();e.stopPropagation();focusCanvas();
 if(e.shiftKey||e.ctrlKey||e.metaKey){toggleSelectionMembers(ids);return;}
 const current=selectionIds();
 if(!ids.every(id=>current.has(id)))applySelection(new Set(ids),groupId);
 const selected=selectionIds();
 drag={kind:'nodes',pointerId:e.pointerId,x:e.clientX,y:e.clientY,zoom,
  members:nodes.filter(n=>selected.has(n.id)).map(n=>({id:n.id,x:n.x,y:n.y}))};
 $('viewport').setPointerCapture?.(e.pointerId);
 $('viewport').classList.add('dragging-nodes');
}

function freshGroupId(){let i=1;while(groupById('macro_'+i)||nodes.some(n=>n.id==='macro_'+i))i++;return 'macro_'+i;}
function collapsedGroup(id){return groups.filter(g=>g.collapsed&&g.members.includes(id)).sort((a,b)=>b.members.length-a.members.length)[0];}
function visibleGroups(){return groups.filter(g=>!groups.some(p=>p!==g&&p.collapsed&&p.members.length>g.members.length&&g.members.every(id=>p.members.includes(id))));}
function groupBounds(g){
 const ns=groupMembers(g);if(!ns.length)return {x:0,y:0,w:210,h:100};
 const minX=Math.min(...ns.map(n=>n.x)),minY=Math.min(...ns.map(n=>n.y));
 const visible=ns.filter(n=>!collapsedGroup(n.id));
 const children=visibleGroups().filter(c=>c!==g&&c.collapsed&&c.members.every(id=>g.members.includes(id)));
 const right=Math.max(...ns.map(n=>n.x+210),...children.map(c=>groupBounds(c).x+256));
 const bottom=Math.max(...ns.map(n=>n.y+110),...visible.map(n=>n.y+(document.querySelector('[data-node="'+n.id+'"]')?.offsetHeight||110)),...children.map(c=>groupBounds(c).y+(document.querySelector('[data-macro-id="'+c.id+'"]')?.offsetHeight||125)));
 return {x:minX,y:minY,w:right-minX,h:bottom-minY};
}
function groupPorts(g){
 const inside=new Set(g.members),members=groupMembers(g),incoming=links.filter(l=>l.kind==='control'&&inside.has(l.to)&&!inside.has(l.from)),outgoing=links.filter(l=>l.kind==='control'&&inside.has(l.from)&&!inside.has(l.to));
 const entries=members.filter(n=>incoming.some(l=>l.to===n.id)||!links.some(l=>l.kind==='control'&&inside.has(l.from)&&l.to===n.id)||getEntry()?.id===n.id||g.entry===n.id);
 const exits=members.filter(n=>outgoing.some(l=>l.from===n.id)||!links.some(l=>l.kind==='control'&&inside.has(l.to)&&l.from===n.id)||branchPorts(n).some(p=>!links.some(l=>l.kind==='control'&&l.from===n.id&&(l.fromPort||'out')===p&&inside.has(l.to))));
 const input=[],output=[];
 const push=(list,n,port,field='',label='')=>{const key=[port,n.id,field].join('|');if(!list.some(p=>p.key===key))list.push({key,id:n.id,port,field,label:n.name+(label?' · '+label:'')});};
 if(!entries.length&&members.length)entries.push(members[0]);
 for(const n of entries)push(input,n,'control-in','','in');
 for(const n of members){
  for(const p of branchPorts(n)){
   if(!links.some(l=>l.kind==='control'&&l.from===n.id&&(l.fromPort||'out')===p&&inside.has(l.to)))push(output,n,'control-'+p,'',p);
  }
  for(const f of n.input||[]){
   const source=String(f.source||''),sourceId=source.split('.')[0];
   const external=links.some(l=>l.kind==='data'&&l.to===n.id&&!inside.has(l.from)&&(l.toField===f.name||!l.toField))||(source.includes('.output')&&!inside.has(sourceId));
   if(external||entries.includes(n)&&!inside.has(sourceId))push(input,n,'data-in',f.name,f.name);
  }
  if(exits.includes(n)||links.some(l=>l.kind==='data'&&l.from===n.id&&!inside.has(l.to))||nodes.some(o=>!inside.has(o.id)&&(o.collectFrom===n.id||o.input?.some(f=>String(f.source||'').split('.')[0]===n.id&&String(f.source||'').split('.')[1]==='output'))))push(output,n,'data-out','','output');
  if((entries.includes(n)||links.some(l=>l.kind==='data'&&l.to===n.id&&!inside.has(l.from)))&&!n.input.length)push(input,n,'data-in','','input');
 }
 return {input,output};
}
function projectedNodes(){return [...nodes.filter(n=>!collapsedGroup(n.id)),...visibleGroups().filter(g=>g.collapsed).map(g=>{const b=groupBounds(g);return {id:g.id,x:b.x,y:b.y,macro:g};})];}
function macroMarkup(g){
 const b=groupBounds(g),ports=groupPorts(g),status=g.members.map(id=>apiState.statuses?.[id]),state=status.includes('paused')?'paused':status.includes('running')?'running':status.includes('error')?'error':status.some(x=>x==='done')?'done':'';
 const side=(list,dir)=>'<div class="macro-port-column '+dir+'">'+list.map(p=>'<button class="macro-port '+(p.port.startsWith('data')?'data':'control')+'" data-macro-key="'+esc(p.key)+'" data-atomic="'+esc(p.id)+'" data-port="'+esc(p.port)+'" data-field="'+esc(p.field)+'" title="'+esc(p.label)+'"><i></i><span>'+esc(p.label)+'</span></button>').join('')+'</div>';
 return '<div class="node macro-node '+(chosenGroup===g.id?'selected ':'')+(g.members.every(id=>multiSelected.has(id))?'multi-selected ':'')+'" data-node="'+g.id+'" data-macro-id="'+g.id+'" style="left:'+b.x+'px;top:'+b.y+'px"><div class="node-top">'+'<span class="operation-icon flow">'+icon('box')+'</span><div class="node-label"><strong>'+esc(g.name)+'</strong><small>Macro · '+g.members.length+' nodi</small></div><span class="node-state '+state+'">'+(state==='paused'?'Ⅱ':state==='done'?'✓':state==='error'?'!':state==='running'?'●':'')+'</span><button class="macro-expand" data-toggle-macro="'+g.id+'" title="Espandi macro-nodo">+</button></div><div class="macro-ports">'+side(ports.input,'in')+side(ports.output,'out')+'</div></div>';
}
function frameBounds(g){
 const nestedDepth=p=>Math.max(0,...visibleGroups().filter(c=>c!==p&&!c.collapsed&&c.members.length<p.members.length&&c.members.every(id=>p.members.includes(id))).map(c=>1+nestedDepth(c)));
 const b=groupBounds(g),depth=nestedDepth(g);
 return {x:b.x-14-depth*6,y:b.y-45-depth*35,w:b.w+28+depth*12,h:b.h+59+depth*35};
}
function frameMarkup(g){
 const b=frameBounds(g);return '<div class="macro-frame '+(chosenGroup===g.id?'selected':'')+'" data-frame="'+g.id+'" style="left:'+b.x+'px;top:'+b.y+'px;width:'+b.w+'px;height:'+b.h+'px"><button class="macro-frame-title" data-choose-macro="'+g.id+'" title="Seleziona macro-nodo">'+icon('box')+' '+esc(g.name)+' <small>'+g.members.length+' nodi</small></button><button class="macro-expand" data-toggle-macro="'+g.id+'" title="Collassa macro-nodo">−</button></div>';
}
function positionFrames(){for(const g of visibleGroups().filter(g=>!g.collapsed)){const el=document.querySelector('[data-frame="'+g.id+'"]');if(!el)continue;const b=frameBounds(g);Object.assign(el.style,{left:b.x+'px',top:b.y+'px',width:b.w+'px',height:b.h+'px'});}}
function chooseMacro(id){const g=groupById(id);if(!g)return;cancelBackgroundClick();if(picking)setPicking(false);chosen=null;chosenGroup=id;multiSelected=new Set(g.members);renderNodes();renderInspector();renderResult();}
function toggleMacro(id){
 const g=groupById(id);if(!g)return;
 const ids=selectionIds(),preferred=chosenGroup||g.id;
 g.collapsed=!g.collapsed;
 if(g.collapsed&&g.members.some(id=>ids.has(id))){
  g.members.forEach(id=>ids.add(id));applySelection(ids,preferred);
 }
 renderNodes();renderInspector();renderResult();
}
function groupSelected(){
 if(foregroundBusy()){toast('Ferma prima il runtime.');return;}
 const ids=[...selectionIds()];if(ids.length<2){toast('Seleziona almeno due nodi con il riquadro o Shift/Ctrl + clic.');return;}
 const set=new Set(ids);
 for(const g of groups){const overlap=g.members.filter(id=>set.has(id)).length;if(overlap===ids.length&&overlap===g.members.length){chooseMacro(g.id);toast('I nodi appartengono già a questo macro-nodo.');return;}if(overlap&&overlap!==ids.length&&overlap!==g.members.length){toast('Seleziona il macro-nodo intero o solo membri al suo interno.');return;}}
 const name=prompt('Nome del macro-nodo','Macro '+(groups.length+1));if(!name?.trim())return;
 const g={id:freshGroupId(),name:name.trim(),members:ids,entry:ids.includes(getEntry()?.id)?getEntry().id:null,collapsed:true};groups.push(g);chooseMacro(g.id);persistLater();
}
function ungroupSelected(){
 if(foregroundBusy()){toast('Ferma prima il runtime.');return;}
 if(!chosenGroup){toast('Seleziona un macro-nodo.');return;}
 groups=groups.filter(g=>g.id!==chosenGroup);resetGroupingSelection();renderNodes();renderInspector();renderResult();persistLater();
}
function updateGroupTools(){
 const count=selectionIds().size;
 $('groupNodes').disabled=count<2||foregroundBusy();
 $('ungroupNodes').disabled=!chosenGroup||foregroundBusy();
 $('deleteNode').disabled=!count||foregroundBusy();
 $('selectionCount').textContent=count>1?count+' selezionati':'';
}
function renderMacroInspector(g){
 const p=groupPorts(g);$('nodeId').textContent=g.id;$('inspectorTitle').innerHTML='<span class="operation-icon flow">'+icon('box')+'</span><div><strong>'+esc(g.name)+'</strong><small>Raggruppamento grafico · '+g.members.length+' nodi</small></div>';
 $('runNode').disabled=$('runUntil').disabled=$('runFrom').disabled=true;
 $('deleteNode').disabled=foregroundBusy()||!g.members.length;
 $('inspectorBody').innerHTML='<div class="field"><label>Macro name</label><input id="macroName" value="'+esc(g.name)+'"></div><button id="macroInspectToggle" class="btn small" style="width:100%;margin-bottom:8px">'+(g.collapsed?'Espandi':'Collassa')+'</button><button id="macroInspectUngroup" class="btn small" style="width:100%">Ungroup</button><div class="sub-heading">Ingressi</div>'+p.input.map(x=>'<div class="macro-inspector-port">'+esc(x.label)+'</div>').join('')+'<div class="sub-heading">Uscite</div>'+p.output.map(x=>'<div class="macro-inspector-port">'+esc(x.label)+'</div>').join('')+'<div class="sub-heading">Nodi atomici</div>'+groupMembers(g).map(n=>'<button class="btn small macro-member" data-choose-member="'+n.id+'">'+esc(n.name)+'</button>').join('');
 $('macroName').onchange=e=>{if(e.target.value.trim()){g.name=e.target.value.trim();renderNodes();renderMacroInspector(g);}};
 $('macroInspectToggle').onclick=()=>toggleMacro(g.id);$('macroInspectUngroup').onclick=ungroupSelected;
 $('inspectorBody').querySelectorAll('[data-choose-member]').forEach(b=>b.onclick=()=>{for(const p of groups)if(p.members.includes(b.dataset.chooseMember))p.collapsed=false;choose(b.dataset.chooseMember);});
}
function macroEndpoint(n,kind,out,port,field){
 const g=collapsedGroup(n.id);if(!g)return null;
 const direction=kind==='control'?(out?'control-'+port:'control-in'):(out?'data-out':'data-in');
 const key=[direction,n.id,field||''].join('|'),el=document.querySelector('[data-macro-id="'+g.id+'"]');
 const buttons=el?.querySelectorAll('.macro-port')||[],button=Array.from(buttons).find(b=>b.dataset.macroKey===key)||Array.from(buttons).find(b=>b.dataset.atomic===n.id&&b.dataset.port===direction);
 if(button&&button.offsetWidth){const r=button.querySelector('i').getBoundingClientRect(),w=$('world').getBoundingClientRect();return {x:(r.left+r.width/2-w.left)/zoom,y:(r.top+r.height/2-w.top)/zoom};}
 const b=groupBounds(g);return {x:b.x+(out?256:0),y:b.y+65};
}

function renameNode(n,value){
 if(!n)return false;
 const name=String(value??'').trim();
 if(!name){toast('Il nome del nodo non può essere vuoto.');return false;}
 if(name===n.name)return true;
 if(nodes.some(o=>o!==n&&o.name===name)){toast('Esiste già un nodo con questo nome.');return false;}
 n.name=name;renderNodes();renderInspector();renderResult();persistLater();return true;
}
function promptRename(n){
 if(!n)return;
 const name=prompt('Nome del nodo (ID invariato: '+n.id+')',n.name);
 if(name!==null)renameNode(n,name);
}
function renderNodes(){
 $('nodeLayer').innerHTML=visibleGroups().filter(g=>!g.collapsed).sort((a,b)=>b.members.length-a.members.length).map(frameMarkup).join('')+nodes.filter(n=>!collapsedGroup(n.id)).map(n=>{const [key,val]=nodeParam(n),t=types[n.type],ports=branchPorts(n),branch=isBranch(n);
 const port=(kind,cls,title)=>'<button class="port '+cls+'" title="'+title+'" data-port="'+kind+'" aria-label="'+title+'"></button>';
 return '<div class="node '+(n.id===chosen?'selected ':'')+(multiSelected.has(n.id)?'multi-selected ':'')+(branch?'control-node':'')+'" data-atomic-node="true" data-node="'+n.id+'" data-entry="'+(getEntry()?.id===n.id)+'" style="left:'+n.x+'px;top:'+n.y+'px">'+port('control-in','control-in','Control input')+ports.map(p=>port('control-'+p,'control-'+p,'Control '+p)).join('')+port('data-in','data-in','Data input')+port('data-out','data-out','Data output')+'<div class="node-top">'+opIcon(n.type)+'<div class="node-label"><strong title="'+esc(n.name)+'">'+esc(n.name)+'</strong><small>'+t.name+'</small></div><button class="rename-node" data-rename-node="'+n.id+'" title="Rinomina nodo" aria-label="Rinomina nodo">'+icon('edit')+'</button><span class="node-state '+(apiState.statuses?.[n.id]||n.status||'')+'">'+((apiState.statuses?.[n.id]||n.status)==='done'?'✓':(apiState.statuses?.[n.id]||n.status)==='error'?'!':(apiState.statuses?.[n.id]||n.status)==='running'?'●':(apiState.statuses?.[n.id]||n.status)==='paused'?'Ⅱ':'')+'</span></div><div class="node-body"><div class="node-param"><span>'+key+'</span><span class="val mono" title="'+esc(val)+'">'+esc(val)+'</span></div>'+(n.type==='read'?'<div class="node-param"><span>Multiple</span><span class="val">'+(n.multiple?'True':'False')+'</span></div>':n.type==='foreach'?'<div class="node-param"><span>Variable</span><span class="val mono">'+esc(n.loopVariable)+'</span></div>':'')+'</div><div class="node-bottom"><span>Output</span><span class="data-type mono">'+esc(n.output[0]?.type||t.output)+'</span></div>'+(branch?'<div class="branch-row"><span class="positive">'+(n.type==='if'?'True':'Body')+'</span><span class="negative">'+(n.type==='if'?'False':'Done')+'</span></div>':'')+'</div>'}).join('')+visibleGroups().filter(g=>g.collapsed).map(macroMarkup).join('');
 document.querySelectorAll('[data-atomic-node]').forEach(el=>{
  el.addEventListener('pointerdown',e=>beginNodeDrag(e,[el.dataset.node]));
  el.querySelectorAll('[data-rename-node]').forEach(b=>b.onclick=e=>{e.stopPropagation();promptRename(nodes.find(n=>n.id===b.dataset.renameNode));});
  el.querySelectorAll('.port').forEach(p=>{p.onclick=e=>{e.stopPropagation();portClick(el.dataset.node,p.dataset.port,p)}});
 });
 document.querySelectorAll('[data-toggle-macro]').forEach(b=>b.onclick=e=>{e.stopPropagation();toggleMacro(b.dataset.toggleMacro)});
 document.querySelectorAll('[data-choose-macro]').forEach(b=>b.onclick=()=>{chooseMacro(b.dataset.chooseMacro);focusCanvas();});
 document.querySelectorAll('[data-macro-id]').forEach(el=>{
  el.addEventListener('pointerdown',e=>{const g=groupById(el.dataset.macroId);if(g)beginNodeDrag(e,g.members,g.id);});
  el.querySelectorAll('.macro-port').forEach(b=>b.onclick=e=>{e.stopPropagation();portClick(b.dataset.atomic,b.dataset.port,b,b.dataset.field)});
 });
 positionFrames();updateGroupTools();
 $('nodeCount').textContent=nodes.length+' nodi · '+links.length+' collegamenti';drawLinks();drawMinimap();persistLater();
}
function drawMinimap(){
 const box=$('minimap'),visible=projectedNodes();if(!visible.length){box.replaceChildren();return;}
 const minX=Math.min(...visible.map(n=>n.x)),maxX=Math.max(...visible.map(n=>n.x+(n.macro?256:210))),minY=Math.min(...visible.map(n=>n.y)),maxY=Math.max(...visible.map(n=>n.y+110)),scale=Math.min(70/(maxX-minX),50/(maxY-minY));
 box.innerHTML=visible.map(n=>'<i style="left:'+(6+(n.x-minX)*scale)+'px;top:'+(6+(n.y-minY)*scale)+'px;width:'+(210*scale)+'px;height:'+(100*scale)+'px;" class="'+(n.id===chosen?'mini-selected':'')+'"></i>').join('');
}
// Port centers in world coordinates, independent of canvas pan/zoom.
function point(n,kind,out,port='out',field=''){
 const projected=macroEndpoint(n,kind,out,port,field);
 if(projected)return {...projected,dx:out?1:-1,dy:0};
 const d=document.querySelector('[data-node="'+n.id+'"]'),h=d?.offsetHeight||104,w=d?.offsetWidth||210;
 const direction=kind==='data'?(out?'data-out':'data-in'):(out?'control-'+port:'control-in');
 const element=d?.querySelector('[data-port="'+direction+'"]');
 const base=kind==='data'?{dx:out?1:-1,dy:0}:{dx:0,dy:out?1:-1};
 if(element&&element.offsetWidth){
  const r=element.getBoundingClientRect(),world=$('world').getBoundingClientRect();
  return {x:(r.left+r.width/2-world.left)/zoom,y:(r.top+r.height/2-world.top)/zoom,...base};
 }
 if(kind==='data')return {x:n.x+(out?w:0),y:n.y+h*.65+6,...base};
 return {x:n.x+w*(out&&['true','body'].includes(port)?.25:out&&['false','done'].includes(port)?.75:.5),y:n.y+(out?h:0),...base};
}
function routingRects(){
 return projectedNodes().map(n=>{
  const d=document.querySelector('[data-node="'+n.id+'"]');
  return {id:n.id,left:n.x,top:n.y,right:n.x+(d?.offsetWidth||(n.macro?256:210)),bottom:n.y+(d?.offsetHeight||104)};
 });
}
function simplifyRoute(points){
 const out=[];
 for(const point of points){
  const b=out.at(-1),a=out.at(-2);
  if(b&&point.x===b.x&&point.y===b.y)continue;
  if(a&&b&&((a.x===b.x&&b.x===point.x&&(b.y-a.y)*(point.y-b.y)>=0)||(a.y===b.y&&b.y===point.y&&(b.x-a.x)*(point.x-b.x)>=0)))out.pop();
  out.push(point);
 }
 return out;
}
function routeEdge(p,q,rects,fromId,toId){
 const gap=20,pad=9;
 const a={x:p.x+p.dx*gap,y:p.y+p.dy*gap},b={x:q.x+q.dx*gap,y:q.y+q.dy*gap};
 const midX=(a.x+b.x)/2,midY=(a.y+b.y)/2;
 const xs=new Set([a.x,b.x,midX]),ys=new Set([a.y,b.y,midY]);
 for(const r of rects){
  xs.add(Math.floor(r.left-pad-gap));xs.add(Math.ceil(r.right+pad+gap));
  ys.add(Math.floor(r.top-pad-gap));ys.add(Math.ceil(r.bottom+pad+gap));
 }
 const lanes=(values,mid)=>[...values].sort((x,y)=>Math.abs(x-mid)-Math.abs(y-mid)).slice(0,20);
 const candidates=[];
 function add(middle){candidates.push(simplifyRoute([p,a,...middle,b,q]));}
 if(a.x===b.x||a.y===b.y)add([]);
 add([{x:a.x,y:b.y}]);add([{x:b.x,y:a.y}]);
 for(const x of lanes(xs,midX))add([{x,y:a.y},{x,y:b.y}]);
 for(const y of lanes(ys,midY))add([{x:a.x,y},{x:b.x,y}]);
 // For obstructed same-axis paths, route through both a horizontal and a vertical corridor.
 const xLanes=lanes(xs,midX).filter(x=>x!==a.x&&x!==b.x).slice(0,8),yLanes=lanes(ys,midY).filter(y=>y!==a.y&&y!==b.y).slice(0,8);
 function score(points){
  let cost=(points.length-2)*18;
  for(let i=1;i<points.length;i++){
   const u=points[i-1],v=points[i],horizontal=u.y===v.y;
   cost+=Math.abs(v.x-u.x)+Math.abs(v.y-u.y);
   if(i>=2){const t=points[i-2];if((u.x-t.x)*(v.x-u.x)<0||(u.y-t.y)*(v.y-u.y)<0)cost+=10000;}
   for(const r of rects){
    if(i===1&&r.id===fromId||i===points.length-1&&r.id===toId)continue;
    const x0=r.left-pad,x1=r.right+pad,y0=r.top-pad,y1=r.bottom+pad;
    if(horizontal?u.y>y0&&u.y<y1&&Math.max(u.x,v.x)>x0&&Math.min(u.x,v.x)<x1:u.x>x0&&u.x<x1&&Math.max(u.y,v.y)>y0&&Math.min(u.y,v.y)<y1)cost+=100000;
   }
  }
  // Preserve the port tangent: no wire exits into or arrives from inside a node.
  if(points.length>1){
   const f=points[1],l=points.at(-2);
   if((f.x-p.x)*p.dx+(f.y-p.y)*p.dy<=0||(l.x-q.x)*q.dx+(l.y-q.y)*q.dy<=0)cost+=1000000;
  }
  return cost;
 }
 let best=null,bestCost=Infinity;
 function consider(points){const cost=score(points);if(cost<bestCost){best=points;bestCost=cost;}}
 candidates.forEach(consider);
 if(bestCost>=100000){
  for(const x of xLanes)for(const y of yLanes){
   consider(simplifyRoute([p,a,{x,y:a.y},{x,y},{x:b.x,y},b,q]));
   consider(simplifyRoute([p,a,{x:a.x,y},{x,y},{x,y:b.y},b,q]));
  }
 }
 return best;
}
function roundedPath(points,radius=9){
 const xy=p=>p.x+' '+p.y;
 if(!points.length)return '';
 let d='M'+xy(points[0]);
 for(let i=1;i<points.length-1;i++){
  const a=points[i-1],b=points[i],c=points[i+1];
  const ab=Math.hypot(b.x-a.x,b.y-a.y),bc=Math.hypot(c.x-b.x,c.y-b.y);
  if(!ab||!bc)continue;
  const r=Math.min(radius,ab/2,bc/2);
  const u={x:b.x+(a.x-b.x)*r/ab,y:b.y+(a.y-b.y)*r/ab};
  const v={x:b.x+(c.x-b.x)*r/bc,y:b.y+(c.y-b.y)*r/bc};
  d+=' L'+xy(u)+' Q'+xy(b)+' '+xy(v);
 }
 return d+' L'+xy(points.at(-1));
}
function drawLinks(){
 const layer=$('edgeLayer');layer.querySelectorAll('path.link,text.edge-label').forEach(e=>e.remove());
 const rects=routingRects();
 links.forEach(l=>{
  const a=nodes.find(n=>n.id===l.from),b=nodes.find(n=>n.id===l.to);if(!a||!b)return;
  const ga=collapsedGroup(a.id),gb=collapsedGroup(b.id);if(ga&&ga===gb)return;
  const port=l.fromPort||'out',p=point(a,l.kind,true,port),q=point(b,l.kind,false,'in',l.toField||b.input?.find(f=>String(f.source).startsWith(a.id+'.output'))?.name||'');
  const back=l.kind==='control'&&port==='out'&&q.y<p.y;
  const points=routeEdge(p,q,rects,ga?.id||a.id,gb?.id||b.id);
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',roundedPath(points));path.setAttribute('class','link edge-'+l.kind+' branch-'+port+(back?' back-edge':''));if(l.kind==='control')path.setAttribute('marker-end','url(#arrowHead)');layer.append(path);
  if(l.kind==='control'&&(back||port!=='out')){
   const tag=document.createElementNS('http://www.w3.org/2000/svg','text');tag.setAttribute('class','edge-label');
   tag.setAttribute('x',p.x+(p.dx>0?24:8));tag.setAttribute('y',p.y+(p.dy>0?16:-6));tag.textContent=back?'↻ loop':port;layer.append(tag);
  }
 });
}
function applyTransform(){$('world').style.transform='translate('+pan.x+'px,'+pan.y+'px) scale('+zoom+')';$('zoomLevel').textContent=Math.round(zoom*100)+'%'}
function choose(id,rebuild=true){resetGroupingSelection();if(chosen!==id&&picking)setPicking(false);chosen=id;if(rebuild)renderNodes();else document.querySelectorAll('.node').forEach(n=>{n.classList.toggle('selected',n.dataset.node===id);n.classList.remove('multi-selected')});updateGroupTools();renderInspector();renderResult();highlight();drawMinimap();}
function addNode(type,xy){
 if(!types[type])return;let id='node_'+String(counter++).padStart(2,'0'),n=makeNode(id,type,types[type].name.toLowerCase().replaceAll(' ','_')+'_'+counter,xy?.x??(260+(counter%3)*45),xy?.y??(80+(counter%4)*120));nodes.push(n);resetGroupingSelection();chosen=id;tab='config';renderNodes();renderInspector();renderResult();toast('Nodo aggiunto al canvas.');}
function syncDataLinks(n){
 links=links.filter(l=>!(l.kind==='data'&&l.to===n.id));
 for(const f of n.input||[]){
  const source=String(f.source||''),match=source.match(/^([A-Za-z0-9_-]+)\.output(?:\.|$)/);
  if(match&&nodes.some(x=>x.id===match[1]))links.push({from:match[1],to:n.id,kind:'data',fromPort:'out',toField:f.name});
 }
}
function portClick(id,port,button,fieldName=''){
 let [kind,direction]=port.split('-');if(direction!=='in'){armed={id,kind,port:direction};document.querySelectorAll('.port,.macro-port').forEach(p=>p.classList.remove('armed'));button.classList.add('armed');toast('Seleziona la porta di input '+kind+'.');return}
 if(!armed||armed.kind!==kind||armed.id===id){toast('Seleziona prima una porta di output compatibile.');return}
 const source=armed.id;
 if(kind==='control'){
  links=links.filter(l=>!(l.kind==='control'&&l.from===source&&(l.fromPort||'out')===armed.port));
  links.push({from:source,to:id,kind:'control',fromPort:armed.port});
 }else{
  const n=nodes.find(x=>x.id===id);
  if(!n.input.length)n.input.push({name:'value',type:'any',source:'manual',value:''});
  let field=n.input.find(f=>f.name===fieldName)||n.input[0];
  if(!fieldName&&n.input.length>1){let name=prompt('Campo input da collegare: '+n.input.map(f=>f.name).join(', ')+'.',n.input[0].name);if(name===null)return;field=n.input.find(f=>f.name===name);if(!field){toast('Campo non trovato.');return;}}
  field.source=source+'.output';syncDataLinks(n);
 }
 armed=null;renderNodes();const g=collapsedGroup(id);if(g)chooseMacro(g.id);else choose(id);persistLater();toast('Collegamento '+kind+' creato.');
}
function fit(){let v=$('viewport');const visible=projectedNodes();if(!v.clientWidth||!v.clientHeight||!visible.length)return;let minX=Math.min(...visible.map(n=>n.x)),minY=Math.min(...visible.map(n=>n.y)),maxX=Math.max(...visible.map(n=>n.x+(n.macro?270:245))),maxY=Math.max(...visible.map(n=>n.y+(document.querySelector('[data-node="'+n.id+'"]')?.offsetHeight||110)));zoom=Math.min(1,Math.max(.4,Math.min((v.clientWidth-48)/(maxX-minX),(v.clientHeight-64)/(maxY-minY))));pan={x:(v.clientWidth-(maxX-minX)*zoom)/2-minX*zoom,y:Math.max(14,(v.clientHeight-(maxY-minY)*zoom)/2)-minY*zoom};applyTransform()}
function rectangleBetween(x1,y1,x2,y2){
 return {left:Math.min(x1,x2),top:Math.min(y1,y2),right:Math.max(x1,x2),bottom:Math.max(y1,y2)};
}
function intersects(a,b){return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;}
function marqueeHits(rect,items=document.querySelectorAll('#nodeLayer .node')){
 const hits=new Set(),valid=new Set(nodes.map(n=>n.id));
 for(const el of items){
  if(!intersects(rect,el.getBoundingClientRect()))continue;
  const g=groupById(el.dataset.macroId);
  if(g)g.members.forEach(id=>hits.add(id));
  else if(valid.has(el.dataset.node))hits.add(el.dataset.node);
 }
 return hits;
}
function combineMarquee(base,hits,mode){
 const ids=new Set(mode==='replace'?[]:base);
 for(const id of hits){if(mode==='toggle'&&ids.has(id))ids.delete(id);else ids.add(id);}
 return ids;
}
function clippedPoint(x,y){
 const r=$('viewport').getBoundingClientRect();return {x:Math.max(r.left,Math.min(r.right,x)),y:Math.max(r.top,Math.min(r.bottom,y))};
}
function moveMarquee(e){
 const p=clippedPoint(e.clientX,e.clientY),box=rectangleBetween(drag.x,drag.y,p.x,p.y),r=$('viewport').getBoundingClientRect(),overlay=$('selectionRect');
 if(!drag.moved&&Math.hypot(p.x-drag.x,p.y-drag.y)<4)return;
 drag.moved=true;overlay.hidden=false;
 Object.assign(overlay.style,{left:(box.left-r.left)+'px',top:(box.top-r.top)+'px',width:(box.right-box.left)+'px',height:(box.bottom-box.top)+'px'});
 drag.preview=combineMarquee(drag.base,marqueeHits(box),drag.mode);
 paintSelection(drag.preview);
}
function positionMovedNodes(){
 const byId=new Map(nodes.map(n=>[n.id,n]));
 for(const el of document.querySelectorAll('#nodeLayer .node')){
  const g=groupById(el.dataset.macroId),n=g?groupBounds(g):byId.get(el.dataset.node);
  if(n){el.style.left=n.x+'px';el.style.top=n.y+'px';}
 }
 positionFrames();drawLinks();drawMinimap();
}
function moveCanvasDrag(e){
 if(!drag||e.pointerId!==drag.pointerId)return;
 if(drag.kind==='background'){
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=BACKGROUND_CLICK_SLOP)return;
  drag.moved=true;
  // Some trackpads expose a physical tap-tap-and-hold as just one down.
  // A real held-button movement on the blank canvas is sufficient to
  // start the gesture, even if the click counter never reached two.
  if(typeof e.buttons==='number'&&!(e.buttons&1))return;
  const first=drag;
  startBackgroundGesture(e,first.pointerId,first);
 }
 if(drag.kind==='marquee'){moveMarquee(e);return;}
 if(drag.kind==='pan'){pan.x=drag.px+e.clientX-drag.x;pan.y=drag.py+e.clientY-drag.y;applyTransform();return;}
 if(drag.kind==='nodes'){
  const dx=(e.clientX-drag.x)/drag.zoom,dy=(e.clientY-drag.y)/drag.zoom;
  const byId=new Map(nodes.map(n=>[n.id,n]));
  for(const old of drag.members){const n=byId.get(old.id);if(n){n.x=old.x+dx;n.y=old.y+dy;}}
  positionMovedNodes();
 }
}
function finishCanvasDrag(e=null,cancel=false){
 if(!drag||e&&e.pointerId!==drag.pointerId)return;
 const active=drag;drag=null;
 $('selectionRect').hidden=true;$('viewport').classList.remove('selecting','dragging-nodes','panning');
 if(active.kind==='background'){
  if(!cancel&&e)rememberBackgroundClick(active,e);else cancelBackgroundClick();
 }else if(active.kind==='marquee'){
  if(cancel)paintSelection(selectionIds(),chosen,chosenGroup);
  else if(active.moved)applySelection(active.preview||new Set());
  else if(active.mode==='replace')applySelection(new Set());
 }else if(active.kind==='nodes'){
  if(cancel){for(const old of active.members){const n=nodes.find(n=>n.id===old.id);if(n){n.x=old.x;n.y=old.y;}}positionMovedNodes();}
  else persistLater();
 }
 if($('viewport').hasPointerCapture?.(active.pointerId))$('viewport').releasePointerCapture(active.pointerId);
}
function startBackgroundGesture(e,pointerId,origin=e){
 cancelBackgroundClick();
 if(origin.button===1||!origin.shiftKey){
  drag={kind:'pan',pointerId,x:origin.clientX??origin.x,y:origin.clientY??origin.y,px:pan.x,py:pan.y};
  $('viewport').classList.add('panning');
 }else{
  const p=clippedPoint(origin.clientX??origin.x,origin.clientY??origin.y);
  drag={kind:'marquee',pointerId,x:p.x,y:p.y,base:selectionIds(),mode:origin.ctrlKey||origin.metaKey?'toggle':'add',moved:false,preview:null};
  $('viewport').classList.add('selecting');
 }
 e.preventDefault?.();
 try{$('viewport').setPointerCapture?.(pointerId);}catch{/* Window listeners still handle movement. */}
 traceCanvas(e,'gesture-start');
}
function isCanvasBackground(e){
 return !e.target.closest('.macro-frame button')&&!(e.button===0&&e.target.closest('.node'));
}
$('viewport').addEventListener('pointerdown',e=>{
 traceCanvas(e,'pointerdown');
 if(e.button!==0&&e.button!==1)return;
 if(drag&&drag.kind!=='background')return;
 if(!isCanvasBackground(e)){cancelBackgroundClick();return;}
 // A new physical press also recovers a first tap whose pointerup was lost.
 if(drag?.kind==='background')drag=null;
 focusCanvas();
 const double=e.button===0&&takeBackgroundDoubleClick(e);
 if(e.button===1||double){startBackgroundGesture(e,e.pointerId);return;}
 armBackgroundPress(e);
 drag={kind:'background',pointerId:e.pointerId,x:e.clientX,y:e.clientY,
  clear:!e.shiftKey&&!e.ctrlKey&&!e.metaKey,button:e.button,shiftKey:e.shiftKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey,moved:false};
});
// MouseEvent.detail is already 2 on the SECOND down, before it is released.
// This also rescues a native double-click when the pointer events disagree.
$('viewport').addEventListener('mousedown',e=>{
 traceCanvas(e,'mousedown');
 if(e.button!==0||e.detail<2||drag?.kind!=='background'||!isCanvasBackground(e))return;
 startBackgroundGesture(e,drag.pointerId);
});
window.addEventListener('pointermove',moveCanvasDrag);
window.addEventListener('pointerup',e=>{
 if(drag&&e.pointerId===drag.pointerId){traceCanvas(e,'pointerup');moveCanvasDrag(e);finishCanvasDrag(e);}
},true);
window.addEventListener('mouseup',e=>{
 if(drag&&(e.button===0||e.button===1)){
  traceCanvas(e,'mouseup-fallback');
  const release={pointerId:drag.pointerId,clientX:e.clientX,clientY:e.clientY,timeStamp:e.timeStamp,buttons:0};
  moveCanvasDrag(release);finishCanvasDrag(release);
 }
},true);
window.addEventListener('pointercancel',e=>{traceCanvas(e,'pointercancel');finishCanvasDrag(e,true);});
$('viewport').addEventListener('lostpointercapture',e=>{
 traceCanvas(e,'lostpointercapture');
 if(drag?.kind!=='background'&&!$('viewport').hasPointerCapture?.(e.pointerId)&&!e.buttons)finishCanvasDrag(e,true);
});
$('viewport').addEventListener('click',e=>traceCanvas(e,'click'));
$('viewport').addEventListener('dblclick',e=>traceCanvas(e,'dblclick'));
$('viewport').addEventListener('keydown',e=>{
 if(drag||e.target!==$('viewport')||document.querySelector('dialog[open]'))return;
 if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();deleteSelection();}
 else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();applySelection(new Set(nodes.map(n=>n.id)));}
});
$('viewport').ondragover=e=>e.preventDefault();$('viewport').ondrop=e=>{e.preventDefault();let r=$('viewport').getBoundingClientRect();addNode(e.dataTransfer.getData('text/plain'),{x:(e.clientX-r.left-pan.x)/zoom,y:(e.clientY-r.top-pan.y)/zoom})};
function zoomAt(newZoom,x,y){
 const prior=zoom;zoom=Math.max(.25,Math.min(2.5,newZoom));if(prior===zoom)return;
 pan.x=x-(x-pan.x)*zoom/prior;pan.y=y-(y-pan.y)*zoom/prior;applyTransform();
}
$('viewport').addEventListener('wheel',e=>{
 e.preventDefault();if(drag)return;const r=$('viewport').getBoundingClientRect();
 const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?r.height:1);
 if(!delta)return;zoomAt(zoom*Math.exp(-delta*.0015),e.clientX-r.left,e.clientY-r.top);
},{passive:false});
$('zoomOut').onclick=()=>zoomAt(zoom/1.18,$('viewport').clientWidth/2,$('viewport').clientHeight/2);$('zoomIn').onclick=()=>zoomAt(zoom*1.18,$('viewport').clientWidth/2,$('viewport').clientHeight/2);$('fitCanvas').onclick=$('fitCanvas2').onclick=fit;
function deleteSelection(){
 cancelBackgroundClick();
 const ids=selectionIds();if(!ids.size)return false;
 if(foregroundBusy()){toast('Ferma prima il runtime.');return false;}
 if(ids.size>1&&!confirm('Eliminare '+ids.size+' nodi selezionati e tutti i relativi collegamenti?'))return false;
 if(drag)finishCanvasDrag(null,true);
 if(picking)setPicking(false);
 armed=null;
 // Delete each atomic node once, even when nested macro groups overlap.
 groups=groups.map(g=>({...g,members:g.members.filter(id=>!ids.has(id)),entry:ids.has(g.entry)?null:g.entry})).filter(g=>g.members.length);
 const unique=[];for(const g of groups)if(!unique.some(p=>p.members.length===g.members.length&&g.members.every(id=>p.members.includes(id))))unique.push(g);groups=unique;
 nodes=nodes.filter(n=>!ids.has(n.id));
 links=links.filter(l=>!ids.has(l.from)&&!ids.has(l.to));
 for(const n of nodes){
  if(ids.has(n.collectFrom))n.collectFrom='';
  if(ids.has(n.loopTarget))n.loopTarget='';
  for(const f of n.input||[]){
   const source=String(f.source||''),match=source.match(/^([A-Za-z0-9_-]+)\.output(?:\.|$)/);
   if(match&&ids.has(match[1])){f.source='manual';f.value='';}
   if(f.name==='collectFrom'&&f.source==='manual'&&ids.has(f.value))f.value='';
  }
 }
 if(ids.has(entryId))entryId=null;
 resetGroupingSelection();chosen=null;
 renderNodes();renderInspector();renderResult();highlight();persistLater();
 toast(ids.size===1?'Nodo eliminato.':ids.size+' nodi eliminati.');
 return true;
}
$('deleteNode').onclick=deleteSelection;
function field(label,content,help=''){return '<div class="field"><label>'+label+'</label>'+content+(help?'<div class="help">'+help+'</div>':'')+'</div>'}
function input(name,value,opts=''){return '<input data-property="'+name+'" value="'+esc(value)+'" '+opts+'>'}
function toggle(prop,label,n){return '<div class="switch-row"><span>'+label+'</span><button class="switch '+(n[prop]?'on':'')+'" data-toggle="'+prop+'" role="switch" aria-checked="'+!!n[prop]+'" aria-label="'+label+'"></button></div>'}
function targetControl(n){
 const names=Object.keys(xpathConfig);
 return field('Target XPath','<div class="select-row">'+input('xpath',n.xpath||'','class="mono" spellcheck="false"')+'<button class="btn small pick-btn" id="inspectorPick">'+icon('target')+' Pick</button></div>','Seleziona gli elementi dalla pagina o modifica il selettore.')+
 (names.length?field('XPath Mapper label','<select id="xpathRef"><option value="">Seleziona una mappatura</option>'+names.map(k=>'<option value="'+esc(k)+'" '+(n.xpathRef===k?'selected':'')+'>'+esc(k)+'</option>').join('')+'</select>'):'')+
 '<div class="validation" id="xpathValidation"><span class="statusdot"></span><span id="xpathValidationText">Verifica XPath sulla pagina corrente</span></div><button class="btn small" id="validateXpath" style="margin-bottom:10px">Verifica XPath</button>';
}
const dataTypes=['str','str?','int','float','bool','list','list[str]','list[str?]','list[dict]','dict','WebElement','WebElement?','list[WebElement]','None','any'];
function schemaMarkup(n,key){
 const isIn=key==='input',items=n[key];
 return '<div class="callout">'+(isIn?'Definisci i parametri del nodo: valori manuali o collegamenti agli output di altri nodi.':'Definisci il contratto dei risultati dopo la trasformazione Python.')+'</div>'+
 '<div class="sub-heading">'+(isIn?'Input schema':'Output schema')+'</div>'+
 items.map((f,i)=>'<div style="border-bottom:1px solid var(--border);padding:8px 0"><div class="schema-row"><input data-schema="'+key+'" data-index="'+i+'" data-field="name" value="'+esc(f.name)+'" placeholder="field name"><select data-schema="'+key+'" data-index="'+i+'" data-field="type">'+[...new Set([...dataTypes,f.type||'any'])].map(t=>'<option '+(f.type===t?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select><button class="remove" data-remove="'+key+'" data-index="'+i+'" title="Rimuovi campo">×</button></div>'+
 (isIn?'<div class="field" style="margin-bottom:4px"><label>Source</label><select data-schema="'+key+'" data-index="'+i+'" data-field="source"><option value="manual" '+(f.source==='manual'?'selected':'')+'>Valore manuale</option><option value="loop.item" '+(f.source==='loop.item'?'selected':'')+'>Loop · item</option><option value="loop.index" '+(f.source==='loop.index'?'selected':'')+'>Loop · index</option><option value="input.value" '+(f.source?.startsWith('input.')?'selected':'')+'>Procedure / project input</option><option value="variables.value" '+(f.source?.startsWith('variables.')?'selected':'')+'>Runtime variable</option>'+nodes.filter(o=>o.id!==n.id).map(o=>'<option value="'+o.id+'.output" '+(f.source?.startsWith(o.id+'.output')?'selected':'')+'>'+esc(o.name)+'.output</option>').join('')+'</select></div>'+(f.source==='manual'?'<input style="width:100%" data-schema="'+key+'" data-index="'+i+'" data-field="value" value="'+esc(f.value)+'" placeholder="Valore" class="mono">':'<input class="source-input mono" data-schema="'+key+'" data-index="'+i+'" data-field="source" value="'+esc(f.source)+'" placeholder="node_id.output.field">'):'<div class="source">↳ Risultato dell\'operazione / post-transform</div>')+'</div>').join('')+
 '<button class="btn small" style="margin-top:10px;width:100%" data-add-schema="'+key+'">+ Aggiungi campo</button>';
}
function renderInspector(){
 destroyEditors($('inspectorBody'));
 const g=groupById(chosenGroup),count=selectionIds().size;$('inspectorTabs').hidden=!!g||count>1;if(g){renderMacroInspector(g);return;}const n=selected();document.querySelectorAll('#inspectorTabs [data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 $('deleteNode').disabled=!count||foregroundBusy();$('runNode').disabled=$('runUntil').disabled=$('runFrom').disabled=foregroundBusy()||!n;
 if(count>1){$('nodeId').textContent=count+' nodi';$('inspectorTitle').innerHTML='<div><strong>'+count+' nodi selezionati</strong><small>Selezione multipla</small></div>';$('inspectorBody').innerHTML='<div class="callout">Trascina un nodo selezionato per spostare tutti i nodi insieme. Usa il cestino per eliminarli o Group per raggrupparli.</div>';return;}
 if(!n){$('nodeId').textContent='—';$('inspectorTitle').innerHTML='Nessun nodo selezionato';$('inspectorBody').innerHTML='<div class="callout">Aggiungi o seleziona un nodo.</div>';return}
 $('nodeId').textContent=n.id;
 $('inspectorTitle').innerHTML=opIcon(n.type)+'<div style="min-width:0"><strong style="overflow:hidden;text-overflow:ellipsis">'+esc(n.name)+'</strong><small>'+esc(types[n.type].name)+' · '+(n.type==='python'?'Custom code':n.type==='procedure'?'Subgraph':n.type==='iterated'?'Loop':'Action / Operation')+'</small></div><button class="btn subtle icon inspector-rename" id="renameSelected" title="Rinomina nodo" aria-label="Rinomina nodo">'+icon('edit')+'</button>';
 $('renameSelected').onclick=()=>promptRename(n);
 let content='';
 if(tab==='config'){
  content=field('Node name',input('name',n.name,'id="nodeName"'),'Nome visualizzato. I collegamenti usano l’ID '+esc(n.id)+'. Se usi ctx.by_name() in Python, aggiorna il nome nel codice.')+'<button class="btn small" id="setEntry" style="margin:-6px 0 12px;width:100%">'+(getEntry()?.id===n.id?'✓ Entry node':'Set as entry')+'</button>';
  if(n.type==='open')content+=field('URL',input('url',n.url,'class="mono"'))+field('Timeout (s)',input('timeout',n.timeout||10,'type="number" min="1"'));
  else if(n.type==='if'||n.type==='while'){
   content+=field('Condition source','<select data-property="conditionMode">'+[['xpath','XPath / Selenium (exists)'],['xpath_enabled','XPath / Selenium (enabled)'],['input','Input (truthy)'],['python','Python (custom)'],['pages','Page available']].map(([value,label])=>'<option value="'+value+'" '+(n.conditionMode===value?'selected':'')+'>'+label+'</option>').join('')+'</select>');
   if(['xpath','xpath_enabled'].includes(n.conditionMode))content+=targetControl(n);
   if(n.conditionMode==='input')content+='<div class="callout">Valuta il campo condition a partire dai dati connessi. Usa Input per selezionare la sorgente.</div>';
   if(n.conditionMode==='python')content+=codeBox('Condition Python','conditionCode',n,'Riceve ctx (sessione browser, loop, risultati) e inputs. Deve restituire bool. La funzione viene eseguita dal runtime Python locale.');
   if(n.conditionMode==='pages')content+='<div class="callout">Vera finché un Click opzionale non trova un target mancante/disabilitato.</div>';
   content+=n.type==='if'?'<div class="loop-summary">True → ramo positivo<br>False → ramo alternativo</div>':field('Max iterations',input('maxIterations',n.maxIterations,'type="number" min="1"'))+'<div class="loop-summary">Body → ritorna al While<br>Done → esci dal ciclo</div>';
  }
  else if(n.type==='foreach'||n.type==='iterated'){
   content+=field('Iterable source','<select data-property="sourceMode">'+[['input','Input list / previous output'],['xpath','XPath / Selenium WebElements'],['range','Range (N iterations)'],['python','Python iterable (custom)']].map(([v,l])=>'<option value="'+v+'" '+(n.sourceMode===v?'selected':'')+'>'+l+'</option>').join('')+'</select>');
   if(n.sourceMode==='xpath')content+=targetControl(n);
   if(n.sourceMode==='range')content+=field('Iterations',input('times',n.times,'type="number" min="0"'));
   if(n.sourceMode==='python')content+=codeBox('Iterable Python','iterableCode',n,'Restituisce qualsiasi iterable Python. Viene eseguito nel runtime Python locale.');
   if(n.sourceMode==='input')content+='<div class="callout">Usa la tab Input per collegare una lista, ad esempio read_products.output.</div>';
   content+=field('Loop variable',input('loopVariable',n.loopVariable,'class="mono"'))+field('Max iterations',input('maxIterations',n.maxIterations,'type="number" min="1"'))+'<div class="loop-summary"><strong>Scope del body</strong><br><span class="mono">loop.item</span> / '+esc(n.loopVariable)+'<br><span class="mono">loop.index</span><br>Il body ritorna al nodo; Done esce dal ciclo.</div>';
  }
  else if(n.type==='break'||n.type==='continue'){
   content+=field('Target loop','<select data-property="loopTarget"><option value="">Current loop</option>'+nodes.filter(o=>['foreach','while','iterated'].includes(o.type)).map(o=>'<option value="'+o.id+'" '+(n.loopTarget===o.id?'selected':'')+'>'+esc(o.name)+'</option>').join('')+'</select>')+'<div class="loop-summary">'+(n.type==='break'?'Esce dal ciclo selezionato.':'Salta alla prossima iterazione.')+'</div>';
  }
  else if(n.type==='end')content+=field('Collect output from','<select data-property="collectFrom"><option value="">All collected reads</option>'+nodes.filter(o=>o.id!==n.id).map(o=>'<option value="'+o.id+'" '+(n.collectFrom===o.id?'selected':'')+'>'+esc(o.name)+'.output</option>').join('')+'</select>')+'<div class="callout">Termina la pipeline e restituisce tutti i risultati del nodo scelto, anche se eseguito più volte.</div>';
  else if(['read','click','write','scroll','hover','key'].includes(n.type)){
   content+=targetControl(n);
   if(n.type==='read')content+=field('Return value','<select data-property="attribute">'+['text','element','href','src','value','aria-label','id','class'].map(v=>'<option '+(n.attribute===v?'selected':'')+'>'+v+'</option>').join('')+'</select>')+toggle('multiple','Leggi più elementi',n);
   if(n.type==='write')content+=field('Content',input('content',n.content||''),'Input di testo o parametro collegato.')+toggle('enter','Invia Enter',n);
   if(n.type==='scroll')content+=field('Scroll times',input('times',n.times||1,'type="number" min="1"'));
   if(n.type==='key')content+=field('Key',input('key',n.key||'ENTER'));
   if(n.type!=='write')content+=toggle('safe','Wait for target (safe)',n);
  }
  else if(n.type==='python')content+=codeBox('Operation Python','python',n,'Riceve il dizionario inputs e restituisce un risultato.');
  else if(n.type==='wait_enter')content+='<div class="callout">La pipeline si sospende qui. Premi Resume nella barra superiore per continuare dalla stessa esecuzione.</div>';
  else if(n.type==='wait')content+=field('Seconds',input('seconds',n.seconds||1,'type="number" min="0"'));
  else if(n.type==='iterated')content+=field('Iterations',input('times',n.times||3,'type="number" min="1"'))+'<div class="callout">Qui il nodo conterrà un sottografo ripetuto e gli argomenti per ogni iterazione.</div>';
  else if(n.type==='procedure')content+='<button class="btn primary wide" style="width:100%;margin-bottom:10px" id="openProcedure">'+icon('box')+' Apri sottografo</button><div class="callout">I nodi del sottografo possono accedere ai parametri della procedura tramite input.nome_campo.</div>';
  content+='<div class="sub-heading">Control connections</div>'+links.filter(l=>l.kind==='control'&&l.from===n.id).map(l=>'<div class="switch-row"><span>'+esc(l.fromPort||'out')+' → '+esc(nodes.find(x=>x.id===l.to)?.name||l.to)+'</span><button class="btn small danger" data-disconnect="'+esc(l.fromPort||'out')+'">×</button></div>').join('')+'<div class="sub-heading">Data contract</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><button class="btn small" data-jump="input">Input · '+n.input.length+'</button><button class="btn small" data-jump="output">Output · '+n.output.length+'</button></div><div class="sub-heading">Python hooks</div><button class="btn small" style="width:100%;justify-content:flex-start" data-jump="python">'+icon('code')+' Pre-input / Pre-output</button>';
 }else if(tab==='input'||tab==='output')content=schemaMarkup(n,tab);
 else content='<div class="callout">Gli hook eseguono Python locale con accesso al contesto ctx. Esegui solamente codice fidato.</div>'+codeBox('Pre-input','preInput',n,'inputs → parametri dell’operazione.')+codeBox('Pre-output','preOutput',n,'result → output finale strutturato.');
 $('inspectorBody').innerHTML=content;
 $('inspectorBody').querySelectorAll('[data-property]').forEach(f=>{f.onchange=()=>{
 if(f.dataset.property==='name'){renameNode(n,f.value);f.value=n.name;return;}
 n[f.dataset.property]=f.value;
 const item=n.input.find(x=>x.name===f.dataset.property&&x.source==='manual');if(item)item.value=f.value;
 if(f.dataset.property==='sourceMode'){
   if(f.value==='xpath'&&!n.input.some(x=>x.name==='xpath'))n.input.push({name:'xpath',type:'str',source:'manual',value:n.xpath||''});
   if(f.value==='input'&&!n.input.some(x=>x.name==='items'))n.input.push({name:'items',type:'list',source:'manual',value:'[]'});
 }
 if(f.dataset.property==='conditionMode'&&f.value.startsWith('xpath')&&!n.input.some(x=>x.name==='xpath'))n.input.push({name:'xpath',type:'str',source:'manual',value:n.xpath||''});
 if(f.dataset.property==='attribute'&&n.type==='read'&&n.output[0])n.output[0].type=f.value==='element'?(n.multiple?'list[WebElement]':'WebElement?'):(n.multiple?'list[str?]':'str?');
 renderNodes();renderInspector();renderResult();highlight();persistLater();if(f.dataset.property==='xpath')validateXpath();
 }});
 $('inspectorBody').querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{n[b.dataset.toggle]=!n[b.dataset.toggle];if(b.dataset.toggle==='multiple'&&n.type==='read'&&n.output[0])n.output[0].type=n.attribute==='element'?(n.multiple?'list[WebElement]':'WebElement?'):(n.multiple?'list[str?]':'str?');renderNodes();renderInspector();highlight()});
 $('inspectorBody').querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{tab=b.dataset.jump;renderInspector()});
 $('inspectorBody').querySelectorAll('[data-schema]').forEach(f=>f.onchange=()=>{const sf=n[f.dataset.schema][Number(f.dataset.index)];sf[f.dataset.field]=f.value;if(f.dataset.schema==='input'&&sf.name==='xpath'&&f.dataset.field==='value')n.xpath=f.value;if(f.dataset.schema==='input')syncDataLinks(n);renderNodes();if(f.dataset.field==='source')renderInspector();persistLater()});
 $('inspectorBody').querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{n[b.dataset.remove].splice(Number(b.dataset.index),1);renderInspector();renderNodes()});
 $('inspectorBody').querySelectorAll('[data-add-schema]').forEach(b=>b.onclick=()=>{n[b.dataset.addSchema].push({name:'field_'+(n[b.dataset.addSchema].length+1),type:'str',source:'manual',value:''});renderInspector();renderNodes()});
 mountPythonEditors(n,$('inspectorBody'));
 $('inspectorBody').querySelectorAll('[data-disconnect]').forEach(b=>b.onclick=()=>{links=links.filter(l=>!(l.kind==='control'&&l.from===n.id&&(l.fromPort||'out')===b.dataset.disconnect));renderNodes();renderInspector();persistLater()});
 if($('setEntry'))$('setEntry').onclick=()=>{entryId=n.id;renderNodes();renderInspector();persistLater()};
 if($('openProcedure'))$('openProcedure').onclick=()=>openProcedure(n);
 if($('inspectorPick'))$('inspectorPick').onclick=()=>{ensurePanelVisible('browser');setPicking(!picking);};
 if($('validateXpath'))$('validateXpath').onclick=validateXpath;
 if($('xpathRef'))$('xpathRef').onchange=e=>{let key=e.target.value;if(key){n.xpathRef=key;applyXpath(xpathConfig[key]);validateXpath()}};
 
 highlight();
}
document.querySelectorAll('#inspectorTabs [data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;renderInspector();});
function applyXpath(xpath){
 const n=selected();if(!n||!xpath)return;n.xpath=xpath;
 const f=n.input.find(f=>f.name==='xpath'&&f.source==='manual');if(f)f.value=xpath;
 renderNodes();renderInspector();persistLater();
}
function renderBrowser(){
 const b=apiState.browser||{},img=$('browserImage'),placeholder=$('website').querySelector('.browser-placeholder');
 img.hidden=!b.connected||!b.image;placeholder.hidden=!!(b.connected&&b.image);
 $('browserStatus').innerHTML='<span class="statusdot"></span> '+(b.connected?'Chrome collegato':'Non connesso');
 $('browserStatus').classList.toggle('connection-ready',!!b.connected);
 if(b.image&&b.image!==liveImage){liveImage=b.image;img.src='data:image/png;base64,'+b.image;}
 if(b.url&&document.activeElement!==$('address'))$('address').value=b.url;
 $('browserViewLabel').textContent=b.connected?'Selenium · live snapshot':'Selenium';
 $('closeBrowser').disabled=!b.connected||foregroundBusy();$('syncBrowser').disabled=!b.connected||foregroundBusy();
 $('sendKeys').disabled=!b.connected||foregroundBusy();
 $('pickButton').disabled=!b.connected||foregroundBusy();
}
function renderPickerTray(){
 const tray=$('pickerTray'),state=apiState.picker||{},candidates=Array.isArray(state.candidates)?state.candidates.filter(c=>c&&typeof c.xpath==='string'):[];
 tray.hidden=!picking&&!candidates.length;
 if(tray.hidden){tray.replaceChildren();return;}
 if(!candidates.length){tray.innerHTML='<div class="tiny muted">Clicca gli elementi nella vista o in Chrome. ESC per terminare.</div>';return;}
 tray.innerHTML='<div class="tiny muted" style="margin-bottom:6px">'+(state.selected?.length||0)+' esempi · suggerimenti XPath Mapper</div>'+candidates.slice(0,12).map((c,i)=>'<button class="picker-candidate" data-candidate="'+i+'"><span style="display:flex;justify-content:space-between;font-size:9px;color:var(--muted)"><span>'+esc(c.kind)+'</span><span style="color:var(--accent)">'+esc(c.count)+' match</span></span><code>'+esc(c.xpath)+'</code></button>').join('');
 tray.querySelectorAll('[data-candidate]').forEach(b=>b.onclick=async()=>{applyXpath(candidates[Number(b.dataset.candidate)].xpath);await validateXpath()});
}
function highlight(){
 const state=apiState.picker||{},v=state.validation,p=state.selected?.length||0;
 $('matchStatus').textContent=v?(v.error?'XPath non valido':v.count+' match · '+p+' selezionati'):picking?'Clicca elementi nella pagina':'Nessuna verifica';
 if($('xpathValidationText')){$('xpathValidationText').textContent=v?(v.error||v.count+' elementi corrispondenti'):'Premi Verifica XPath';$('xpathValidation').style.opacity=v&&!v.error&&v.count?'1':'.65'}
 renderPickerTray();
}
// Automatic screenshots and picker polling share Selenium's single worker,
 // but manual commands take priority over the next scheduled refresh.
const backgroundJobs=new Set(['browser:snapshot','picker:state']);
function backgroundBusy(state=apiState){return !!state.busy&&backgroundJobs.has(state.job);}
function foregroundBusy(state=apiState){return !!state.busy&&!backgroundBusy(state);}
function showBusyReason(){
 return apiState.paused?'Pipeline in pausa: premi Resume oppure Stop.':'Runtime occupato: '+(apiState.job||'comando in corso')+'.';
}
async function waitForBackground(){
 const deadline=Date.now()+15000;
 if(backgroundJob||backgroundBusy())toast('Attendo il completamento del refresh del browser…');
 if(backgroundJob){
  let timer;
  try{await Promise.race([backgroundJob,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Aggiornamento browser ancora in corso. Riprova.')),15000);})]);}
  finally{clearTimeout(timer);}
 }
 // Refresh stale state (including another tab's current operation).
 if(apiState.busy)await refreshState();
 while(backgroundBusy()){
  if(Date.now()>=deadline)throw Error('Aggiornamento browser ancora in corso. Riprova.');
  await new Promise(resolve=>setTimeout(resolve,150));
  await refreshState();
 }
 if(foregroundBusy())throw Error(showBusyReason());
}
async function beginManual(){
 if(pending){toast('Un comando manuale è già in corso.');return false;}
 pending=true;
 try{await waitForBackground();return true;}
 catch(e){pending=false;toast(e.message);return false;}
}
async function manualApi(path,payload={}){
 try{return await api(path,payload);}
 catch(e){
  // Only retry a request explicitly rejected before it started.
  if(e.status!==409||e.message!=='The browser/runtime is busy')throw e;
  await refreshState();
  await waitForBackground();
  return api(path,payload);
 }
}
async function command(path,payload={}){
 if(!await beginManual())return null;
 try{const data=await manualApi(path,payload);await refreshState();return data;}
 catch(e){toast(e.message);await refreshState().catch(()=>{});return null;}
 finally{pending=false;}
}
async function setPicking(value){
 if(value&&!selected()){toast('Seleziona prima un nodo.');return;}
 if(!apiState.browser?.connected){if(value)toast('Avvia prima Chrome e apri una pagina.');return}
 if(value===picking)return;
 const data=await command('picker/'+(value?'start':'stop'),{});if(data){apiState.picker=data;updatePicking(data.active);highlight();}
}
function updatePicking(value){picking=!!value;$('pickButton').classList.toggle('picking',picking);$('pickButton').innerHTML=icon('target')+(picking?'Fine selezione':'Pick XPath');$('website').classList.toggle('picking',picking);}
async function validateXpath(){
 const n=selected();if(!n?.xpath)return;if(!apiState.browser?.connected){toast('Avvia Chrome prima di verificare.');return;}
 const data=await command('picker/validate',{xpath:n.xpath});if(data){apiState.picker=data;highlight()}
}
$('pickButton').onclick=()=>setPicking(!picking);
$('browserImage').onclick=async e=>{
 const b=apiState.browser,r=e.currentTarget.getBoundingClientRect();if(!b.connected||!r.width||!r.height)return;
 const payload={x:(e.clientX-r.left)*b.width/r.width,y:(e.clientY-r.top)*b.height/r.height};
 if(picking){const data=await command('picker/select',payload);if(data?.candidates?.length){applyXpath(data.xpath||data.candidates[0].xpath);apiState.picker=data;highlight();}}
 else await command('browser/click',payload);
};
$('browserImage').addEventListener('wheel',e=>{e.preventDefault();if(!pending&&!foregroundBusy())command('browser/scroll',{dx:e.deltaX,dy:e.deltaY});},{passive:false});
function openBrowser(){let url=$('address').value.trim();if(!url)url='/fixtures/catalog.html';return command('browser/navigate',{url})}
$('openAddress').onclick=openBrowser;$('address').onkeydown=e=>{if(e.key==='Enter')openBrowser()};
$('startBrowser').onclick=$('launchChrome').onclick=()=>command('browser/start');
$('closeBrowser').onclick=()=>command('browser/close');
$('syncBrowser').onclick=()=>command('browser/snapshot');
$('browserBack').onclick=()=>command('browser/back');$('browserRefresh').onclick=()=>command('browser/refresh');
$('fixture').onchange=()=>{let v=$('fixture').value;$('address').value=v==='catalog'?'/fixtures/catalog.html':v==='catalog2'?'/fixtures/catalog.html?page=2':'/fixtures/detail.html';openBrowser();};
$('sendKeys').onclick=async()=>{if(await command('browser/keys',{text:$('browserText').value}))$('browserText').value='';};
$('browserText').onkeydown=e=>{if(e.key==='Enter')$('sendKeys').click()};
window.addEventListener('keydown',e=>{if(e.key==='Escape'){if(document.querySelector('dialog[open]')||$('pythonDialog').open)return;if(drag){finishCanvasDrag(null,true);e.preventDefault();return;}if(focusedPanel&&!picking){focusedPanel=null;applyWorkspaceLayout();return}setPicking(false);armed=null;resetGroupingSelection();renderNodes();renderInspector();document.querySelectorAll('.port,.macro-port').forEach(p=>p.classList.remove('armed'))}});
function renderLogs(){$('logs').innerHTML=logEntries.map(x=>'<div class="log"><span class="time">'+esc(x.time)+'</span><span class="'+x.level+'">'+(x.level==='success'?'✓':x.level==='error'?'!':'›')+'</span><span class="message">'+esc(x.text)+'</span></div>').join('');if(apiState.traceback)$('logs').innerHTML+='<details style="margin-top:7px"><summary class="muted">Python traceback</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;color:var(--error-text)">'+esc(apiState.traceback)+'</pre></details>';$('logs').parentElement.scrollTop=$('logs').parentElement.scrollHeight;}
function log(text,level='info'){logEntries.push({text,level,time:new Date().toLocaleTimeString('it-IT',{hour12:false})});renderLogs()}
function resolvedInput(n){return apiState.inputs?.[n.id]||Object.fromEntries((n.input||[]).map(f=>[f.name,f.source==='manual'?f.value:{"binding":f.source}]));}
// Both modal editors borrow the one real Context panel from the dock.
function modalContextVisibility(){
 if(pythonContextHome)return $('pythonDialog').open&&pythonContextSide;
 if(window.StudioNotebook?.ownsContext())return window.StudioNotebook.contextVisible();
 return null;
}
function renderResult(){
 const n=selected(),isContext=resultTab==='context';$('outputName').textContent=isContext?'Runtime':(n?.name||'Output');const result=n?resultByNode[n.id]:undefined;
 document.querySelectorAll('[data-result]').forEach(b=>{const active=b.dataset.result===resultTab;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));});
 $('resultBody').hidden=isContext;$('panelContext').hidden=!(modalContextVisibility()??isContext);$('resultStatus').hidden=isContext;
 window.StudioContext?.layoutChanged();
 if(isContext)return;
 if(n&&resultTab==='history'){
  const history=executionHistory[n.id]||[];$('resultStatus').textContent=history.length+' execution(s)';
  $('resultBody').innerHTML=history.length?'<div class="history-list">'+history.map((h,i)=>'<div class="history-item"><div><strong>Run '+(i+1)+'</strong><br><span class="tiny muted">'+esc(h.url||'')+(h.branch?' · '+esc(h.branch):'')+'</span></div><code>'+esc(JSON.stringify(h.result))+'</code></div>').join('')+'</div>':'<div class="alternate-panel">Esegui la pipeline per vedere la cronologia.</div>';return;
 }
 if(!n||result===undefined&&resultTab!=='input'){$('resultStatus').textContent='Non eseguito';$('resultBody').innerHTML='<div class="alternate-panel">Esegui il nodo per visualizzare il risultato.</div>';return}
 if(resultTab==='input'||resultTab==='raw'){
  const value=resultTab==='input'?resolvedInput(n):(rawByNode[n.id]??result);$('resultStatus').textContent=resultTab==='input'?'Resolved input':'Raw operation result';$('resultBody').innerHTML='<pre class="raw">'+esc(JSON.stringify(value,null,2))+'</pre>';return;
 }
 if(Array.isArray(result)){
  const rows=result.map(v=>typeof v==='object'&&v!==null?v:{result:v}),keys=[...new Set(rows.flatMap(r=>Object.keys(r)))];
  $('resultStatus').textContent=rows.length+' rows · '+(n.output[0]?.type||'list');
  $('resultBody').innerHTML='<div class="table-meta"><span>Output finale · '+rows.length+' record</span><button id="copyResult" class="nav-button" style="padding:0">Copia JSON</button></div><table class="result-table"><thead><tr><th>#</th>'+keys.map(k=>'<th>'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+rows.map((r,i)=>'<tr><td>'+(i+1)+'</td>'+keys.map(k=>'<td title="'+esc(r[k])+'">'+esc(typeof r[k]==='object'?JSON.stringify(r[k]):r[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  $('copyResult').onclick=()=>copyText(JSON.stringify(result,null,2));
 }else{$('resultStatus').textContent=n.output[0]?.type||'result';$('resultBody').innerHTML='<pre class="raw">'+esc(JSON.stringify(result,null,2))+'</pre>';}
}
async function copyText(text){try{await navigator.clipboard.writeText(text);toast('JSON copiato.')}catch{toast('Copia non disponibile in questo contesto.')}}
document.querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>{resultTab=b.dataset.result;renderResult()});
function findEntry(ns,ls){return ns.find(n=>n.type==='open'&&!ls.some(l=>l.kind==='control'&&l.to===n.id))||ns.find(n=>!ls.some(l=>l.kind==='control'&&l.to===n.id))||ns[0];}
function getEntry(){return nodes.find(n=>n.id===entryId)||findEntry(nodes,links);}
async function execute(mode){
 if(apiState.packageRestartRequired){toast('Riavvia Scraper Studio dopo l’installazione del package.');return;}
 if(pending){toast('Un comando manuale è già in corso.');return;}
 if(!nodes.length){toast('Aggiungi almeno un nodo.');return;}
 if(mode==='from'&&!selected()){toast('Seleziona un nodo atomico.');return;}
 if(!trustAccepted){
  if(!confirm('La pipeline esegue Python locale con accesso completo al computer. Esegui solo codice che hai scritto o verificato. Confermi?'))return;
  trustAccepted=true;
 }
 syncScope();persistLater();const payload=JSON.parse(JSON.stringify({graph:graphHere(),mode,nodeId:chosen,inputs:projectInputs,pythonModules,trusted:true}));
 if(!await beginManual())return;
 try{await manualApi('run',payload);await refreshState();toast('Esecuzione avviata.');}
 catch(e){toast(e.message);}
 finally{pending=false;}
}
async function refreshState(){
 const next=await api('state');
 if(next.revision<=renderRevision)return;
 const before=apiState,oldStatus=JSON.stringify(before.statuses||{});apiState=next;renderRevision=next.revision;
 resultByNode=next.results||{};rawByNode=next.raw||{};executionHistory=next.history||{};logEntries=next.logs||[];
 for(const n of nodes)n.status=next.statuses?.[n.id]||'';
 if(oldStatus!==JSON.stringify(next.statuses||{})){const d=drag;if(!d)renderNodes();}
 $('runAll').disabled=foregroundBusy(next)&&!next.paused;$('runAll').innerHTML=icon('play')+(next.paused?'Resume':'Run pipeline');$('runAll').title=next.paused?'Riprendi la pipeline sospesa':'Esegui pipeline';updateGroupTools();$('runNode').disabled=foregroundBusy(next)||!selected();$('runUntil').disabled=foregroundBusy(next)||!selected();$('runFrom').disabled=foregroundBusy(next)||!selected();
 $('stopRun').hidden=!(next.busy&&next.job==='run');
 $('runtimeState').textContent=next.paused?'Paused · Wait for Enter':backgroundBusy(next)?'Browser · Sync':next.busy?'Running · '+next.job:next.packageRestartRequired?'Riavvio richiesto':'Runtime locale';$('footerState').textContent=next.paused?'In pausa · premi Resume':backgroundBusy(next)?'Aggiornamento browser':next.busy?'In esecuzione':next.packageRestartRequired?'Riavvia Studio dopo installazione package':next.error?'Errore · '+next.error:'Runtime locale';
 updatePicking(next.picker?.active);renderBrowser();renderLogs();renderResult();highlight();
 window.StudioContext?.stateChanged(next);
 if(next.notebookBusy)$('runAll').disabled=true;
 window.StudioNotebook?.stateChanged(next);
 if(foregroundBusy(before)&& !foregroundBusy(next) && next.error)toast(next.error);
}
$('stopRun').onclick=async()=>{try{await api('stop',{});toast('Stop richiesto (al prossimo step).')}catch(e){toast(e.message)}};
$('runAll').onclick=async()=>{if(apiState.paused){$('runAll').disabled=true;try{await api('resume',{});await refreshState();}catch(e){toast(e.message);$('runAll').disabled=false}return;}return execute('pipeline');};$('runNode').onclick=()=>execute('node');$('runUntil').onclick=()=>execute('until');$('runFrom').onclick=()=>execute('from');
$('clearLogs').onclick=async()=>{await api('clear-logs',{});await refreshState()};
/* Workspace layout. This state is intentionally separate from pipeline JSON. */
const WORKSPACE_KEY='scraperStudio.layout.v1';
const panelOrder=['library','canvas','browser','inspector'];
const panelIds={library:'panelLibrary',canvas:'panelCanvas',browser:'panelBrowser',inspector:'panelInspector',logs:'panelLogs',output:'panelOutput'};
const panelMin={library:110,canvas:190,browser:230,inspector:245,logs:180,output:220};
const defaultLayout=()=>({widths:{library:166,canvas:450,browser:Math.max(260,Math.round(innerWidth*.26)),inspector:Math.max(260,Math.round(innerWidth*.24)),logs:Math.round(innerWidth*.36)},collapsed:{library:false,canvas:false,browser:innerWidth<980,inspector:false,logs:false,output:false},dockHeight:(typeof innerHeight==='number'&&innerHeight>900)?255:220,dockCollapsed:false});
let layout=defaultLayout(),focusedPanel=null,lastCanvasSize=null,resizeDrag=null,canvasWasVisible=false;
try{const saved=JSON.parse(localStorage.getItem(WORKSPACE_KEY)||'null');if(saved){for(const k of Object.keys(layout.widths))if(Number.isFinite(saved.widths?.[k]))layout.widths[k]=Math.max(100,saved.widths[k]);for(const k of Object.keys(layout.collapsed))if(typeof saved.collapsed?.[k]==='boolean')layout.collapsed[k]=saved.collapsed[k];if(Number.isFinite(saved.dockHeight))layout.dockHeight=saved.dockHeight;layout.dockCollapsed=!!saved.dockCollapsed;}}catch{}
function saveLayout(){try{localStorage.setItem(WORKSPACE_KEY,JSON.stringify(layout))}catch{}}
function clamp(value,min,max){return Math.max(min,Math.min(max,value))}
function trackWidths(available){
 const gap=5,rail=35,space=Math.max(140,available-gap*3);
 if(panelOrder.every(k=>layout.collapsed[k]))layout.collapsed.canvas=false;
 const flex=panelOrder.find(k=>!layout.collapsed[k]&&k==='canvas')||panelOrder.find(k=>!layout.collapsed[k]&&k==='browser')||panelOrder.find(k=>!layout.collapsed[k]);
 let widths={},used=0;
 for(const k of panelOrder){if(k===flex)continue;widths[k]=layout.collapsed[k]?rail:Math.max(panelMin[k],layout.widths[k]||panelMin[k]);used+=widths[k];}
 const need=Math.max(0,used+panelMin[flex]-space);
 if(need){
  let remaining=need;for(const k of [...panelOrder].reverse()){if(k===flex||layout.collapsed[k])continue;const delta=Math.min(remaining,Math.max(0,widths[k]-panelMin[k]));widths[k]-=delta;remaining-=delta;}
  // On a very narrow window reduce non-flex tracks further instead of overflowing.
  for(const k of [...panelOrder].reverse()){if(k===flex||layout.collapsed[k]||remaining<=0)continue;const delta=Math.min(remaining,Math.max(0,widths[k]-85));widths[k]-=delta;remaining-=delta;}
 }
 widths[flex]=Math.max(60,space-Object.values(widths).reduce((a,b)=>a+b,0));
 return widths;
}
function applyWorkspaceLayout(persist=false){
 const work=$('workbench'),shell=$('shell'),dock=$('dock');
 const previous=$('viewport');const prior=lastCanvasSize;
 const all=Object.keys(panelIds);
 document.body.classList.toggle('studio-focused',!!focusedPanel);
 for(const k of all){const p=$(panelIds[k]);p.classList.toggle('is-collapsed',!focusedPanel&&!!layout.collapsed[k]);
  p.style.display=focusedPanel&&k!==focusedPanel?'none':'flex';}
 for(const [id,left,right] of [['splitLibrary','library','canvas'],['splitCanvas','canvas','browser'],['splitBrowser','browser','inspector'],['splitDockColumns','logs','output']]){
  const el=$(id);el.style.display=focusedPanel?'none':'block';el.classList.toggle('inactive',!!(layout.collapsed[left]||layout.collapsed[right]));}
 $('splitDock').style.display=focusedPanel?'none':'block';
 $('splitDock').classList.toggle('inactive',layout.dockCollapsed||(layout.collapsed.logs&&layout.collapsed.output));
 if(focusedPanel){
  work.style.gridTemplateColumns='minmax(0,1fr)';shell.style.gridTemplateRows='minmax(0,1fr) 25px';dock.style.display='none';
 }else{
  const w=trackWidths(work.clientWidth||innerWidth);
  work.style.gridTemplateColumns=panelOrder.map(k=>w[k]+'px').join(' 5px ');
  dock.style.display='grid';
  const allCollapsed=layout.collapsed.logs&&layout.collapsed.output;
  const dockSmall=layout.dockCollapsed||allCollapsed;
  const dh=dockSmall?36:clamp(layout.dockHeight,120,Math.max(120,shell.clientHeight-160));
  shell.style.gridTemplateRows='minmax(0,1fr) 5px '+dh+'px 25px';
  dock.classList.toggle('dock-minimized',dockSmall);dock.classList.toggle('both-collapsed',allCollapsed);
  const dw=Math.max(75,dock.clientWidth||innerWidth);
  const logWidth=allCollapsed?Math.floor((dw-5)/2):layout.collapsed.logs?35:layout.collapsed.output?dw-40:clamp(layout.widths.logs,Math.min(180,dw*.35),Math.max(180,dw-225));
  dock.style.gridTemplateColumns=logWidth+'px 5px minmax(0,1fr)';
 }
 for(const k of ['canvas','browser','inspector']){
  const b=$('toggle'+k[0].toUpperCase()+k.slice(1));b.classList.toggle('active',focusedPanel?focusedPanel===k:!layout.collapsed[k]);
 }
 document.querySelectorAll('[data-panel-focus]').forEach(b=>{const active=focusedPanel===b.dataset.panelFocus;b.title=active?'Ripristina layout':'Espandi pannello';b.setAttribute('aria-label',b.title);b.innerHTML=icon(active?'contract':'expand')});
 $('leaveFocus').hidden=!focusedPanel;$('toggleDock').textContent=layout.dockCollapsed?'⌃':'⌄';
 // Preserve the canvas world point shown at its center when a panel changes size.
 const now={w:previous.clientWidth,h:previous.clientHeight};
 if(now.w&&now.h){if(prior&&prior.w&&prior.h){pan.x+=(now.w-prior.w)/2;pan.y+=(now.h-prior.h)/2;applyTransform();}lastCanvasSize=now;if(!canvasWasVisible)drawLinks();}
 canvasWasVisible=!!(now.w&&now.h);
 window.StudioContext?.layoutChanged();
 if(persist)saveLayout();
}
function togglePanel(k){
 if(focusedPanel){focusedPanel=null;layout.collapsed[k]=false;}
 else layout.collapsed[k]=!layout.collapsed[k];
 applyWorkspaceLayout(true);
}
function ensurePanelVisible(k){
 if(focusedPanel&&focusedPanel!==k)focusedPanel=null;
 if(layout.collapsed[k])layout.collapsed[k]=false;
 applyWorkspaceLayout(true);
}
function focusPanel(k){focusedPanel=focusedPanel===k?null:k;applyWorkspaceLayout()}
function toggleDock(){
 if(focusedPanel){focusedPanel=null;layout.dockCollapsed=false;}else layout.dockCollapsed=!layout.dockCollapsed;
 applyWorkspaceLayout(true);
}
function syncPanels(){applyWorkspaceLayout()}
function toggleBrowser(){togglePanel('browser')}
function bindSplitter(id,left,right){
 const el=$(id),axis=id==='splitDock'?'y':'x';
 const start=e=>{
  if(focusedPanel||el.classList.contains('inactive'))return;
  e.preventDefault();e.stopPropagation();
  resizeDrag={el,id,axis,left,right,start:axis==='y'?e.clientY:e.clientX,
   leftWidth:left?$(panelIds[left]).getBoundingClientRect().width:0,
   rightWidth:right?$(panelIds[right]).getBoundingClientRect().width:0,
   dockHeight:$('dock').getBoundingClientRect().height};
  el.classList.add('dragging');document.body.classList.add('resizing-panels');document.body.classList.toggle('horizontal-resize',axis==='y');el.setPointerCapture?.(e.pointerId);
 };
 const move=delta=>{
  if(axis==='y'){layout.dockHeight=clamp(resizeDrag.dockHeight-delta,120,Math.max(120,$('shell').clientHeight-160));}
  else{
   const total=resizeDrag.leftWidth+resizeDrag.rightWidth;
   const a=clamp(resizeDrag.leftWidth+delta,Math.min(panelMin[left],total/2),Math.max(total/2,total-panelMin[right]));
   if(left!=='output')layout.widths[left]=a;
   if(right!=='output')layout.widths[right]=total-a;
  }
  applyWorkspaceLayout();
 };
 el.addEventListener('pointerdown',start);
 el.addEventListener('pointermove',e=>{if(resizeDrag?.el===el)move((axis==='y'?e.clientY:e.clientX)-resizeDrag.start)});
 const finish=()=>{if(resizeDrag?.el===el){resizeDrag=null;el.classList.remove('dragging');document.body.classList.remove('resizing-panels','horizontal-resize');saveLayout();}};
 el.addEventListener('pointerup',finish);el.addEventListener('pointercancel',finish);el.addEventListener('lostpointercapture',finish);
 el.addEventListener('keydown',e=>{if(el.classList.contains('inactive'))return;const delta=axis==='y'?(e.key==='ArrowUp'?-20:e.key==='ArrowDown'?20:0):(e.key==='ArrowLeft'?-20:e.key==='ArrowRight'?20:0);if(!delta)return;e.preventDefault();resizeDrag={el,id,axis,left,right,leftWidth:left?$(panelIds[left]).getBoundingClientRect().width:0,rightWidth:right?$(panelIds[right]).getBoundingClientRect().width:0,dockHeight:$('dock').getBoundingClientRect().height};move(delta);finish()});
}
function initializeWorkspace(){
 document.querySelectorAll('[data-panel-minimize]').forEach(b=>b.onclick=()=>{const k=b.dataset.panelMinimize;if(focusedPanel){focusedPanel=null;layout.collapsed[k]=true;applyWorkspaceLayout(true)}else togglePanel(k)});
 document.querySelectorAll('[data-panel-restore]').forEach(b=>b.onclick=()=>{layout.collapsed[b.dataset.panelRestore]=false;if(['logs','output'].includes(b.dataset.panelRestore))layout.dockCollapsed=false;applyWorkspaceLayout(true)});
 document.querySelectorAll('[data-panel-focus]').forEach(b=>b.onclick=()=>focusPanel(b.dataset.panelFocus));
 $('toggleCanvas').onclick=()=>togglePanel('canvas');$('toggleBrowser').onclick=toggleBrowser;$('toggleInspector').onclick=()=>togglePanel('inspector');
 $('leaveFocus').onclick=()=>{focusedPanel=null;applyWorkspaceLayout()};
 $('toggleDock').onclick=$('toggleDockGlobal').onclick=toggleDock;
 bindSplitter('splitLibrary','library','canvas');bindSplitter('splitCanvas','canvas','browser');bindSplitter('splitBrowser','browser','inspector');bindSplitter('splitDockColumns','logs','output');bindSplitter('splitDock',null,null);
 applyWorkspaceLayout();
 window.StudioContext?.init({request:api,notify:toast,refreshState,getState:()=>apiState,
  visible:()=>modalContextVisibility()??(resultTab==='context'&&!focusedPanel&&!layout.collapsed.output&&!layout.dockCollapsed)});
}

/* Python syntax highlighting and indentation. Pure rendering; source remains the
   existing node property and the runtime is not touched. */
const pythonKeywords=new Set('and as assert async await break case class continue def del elif else except False finally for from global if import in is lambda match None nonlocal not or pass raise return True try while with yield'.split(' '));
const pythonBuiltins=new Set('abs all any bool bytes callable chr dict dir enumerate filter float format getattr hasattr hash int isinstance issubclass iter len list map max min next object open ord print range repr reversed round set sorted str sum super tuple type vars zip ValueError RuntimeError Exception KeyError TypeError'.split(' '));
function pythonHighlight(code){
 const rx=/(?:[rRuUbBfF]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*(?:"|(?=\n|$))|'(?:\\.|[^'\\\n])*(?:'|(?=\n|$)))|#[^\n]*|@[A-Za-z_]\w*(?:\.\w+)*|\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?j?)\b|\b[A-Za-z_]\w*\b|[-+*/%<>=!&|^~:.,(){}\[\]]/g;
 let out='',pos=0,expectName=false;
 for(const m of code.matchAll(rx)){out+=esc(code.slice(pos,m.index));const t=m[0];let kind='';
  if(t[0]==='#')kind='comment';else if(t[0]==='@')kind='decorator';else if(/^[rRuUbBfF]{0,2}["']/.test(t))kind='string';else if(/^\d/.test(t))kind='number';else if(pythonKeywords.has(t)){kind='keyword';expectName=t==='def'||t==='class';}else if(expectName){kind='name';expectName=false;}else if(pythonBuiltins.has(t))kind='builtin';else if(/^[^\w]/.test(t))kind='op';else if(code.slice(m.index+t.length).match(/^\s*\(/))kind='name';
  out+=kind?'<span class="py-'+kind+'">'+esc(t)+'</span>':esc(t);pos=m.index+t.length;
 }
 return out+esc(code.slice(pos));
}
function pythonEditorMarkup(prop,n,expanded=false,modulePath=null){
 const filename=modulePath||prop.replace(/[A-Z]/g,m=>'_'+m.toLowerCase())+'.py';
 return '<div class="py-editor" data-py-wrap="'+esc(prop)+'"><div class="codehead"><span class="mono">'+esc(filename)+'</span><span class="py-lang">Python</span>'+(expanded?'':'<button type="button" class="py-expand" data-expand-code="'+esc(prop)+'" title="Apri editor grande" aria-label="Apri editor grande">'+icon('expand')+'</button>')+'</div><div class="py-area"><div class="py-gutter" aria-hidden="true"><pre></pre></div><div class="py-layer"><pre class="py-highlight" aria-hidden="true"></pre><textarea class="py-source" aria-label="'+esc(filename)+'" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off" data-code="'+esc(prop)+'">'+esc(n[prop]||'')+'</textarea></div></div></div>';
}
function codeBox(label,prop,n,hint){return '<div class="field-label">'+label+'</div>'+pythonEditorMarkup(prop,n)+'<p class="tiny muted" style="margin:-6px 0 15px;line-height:1.55">'+hint+'</p>'}
function editorEdit(text,start,end,key,shift=false){
 const lineStart=start===0?0:text.lastIndexOf('\n',start-1)+1;
 const lineEnd=text.indexOf('\n',end);
 if(key==='Enter'){
  const before=text.slice(lineStart,start),indent=(before.match(/^[ \t]*/)||[''])[0].replace(/\t/g,'    ');
  const extra=/:\s*(?:#.*)?$/.test(before)?'    ':'';
  const insert='\n'+indent+extra;return {from:start,to:end,insert,start:start+insert.length,end:start+insert.length};
 }
 if(key==='Backspace'&&start===end){const before=text.slice(lineStart,start);if(before&&/^[ \t]+$/.test(before)){const n=before.endsWith('\t')?1:Math.min(before.length,((before.length-1)%4)+1);return {from:start-n,to:start,insert:'',start:start-n,end:start-n}}return null;}
 if(key!=='Tab')return null;
 if(start===end&&!shift){const count=4-((start-lineStart)%4);return {from:start,to:end,insert:' '.repeat(count),start:start+count,end:start+count}}
 const last=end>start&&text[end-1]==='\n'?end-1:(lineEnd===-1?text.length:lineEnd);
 const from=lineStart,to=Math.max(from,last),block=text.slice(from,to);
 const lines=block.split('\n');let firstDiff=0,totalDiff=0;
 const changed=lines.map((l,i)=>{const count=shift?(l.startsWith('\t')?1:Math.min(4,(l.match(/^ */)||[''])[0].length)):4;const diff=shift?-count:count;if(i===0)firstDiff=diff;totalDiff+=diff;return shift?l.slice(count):'    '+l}).join('\n');
 const newStart=Math.max(from,start+firstDiff);return {from,to,insert:changed,start:newStart,end:Math.max(newStart,end+totalDiff)};
}
const editorBindings=new WeakMap(),modernEditors=new Map();
function destroyEditors(container){
 for(const [host,binding] of modernEditors)if(host===container||container.contains?.(host)){binding.editor.destroy();modernEditors.delete(host);}
}
function syncOtherEditors(n,prop,value,except){
 for(const [host,binding] of modernEditors)if(host!==except&&binding.node===n&&binding.prop===prop)binding.editor.setValue(value);
 document.querySelectorAll('textarea[data-code]').forEach(other=>{if(other.dataset.code===prop&&editorBindings.get(other)?.node===n){other.value=value;editorBindings.get(other).paint();}});
}
function mountPythonEditors(n,container,modulePath=null){
 container.querySelectorAll('[data-py-wrap]').forEach(wrapper=>{
  const ta=wrapper.querySelector('textarea'),mirror=wrapper.querySelector('.py-highlight'),gutter=wrapper.querySelector('.py-gutter pre'),prop=ta.dataset.code;
  ta.value=n[prop]||'';
  if(window.StudioPythonEditor?.create){
   const area=wrapper.querySelector('.py-area'),header=wrapper.querySelector('.codehead'),status=document.createElement('span');
   status.className='ide-status';status.textContent='Python';header.append(status);
   area.classList.add('modern-area');area.replaceChildren();
   const host=document.createElement('div');host.className='ide-host';area.append(host);
   const editor=window.StudioPythonEditor.create(host,{
    value:n[prop]||'',theme,
    onChange(value){n[prop]=value;trustAccepted=false;persistLater();syncOtherEditors(n,prop,value,host);},
    report(message){status.textContent=message;status.title=message;},
    request(action,code,cursor){return api('python/analyze',{action,code,...cursor,modules:pythonModules,modulePath});}
   });
   modernEditors.set(host,{editor,node:n,prop});
   const expand=wrapper.querySelector('[data-expand-code]');if(expand)expand.onclick=()=>{const {start,end}=editor.selection();openPythonDialog(n,prop,start,end);};
   return;
  }
  wrapper.querySelector('.py-lang').textContent='Python · base editor';wrapper.querySelector('.py-lang').title='Esegui npm install && npm run build in scraper-studio per abilitare CodeMirror';
  const paint=()=>{mirror.innerHTML=pythonHighlight(ta.value)+'\n';gutter.textContent=Array.from({length:ta.value.split('\n').length},(_,i)=>i+1).join('\n');mirror.style.transform='translate('+(-ta.scrollLeft)+'px,'+(-ta.scrollTop)+'px)';gutter.style.transform='translateY('+(-ta.scrollTop)+'px)';};
  const syncScroll=()=>{mirror.style.transform='translate('+(-ta.scrollLeft)+'px,'+(-ta.scrollTop)+'px)';gutter.style.transform='translateY('+(-ta.scrollTop)+'px)';};
  const syncValue=()=>{n[prop]=ta.value;trustAccepted=false;persistLater();paint();
   document.querySelectorAll('textarea[data-code]').forEach(other=>{if(other!==ta&&other.dataset.code===prop&&editorBindings.get(other)?.node===n){other.value=ta.value;editorBindings.get(other).paint();}});};
  ta.addEventListener('input',syncValue);ta.addEventListener('scroll',syncScroll);
  ta.addEventListener('keydown',e=>{if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;const change=editorEdit(ta.value,ta.selectionStart,ta.selectionEnd,e.key,e.shiftKey);if(!change)return;e.preventDefault();ta.setRangeText(change.insert,change.from,change.to,'end');ta.setSelectionRange(change.start,change.end);syncValue();});
  editorBindings.set(ta,{node:n,paint});paint();
  const expand=wrapper.querySelector('[data-expand-code]');if(expand)expand.onclick=()=>openPythonDialog(n,prop,ta.selectionStart,ta.selectionEnd);
 });
}
const PY_CONTEXT_KEY='scraperStudio.pythonEditor.context.v1';
let pythonContextHome=null,pythonContextSide=true,pythonContextWidth=390;
try{
 const saved=JSON.parse(localStorage.getItem(PY_CONTEXT_KEY)||'null');
 if(saved&&typeof saved.side==='boolean')pythonContextSide=saved.side;
 if(saved&&Number.isFinite(saved.width))pythonContextWidth=Math.max(200,Math.min(850,saved.width));
}catch{}
function savePythonContextLayout(){
 try{localStorage.setItem(PY_CONTEXT_KEY,JSON.stringify({side:pythonContextSide,width:pythonContextWidth}));}catch{}
}
function refreshPythonDialogEditor(){
 for(const [host,binding] of modernEditors)if($('pythonDialogEditor').contains?.(host))binding.editor.refresh();
}
function setPythonContextWidth(value){
 const max=Math.min(850,$('pythonDialogLayout').clientWidth*.65)||850;
 const min=Math.min(270,max);
 pythonContextWidth=Math.max(min,Math.min(max,value));
 $('pythonDialogLayout').style.setProperty('--nb-side',pythonContextWidth+'px');
 refreshPythonDialogEditor();
}
function setPythonContextSide(value){
 pythonContextSide=value;
 $('pythonContextSidebar').hidden=!value;$('pythonContextSplitter').hidden=!value;
 $('pythonDialogLayout').classList.toggle('nb-no-side',!value);
 $('pythonToggleContext').setAttribute('aria-pressed',String(value));
 renderResult();refreshPythonDialogEditor();savePythonContextLayout();
}
function openPythonDialog(n,prop,start=0,end=start){
 const dlg=$('pythonDialog');
 // A native modal normally prevents opening the other modal simultaneously.
 if(dlg.open||window.StudioNotebook?.ownsContext())return;
 destroyEditors($('pythonDialogEditor'));
 const label=prop==='preInput'?'Pre-input':prop==='preOutput'?'Pre-output':prop==='conditionCode'?'Condition':prop==='iterableCode'?'Iterable':'Python operation';
 $('pythonDialogTitle').textContent=label;$('pythonDialogSubtitle').textContent=n.name+' · '+n.id;$('pythonDialogEditor').innerHTML=pythonEditorMarkup(prop,n,true);
 mountPythonEditors(n,$('pythonDialogEditor'));
 const panel=$('panelContext');pythonContextHome=panel.parentNode;
 $('pythonContextHost').appendChild(panel);
 try{dlg.showModal();}catch(e){pythonContextHome.appendChild(panel);pythonContextHome=null;renderResult();throw e;}
 setPythonContextWidth(pythonContextWidth);setPythonContextSide(pythonContextSide);
 const host=$('pythonDialogEditor').querySelector('.ide-host');const binding=modernEditors.get(host);
 if(binding){binding.editor.refresh();binding.editor.select(start,end);}else{const ta=$('pythonDialogEditor').querySelector('textarea');ta.focus();ta.setSelectionRange(start,end);}
 refreshState().catch(()=>{});
}
$('closePythonDialog').onclick=()=>$('pythonDialog').close();
$('pythonDialog').addEventListener('close',()=>{
 destroyEditors($('pythonDialogEditor'));$('pythonDialogEditor').replaceChildren();
 if(pythonContextHome){pythonContextHome.appendChild($('panelContext'));pythonContextHome=null;renderResult();}
});
$('pythonToggleContext').onclick=()=>setPythonContextSide(!pythonContextSide);
$('pythonHideContext').onclick=()=>setPythonContextSide(false);
{
 const splitter=$('pythonContextSplitter');let start=null;
 splitter.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();start={x:e.clientX,width:pythonContextWidth};splitter.setPointerCapture(e.pointerId);});
 splitter.addEventListener('pointermove',e=>{if(start)setPythonContextWidth(start.width+start.x-e.clientX);});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])splitter.addEventListener(type,()=>{start=null;savePythonContextLayout();});
 splitter.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setPythonContextWidth(pythonContextWidth+(e.key==='ArrowLeft'?20:-20));savePythonContextLayout();}});
}

/* Python import roots are project assets, not canvas nodes. */
function normalizeModules(spec){
 if(spec==null)return {files:[],roots:[],packages:[],env:[]};
 if(typeof spec!=='object'||Array.isArray(spec)||!Array.isArray(spec.files)||!Array.isArray(spec.roots)||spec.files.length>400||spec.roots.length>12)throw Error('Configurazione dei moduli Python non valida.');
 const names=new Set();let size=0;
 const files=spec.files.map(f=>{
  if(!f||typeof f.path!=='string'||typeof f.source!=='string'||! /^(?:[A-Za-z_][A-Za-z0-9_]*\/)*[A-Za-z_][A-Za-z0-9_]*\.py$/.test(f.path)||f.path.length>400)throw Error('Percorso modulo Python non valido: '+(f?.path||''));
  const name=f.path.toLowerCase();if(names.has(name))throw Error('Modulo duplicato: '+f.path);names.add(name);
  size+=new Blob([f.source]).size;if(size>1500000)throw Error('Moduli incorporati oltre 1.5 MB: collega una cartella locale.');
  return {path:f.path,source:f.source};
 });
 if(spec.roots.some(p=>typeof p!=='string'||!p.trim()||p.length>4096))throw Error('Cartella Python non valida.');
 const roots=[...new Set(spec.roots)],packages=spec.packages??[],associations=spec.env??[];
 if(!Array.isArray(packages)||packages.length>30||packages.some(p=>typeof p!=='string'||!p.trim()||p.length>4096)||!Array.isArray(associations)||associations.length>442)throw Error('Configurazione package / .env non valida.');
 const targets=new Set(),env=associations.map(e=>{
  if(!e||!['file','root','package'].includes(e.kind)||typeof e.target!=='string'||typeof e.path!=='string'||!e.path.trim()||e.path.length>4096)throw Error('Associazione .env non valida.');
  if(!(e.kind==='file'?files.some(f=>f.path===e.target):e.kind==='root'?roots.includes(e.target):packages.includes(e.target)))throw Error('Destinazione .env non presente nel progetto.');
  const key=e.kind+'|'+e.target;if(targets.has(key))throw Error('Associazione .env duplicata.');targets.add(key);
  return {kind:e.kind,target:e.target,path:e.path};
 });
 return {files,roots,packages:[...new Set(packages)],env};
}
function mergeModules(current,incoming,replace=false){
 current=normalizeModules(current);incoming=normalizeModules(incoming);
 const files=new Map(current.files.map(f=>[f.path.toLowerCase(),f]));
 for(const file of incoming.files){
  const key=file.path.toLowerCase(),old=files.get(key);
  if(old&&old.source!==file.source&&!replace)throw Error('Conflitto modulo Python: '+file.path+'. Rinomina il package o rimuovi il file in conflitto.');
  files.set(key,old&&old.source===file.source?old:file);
 }
 const env=new Map(current.env.map(e=>[e.kind+'|'+e.target,e]));
 for(const e of incoming.env){
  const key=e.kind+'|'+e.target,old=env.get(key);
  if(old&&old.path!==e.path)throw Error('Conflitto .env per '+e.target+'. Modifica l’associazione prima di importare.');
  env.set(key,e);
 }
 return normalizeModules({files:[...files.values()],roots:[...new Set([...current.roots,...incoming.roots])],packages:[...new Set([...current.packages,...incoming.packages])],env:[...env.values()]});
}
let activeModule=null,packageStatuses={},lastImportedFiles=[];
function updateModuleCount(){$('moduleCount').textContent=String(pythonModules.files.length+pythonModules.roots.length+(pythonModules.packages||[]).length);}
function modulesChanged(){trustAccepted=false;updateModuleCount();persistLater();}
function envFor(kind,target){return pythonModules.env.find(e=>e.kind===kind&&e.target===target)?.path||'';}
function envButton(kind,target){
 const path=envFor(kind,target);
 return '<button class="module-env '+(path?'has-env':'')+'" data-env-kind="'+kind+'" data-env-target="'+esc(target)+'" title="'+esc(path||'Associa file .env')+'">.env'+(path?' ✓':'')+'</button>';
}
function removeModule(kind,target){
 const key=kind==='file'?'files':kind==='root'?'roots':'packages';
 pythonModules[key]=pythonModules[key].filter(f=>(kind==='file'?f.path:f)!==target);
 pythonModules.env=pythonModules.env.filter(e=>e.kind!==kind||e.target!==target);
 modulesChanged();renderModules();
}
async function setModuleEnv(kind,targets){
 if(!targets.length)return;
 const existing=targets.map(t=>envFor(kind,t));
 const current=existing.every(p=>p===existing[0])?existing[0]:'';
 const path=prompt('Percorso assoluto del file .env (campo vuoto per scollegare). Vale per l’intera esecuzione della pipeline.',current);
 if(path===null)return;
 try{
  const env=pythonModules.env.filter(e=>!(e.kind===kind&&targets.includes(e.target)));
  if(path.trim())targets.forEach(target=>env.push({kind,target,path:path.trim()}));
  const spec=normalizeModules({...pythonModules,env});
  // Removing a missing path is always permitted; adding one is verified locally.
  pythonModules=path.trim()?await api('python/modules/validate',spec):spec;
  modulesChanged();renderModules();
 }catch(e){toast(e.message);}
}
function packageStatusText(path){
 const status=packageStatuses[path];
 return !status?'Da verificare':status.installed?(status.name||'Installato')+(status.version?' · '+status.version:''):'Non installato';
}
function updatePackageRows(){
 $('modulesList').querySelectorAll('[data-package-status]').forEach(el=>{el.textContent=packageStatusText(el.dataset.packageStatus);});
 $('modulesList').querySelectorAll('[data-install-package]').forEach(b=>{b.textContent=packageStatuses[b.dataset.installPackage]?.installed?'Reinstalla':'Installa';});
 $('packageRestartNote').hidden=!apiState.packageRestartRequired;
}
async function refreshPackageStatuses(){
 const paths=[...pythonModules.packages];
 try{const data=await api('python/packages/status',{paths});packageStatuses=data.packages||{};if(data.restartRequired)apiState.packageRestartRequired=true;updatePackageRows();}
 catch{updatePackageRows();}
}
function renderModules(){
 const area=$('moduleEditor'),list=$('modulesList');
 destroyEditors(area);
 if(!pythonModules.files.some(f=>f.path===activeModule))activeModule=pythonModules.files[0]?.path||null;
 const sorted=pythonModules.files.slice().sort((a,b)=>a.path.localeCompare(b.path));
 const dirs=[...new Set(sorted.map(f=>f.path.includes('/')?f.path.slice(0,f.path.lastIndexOf('/')):''))];
 list.innerHTML='<div class="module-section"><div class="sub-heading">File incorporati</div>'+(sorted.length?'<button class="btn small" id="envAllFiles">.env tutti</button>':'')+'</div>'+
 (lastImportedFiles.some(p=>sorted.some(f=>f.path===p))?'<button class="btn small" id="envLastImport">.env ultimo import</button>':'')+
 dirs.map(dir=>'<div class="module-folder-label"><span title="'+esc(dir)+'">'+esc(dir||'File alla radice')+'</span><button class="module-env" data-env-folder="'+esc(dir)+'" title="Associa .env a tutti i file in questa cartella">.env</button></div>'+
 sorted.filter(f=>(f.path.includes('/')?f.path.slice(0,f.path.lastIndexOf('/')):'')===dir).map(f=>'<div class="module-row '+(activeModule===f.path?'active':'')+'"><button data-module-file="'+esc(f.path)+'" title="'+esc(f.path)+'">'+icon('code')+' <span>'+esc(f.path.split('/').at(-1))+'</span></button>'+envButton('file',f.path)+'<button data-remove-file="'+esc(f.path)+'" title="Rimuovi modulo">×</button></div>').join('')).join('')+
 (sorted.length?'':'<p class="tiny muted">Nessun file.</p>')+
 '<div class="sub-heading">Cartelle collegate</div>'+pythonModules.roots.map(r=>'<div class="module-row linked"><span title="'+esc(r)+'">'+esc(r)+'</span>'+envButton('root',r)+'<button data-remove-root="'+esc(r)+'" title="Scollega cartella">×</button></div>').join('')+(pythonModules.roots.length?'':'<p class="tiny muted">Nessuna cartella.</p>')+
 '<div class="sub-heading">Package installabili</div>'+pythonModules.packages.map(p=>'<div class="installed-package"><div class="module-row linked"><span title="'+esc(p)+'">'+esc(p)+'</span>'+envButton('package',p)+'<button data-remove-package="'+esc(p)+'" title="Rimuovi riferimento (non disinstalla)">×</button></div><div class="package-details"><span class="tiny muted" data-package-status="'+esc(p)+'">'+esc(packageStatusText(p))+'</span><button class="btn small" data-install-package="'+esc(p)+'">'+(packageStatuses[p]?.installed?'Reinstalla':'Installa')+'</button></div></div>').join('')+(pythonModules.packages.length?'':'<p class="tiny muted">Nessun package.</p>');
 $('modulesSummary').textContent=pythonModules.files.length+' file · '+pythonModules.roots.length+' cartelle · '+pythonModules.packages.length+' package';
 list.querySelectorAll('[data-module-file]').forEach(b=>b.onclick=()=>{activeModule=b.dataset.moduleFile;renderModules();});
 list.querySelectorAll('[data-remove-file]').forEach(b=>b.onclick=()=>{if(confirm('Rimuovere '+b.dataset.removeFile+' dal progetto?'))removeModule('file',b.dataset.removeFile);});
 list.querySelectorAll('[data-remove-root]').forEach(b=>b.onclick=()=>removeModule('root',b.dataset.removeRoot));
 list.querySelectorAll('[data-remove-package]').forEach(b=>b.onclick=()=>{if(confirm('Rimuovere il riferimento? Il package resta installato nella virtualenv di Studio.'))removeModule('package',b.dataset.removePackage);});
 list.querySelectorAll('[data-env-kind]').forEach(b=>b.onclick=()=>setModuleEnv(b.dataset.envKind,[b.dataset.envTarget]));
 list.querySelectorAll('[data-env-folder]').forEach(b=>b.onclick=()=>setModuleEnv('file',sorted.filter(f=>b.dataset.envFolder?f.path.startsWith(b.dataset.envFolder+'/'):!f.path.includes('/')).map(f=>f.path)));
 list.querySelectorAll('[data-install-package]').forEach(b=>b.onclick=()=>installPackage(b.dataset.installPackage));
 if(sorted.length)$('envAllFiles').onclick=()=>setModuleEnv('file',sorted.map(f=>f.path));
 if(lastImportedFiles.some(p=>sorted.some(f=>f.path===p)))$('envLastImport').onclick=()=>setModuleEnv('file',lastImportedFiles.filter(p=>sorted.some(f=>f.path===p)));
 updatePackageRows();
 const file=pythonModules.files.find(f=>f.path===activeModule);
 if(file){area.innerHTML='<div class="module-editor-title">'+esc(file.path)+'</div>'+pythonEditorMarkup('source',file,true,file.path);mountPythonEditors(file,area,file.path);for(const [host,binding] of modernEditors)if(area.contains?.(host))binding.editor.refresh();}
 else area.innerHTML='<div class="module-empty"><strong>Importa o installa moduli Python</strong><p>Aggiungi file .py, collega una cartella o installa un progetto Python editable. I package sono disponibili nella virtualenv di Studio.</p><pre>from utils import clean_text\nfrom parsers.instagram import get_links</pre><p>Usa .env per associare un file locale di configurazione. Il contenuto non viene copiato nel progetto.</p></div>';
}
async function installPackage(path){
 if(!path?.trim())return;
 path=path.trim();
 if(pythonModules.packages.length>=30&&!pythonModules.packages.includes(path)){toast('Massimo 30 package per progetto.');return;}
 if(!confirm('Installare questo package in modalità editable nella virtualenv di Studio? pip può eseguire il codice di build e modificare le dipendenze condivise. Continua solo se ti fidi del progetto. Al termine riavvia Studio.'))return;
 if(!await beginManual())return;
 $('installModulePackage').disabled=true;
 $('packageInstallNotice').hidden=false;$('packageInstallMessage').textContent='Installazione in corso…';$('packageInstallOutput').textContent='';
 try{
  const result=await manualApi('python/packages/install',{path,trusted:true});
  pythonModules=mergeModules(pythonModules,{files:[],roots:[],packages:[result.path],env:[]});
  packageStatuses[result.path]=result.status||{installed:true};
  modulesChanged();
  // Persist the reference before the user restarts Studio.
  try{localStorage.setItem('scraperStudio.project.v1',JSON.stringify(exportProject()));}catch{toast('Esporta la pipeline prima di riavviare.');}
  $('packageInstallMessage').textContent='Package installato. Riavvia Studio per caricare le dipendenze.';
  $('packageInstallOutput').textContent=result.output||'';
  await refreshState();renderModules();toast('Installazione completata · riavvia Studio.');
 }catch(e){
  $('packageInstallMessage').textContent='Installazione non riuscita.';
  $('packageInstallOutput').textContent=e.message;
  await refreshState().catch(()=>{});updatePackageRows();toast('Installazione non riuscita: dettagli nel pannello Modules.');
 }finally{$('installModulePackage').disabled=false;pending=false;}
}
async function addModuleFiles(files,folder){
 const selectedFiles=[...files].filter(f=>f.name.endsWith('.py')&&!String(f.webkitRelativePath||'').split('/').some(p=>['.venv','venv','__pycache__','.git'].includes(p)));
 if(!selectedFiles.length){toast('Nessun file Python trovato.');return;}
 if(selectedFiles.length>400||selectedFiles.reduce((sum,f)=>sum+f.size,0)>1500000){toast('Troppi file o dimensione oltre 1.5 MB: collega la cartella locale.');return;}
 try{
  const packageRoot=folder&&selectedFiles.some(f=>f.webkitRelativePath.split('/').length===2&&f.name==='__init__.py');
  const incoming={files:await Promise.all(selectedFiles.map(async f=>({path:folder?(packageRoot?f.webkitRelativePath:f.webkitRelativePath.split('/').slice(1).join('/')):f.name,source:await f.text()}))),roots:[]};
  const replace=incoming.files.some(f=>pythonModules.files.some(p=>p.path.toLowerCase()===f.path.toLowerCase()&&p.source!==f.source));
  if(replace&&!confirm('Sostituire i file Python con lo stesso percorso?'))return;
  const merged=mergeModules(pythonModules,incoming,replace);
  pythonModules=await api('python/modules/validate',merged);
  lastImportedFiles=incoming.files.map(f=>f.path);activeModule=incoming.files[0].path;modulesChanged();renderModules();toast('Moduli Python importati.');
 }catch(e){toast(e.message);}
}
$('openModules').onclick=()=>{$('modulesDialog').showModal();renderModules();refreshPackageStatuses();};
$('closeModules').onclick=()=>$('modulesDialog').close();
$('modulesDialog').addEventListener('close',()=>{destroyEditors($('moduleEditor'));$('moduleEditor').replaceChildren();});
$('addModuleFiles').onclick=()=>$('moduleFiles').click();
$('addModuleFolder').onclick=()=>$('moduleFolder').click();
$('installModulePackage').onclick=()=>{const path=prompt('Percorso assoluto del progetto con pyproject.toml o setup.py','');if(path?.trim())installPackage(path);};
$('moduleFiles').onchange=async e=>{try{await addModuleFiles(e.target.files,false);}finally{e.target.value='';}};
$('moduleFolder').onchange=async e=>{try{await addModuleFiles(e.target.files,true);}finally{e.target.value='';}};
$('linkModuleFolder').onclick=async()=>{
 const root=prompt('Percorso assoluto della cartella che contiene moduli e package Python','');if(!root?.trim())return;
 try{const spec=mergeModules(pythonModules,{files:[],roots:[root.trim()]});pythonModules=await api('python/modules/validate',spec);modulesChanged();renderModules();}catch(e){toast(e.message);}
};

async function newProject(){
 if(pending){toast('Un comando manuale è già in corso.');return;}
 const name=prompt('Nome del nuovo progetto','new_pipeline');
 if(name===null)return;
 const title=name.trim();
 if(!title){toast('Inserisci un nome per il progetto.');return;}
 if(!confirm('Creare un nuovo progetto? La pipeline corrente verrà sostituita. Esportala prima se vuoi conservarla.'))return;
 if(!await beginManual())return;
 $('newProject').disabled=true;
 try{
  if(apiState.browser?.connected&&(picking||apiState.picker?.active||apiState.picker?.selected?.length||apiState.picker?.validation||apiState.picker?.candidates?.length)){
   apiState.picker=await manualApi('picker/stop',{});
   updatePicking(false);
  }
  await manualApi('reset',{});
  executionHistory={};resultByNode={};rawByNode={};logEntries=[];
  armed=null;drag=null;picked=[];zoom=1;pan={x:22,y:16};applyTransform();
  hydrate({name:title,nodes:[],links:[],entry:null,inputs:{},xpaths:{}});
  clearTimeout(saveTimer);
  try{localStorage.setItem('scraperStudio.project.v1',JSON.stringify(exportProject()));}catch{}
  renderLogs();
  await refreshState();
  toast('Nuovo progetto creato.');
 }catch(e){toast(e.message);}
 finally{pending=false;$('newProject').disabled=false;}
}
/* Import copies a saved pipeline into this graph, with fresh IDs and purely visual grouping. */
function importMacro(graph){
 if(foregroundBusy()||pending)throw Error('Ferma prima il runtime.');
 if(scopeStack.length)throw Error('Importa la pipeline nel canvas principale; i parametri della Procedure hanno un proprio scope.');
 validateGraphShape(graph);
 if(!graph.nodes.length)throw Error('La pipeline importata è vuota.');
 const mergedModules=mergeModules(pythonModules,normalizeModules(graph.pythonModules),false);
 const ids=new Map(),existing=new Set(allNodes(exportProject()).map(n=>n.id));
 for(const n of allNodes(graph)){let id;do{id='node_'+String(counter++).padStart(2,'0')}while(existing.has(id));existing.add(id);ids.set(n.id,id);}
 const mergeNamed=(source,target)=>{
  const result={...target},map=new Map();for(const [key,value] of Object.entries(source||{})){
   let name=key,i=2;
   while(Object.hasOwn(result,name)&&JSON.stringify(result[name])!==JSON.stringify(value))name=key+'_import'+i++;
   Object.defineProperty(result,name,{value,enumerable:true,writable:true,configurable:true});map.set(key,name);
  }return {result,map};
 };
 const inputs=mergeNamed(graph.inputs,projectInputs),xpaths=mergeNamed(graph.xpaths,xpathConfig);
 // Root input bindings are project-scoped; nested procedure input bindings remain local.
 function remapSource(source,root){
  if(typeof source!=='string')return source;
  const parts=source.split('.');
  if(parts[1]==='output'&&ids.has(parts[0]))parts[0]=ids.get(parts[0]);
  else if(root&&parts[0]==='input'&&inputs.map.has(parts[1]))parts[1]=inputs.map.get(parts[1]);
  return parts.join('.');
 }
 function remapGraph(g,root=true){
  const nestedGroups=g.groups||[];
  g.entry=ids.get(g.entry)||null;
  for(const n of g.nodes){
   n.id=ids.get(n.id);n.status='';
   if(n.collectFrom&&ids.has(n.collectFrom))n.collectFrom=ids.get(n.collectFrom);
   if(n.loopTarget&&ids.has(n.loopTarget))n.loopTarget=ids.get(n.loopTarget);
   if(n.xpathRef&&xpaths.map.has(n.xpathRef))n.xpathRef=xpaths.map.get(n.xpathRef);
   for(const f of n.input||[]){f.source=remapSource(f.source,root);if(f.name==='collectFrom'&&ids.has(f.value))f.value=ids.get(f.value);}
   if(n.subgraph)remapGraph(n.subgraph,false);
  }
  for(const l of g.links){l.from=ids.get(l.from);l.to=ids.get(l.to);}
  // IDs of nested visual groups are local to their scope.
  g.groups=nestedGroups.map(g=>({...g,members:g.members.map(id=>ids.get(id)),entry:ids.get(g.entry)||null}));
 }
 const importedEntry=graph.entry||findEntry(graph.nodes,graph.links)?.id;
 remapGraph(graph);
 const minX=Math.min(...graph.nodes.map(n=>n.x)),minY=Math.min(...graph.nodes.map(n=>n.y));
 const destX=nodes.length?Math.max(...nodes.map(n=>n.x+260))+70:40,destY=nodes.length?Math.min(...nodes.map(n=>n.y)):60;
 graph.nodes.forEach(n=>{n.x+=destX-minX;n.y+=destY-minY;});
 const wasEmpty=!nodes.length;
 // Preserve existing explicit/implicit entry before appending disconnected roots.
 if(!wasEmpty&&!entryId)entryId=getEntry()?.id||null;
 nodes.push(...graph.nodes);links.push(...graph.links);projectInputs=inputs.result;xpathConfig=xpaths.result;pythonModules=mergedModules;updateModuleCount();
 if(wasEmpty)entryId=ids.get(importedEntry)||findEntry(nodes,links)?.id||null;
 for(const g of graph.groups){g.id=freshGroupId();groups.push(g);}
 const importedMembers=graph.nodes.map(n=>n.id),whole=groups.find(g=>g.members.length===importedMembers.length&&g.members.every(id=>importedMembers.includes(id)));
 const g=whole||{id:freshGroupId(),name:String(graph.name||'Imported pipeline'),members:importedMembers,entry:ids.get(importedEntry)||null,collapsed:true};g.collapsed=true;if(whole){g.entry=ids.get(importedEntry)||g.entry;g.name=String(graph.name||g.name);}else groups.push(g);
 trustAccepted=false;chooseMacro(g.id);fit();persistLater();
 return g;
}
$('importMacro').onclick=()=>$('macroFile').click();
$('macroFile').onchange=async e=>{
 try{
  const file=e.target.files[0];if(!file)return;
  const graph=JSON.parse(await file.text());
  const message='Importare come macro-nodo? I nodi verranno aggiunti senza modificare quelli esistenti. Gli End mantengono il comportamento terminale. Gli ID vengono rigenerati: verifica eventuali riferimenti hardcoded nel Python.';
  if(!confirm(message))return;importMacro(graph);toast('Pipeline importata come macro-nodo.');
 }catch(x){toast(x.message)}finally{e.target.value='';}
};

$('newProject').onclick=newProject;
$('groupNodes').onclick=groupSelected;$('ungroupNodes').onclick=ungroupSelected;
$('savePipeline').onclick=()=>{const json=exportProject(),blob=new Blob([JSON.stringify(json,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=rootName+'.studio.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Pipeline esportata.');};
$('loadPipeline').onclick=()=>$('pipelineFile').click();
$('pipelineFile').onchange=async e=>{let acquired=false;try{let file=e.target.files[0];if(!file)return;const data=JSON.parse(await file.text());acquired=await beginManual();if(!acquired)return;await manualApi('reset',{});hydrate(data);await refreshState();toast('Pipeline caricata.');}catch(x){toast(x.message)}finally{if(acquired)pending=false;e.target.value=''}};
$('importXpaths').onclick=()=>$('xpathFile').click();
$('xpathFile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const data=JSON.parse(await file.text()),flat={};function visit(obj,prefix=''){for(const [k,v] of Object.entries(obj)){const path=prefix?prefix+'.'+k:k;if(typeof v==='string')flat[path]=v;else if(v&&typeof v==='object'&&!Array.isArray(v))visit(v,path);}}visit(data);xpathConfig={...xpathConfig,...flat};renderInspector();persistLater();toast(Object.keys(flat).length+' XPath importati.');}catch(x){toast(x.message)}finally{e.target.value=''}};
$('runInputs').onclick=()=>{const value=prompt('Input iniziali (JSON object)',JSON.stringify(projectInputs,null,2));if(value!==null){try{let x=JSON.parse(value);if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Usa un oggetto JSON');projectInputs=x;persistLater();toast('Input aggiornati.')}catch(e){toast(e.message)}}};
$('searchNodes').oninput=renderPalette;
window.addEventListener('resize',()=>{applyWorkspaceLayout()});
initializeWorkspace();renderPalette();
window.StudioNotebook?.init({
 getState:()=>apiState, syncLayout:renderResult, refreshState,
 createEditor:(host,options)=>window.StudioPythonEditor?.create(host,{...options,theme}),
 analyze:(action,code,cursor,previousCells)=>api('python/analyze',{action,code,...cursor,notebook:true,previousCells,modules:pythonModules}),
 highlight:code=>typeof pythonHighlight==='function'?pythonHighlight(code):esc(code),
 edit:(...args)=>typeof editorEdit==='function'?editorEdit(...args):null,
 request:async(action,payload)=>{
  if(pending)throw Error('Un comando manuale è già in corso.');
  pending=true;
  try{
   if(backgroundJob)await backgroundJob;
   await refreshState();
   if(backgroundBusy())await waitForBackground();
   return await api('notebook/'+action,{...payload,pythonModules,trusted:true});
  }finally{pending=false;await refreshState().catch(()=>{});}
 }
});
$('flowPreset').onchange=async()=>{if(!confirm('Caricare una pipeline di esempio e sostituire il canvas?'))return;const preset=$('flowPreset').value;if(!await beginManual())return;try{await manualApi('reset',{});loadPreset(preset);await refreshState();}catch(e){toast(e.message);}finally{pending=false;}};
try{const stored=localStorage.getItem('scraperStudio.project.v1');if(stored)hydrate(JSON.parse(stored));else loadPreset('pagination');}catch(e){loadPreset('pagination');}
applyTransform();requestAnimationFrame(fit);refreshState().catch(e=>toast(e.message));
let polling=false;
setInterval(async()=>{
 if(polling)return;polling=true;
 try{
  await refreshState();
  if(!pending&&!backgroundJob&&!apiState.busy&&apiState.browser?.connected&&Date.now()-lastSync>1800&&!document.hidden){
   lastSync=Date.now();
   backgroundJob=(async()=>{
    try{
     if(picking){
      const target=chosen,old=(apiState.picker?.selected||[]).map(x=>x.absolute).join('|'),state=await api('picker/state',{});
      const now=(state.selected||[]).map(x=>x.absolute).join('|');
      if(picking&&chosen===target&&now!==old&&state.candidates?.length)applyXpath(state.xpath||state.candidates[0].xpath);
     }else await api('browser/snapshot',{});
     await refreshState();
    }catch{}
   })();
   try{await backgroundJob;}finally{backgroundJob=null;}
  }
 }catch{}finally{polling=false;}
},650);
