/* Exercise the real notebook controller with a minimal DOM and the actual HTML IDs. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const staticDir=path.join(__dirname,'../studio/static');
const markup=fs.readFileSync(path.join(staticDir,'index.html'),'utf8');
const ids=new Set([...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
const elements=new Map();
function make(id){
 return {id,hidden:false,disabled:false,open:false,clientWidth:1000,parentNode:null,textContent:'',innerHTML:'',
  style:{setProperty(){}},classList:{toggle(){},add(){},remove(){}},
  listeners:{},addEventListener(type,fn){this.listeners[type]=fn},querySelector(){return null},querySelectorAll(){return []},
  appendChild(el){el.parentNode=this;return el},setAttribute(){},showModal(){this.open=true},close(){this.open=false;this.listeners.close?.()}};
}
const document={getElementById(id){assert.ok(ids.has(id),'Unknown static ID '+id);if(!elements.has(id))elements.set(id,make(id));return elements.get(id)}};
const $=id=>document.getElementById(id);
$('panelOutput').appendChild($('panelContext'));
let state={busy:false,paused:false},calls=[],layout=0;
const context=vm.createContext({window:{},document,localStorage:{getItem(){return null},setItem(){}},confirm:()=>true,console});
vm.runInContext(fs.readFileSync(path.join(staticDir,'notebook.js'),'utf8'),context);
const notebook=context.window.StudioNotebook;
notebook.init({getState:()=>state,syncLayout(){layout++},refreshState:async()=>{},highlight:s=>s,edit:()=>null,
 request:async(action,payload)=>{calls.push({action,payload});return {ok:true,executionCount:calls.length,outputs:[]}}});
(async()=>{
 assert.equal(notebook.ownsContext(),false);
 $('openNotebook').onclick();
 assert.equal($('notebookDialog').open,true);
 assert.equal(($('nbCells').innerHTML.match(/data-cell=/g)||[]).length,1);
 assert.match($('nbCells').innerHTML,/rows="2"/);
 assert.equal($('panelContext').parentNode,$('nbContextHost'));
 assert.equal(notebook.contextVisible(),true);
 $('nbToggleContext').onclick();
 assert.equal(notebook.contextVisible(),false);
 $('nbToggleContext').onclick();
 assert.equal(notebook.contextVisible(),true);
 assert.ok(layout>=3);
 await $('nbRunAll').onclick();
 assert.equal(calls.length,1);
 assert.ok(calls[0].payload.source.includes('ctx.variables'));
 state={busy:true,paused:false,job:'run'};notebook.stateChanged(state);
 assert.equal($('nbRunAll').disabled,true);
 state={busy:true,paused:true,job:'run'};notebook.stateChanged(state);
 assert.equal($('nbRunAll').disabled,false);
 await $('nbRunAll').onclick();
 assert.equal(calls.length,2);
 $('nbClose').onclick();
 assert.equal($('panelContext').parentNode,$('panelOutput'));
 assert.equal(notebook.ownsContext(),false);
 console.log('PASS: Notebook modal, sidebar transfer, toggle, Run all, paused runtime');
})().catch(err=>{console.error(err);process.exitCode=1;});
