
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name)=>'<svg class="ui" aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const types={
 open:{name:'Open page',category:'Navigation',icon:'globe',color:'flow',output:'str'},
 read:{name:'Read',category:'Extract',icon:'read',color:'read',output:'list[str]'},
 click:{name:'Click',category:'Interaction',icon:'click',color:'interact',output:'None'},
 write:{name:'Write',category:'Interaction',icon:'write',color:'interact',output:'None'},
 scroll:{name:'Scroll',category:'Interaction',icon:'scroll',color:'interact',output:'None'},
 wait:{name:'Wait',category:'Interaction',icon:'clock',color:'interact',output:'None'},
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

let counter=6,chosen='node_03',tab='config',resultTab='table',picking=false,picked=[],zoom=.88,pan={x:22,y:16},tool='select',armed=null,drag=null,preset='pagination',executionHistory={},logEntries=[],resultByNode={},rawByNode={};
const branchPorts=n=>n.type==='if'?['true','false']:['while','foreach','iterated'].includes(n.type)?['body','done']:['end','break','continue'].includes(n.type)?[]:['out'];
const isBranch=n=>branchPorts(n).length===2;
function makeNode(id,type,name,x,y,extra={}){
 let input=type==='open'?[{name:'url',type:'str',source:'manual',value:'/fixtures/catalog.html'}]:type==='python'?[{name:'items',type:'list',source:'manual',value:'[]'}]:type==='foreach'||type==='iterated'?[{name:'items',type:'list',source:'manual',value:'["Field Notes","Atlas desk lamp"]'},{name:'xpath',type:'str',source:'manual',value:"//h2[@class='product-title']"}]:type==='if'||type==='while'?[{name:'condition',type:'bool',source:'manual',value:'True'},{name:'xpath',type:'str',source:'manual',value:"//h2[@class='product-title']"}]:['end','break','continue','procedure','iterated'].includes(type)?[]:type==='wait'?[{name:'seconds',type:'float',source:'manual',value:'1'}]:[{name:'xpath',type:'str',source:'manual',value:"//h2[@class='product-title']"}];
 if(type==='write')input.push({name:'content',type:'str',source:'manual',value:''});
 if(type==='key')input.push({name:'key',type:'str',source:'manual',value:'ENTER'});
 if(type==='scroll')input.push({name:'times',type:'int',source:'manual',value:'1'});
 return {id,type,name,x,y,xpath:"//h2[@class='product-title']",multiple:true,safe:true,attribute:'text',url:'/fixtures/catalog.html',input,output:[{name:'result',type:types[type].output,source:'operation',value:''}],preInput:'def pre_input(inputs):\n    return inputs',preOutput:'def pre_output(result):\n    return result',python:'def run(inputs):\n    return inputs',conditionMode:'xpath',conditionCode:'def condition(ctx, inputs):\n    return bool(ctx.driver.find_elements("xpath", inputs["xpath"]))',sourceMode:type==='iterated'?'range':'input',iterableCode:'def iterable(ctx, inputs):\n    return inputs["items"]',loopVariable:'item',maxIterations:100,times:3,loopTarget:'',collectFrom:'',...extra};
}
let nodes=[],links=[],entryId=null,scopeStack=[],projectInputs={},xpathConfig={},loading=false,rootName='catalog_scraper';
const edge=(from,to,fromPort='out',kind='control')=>({from,to,fromPort,kind});
function loadPreset(name){
 preset=name;$('flowPreset').value=name;counter=6;scopeStack=[];entryId='node_01';rootName='catalog_scraper';projectInputs={};trustAccepted=false;executionHistory={};resultByNode={};rawByNode={};logEntries=[];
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
let apiState={busy:false,browser:{connected:false},picker:{active:false,selected:[],candidates:[]},revision:-1},pending=false,renderRevision=-1,liveImage='',lastSync=0,trustAccepted=false,saveTimer;
async function api(path,body){
 const opt={headers:{'X-Studio-Token':token}};
 if(body!==undefined){opt.method='POST';opt.headers['Content-Type']='application/json';opt.body=JSON.stringify(body);}
 const response=await fetch('/api/'+path,opt);let data;try{data=await response.json()}catch{data={detail:response.statusText}}
 if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:JSON.stringify(data.detail||data));
 return data;
}
function persistLater(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>{if(loading)return;try{localStorage.setItem('scraperStudio.project.v1',JSON.stringify(exportProject()));}catch{}},350);}
function graphHere(){return {name:scopeStack.length?scopeStack.at(-1).owner.name:rootName,entry:getEntry()?.id||null,nodes,links};}
function syncScope(){if(scopeStack.length)scopeStack.at(-1).owner.subgraph=graphHere();}
function exportProject(){syncScope();let g=scopeStack.length?{name:rootName,nodes:scopeStack[0].nodes,links:scopeStack[0].links,entry:scopeStack[0].entryId||findEntry(scopeStack[0].nodes,scopeStack[0].links)?.id||null}:graphHere();return {format:'scraper-studio',version:1,...g,inputs:projectInputs,xpaths:xpathConfig};}
function openProcedure(n){
 if(!n.subgraph)n.subgraph={name:n.name,nodes:[],links:[],entry:null};
 syncScope();scopeStack.push({owner:n,nodes,links,entryId,chosen});nodes=n.subgraph.nodes;links=n.subgraph.links;entryId=n.subgraph.entry;chosen=nodes[0]?.id;tab='config';renderScope();
}
function renderScope(){ $('projectName').textContent=rootName;$('projectName').title=rootName;$('parentGraph').hidden=!scopeStack.length;$('graphName').textContent=scopeStack.length?scopeStack.at(-1).owner.name:'main';$('entryLabel').textContent=' / Procedure';renderNodes();renderInspector();renderResult();requestAnimationFrame(fit);}
function exitProcedure(){if(!scopeStack.length)return;syncScope();const p=scopeStack.pop();nodes=p.nodes;links=p.links;entryId=p.entryId;chosen=p.chosen;renderScope();}
$('parentGraph').onclick=exitProcedure;
function allNodes(graph){return (graph.nodes||[]).flatMap(n=>[n,...(n.subgraph?allNodes(n.subgraph):[])]);}
function hydrate(g){
 function validateGraphShape(graph,depth=0){
  if(depth>12||!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.links))throw Error('Pipeline JSON non valida.');
  const ids=new Set();
  for(const n of graph.nodes){
   if(!n||typeof n.id!=='string'||!/^[A-Za-z0-9_-]+$/.test(n.id)||ids.has(n.id)||!Object.hasOwn(types,n.type))throw Error('ID o tipo nodo non valido.');
   ids.add(n.id);n.x=Number.isFinite(Number(n.x))?Number(n.x):0;n.y=Number.isFinite(Number(n.y))?Number(n.y):0;n.status='';
   n.input=Array.isArray(n.input)?n.input.filter(f=>f&&typeof f==='object'):[];n.output=Array.isArray(n.output)?n.output.filter(f=>f&&typeof f==='object'):[];n.name=String(n.name||n.id);
   if(n.subgraph)validateGraphShape(n.subgraph,depth+1);
  }
  for(const l of graph.links)if(!l||!ids.has(l.from)||!ids.has(l.to)||!['control','data'].includes(l.kind))throw Error('Collegamento non valido.');
 }
 validateGraphShape(g);
 loading=true;$('flowPreset').value='';scopeStack=[];nodes=g.nodes;links=g.links;entryId=g.entry||null;rootName=g.name||'pipeline';projectInputs=g.inputs||{};xpathConfig=g.xpaths||{};counter=Math.max(0,...allNodes(g).map(n=>Number(String(n.id).replace(/^node_/,''))||0))+1;chosen=nodes[0]?.id;tab='config';resultTab='table';trustAccepted=false;renderScope();loading=false;persistLater();
}

