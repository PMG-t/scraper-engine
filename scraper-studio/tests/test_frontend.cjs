/* Lightweight JavaScript boot/graph regression test. Not a real browser rendering test. */
const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm"), path=require("node:path");
const elements=new Map();
const markup=fs.readFileSync(path.join(__dirname,"../studio/static/index.html"),"utf8");
const tabs=[...markup.matchAll(/data-result="([^"]+)"/g)].map(m=>{const el=makeElement();el.dataset.result=m[1];return el});
const contextCalls=[];
const snapshot={revision:1,editable:true,paused:false,busy:false,sections:{variables:[{key:'0',name:'seen',nameKey:'seen',ref:"ctx.variables['seen']",mutable:true,value:{type:'int',value:42,text:'42',jsonSafe:true,editable:true}}],outputs:[],inputs:[],loop:[],history:[]}};
function makeElement(){
 return {innerHTML:"",textContent:"",value:"",hidden:false,disabled:false,open:false,parentNode:null,style:{setProperty(key,value){this[key]=value}},dataset:{},clientWidth:550,clientHeight:460,parentElement:{scrollHeight:100,scrollTop:0},
 classList:{toggle(){},add(){},remove(){},contains(){return false}},
 listeners:{},addEventListener(type,fn){this.listeners[type]=fn},append(){},appendChild(el){el.parentNode=this;return el},replaceChildren(){},setAttribute(){},querySelectorAll(){return []},setPointerCapture(id){this.capture=id},hasPointerCapture(id){return this.capture===id},releasePointerCapture(){this.capture=null},
 querySelector(){return makeElement()},getBoundingClientRect(){return {width:550,height:460,left:0,top:0,right:550,bottom:460}},focus(){},setSelectionRange(){},showModal(){this.open=true},close(){this.open=false;this.listeners.close?.()}};
}
const document={
 documentElement:{dataset:{}},body:makeElement(),activeElement:null,hidden:false,
 getElementById(id){if(!elements.has(id))elements.set(id,makeElement());return elements.get(id)},
 querySelector(s){return s.startsWith('meta')?{content:"fake-token"}:null},
 querySelectorAll(selector){return selector==='[data-result]'?tabs:[]},createElementNS(){return makeElement()},createElement(){return makeElement()},addEventListener(){}
};
const state={busy:false,revision:0,browser:{connected:false},picker:{active:false,selected:[],candidates:[]},statuses:{},results:{},raw:{},history:{},inputs:{},logs:[]};
const context=vm.createContext({
 document,window:{listeners:{},addEventListener(type,fn){this.listeners[type]=fn}},innerWidth:1440,console,assert,URL,Blob,contextCalls,tabs,setImmediate,
 localStorage:{getItem(){return null},setItem(){}},
 setTimeout(){return 1},clearTimeout(){},setInterval(fn){context.poll=fn},requestAnimationFrame(){},
 fetch:async(uri)=>({ok:true,json:async()=>{if(uri==='/api/context'){contextCalls.push(uri);return snapshot}return state}}),confirm:()=>true,prompt:(p,v)=>v,navigator:{clipboard:{writeText:async()=>{}}}
});
document.getElementById('panelOutput').appendChild(document.getElementById('panelContext'));
const source=fs.readFileSync(path.join(__dirname,"../studio/static/studio.js"),"utf8");
vm.runInContext(fs.readFileSync(path.join(__dirname,"../studio/static/context-panel.js"),"utf8"),context,{filename:"context-panel.js"});
const tests=vm.runInContext(source+String.raw`
assert.equal(nodes.length,5);
const moduleSpec={files:[{path:'helpers/__init__.py',source:'from .core import clean'},{path:'helpers/core.py',source:'def clean(s): return s.strip()'}],roots:[]};
pythonModules=normalizeModules(moduleSpec);
assert.equal(exportProject().pythonModules.files.length,2);
const modulesRoundtrip=JSON.parse(JSON.stringify(exportProject()));
hydrate(modulesRoundtrip);
assert.equal(pythonModules.files[1].path,'helpers/core.py');
assert.throws(()=>normalizeModules({files:[{path:'../x.py',source:''}],roots:[]}));
assert.throws(()=>mergeModules(moduleSpec,{files:[{path:'helpers/core.py',source:'different'}],roots:[]},false));
assert.equal(mergeModules(moduleSpec,moduleSpec,false).files.length,2);
const withEnv=normalizeModules({...moduleSpec,packages:['/path/pkg'],roots:['/local/modules'],env:[
 {kind:'file',target:'helpers/core.py',path:'/path/.env'},
 {kind:'root',target:'/local/modules',path:'/path/.env'},
 {kind:'package',target:'/path/pkg',path:'/path/pkg/.env'}]});
assert.equal(withEnv.env.length,3); assert.equal(withEnv.packages.length,1);
pythonModules=withEnv;
hydrate(JSON.parse(JSON.stringify(exportProject())));assert.equal(pythonModules.env.length,3);
assert.throws(()=>normalizeModules({...moduleSpec,env:[{kind:'file',target:'missing.py',path:'/path/.env'}]}));
assert.throws(()=>mergeModules(withEnv,{...moduleSpec,env:[{kind:'file',target:'helpers/core.py',path:'/different/.env'}]},false));
assert.equal(mergeModules(withEnv,moduleSpec).env.length,3);

loadPreset('pagination');assert.equal(pythonModules.files.length,0);

assert.equal(document.documentElement.dataset.theme,'dark');
$('themeToggle').onclick();assert.equal(document.documentElement.dataset.theme,'light');
$('themeToggle').onclick();assert.equal(document.documentElement.dataset.theme,'dark');
const original=nodes[1],stableId=original.id,stableLinks=JSON.stringify(links);
assert.equal(renameNode(original,'Extract titles'),true);
assert.equal(original.name,'Extract titles');assert.equal(original.id,stableId);
assert.equal(JSON.stringify(links),stableLinks);
assert.equal(renameNode(original,''),false);
assert.equal(renameNode(original,nodes[0].name),false);
assert.equal(renameNode(original,'read_products'),true);
const route=routeEdge({x:100,y:100,dx:0,dy:1},{x:100,y:350,dx:0,dy:-1},
 [{id:'a',left:50,right:150,top:25,bottom:100},{id:'obstacle',left:50,right:150,top:180,bottom:260},{id:'b',left:50,right:150,top:350,bottom:420}],'a','b');
assert.equal(route[0].x,100);assert.equal(route.at(-1).y,350);
assert.ok(route.some(p=>p.x<40||p.x>160),'must avoid intermediate node');
for(let i=1;i<route.length;i++)assert.ok(route[i].x===route[i-1].x||route[i].y===route[i-1].y);
assert.ok(roundedPath(route).includes(' Q'));
const reverse=routeEdge({x:100,y:350,dx:0,dy:1},{x:100,y:100,dx:0,dy:-1},
 [{id:'a',left:50,right:150,top:275,bottom:350},{id:'b',left:50,right:150,top:100,bottom:175}],'a','b');
assert.ok(reverse[1].y>350);assert.ok(reverse.at(-2).y<100);

assert.equal(getEntry().id,'node_01');
assert.equal(nodes.find(n=>n.id==='node_03').type,'if');
loadPreset('while');assert.equal(nodes.find(n=>n.id==='node_03').type,'while');
loadPreset('foreach');assert.equal(nodes.find(n=>n.id==='node_03').type,'foreach');
const proc=makeNode('node_09','procedure','proc',0,0);nodes.push(proc);openProcedure(proc);assert.equal(scopeStack.length,1);addNode('python');syncScope();assert.equal(proc.subgraph.nodes.length,1);exitProcedure();assert.equal(scopeStack.length,0);assert.equal(exportProject().nodes.find(n=>n.id==='node_09').subgraph.nodes.length,1);

loadPreset('pagination');
const beforeGrouping=JSON.stringify({nodes,links,entry:getEntry().id});
multiSelected=new Set(['node_02','node_03','node_04']);groupSelected();
assert.equal(groups.length,1);const macro=groups[0];assert.equal(macro.collapsed,true);
assert.equal(projectedNodes().length,3);assert.equal(collapsedGroup('node_02').id,macro.id);
assert.ok(groupPorts(macro).input.some(p=>p.id==='node_02'&&p.port==='control-in'));
assert.ok(groupPorts(macro).output.some(p=>p.id==='node_03'&&p.port==='control-false'));
assert.ok(groupPorts(macro).output.some(p=>p.id==='node_02'&&p.port==='data-out'));
assert.equal(JSON.stringify({nodes,links,entry:getEntry().id}),beforeGrouping);
toggleMacro(macro.id);assert.equal(projectedNodes().length,5);
toggleMacro(macro.id);const saved=JSON.parse(JSON.stringify(exportProject()));hydrate(saved);
assert.equal(groups.length,1);assert.equal(groups[0].collapsed,true);
const firstGroup=groups[0];multiSelected=new Set(['node_01',...firstGroup.members]);groupSelected();
assert.equal(groups.length,2);const outer=groups.find(g=>g.members.length===4);assert.equal(projectedNodes().length,2);
toggleMacro(outer.id);assert.equal(projectedNodes().length,3);
chooseMacro(outer.id);ungroupSelected();assert.equal(groups.length,1);
const oldEntry=getEntry().id,oldIds=nodes.map(n=>n.id),oldLinks=links.length;
const incoming=JSON.parse(JSON.stringify(saved));
incoming.pythonModules=moduleSpec;incoming.name='Imported';projectInputs={url:'old'};xpathConfig={title:'//old'};incoming.inputs={url:'new'};incoming.xpaths={title:'//new'};incoming.nodes[0].input[0].source='input.url';incoming.nodes[1].xpathRef='title';
const imported=importMacro(incoming);assert.equal(pythonModules.files.length,2);assert.equal(imported.members.length,5);assert.equal(nodes.length,10);
assert.ok(imported.members.every(id=>!oldIds.includes(id)));assert.equal(getEntry().id,oldEntry);
assert.equal(links.length,oldLinks*2);assert.equal(projectInputs.url,'old');assert.equal(projectInputs.url_import2,'new');
assert.equal(xpathConfig.title,'//old');assert.equal(xpathConfig.title_import2,'//new');
const importedOpen=nodes.find(n=>n.id===imported.entry);assert.equal(importedOpen.input[0].source,'input.url_import2');
const importedEnd=nodes.find(n=>imported.members.includes(n.id)&&n.type==='end');
assert.ok(imported.members.includes(importedEnd.collectFrom));
assert.equal(importedEnd.type,'end');
// Macro ports connect atomic nodes directly, never the macro ID.
const atomicOut=groupPorts(imported).output.find(p=>p.port==='data-out');
const oldTarget=nodes.find(n=>n.id==='node_02');const originalInput=oldTarget.input[0].name;
armed={id:atomicOut.id,kind:'data',port:'out'};
portClick(oldTarget.id,'data-in',{classList:{add(){}}},originalInput);
assert.equal(oldTarget.input[0].source,atomicOut.id+'.output');
assert.ok(links.some(l=>l.kind==='data'&&l.from===atomicOut.id&&l.to===oldTarget.id));
assert.ok(links.every(l=>nodes.some(n=>n.id===l.from)&&nodes.some(n=>n.id===l.to)));
const importedRoundtrip=JSON.parse(JSON.stringify(exportProject()));hydrate(importedRoundtrip);assert.ok(groups.some(g=>g.name==='Imported'));
addNode('wait_enter');assert.equal(selected().type,'wait_enter');assert.equal(selected().input.length,0);

assert.equal($('runFrom').disabled,false);
const oldExecute=execute;let capturedMode=null;execute=mode=>capturedMode=mode;
$('runFrom').onclick();assert.equal(capturedMode,'from');execute=oldExecute;
chooseMacro(groups[0].id);assert.equal($('runFrom').disabled,true);
// Real pointer handlers: screen-space marquee, additive/toggle selection,
// zoom-correct group drag, pan, cancellation, and safe bulk deletion.
const savedGraph=JSON.parse(JSON.stringify(exportProject()));
loadPreset('pagination');
const oldQueryAll=document.querySelectorAll,viewport=$('viewport');
let rendered=[];
function rectNode(id,left,top,right,bottom,macroId){
 const classes=new Set();
 return {dataset:{node:id,macroId},style:{},classList:{toggle(c,on){on?classes.add(c):classes.delete(c)},remove(c){classes.delete(c)}},
  classes,getBoundingClientRect(){return {left,top,right,bottom}}};
}
document.querySelectorAll=s=>s==='#nodeLayer .node'||s==='.node'?rendered:oldQueryAll.call(document,s);
let clickClock=1000;
const event=(x,y,extra={})=>({clientX:x,clientY:y,timeStamp:clickClock+=10,pointerId:7,button:0,target:{closest(){return null}},preventDefault(){},stopPropagation(){},...extra});
const doublePress=(x,y,extra={})=>{
 viewport.listeners.pointerdown(event(x,y,extra));assert.equal(drag.kind,'background');window.listeners.pointerup(event(x,y,extra));
 viewport.listeners.pointerdown(event(x,y,extra));
};
const box=(x1,y1,x2,y2,extra={})=>{
 extra={...extra,shiftKey:true};
 doublePress(x1,y1,extra);assert.equal(drag.kind,'marquee');window.listeners.pointermove(event(x2,y2,extra));
 assert.equal($('selectionRect').hidden,false);window.listeners.pointerup(event(x2,y2,extra));assert.equal($('selectionRect').hidden,true);
};
rendered=[rectNode('node_01',45,30,125,85),rectNode('node_02',45,110,125,165),rectNode('node_03',230,110,310,165),rectNode('node_04',360,110,440,165)];
applySelection(new Set());box(145,185,20,10);assert.equal([...selectionIds()].sort().join(','),'node_01,node_02');
assert.equal(chosen,null);assert.equal($('deleteNode').disabled,false);
assert.ok(rendered[0].classes.has('multi-selected'));
box(215,92,330,180,{shiftKey:true});assert.equal(selectionIds().size,3);
box(30,95,140,175,{ctrlKey:true});assert.equal([...selectionIds()].sort().join(','),'node_01,node_03');
const positions=nodes.map(n=>({id:n.id,x:n.x,y:n.y}));const linksBeforeMove=JSON.stringify(links);
zoom=.5;
beginNodeDrag(event(70,50),['node_01']);window.listeners.pointermove(event(90,40));
window.listeners.pointerup(event(90,40));
for(const old of positions){const n=nodes.find(x=>x.id===old.id),selected=['node_01','node_03'].includes(old.id);assert.equal(n.x,old.x+(selected?40:0));assert.equal(n.y,old.y+(selected?-20:0));}
assert.equal(JSON.stringify(links),linksBeforeMove);
const oldPosition=nodes[0].x;beginNodeDrag(event(70,50),['node_01']);window.listeners.pointermove(event(120,50));window.listeners.pointercancel(event(120,50));assert.equal(nodes[0].x,oldPosition);assert.equal(drag,null);
// Trackpad jitter on the first tap must not cost an extra click.
const beforeJitter={...pan};
viewport.listeners.pointerdown(event(10,10));assert.equal(drag.kind,'background');assert.equal(viewport.hasPointerCapture(7),false);
window.listeners.pointermove(event(17,14));window.listeners.pointerup(event(17,14));
clickClock+=500;
viewport.listeners.pointerdown(event(35,21));assert.equal(drag.kind,'pan');assert.equal(viewport.hasPointerCapture(7),true);
window.listeners.pointerup(event(55,51));assert.equal(pan.x,beforeJitter.x+20);assert.equal(pan.y,beforeJitter.y+30);
assert.equal(selectionIds().size,2);
// Native mousedown count can recognize a double press despite pointer timing.
const beforeNative={...pan};
viewport.listeners.pointerdown(event(10,10));window.listeners.pointerup(event(10,10));
clickClock+=900;
viewport.listeners.pointerdown(event(10,10));assert.equal(drag.kind,'background');
viewport.listeners.mousedown(event(10,10,{detail:2}));assert.equal(drag.kind,'pan');
window.listeners.pointerup(event(30,40));assert.equal(pan.x,beforeNative.x+20);
// Compatibility mouseup can release the first press without pointerup.
viewport.listeners.pointerdown(event(10,10));window.listeners.mouseup(event(10,10));
assert.equal(drag,null);assert.ok(backgroundClick);
viewport.listeners.pointerdown(event(10,10));assert.equal(drag.kind,'pan');
window.listeners.pointerup(event(10,10));
// Missing first pointerup is not allowed to force a third click.
const beforeMissing={...pan};
viewport.listeners.pointerdown(event(10,10));assert.equal(drag.kind,'background');
viewport.listeners.pointerdown(event(10,10));assert.equal(drag.kind,'pan');
window.listeners.pointerup(event(30,40));assert.equal(pan.x,beforeMissing.x+20);
// Native fallback must also start the rectangle with Shift.
viewport.listeners.pointerdown(event(10,10,{shiftKey:true}));window.listeners.pointerup(event(10,10));
clickClock+=900;
viewport.listeners.pointerdown(event(10,10,{shiftKey:true}));
viewport.listeners.mousedown(event(10,10,{detail:2,shiftKey:true}));assert.equal(drag.kind,'marquee');
window.listeners.pointercancel(event(10,10));
// Trackpad tap-tap-and-hold may deliver a single pointerdown.
const beforeTouchpad={...pan};
viewport.listeners.pointerdown(event(10,10,{buttons:1}));assert.equal(drag.kind,'background');
window.listeners.pointermove(event(15,13,{buttons:1}));assert.equal(drag.kind,'background');
window.listeners.pointermove(event(30,40,{buttons:1}));assert.equal(drag.kind,'pan');
assert.equal(pan.x,beforeTouchpad.x+20);assert.equal(pan.y,beforeTouchpad.y+30);
window.listeners.pointerup(event(30,40,{buttons:0}));
assert.equal(selectionIds().size,2);assert.equal($('selectionRect').hidden,true);
viewport.listeners.pointerdown(event(10,10,{buttons:1,shiftKey:true}));
window.listeners.pointermove(event(145,185,{buttons:1,shiftKey:true}));
assert.equal(drag.kind,'marquee');assert.equal($('selectionRect').hidden,false);
window.listeners.pointercancel(event(145,185,{buttons:0}));
assert.equal(selectionIds().size,2);assert.equal($('selectionRect').hidden,true);
const panStart={...pan};
doublePress(10,10);assert.equal(drag.kind,'pan');window.listeners.pointerup(event(30,40));assert.equal(selectionIds().size,2);
assert.equal(pan.x,panStart.x+20);assert.equal(pan.y,panStart.y+30);assert.equal($('selectionRect').hidden,true);
viewport.listeners.pointerdown(event(10,10,{button:1}));assert.equal(drag.kind,'pan');window.listeners.pointerup(event(30,40,{button:1}));
assert.equal(pan.x,panStart.x+40);
viewport.listeners.pointerdown(event(500,400));window.listeners.pointerup(event(500,400));assert.equal(selectionIds().size,2);
clickClock+=800;viewport.listeners.pointerdown(event(500,400));assert.equal(drag.kind,'background');window.listeners.pointerup(event(500,400));commitBackgroundClick();assert.equal(selectionIds().size,0);
applySelection(new Set(['node_02','node_03']));groupSelected();const selectedMacro=groups[0];
assert.ok(selectedMacro.collapsed);
toggleMacro(selectedMacro.id);applySelection(new Set(['node_01','node_02']));toggleMacro(selectedMacro.id);
assert.equal([...selectionIds()].sort().join(','),'node_01,node_02,node_03');
rendered=[rectNode(selectedMacro.id,45,30,125,85,selectedMacro.id),rectNode('node_01',45,110,125,165),rectNode('node_04',360,110,440,165)];
box(20,10,145,185);assert.equal([...selectionIds()].sort().join(','),'node_01,node_02,node_03');
const macroMove=nodes.map(n=>({id:n.id,x:n.x,y:n.y}));beginNodeDrag(event(70,50),selectedMacro.members,selectedMacro.id);window.listeners.pointerup(event(80,65));
for(const old of macroMove){const n=nodes.find(x=>x.id===old.id),selected=selectionIds().has(old.id);assert.equal(n.x,old.x+(selected?20:0));assert.equal(n.y,old.y+(selected?30:0));}
const survivor=nodes.find(n=>n.id==='node_05');survivor.collectFrom='node_02';survivor.loopTarget='node_03';survivor.input=[{name:'value',source:'node_02.output',value:''}];
const confirmOriginal=confirm;globalThis.confirm=()=>false;assert.equal(deleteSelection(),false);assert.equal(nodes.length,5);globalThis.confirm=confirmOriginal;
assert.equal(deleteSelection(),true);assert.equal(nodes.map(n=>n.id).sort().join(','),'node_04,node_05');assert.equal(groups.length,0);
assert.ok(links.every(l=>nodes.some(n=>n.id===l.from)&&nodes.some(n=>n.id===l.to)));
assert.equal(survivor.collectFrom,'');assert.equal(survivor.loopTarget,'');assert.equal(survivor.input[0].source,'manual');
assert.equal(selectionIds().size,0);assert.equal($('deleteNode').disabled,true);
viewport.listeners.keydown({target:viewport,key:'a',ctrlKey:true,preventDefault(){}});assert.equal(selectionIds().size,2);
viewport.listeners.keydown({target:viewport,key:'Delete',preventDefault(){}});assert.equal(nodes.length,0);assert.equal(links.length,0);
document.querySelectorAll=oldQueryAll;hydrate(savedGraph);

// Context is a dock tab, never an extra workspace track.
assert.equal(panelOrder.join(','),'library,canvas,browser,inspector');
assert.equal(Object.keys(trackWidths(1440)).length,4);
assert.ok(!$('workbench').style.gridTemplateColumns.includes('undefined'));
assert.equal(contextCalls.length,0);
const contextTab=tabs.find(b=>b.dataset.result==='context');assert.ok(contextTab);contextTab.onclick();
assert.equal($('resultBody').hidden,true);assert.equal($('panelContext').hidden,false);
assert.equal($('outputName').textContent,'Runtime');
choose('node_01');assert.equal(resultTab,'context');assert.equal($('panelContext').hidden,false);
toggleDock();assert.equal(layout.dockCollapsed,true);toggleDock();
togglePanel('output');assert.equal(layout.collapsed.output,true);togglePanel('output');
assert.equal(resultTab,'context');
tabs.find(b=>b.dataset.result==='raw').onclick();assert.equal($('resultBody').hidden,false);assert.equal($('panelContext').hidden,true);
;(async()=>{
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(contextCalls.length>=1);
 assert.ok($('ctxTree').innerHTML.includes('seen'));assert.ok($('ctxTree').innerHTML.includes('42'));
 const before=contextCalls.length;
 await new Promise(resolve=>setImmediate(resolve));assert.equal(contextCalls.length,before);
 tabs.find(b=>b.dataset.result==='table').onclick();
 // Expanded pre-input / pre-output editors borrow the exact Context DOM.
 const panel=$('panelContext'),dock=$('panelOutput'),node=selected()||nodes[0];
 layout.dockCollapsed=true;
 openPythonDialog(node,'preInput');
 assert.equal($('pythonDialog').open,true);
 assert.equal(panel.parentNode,$('pythonContextHost'));
 assert.equal(panel.hidden,false);
 assert.equal($('pythonDialogTitle').textContent,'Pre-input');
 const countBefore=contextCalls.length;
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(contextCalls.length>=countBefore);
 $('pythonHideContext').onclick();assert.equal(panel.hidden,true);
 assert.equal($('pythonContextSidebar').hidden,true);
 $('pythonToggleContext').onclick();assert.equal(panel.hidden,false);
 assert.equal($('pythonContextSidebar').hidden,false);
 const widthBefore=pythonContextWidth;
 $('pythonContextSplitter').listeners.keydown({key:'ArrowRight',preventDefault(){}});
 assert.equal(pythonContextWidth,widthBefore-20);
 $('closePythonDialog').onclick();
 assert.equal(panel.parentNode,dock);
 assert.equal(panel.hidden,true);
 assert.equal(modalContextVisibility(),null);
 layout.dockCollapsed=false;
 contextTab.onclick();
 openPythonDialog(node,'preOutput');
 assert.equal(panel.parentNode,$('pythonContextHost'));assert.equal(panel.hidden,false);
 assert.equal($('pythonDialogTitle').textContent,'Pre-output');
 $('pythonDialog').close();
 assert.equal(panel.parentNode,dock);assert.equal(panel.hidden,false);
 // Notebook ownership is still respected when the node modal is closed.
 window.StudioNotebook={ownsContext:()=>true,contextVisible:()=>false};
 renderResult();assert.equal(panel.hidden,true);
 window.StudioNotebook.contextVisible=()=>true;
 renderResult();assert.equal(panel.hidden,false);
 delete window.StudioNotebook;
 tabs.find(b=>b.dataset.result==='table').onclick();
 await new Promise(resolve=>setImmediate(resolve));
 await refreshState();
 choose('node_01');
 let release,started;
 const calls=[];
 let remote={...apiState,revision:renderRevision+1,busy:false,browser:{connected:true}};
 let snapshotStarted=new Promise(resolve=>started=resolve);
 globalThis.fetch=async(path,opt)=>{
  calls.push(path);
  if(path==='/api/browser/snapshot'){
   remote={...remote,revision:remote.revision+1,busy:true,job:'browser:snapshot'};
   started();
   await new Promise(resolve=>release=resolve);
   remote={...remote,revision:remote.revision+1,busy:false,job:null};
  }
  return {ok:true,json:async()=>path==='/api/state'?remote:{}};
 };
 const pollTask=poll();
 await snapshotStarted;
 assert.equal(pending,false,'background refresh must not reserve foreground');
 await refreshState();
 assert.equal($('runFrom').disabled,false);
 assert.equal($('pickButton').disabled,false);
 const chosenAtClick=chosen;
 const runTask=execute('from');
 assert.equal(pending,true);
 assert.equal(calls.includes('/api/run'),false);
 release();
 await Promise.all([runTask,pollTask]);
 assert.equal(calls.filter(p=>p==='/api/run').length,1);
 assert.equal(pending,false);
 // Picker manual commands use the same foreground reservation.
 backgroundJob=new Promise(resolve=>release=resolve);
 const pickTask=command('picker/start');
 assert.equal(calls.includes('/api/picker/start'),false);
 const duplicate=await command('browser/click');
 assert.equal(duplicate,null);
 assert.equal(pending,true);
 backgroundJob=null;release();
 await pickTask;
 assert.equal(calls.filter(p=>p==='/api/picker/start').length,1);
 assert.equal(pending,false);
 // True run remains exclusive; stale response cannot roll the UI back.
 remote={...remote,revision:remote.revision+1,busy:true,job:'run'};
 await refreshState();
 assert.equal($('runFrom').disabled,true);
 const blocked=await command('picker/start');
 assert.equal(blocked,null);
 assert.equal(calls.filter(p=>p==='/api/picker/start').length,1);
 assert.equal(pending,false);
 remote={...remote,revision:remote.revision-1,busy:false,job:null};
 await refreshState();
 assert.equal(apiState.job,'run');
})()

`,context,{filename:"studio.js"});
tests.then(()=>console.log("PASS: UI bootstrap, graph/presets, macro groups, wait node, background/foreground scheduling")).catch(error=>{console.error(error);process.exitCode=1;});
