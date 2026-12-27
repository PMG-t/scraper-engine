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
`,context,{filename:"studio.js"});
setImmediate(()=>console.log("PASS: UI bootstrap, presets, procedure subgraph/export"));