const opIcon=t=>'<span class="operation-icon '+types[t].color+'">'+icon(types[t].icon)+'</span>';
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,2800);}
function renderPalette(){
 const query=$('searchNodes').value.toLowerCase(),groups=[['Navigation',['open']],['Extract',['read']],['Interaction',['click','write','scroll','hover','key','wait']],['Control flow',['if','while','foreach','break','continue','end']],['Custom logic',['python','procedure','iterated']]];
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
 return ['Target',n.xpath];
}
function renderNodes(){
 $('nodeLayer').innerHTML=nodes.map(n=>{const [key,val]=nodeParam(n),t=types[n.type],ports=branchPorts(n),branch=isBranch(n);
 const port=(kind,cls,title)=>'<button class="port '+cls+'" title="'+title+'" data-port="'+kind+'" aria-label="'+title+'"></button>';
 return '<div class="node '+(n.id===chosen?'selected ':'')+(branch?'control-node':'')+'" data-node="'+n.id+'" data-entry="'+(getEntry()?.id===n.id)+'" style="left:'+n.x+'px;top:'+n.y+'px">'+port('control-in','control-in','Control input')+ports.map(p=>port('control-'+p,'control-'+p,'Control '+p)).join('')+port('data-in','data-in','Data input')+port('data-out','data-out','Data output')+'<div class="node-top">'+opIcon(n.type)+'<div class="node-label"><strong>'+esc(n.name)+'</strong><small>'+t.name+'</small></div><span class="node-state '+(apiState.statuses?.[n.id]||n.status||'')+'">'+((apiState.statuses?.[n.id]||n.status)==='done'?'✓':(apiState.statuses?.[n.id]||n.status)==='error'?'!':(apiState.statuses?.[n.id]||n.status)==='running'?'●':'')+'</span></div><div class="node-body"><div class="node-param"><span>'+key+'</span><span class="val mono" title="'+esc(val)+'">'+esc(val)+'</span></div>'+(n.type==='read'?'<div class="node-param"><span>Multiple</span><span class="val">'+(n.multiple?'True':'False')+'</span></div>':n.type==='foreach'?'<div class="node-param"><span>Variable</span><span class="val mono">'+esc(n.loopVariable)+'</span></div>':'')+'</div><div class="node-bottom"><span>Output</span><span class="data-type mono">'+esc(n.output[0]?.type||t.output)+'</span></div>'+(branch?'<div class="branch-row"><span class="positive">'+(n.type==='if'?'True':'Body')+'</span><span class="negative">'+(n.type==='if'?'False':'Done')+'</span></div>':'')+'</div>'}).join('');
 document.querySelectorAll('.node').forEach(el=>{
  el.addEventListener('pointerdown',e=>{if(e.target.closest('.port')||tool==='pan')return;const id=el.dataset.node;choose(id,false);let n=nodes.find(x=>x.id===id);drag={id,x:e.clientX,y:e.clientY,nx:n.x,ny:n.y};el.setPointerCapture?.(e.pointerId);e.preventDefault();});
  el.querySelectorAll('.port').forEach(p=>{p.onclick=e=>{e.stopPropagation();portClick(el.dataset.node,p.dataset.port,p)}});
 });
 $('nodeCount').textContent=nodes.length+' nodi · '+links.length+' collegamenti';drawLinks();drawMinimap();persistLater();
}
function drawMinimap(){
 const box=$('minimap');if(!nodes.length){box.replaceChildren();return;}
 const minX=Math.min(...nodes.map(n=>n.x)),maxX=Math.max(...nodes.map(n=>n.x+210)),minY=Math.min(...nodes.map(n=>n.y)),maxY=Math.max(...nodes.map(n=>n.y+110)),scale=Math.min(70/(maxX-minX),50/(maxY-minY));
 box.innerHTML=nodes.map(n=>'<i style="left:'+(6+(n.x-minX)*scale)+'px;top:'+(6+(n.y-minY)*scale)+'px;width:'+(210*scale)+'px;height:'+(100*scale)+'px;'+(n.id===chosen?'background:#497b69;border-color:#75d4b8':'background:#4b606f;border-color:#7f9aa8')+'"></i>').join('');
}
function point(n,kind,out,port='out'){
 const d=document.querySelector('[data-node="'+n.id+'"]');let h=d?.offsetHeight||104;
 if(kind==='data')return {x:n.x+(out?210:0),y:n.y+h*.65+6};
 return {x:n.x+(out&&['true','body'].includes(port)?52.5:out&&['false','done'].includes(port)?157.5:105),y:n.y+(out?h:0)}
}
function drawLinks(){
 const layer=$('edgeLayer');layer.querySelectorAll('path.link,text.edge-label').forEach(e=>e.remove());
 links.forEach(l=>{let a=nodes.find(n=>n.id===l.from),b=nodes.find(n=>n.id===l.to);if(!a||!b)return;let port=l.fromPort||'out',p=point(a,l.kind,true,port),q=point(b,l.kind,false),d,back=false;
 if(l.kind==='control'){
  if(q.y>=p.y+12){let v=Math.max(24,Math.abs(q.y-p.y)*.45);d='M'+p.x+' '+p.y+' C'+p.x+' '+(p.y+v)+' '+q.x+' '+(q.y-v)+' '+q.x+' '+q.y}
  else {back=port==='out'&&q.y<p.y;let side=a.x<b.x?(a.x+210+b.x)/2+(port==='false'||port==='done'?10:-10):Math.max(a.x+210,b.x+210)+30+(port==='false'||port==='done'?8:0);
   d='M'+p.x+' '+p.y+' C'+p.x+' '+(p.y+22)+' '+side+' '+(p.y+22)+' '+side+' '+(p.y+3)+' L'+side+' '+(q.y-24)+' Q'+side+' '+(q.y-14)+' '+q.x+' '+(q.y-14)+' Q'+q.x+' '+(q.y-8)+' '+q.x+' '+q.y;}
 }
 else{let v=35; d='M'+p.x+' '+p.y+' C'+(p.x+95)+' '+p.y+' '+(q.x+95)+' '+(q.y-v)+' '+(q.x-18)+' '+(q.y-v)+' S'+(q.x-v)+' '+q.y+' '+q.x+' '+q.y;}
 let path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);path.setAttribute('class','link edge-'+l.kind+' branch-'+port+(back?' back-edge':''));if(l.kind==='control')path.setAttribute('marker-end','url(#arrowHead)');layer.append(path);
 if(l.kind==='control'&&(back||port!=='out')){let tag=document.createElementNS('http://www.w3.org/2000/svg','text');tag.setAttribute('class','edge-label');tag.setAttribute('x',p.x+8);tag.setAttribute('y',p.y+16);tag.textContent=back?'↻ loop':port;layer.append(tag)}
 });
}
function applyTransform(){$('world').style.transform='translate('+pan.x+'px,'+pan.y+'px) scale('+zoom+')';$('zoomLevel').textContent=Math.round(zoom*100)+'%'}
function choose(id,rebuild=true){if(chosen!==id&&picking)setPicking(false);chosen=id;if(rebuild)renderNodes();else document.querySelectorAll('.node').forEach(n=>n.classList.toggle('selected',n.dataset.node===id));renderInspector();renderResult();highlight();drawMinimap();}
function addNode(type,xy){
 if(!types[type])return;let id='node_'+String(counter++).padStart(2,'0'),n=makeNode(id,type,types[type].name.toLowerCase().replaceAll(' ','_')+'_'+counter,xy?.x??(260+(counter%3)*45),xy?.y??(80+(counter%4)*120));nodes.push(n);chosen=id;tab='config';renderNodes();renderInspector();renderResult();toast('Nodo aggiunto al canvas.');}
