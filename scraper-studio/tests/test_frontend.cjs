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
 body:makeElement(),activeElement:null,hidden:false,
 getElementById(id){if(!elements.has(id))elements.set(id,makeElement());return elements.get(id)},
 querySelector(s){return s.startsWith('meta')?{content:"fake-token"}:null},
 querySelectorAll(){return []},createElementNS(){return makeElement()},createElement(){return makeElement()},addEventListener(){}
};
const state={busy:false,revision:0,browser:{connected:false},picker:{active:false,selected:[],candidates:[]},statuses:{},results:{},raw:{},history:{},inputs:{},logs:[]};
const context=vm.createContext({
 document,window:{addEventListener(){}},innerWidth:1440,console,assert,URL,Blob,
 localStorage:{getItem(){return null},setItem(){}},
 setTimeout(){return 1},clearTimeout(){},setInterval(){},requestAnimationFrame(){},
 fetch:async()=>({ok:true,json:async()=>state}),confirm:()=>true,prompt:(p,v)=>v,navigator:{clipboard:{writeText:async()=>{}}}
});
const source=fs.readFileSync(path.join(__dirname,"../studio/static/studio.js"),"utf8");
vm.runInContext(source+String.raw`
assert.equal(nodes.length,5);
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
`,context,{filename:"studio.js"});
setImmediate(()=>console.log("PASS: UI bootstrap, presets, procedure, macro groups, port routing/import, wait node"));
