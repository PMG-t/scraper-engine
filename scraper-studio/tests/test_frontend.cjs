/* Lightweight JavaScript boot/graph regression test. Not a real browser rendering test. */
const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm"), path=require("node:path");
const elements=new Map();
function makeElement(){
 return {innerHTML:"",textContent:"",value:"",hidden:false,disabled:false,style:{},dataset:{},clientWidth:550,clientHeight:460,parentElement:{scrollHeight:100,scrollTop:0},
 classList:{toggle(){},add(){},remove(){},contains(){return false}},
 addEventListener(){},append(){},appendChild(){},replaceChildren(){},setAttribute(){},querySelectorAll(){return []},
 querySelector(){return makeElement()},getBoundingClientRect(){return {width:550,height:460,left:0,top:0}},focus(){}};
}
const document={
 documentElement:{dataset:{}},body:makeElement(),activeElement:null,hidden:false,
 getElementById(id){if(!elements.has(id))elements.set(id,makeElement());return elements.get(id)},
 querySelector(s){return s.startsWith('meta')?{content:"fake-token"}:null},
 querySelectorAll(){return []},createElementNS(){return makeElement()},createElement(){return makeElement()},addEventListener(){}
};
const state={busy:false,revision:0,browser:{connected:false},picker:{active:false,selected:[],candidates:[]},statuses:{},results:{},raw:{},history:{},inputs:{},logs:[]};
const context=vm.createContext({
 document,window:{addEventListener(){}},innerWidth:1440,console,assert,URL,Blob,
 localStorage:{getItem(){return null},setItem(){}},
 setTimeout(){return 1},clearTimeout(){},setInterval(fn){context.poll=fn},requestAnimationFrame(){},
 fetch:async()=>({ok:true,json:async()=>state}),confirm:()=>true,prompt:(p,v)=>v,navigator:{clipboard:{writeText:async()=>{}}}
});
const source=fs.readFileSync(path.join(__dirname,"../studio/static/studio.js"),"utf8");
const tests=vm.runInContext(source+String.raw`
assert.equal(nodes.length,5);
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
incoming.name='Imported';projectInputs={url:'old'};xpathConfig={title:'//old'};incoming.inputs={url:'new'};incoming.xpaths={title:'//new'};incoming.nodes[0].input[0].source='input.url';incoming.nodes[1].xpathRef='title';
const imported=importMacro(incoming);assert.equal(imported.members.length,5);assert.equal(nodes.length,10);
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
;(async()=>{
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
