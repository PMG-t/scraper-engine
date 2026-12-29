/* Validate the notebook's adapter to the same editor factory as the node inspector. */
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const elements=new Map(),created=[],requests=[],runs=[];
let rows=[];
function element(id=""){
 const e={id,hidden:false,open:false,disabled:false,clientWidth:1000,parentNode:null,textContent:"",
  style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},listeners:{},
  addEventListener(type,fn){this.listeners[type]=fn},querySelector(){return null},querySelectorAll(){return []},
  appendChild(x){x.parentNode=this;return x},replaceChildren(...args){this.children=args;for(const x of args)x.parentNode=this;},
  insertBefore(x){x.parentNode=this;},setAttribute(){},getBoundingClientRect(){return {top:0,bottom:400}},
  showModal(){this.open=true},close(){this.open=false;this.listeners.close?.()},focus(){},scrollIntoView(){}};
 return e;
}
function makeRow(id){
 const row=element(id),parts=new Map();
 row.dataset={cell:id};
 function child(selector){if(!parts.has(selector))parts.set(selector,element(selector));return parts.get(selector);}
 row.querySelector=child;
 row.querySelectorAll=()=>[];
 const textarea=child("textarea");textarea.value="";textarea.selectionStart=textarea.selectionEnd=0;
 return row;
}
const holder=element("nbCells");
Object.defineProperty(holder,"innerHTML",{set(value){this.markup=value;rows=[...value.matchAll(/data-cell="([^"]+)"/g)].map(m=>makeRow(m[1]))},get(){return this.markup}});
holder.querySelectorAll=selector=>selector==="[data-cell]"?rows:[];
holder.querySelector=selector=>rows.find(r=>selector.includes('"'+r.id+'"'))||null;
elements.set("nbCells",holder);
function $(id){if(!elements.has(id))elements.set(id,element(id));return elements.get(id);}
$("panelOutput").appendChild($("panelContext"));
const context=vm.createContext({
 window:{},document:{getElementById:$,createElement:()=>element()},
 localStorage:{getItem(){return null},setItem(){}},confirm:()=>true,
 setTimeout,clearTimeout,console
});
const js=fs.readFileSync(path.join(__dirname,"../studio/static/notebook.js"),"utf8");
vm.runInContext(js,context);
const notebook=context.window.StudioNotebook;
let state={busy:false,paused:false,contextRevision:0};
notebook.init({getState:()=>state,syncLayout(){},refreshState:async()=>{},
 highlight:s=>s,edit:()=>null,
 createEditor(host,options){
  const instance={options,host,disposed:false,readOnly:false,refresh(){},focus(){},lint(){},setReadOnly(v){this.readOnly=v;},destroy(){this.disposed=true;}};
  created.push(instance);return instance;
 },
 analyze:async(action,code,cursor,previousCells)=>{requests.push({action,code,cursor,previousCells});return {items:[]};},
 request:async(action,payload)=>{runs.push({action,payload});return {ok:true,executionCount:runs.length,outputs:[]};}
});
(async()=>{
 $("openNotebook").onclick();assert.equal(created.length,1);
 const original=created[0];
 $("nbAdd").onclick();assert.equal(created.length,3);assert.ok(original.disposed);
 assert.match(holder.innerHTML,/rows="1"/);
 const [,first,second]=created;
 assert.equal(first.options.notebook,true);assert.match(first.options.value,/ctx.variables/);
 first.options.onChange("items = []");
 await second.options.request("complete","items.app",{line:1,column:9});
 assert.equal(requests[0].previousCells[0],"items = []");
 first.options.onRun(false);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(runs[0].payload.source,"items = []");
 $("nbAdd").onclick();
 assert.ok(first.disposed&&second.disposed);assert.equal(created.length,6);
 assert.equal(created[3].options.value,"items = []");
 $("nbClose").onclick();
 assert.ok(created.every(e=>e.disposed));
 assert.equal($("panelContext").parentNode,$("panelOutput"));
 console.log("PASS: shared editor factory, notebook context analysis, onChange, run shortcut, disposal");
})().catch(err=>{console.error(err);process.exitCode=1;});