function syncDataLinks(n){
 links=links.filter(l=>!(l.kind==='data'&&l.to===n.id));
 for(const f of n.input||[]){
  const source=String(f.source||''),match=source.match(/^([A-Za-z0-9_-]+)\.output(?:\.|$)/);
  if(match&&nodes.some(x=>x.id===match[1]))links.push({from:match[1],to:n.id,kind:'data',fromPort:'out',toField:f.name});
 }
}
function portClick(id,port,button){
 let [kind,direction]=port.split('-');if(direction!=='in'){armed={id,kind,port:direction};document.querySelectorAll('.port').forEach(p=>p.classList.remove('armed'));button.classList.add('armed');toast('Seleziona la porta di input '+kind+'.');return}
 if(!armed||armed.kind!==kind||armed.id===id){toast('Seleziona prima una porta di output compatibile.');return}
 const source=armed.id;
 if(kind==='control'){
  links=links.filter(l=>!(l.kind==='control'&&l.from===source&&(l.fromPort||'out')===armed.port));
  links.push({from:source,to:id,kind:'control',fromPort:armed.port});
 }else{
  const n=nodes.find(x=>x.id===id);
  if(!n.input.length)n.input.push({name:'value',type:'any',source:'manual',value:''});
  let field=n.input[0];
  if(n.input.length>1){let name=prompt('Campo input da collegare: '+n.input.map(f=>f.name).join(', ')+'.',n.input[0].name);if(name===null)return;field=n.input.find(f=>f.name===name);if(!field){toast('Campo non trovato.');return;}}
  field.source=source+'.output';syncDataLinks(n);
 }
 armed=null;renderNodes();choose(id);persistLater();toast('Collegamento '+kind+' creato.');
}
function fit(){let v=$('viewport');if(!v.clientWidth||!v.clientHeight||!nodes.length)return;let minX=Math.min(...nodes.map(n=>n.x)),minY=Math.min(...nodes.map(n=>n.y)),maxX=Math.max(...nodes.map(n=>n.x+245)),maxY=Math.max(...nodes.map(n=>n.y+(document.querySelector('[data-node="'+n.id+'"]')?.offsetHeight||110)));zoom=Math.min(1,Math.max(.4,Math.min((v.clientWidth-48)/(maxX-minX),(v.clientHeight-64)/(maxY-minY))));pan={x:(v.clientWidth-(maxX-minX)*zoom)/2-minX*zoom,y:Math.max(14,(v.clientHeight-(maxY-minY)*zoom)/2)-minY*zoom};applyTransform()}
$('viewport').addEventListener('pointerdown',e=>{if(e.target.closest('.node')&&tool!=='pan')return;drag={pan:true,x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};$('viewport').setPointerCapture(e.pointerId)});
window.addEventListener('pointermove',e=>{if(!drag)return;if(drag.pan){pan.x=drag.px+e.clientX-drag.x;pan.y=drag.py+e.clientY-drag.y;applyTransform();return}let n=nodes.find(n=>n.id===drag.id);if(!n)return;n.x=Math.max(-500,drag.nx+(e.clientX-drag.x)/zoom);n.y=Math.max(-500,drag.ny+(e.clientY-drag.y)/zoom);let d=document.querySelector('[data-node="'+n.id+'"]');d.style.left=n.x+'px';d.style.top=n.y+'px';drawLinks();drawMinimap()});
window.addEventListener('pointerup',()=>{if(drag)persistLater();drag=null;});
$('viewport').ondragover=e=>e.preventDefault();$('viewport').ondrop=e=>{e.preventDefault();let r=$('viewport').getBoundingClientRect();addNode(e.dataTransfer.getData('text/plain'),{x:(e.clientX-r.left-pan.x)/zoom,y:(e.clientY-r.top-pan.y)/zoom})};
function zoomAt(newZoom,x,y){
 const prior=zoom;zoom=Math.max(.25,Math.min(2.5,newZoom));if(prior===zoom)return;
 pan.x=x-(x-pan.x)*zoom/prior;pan.y=y-(y-pan.y)*zoom/prior;applyTransform();
}
$('viewport').addEventListener('wheel',e=>{
 e.preventDefault();const r=$('viewport').getBoundingClientRect();
 const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?r.height:1);
 if(!delta)return;zoomAt(zoom*Math.exp(-delta*.0015),e.clientX-r.left,e.clientY-r.top);
},{passive:false});
$('zoomOut').onclick=()=>zoomAt(zoom/1.18,$('viewport').clientWidth/2,$('viewport').clientHeight/2);$('zoomIn').onclick=()=>zoomAt(zoom*1.18,$('viewport').clientWidth/2,$('viewport').clientHeight/2);$('fitCanvas').onclick=$('fitCanvas2').onclick=fit;$('panTool').onclick=()=>{tool='pan';$('panTool').classList.add('active');$('selectTool').classList.remove('active')};$('selectTool').onclick=()=>{tool='select';$('selectTool').classList.add('active');$('panTool').classList.remove('active')};
$('deleteNode').onclick=()=>{if(!selected())return;nodes=nodes.filter(n=>n.id!==chosen);links=links.filter(l=>l.from!==chosen&&l.to!==chosen);for(const n of nodes){for(const f of n.input||[]){if(String(f.source).startsWith(chosen+'.output')){f.source='manual';f.value='';}}}if(entryId===chosen)entryId=null;chosen=nodes[0]?.id;renderNodes();renderInspector();renderResult();highlight();persistLater();};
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
 items.map((f,i)=>'<div style="border-bottom:1px solid #303742;padding:8px 0"><div class="schema-row"><input data-schema="'+key+'" data-index="'+i+'" data-field="name" value="'+esc(f.name)+'" placeholder="field name"><select data-schema="'+key+'" data-index="'+i+'" data-field="type">'+[...new Set([...dataTypes,f.type||'any'])].map(t=>'<option '+(f.type===t?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select><button class="remove" data-remove="'+key+'" data-index="'+i+'" title="Rimuovi campo">×</button></div>'+
 (isIn?'<div class="field" style="margin-bottom:4px"><label>Source</label><select data-schema="'+key+'" data-index="'+i+'" data-field="source"><option value="manual" '+(f.source==='manual'?'selected':'')+'>Valore manuale</option><option value="loop.item" '+(f.source==='loop.item'?'selected':'')+'>Loop · item</option><option value="loop.index" '+(f.source==='loop.index'?'selected':'')+'>Loop · index</option><option value="input.value" '+(f.source?.startsWith('input.')?'selected':'')+'>Procedure / project input</option><option value="variables.value" '+(f.source?.startsWith('variables.')?'selected':'')+'>Runtime variable</option>'+nodes.filter(o=>o.id!==n.id).map(o=>'<option value="'+o.id+'.output" '+(f.source?.startsWith(o.id+'.output')?'selected':'')+'>'+esc(o.name)+'.output</option>').join('')+'</select></div>'+(f.source==='manual'?'<input style="width:100%" data-schema="'+key+'" data-index="'+i+'" data-field="value" value="'+esc(f.value)+'" placeholder="Valore" class="mono">':'<input class="source-input mono" data-schema="'+key+'" data-index="'+i+'" data-field="source" value="'+esc(f.source)+'" placeholder="node_id.output.field">'):'<div class="source">↳ Risultato dell\'operazione / post-transform</div>')+'</div>').join('')+
 '<button class="btn small" style="margin-top:10px;width:100%" data-add-schema="'+key+'">+ Aggiungi campo</button>';
}
function renderInspector(){
 const n=selected();document.querySelectorAll('#inspectorTabs [data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 $('runNode').disabled=$('runUntil').disabled=$('deleteNode').disabled=!n;
 if(!n){$('nodeId').textContent='—';$('inspectorTitle').innerHTML='Nessun nodo selezionato';$('inspectorBody').innerHTML='<div class="callout">Aggiungi o seleziona un nodo.</div>';return}
 $('nodeId').textContent=n.id;
 $('inspectorTitle').innerHTML=opIcon(n.type)+'<div style="min-width:0"><strong style="overflow:hidden;text-overflow:ellipsis">'+esc(n.name)+'</strong><small>'+esc(types[n.type].name)+' · '+(n.type==='python'?'Custom code':n.type==='procedure'?'Subgraph':n.type==='iterated'?'Loop':'Action / Operation')+'</small></div>';
 let content='';
 if(tab==='config'){
  content=field('Node name',input('name',n.name))+'<button class="btn small" id="setEntry" style="margin:-6px 0 12px;width:100%">'+(getEntry()?.id===n.id?'✓ Entry node':'Set as entry')+'</button>';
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
  else if(n.type==='wait')content+=field('Seconds',input('seconds',n.seconds||1,'type="number" min="0"'));
  else if(n.type==='iterated')content+=field('Iterations',input('times',n.times||3,'type="number" min="1"'))+'<div class="callout">Qui il nodo conterrà un sottografo ripetuto e gli argomenti per ogni iterazione.</div>';
  else if(n.type==='procedure')content+='<button class="btn primary wide" style="width:100%;margin-bottom:10px" id="openProcedure">'+icon('box')+' Apri sottografo</button><div class="callout">I nodi del sottografo possono accedere ai parametri della procedura tramite input.nome_campo.</div>';
  content+='<div class="sub-heading">Control connections</div>'+links.filter(l=>l.kind==='control'&&l.from===n.id).map(l=>'<div class="switch-row"><span>'+esc(l.fromPort||'out')+' → '+esc(nodes.find(x=>x.id===l.to)?.name||l.to)+'</span><button class="btn small danger" data-disconnect="'+esc(l.fromPort||'out')+'">×</button></div>').join('')+'<div class="sub-heading">Data contract</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><button class="btn small" data-jump="input">Input · '+n.input.length+'</button><button class="btn small" data-jump="output">Output · '+n.output.length+'</button></div><div class="sub-heading">Python hooks</div><button class="btn small" style="width:100%;justify-content:flex-start" data-jump="python">'+icon('code')+' Pre-input / Pre-output</button>';
 }else if(tab==='input'||tab==='output')content=schemaMarkup(n,tab);
 else content='<div class="callout">Gli hook eseguono Python locale con accesso al contesto ctx. Esegui solamente codice fidato.</div>'+codeBox('Pre-input','preInput',n,'inputs → parametri dell’operazione.')+codeBox('Pre-output','preOutput',n,'result → output finale strutturato.');
 $('inspectorBody').innerHTML=content;
 $('inspectorBody').querySelectorAll('[data-property]').forEach(f=>{f.onchange=()=>{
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
 $('closeBrowser').disabled=!b.connected||apiState.busy;$('syncBrowser').disabled=!b.connected||apiState.busy;
 $('sendKeys').disabled=!b.connected||apiState.busy;
 $('pickButton').disabled=!b.connected||apiState.busy;
}
function renderPickerTray(){
 const tray=$('pickerTray'),state=apiState.picker||{},candidates=Array.isArray(state.candidates)?state.candidates.filter(c=>c&&typeof c.xpath==='string'):[];
 tray.hidden=!picking&&!candidates.length;
 if(tray.hidden){tray.replaceChildren();return;}
 if(!candidates.length){tray.innerHTML='<div class="tiny muted">Clicca gli elementi nella vista o in Chrome. ESC per terminare.</div>';return;}
 tray.innerHTML='<div class="tiny muted" style="margin-bottom:6px">'+(state.selected?.length||0)+' esempi · suggerimenti XPath Mapper</div>'+candidates.slice(0,12).map((c,i)=>'<button class="picker-candidate" data-candidate="'+i+'"><span style="display:flex;justify-content:space-between;font-size:9px;color:#9daab9"><span>'+esc(c.kind)+'</span><span style="color:#9fe0c8">'+esc(c.count)+' match</span></span><code>'+esc(c.xpath)+'</code></button>').join('');
 tray.querySelectorAll('[data-candidate]').forEach(b=>b.onclick=async()=>{applyXpath(candidates[Number(b.dataset.candidate)].xpath);await validateXpath()});
}
function highlight(){
 const state=apiState.picker||{},v=state.validation,p=state.selected?.length||0;
 $('matchStatus').textContent=v?(v.error?'XPath non valido':v.count+' match · '+p+' selezionati'):picking?'Clicca elementi nella pagina':'Nessuna verifica';
 if($('xpathValidationText')){$('xpathValidationText').textContent=v?(v.error||v.count+' elementi corrispondenti'):'Premi Verifica XPath';$('xpathValidation').style.opacity=v&&!v.error&&v.count?'1':'.65'}
 renderPickerTray();
}
async function command(path,payload={}){
 if(pending||apiState.busy){toast('Browser/runtime occupato.');return null;}
 pending=true;
 try{const data=await api(path,payload);await refreshState();return data;}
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
$('browserImage').addEventListener('wheel',e=>{e.preventDefault();if(!pending&&!apiState.busy)command('browser/scroll',{dx:e.deltaX,dy:e.deltaY});},{passive:false});
function openBrowser(){let url=$('address').value.trim();if(!url)url='/fixtures/catalog.html';return command('browser/navigate',{url})}
$('openAddress').onclick=openBrowser;$('address').onkeydown=e=>{if(e.key==='Enter')openBrowser()};
$('startBrowser').onclick=$('launchChrome').onclick=()=>command('browser/start');
$('closeBrowser').onclick=()=>command('browser/close');
$('syncBrowser').onclick=()=>command('browser/snapshot');
$('browserBack').onclick=()=>command('browser/back');$('browserRefresh').onclick=()=>command('browser/refresh');
$('fixture').onchange=()=>{let v=$('fixture').value;$('address').value=v==='catalog'?'/fixtures/catalog.html':v==='catalog2'?'/fixtures/catalog.html?page=2':'/fixtures/detail.html';openBrowser();};
$('sendKeys').onclick=async()=>{if(await command('browser/keys',{text:$('browserText').value}))$('browserText').value='';};
$('browserText').onkeydown=e=>{if(e.key==='Enter')$('sendKeys').click()};
window.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('pythonDialog').open)return;if(focusedPanel&&!picking){focusedPanel=null;applyWorkspaceLayout();return}setPicking(false);armed=null;document.querySelectorAll('.port').forEach(p=>p.classList.remove('armed'))}});
function renderLogs(){$('logs').innerHTML=logEntries.map(x=>'<div class="log"><span class="time">'+esc(x.time)+'</span><span class="'+x.level+'">'+(x.level==='success'?'✓':x.level==='error'?'!':'›')+'</span><span class="message">'+esc(x.text)+'</span></div>').join('');if(apiState.traceback)$('logs').innerHTML+='<details style="margin-top:7px"><summary class="muted">Python traceback</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;color:#e8a9a9">'+esc(apiState.traceback)+'</pre></details>';$('logs').parentElement.scrollTop=$('logs').parentElement.scrollHeight;}
function log(text,level='info'){logEntries.push({text,level,time:new Date().toLocaleTimeString('it-IT',{hour12:false})});renderLogs()}
function resolvedInput(n){return apiState.inputs?.[n.id]||Object.fromEntries((n.input||[]).map(f=>[f.name,f.source==='manual'?f.value:{"binding":f.source}]));}
function renderResult(){
 const n=selected();$('outputName').textContent=n?.name||'Output';const result=n?resultByNode[n.id]:undefined;
 document.querySelectorAll('[data-result]').forEach(b=>b.classList.toggle('active',b.dataset.result===resultTab));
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
 if(apiState.busy||pending){toast('Runtime occupato.');return;}
 if(!nodes.length){toast('Aggiungi almeno un nodo.');return;}
 if(!trustAccepted){
  if(!confirm('La pipeline esegue Python locale con accesso completo al computer. Esegui solo codice che hai scritto o verificato. Confermi?'))return;
  trustAccepted=true;
 }
 syncScope();persistLater();pending=true;
 try{await api('run',{graph:graphHere(),mode,nodeId:chosen,inputs:projectInputs,trusted:true});await refreshState();toast('Esecuzione avviata.');}
 catch(e){toast(e.message);}
 finally{pending=false;}
}
async function refreshState(){
 const next=await api('state');
 if(next.revision===renderRevision)return;
 const before=apiState,oldStatus=JSON.stringify(before.statuses||{});apiState=next;renderRevision=next.revision;
 resultByNode=next.results||{};rawByNode=next.raw||{};executionHistory=next.history||{};logEntries=next.logs||[];
 for(const n of nodes)n.status=next.statuses?.[n.id]||'';
 if(oldStatus!==JSON.stringify(next.statuses||{})){const d=drag;if(!d)renderNodes();}
 $('runAll').disabled=next.busy;$('runNode').disabled=next.busy||!selected();$('runUntil').disabled=next.busy||!selected();
 $('stopRun').hidden=!(next.busy&&next.job==='run');
 $('runtimeState').textContent=next.busy?'Running · '+next.job:'Runtime locale';$('footerState').textContent=next.busy?'In esecuzione':next.error?'Errore · '+next.error:'Runtime locale';
 updatePicking(next.picker?.active);renderBrowser();renderLogs();renderResult();highlight();
 if(before.busy&& !next.busy && next.error)toast(next.error);
}
$('stopRun').onclick=async()=>{try{await api('stop',{});toast('Stop richiesto (al prossimo step).')}catch(e){toast(e.message)}};
$('runAll').onclick=()=>execute('pipeline');$('runNode').onclick=()=>execute('node');$('runUntil').onclick=()=>execute('until');
$('clearLogs').onclick=async()=>{await api('clear-logs',{});await refreshState()};
/* Workspace layout. This state is intentionally separate from pipeline JSON. */
const WORKSPACE_KEY='scraperStudio.layout.v1';
const panelOrder=['library','canvas','browser','inspector'];
const panelIds={library:'panelLibrary',canvas:'panelCanvas',browser:'panelBrowser',inspector:'panelInspector',logs:'panelLogs',output:'panelOutput'};
const panelMin={library:110,canvas:190,browser:230,inspector:245,logs:180,output:220};
const defaultLayout=()=>({widths:{library:166,canvas:450,browser:Math.max(260,Math.round(innerWidth*.26)),inspector:Math.max(260,Math.round(innerWidth*.24)),logs:Math.round(innerWidth*.36)},collapsed:{library:false,canvas:false,browser:innerWidth<980,inspector:false,logs:false,output:false},dockHeight:(typeof innerHeight==='number'&&innerHeight>900)?255:220,dockCollapsed:false});
let layout=defaultLayout(),focusedPanel=null,lastCanvasSize=null,resizeDrag=null;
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
 if(now.w&&now.h){if(prior&&prior.w&&prior.h){pan.x+=(now.w-prior.w)/2;pan.y+=(now.h-prior.h)/2;applyTransform();}lastCanvasSize=now;}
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
function pythonEditorMarkup(prop,n,expanded=false){
 const filename=prop.replace(/[A-Z]/g,m=>'_'+m.toLowerCase())+'.py';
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
const editorBindings=new WeakMap();
function mountPythonEditors(n,container){
 container.querySelectorAll('[data-py-wrap]').forEach(wrapper=>{
  const ta=wrapper.querySelector('textarea'),mirror=wrapper.querySelector('.py-highlight'),gutter=wrapper.querySelector('.py-gutter pre'),prop=ta.dataset.code;
  ta.value=n[prop]||'';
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
function openPythonDialog(n,prop,start=0,end=start){
 const dlg=$('pythonDialog'),label=prop==='preInput'?'Pre-input':prop==='preOutput'?'Pre-output':prop==='conditionCode'?'Condition':prop==='iterableCode'?'Iterable':'Python operation';
 $('pythonDialogTitle').textContent=label;$('pythonDialogSubtitle').textContent=n.name+' · '+n.id;$('pythonDialogEditor').innerHTML=pythonEditorMarkup(prop,n,true);
 mountPythonEditors(n,$('pythonDialogEditor'));dlg.showModal();const ta=$('pythonDialogEditor').querySelector('textarea');ta.focus();ta.setSelectionRange(start,end);
}
$('closePythonDialog').onclick=()=>$('pythonDialog').close();
$('pythonDialog').addEventListener('close',()=>{$('pythonDialogEditor').replaceChildren();});

async function newProject(){
 if(apiState.busy||pending){toast('Ferma prima il runtime.');return;}
 const name=prompt('Nome del nuovo progetto','new_pipeline');
 if(name===null)return;
 const title=name.trim();
 if(!title){toast('Inserisci un nome per il progetto.');return;}
 if(!confirm('Creare un nuovo progetto? La pipeline corrente verrà sostituita. Esportala prima se vuoi conservarla.'))return;
 pending=true;$('newProject').disabled=true;
 try{
  if(apiState.browser?.connected&&(picking||apiState.picker?.active||apiState.picker?.selected?.length||apiState.picker?.validation||apiState.picker?.candidates?.length)){
   apiState.picker=await api('picker/stop',{});
   updatePicking(false);
  }
  await api('reset',{});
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
$('newProject').onclick=newProject;
$('savePipeline').onclick=()=>{const json=exportProject(),blob=new Blob([JSON.stringify(json,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=rootName+'.studio.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Pipeline esportata.');};
$('loadPipeline').onclick=()=>$('pipelineFile').click();
$('pipelineFile').onchange=async e=>{try{let file=e.target.files[0];if(!file)return;if(apiState.busy)throw Error('Ferma prima il runtime.');await api('reset',{});hydrate(JSON.parse(await file.text()));await refreshState();toast('Pipeline caricata.');}catch(x){toast(x.message)}finally{e.target.value=''}};
$('importXpaths').onclick=()=>$('xpathFile').click();
$('xpathFile').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;const data=JSON.parse(await file.text()),flat={};function visit(obj,prefix=''){for(const [k,v] of Object.entries(obj)){const path=prefix?prefix+'.'+k:k;if(typeof v==='string')flat[path]=v;else if(v&&typeof v==='object'&&!Array.isArray(v))visit(v,path);}}visit(data);xpathConfig={...xpathConfig,...flat};renderInspector();persistLater();toast(Object.keys(flat).length+' XPath importati.');}catch(x){toast(x.message)}finally{e.target.value=''}};
$('runInputs').onclick=()=>{const value=prompt('Input iniziali (JSON object)',JSON.stringify(projectInputs,null,2));if(value!==null){try{let x=JSON.parse(value);if(!x||typeof x!=='object'||Array.isArray(x))throw Error('Usa un oggetto JSON');projectInputs=x;persistLater();toast('Input aggiornati.')}catch(e){toast(e.message)}}};
$('searchNodes').oninput=renderPalette;
window.addEventListener('resize',()=>{applyWorkspaceLayout()});
initializeWorkspace();renderPalette();
$('flowPreset').onchange=async()=>{if(apiState.busy){toast('Ferma il runtime.');return;}if(!confirm('Caricare una pipeline di esempio e sostituire il canvas?'))return;await api('reset',{});loadPreset($('flowPreset').value);await refreshState();};
try{const stored=localStorage.getItem('scraperStudio.project.v1');if(stored)hydrate(JSON.parse(stored));else loadPreset('pagination');}catch(e){loadPreset('pagination');}
applyTransform();requestAnimationFrame(fit);refreshState().catch(e=>toast(e.message));
let polling=false;
setInterval(async()=>{
 if(polling)return;polling=true;
 try{
  await refreshState();
  if(!pending&&!apiState.busy&&apiState.browser?.connected&&Date.now()-lastSync>1800&&!document.hidden){
   lastSync=Date.now();pending=true;
   try{
    if(picking){
     const old=(apiState.picker?.selected||[]).map(x=>x.absolute).join('|'),state=await api('picker/state',{});
     const now=(state.selected||[]).map(x=>x.absolute).join('|');
     if(now!==old&&state.candidates?.length)applyXpath(state.xpath||state.candidates[0].xpath);
    }else await api('browser/snapshot',{});
   }catch{}finally{pending=false}
  }
 }catch{}finally{polling=false;}
},650);
