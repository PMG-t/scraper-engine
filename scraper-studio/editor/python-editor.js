import {basicSetup, EditorView} from "codemirror";
import {EditorState, Compartment, Prec} from "@codemirror/state";
import {python} from "@codemirror/lang-python";
import {HighlightStyle, syntaxHighlighting, indentUnit} from "@codemirror/language";
import {tags} from "@lezer/highlight";
import {autocompletion} from "@codemirror/autocomplete";
import {linter, lintGutter, forceLinting} from "@codemirror/lint";
import {indentWithTab} from "@codemirror/commands";
import {keymap, hoverTooltip} from "@codemirror/view";

const palette = HighlightStyle.define([
  {tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword], color:"var(--ide-keyword)"},
  {tag: [tags.string, tags.docString], color:"var(--ide-string)"},
  {tag: [tags.escape, tags.special(tags.string)], color:"var(--ide-escape)"},
  {tag: [tags.number, tags.bool, tags.null], color:"var(--ide-number)"},
  {tag: tags.comment, color:"var(--ide-comment)", fontStyle:"italic"},
  {tag: [tags.function(tags.variableName), tags.definition(tags.variableName), tags.className, tags.typeName], color:"var(--ide-name)"},
  {tag: [tags.variableName, tags.propertyName], color:"var(--ide-text)"},
  {tag: [tags.operator, tags.punctuation, tags.brace, tags.bracket, tags.paren], color:"var(--ide-operator)"},
  {tag: [tags.meta, tags.annotation], color:"var(--ide-escape)"}
]);
const visualTheme = EditorView.theme({
  "&": {height:"100%", fontSize:"12px", color:"var(--ide-text)", backgroundColor:"var(--ide-bg)"},
  ".cm-scroller": {fontFamily:'"SFMono-Regular", Consolas, "Liberation Mono", monospace', lineHeight:"1.65"},
  ".cm-content": {padding:"8px 0", caretColor:"var(--ide-text)"},
  ".cm-gutters": {backgroundColor:"var(--ide-gutter)", color:"var(--ide-muted)", borderRight:"1px solid var(--border)"},
  ".cm-activeLine, .cm-activeLineGutter": {backgroundColor:"var(--ide-line)"},
  ".cm-cursor": {borderLeftColor:"var(--ide-text)"},
  "&.cm-focused": {outline:"none"},
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {backgroundColor:"var(--ide-selection) !important"},
  ".cm-tooltip": {backgroundColor:"var(--ide-gutter)", color:"var(--ide-text)", border:"1px solid var(--border)"},
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {backgroundColor:"var(--ide-selection)", color:"var(--ide-text)"},
  ".cm-diagnostic": {color:"var(--ide-text)"},
  ".cm-lintRange-error": {backgroundImage:"none", textDecoration:"underline wavy #ef646e", textUnderlineOffset:"3px"},
  ".cm-lintRange-warning": {backgroundImage:"none", textDecoration:"underline wavy #c79524", textUnderlineOffset:"3px"}
});
function location(doc, pos) {
  const line = doc.lineAt(pos);
  return {line:line.number, column:[...doc.sliceString(line.from,pos)].length};
}
function offset(doc, line, column) {
  const row = doc.line(Math.max(1,Math.min(doc.lines,line||1)));
  return row.from + [...row.text].slice(0,Math.max(0,column||0)).join("").length;
}
const editors=new Set();
function create(host, options) {
  let updating = false, disposed = false;
  const report = options.report || (()=>{});
  const dark = new Compartment(), access = new Compartment();
  const accessMode = value => [EditorState.readOnly.of(value), EditorView.editable.of(!value)];
  const complete = async context => {
    const {state,pos} = context, word=context.matchBefore(/\w*/);
    const quoteContext=options.notebook && /(?:ctx\.(?:variables|outputs|node_inputs|node_raw|inputs|history|names|by_name)|\b(?:variables|node_outputs|node_inputs|node_raw))\s*[\[(]\s*(['"])(?:\\.|(?!\1)[^\\\r\n])*$/.test(state.sliceDoc(state.doc.lineAt(pos).from,pos));
    if(!context.explicit && !quoteContext && (!word || word.from===word.to) && state.sliceDoc(Math.max(0,pos-1),pos)!==".") return null;
    const source=state.doc.toString(), cursor=location(state.doc,pos);
    try {
      const data=await options.request("complete",source,cursor);
      if(context.aborted || disposed || !data.items?.length) return null;
      const prefix=data.items[0].prefixLength;
      // Jedi counts code points, CodeMirror indexes UTF-16.
      const currentLine=state.doc.lineAt(pos);
      const from=offset(state.doc,currentLine.number,Math.max(0,cursor.column-prefix));
      return {from,filter:data.filter!==false,options:data.items.map(item=>({label:item.label,apply:item.apply,type:({function:"function",class:"class",module:"namespace",param:"variable",statement:"variable",keyword:"keyword",property:"property"}[item.type]||"text"),detail:item.detail}))};
    } catch {return null;}
  };
  const diagnostics=linter(async view=>{
    const code=view.state.doc.toString();
    try {
      const result=await options.request("lint",code,{});
      if(disposed||view.state.doc.toString()!==code)return [];
      const list=(result.diagnostics||[]).map(d=>{
        const from=offset(view.state.doc,d.line,d.column);
        const to=Math.max(from,offset(view.state.doc,d.endLine,d.endColumn));
        return {from,to,severity:d.severity,message:d.message,source:d.source};
      });
      const errors=list.filter(d=>d.severity==="error").length;
      report(result.notice||errors+" errori · "+(list.length-errors)+" warning");
      return list;
    } catch {if(!disposed)report("Diagnostica non disponibile");return [];}
  },{delay:650});
  const hover=hoverTooltip(async(view,pos)=>{
    const code=view.state.doc.toString(), cursor=location(view.state.doc,pos);
    if(!/[\w]/u.test(view.state.sliceDoc(pos,pos+1)))return null;
    try{
      const data=await options.request("hover",code,cursor);
      if(disposed||view.state.doc.toString()!==code||!data.items?.length)return null;
      return {pos,above:true,create(){
        const dom=document.createElement("div");dom.className="ide-hover";
        for(const entry of data.items){
          const title=document.createElement("strong");title.textContent=entry.label;dom.append(title);
          const desc=document.createElement("div");desc.textContent=entry.detail||"";dom.append(desc);
          if(entry.documentation){const pre=document.createElement("pre");pre.textContent=entry.documentation;dom.append(pre);}
        }
        return {dom};
      }};
    }catch{return null;}
  },{hoverTime:550});
  const state=EditorState.create({doc:options.value,extensions:[
    basicSetup, python(), syntaxHighlighting(palette), visualTheme,
    indentUnit.of("    "), EditorState.tabSize.of(4), keymap.of([indentWithTab]),
    access.of(accessMode(!!options.readOnly)),
    ...(options.onRun?[Prec.highest(keymap.of([
      {key:"Mod-Enter",run(){options.onRun(false);return true;}},
      {key:"Shift-Enter",run(){options.onRun(true);return true;}}
    ]))]:[]),
    dark.of(EditorView.theme({}, {dark:options.theme==="dark"})),
    autocompletion({override:[complete],activateOnTyping:true}),
    diagnostics, lintGutter(), hover,
    EditorView.updateListener.of(update=>{
      if(update.docChanged&&!updating)options.onChange(update.state.doc.toString());
    })
  ]});
  const view=new EditorView({state,parent:host});
  const instance={
    value:()=>view.state.doc.toString(),
    setValue(code){if(code===view.state.doc.toString())return;updating=true;try{view.dispatch({changes:{from:0,to:view.state.doc.length,insert:code}});}finally{updating=false;}},
    select(start,end){view.dispatch({selection:{anchor:Math.min(start,view.state.doc.length),head:Math.min(end,view.state.doc.length)},scrollIntoView:true});view.focus();},
    selection:()=>({start:view.state.selection.main.from,end:view.state.selection.main.to}),
    theme(value){view.dispatch({effects:dark.reconfigure(EditorView.theme({}, {dark:value==="dark"}))});},
    refresh(){view.requestMeasure();},
    focus(){view.focus();},
    lint(){if(!disposed)forceLinting(view);},
    setReadOnly(value){if(view.state.readOnly!==!!value)view.dispatch({effects:access.reconfigure(accessMode(!!value))});},
    destroy(){disposed=true;editors.delete(instance);view.destroy();}
  };
  editors.add(instance);
  return instance;
}
window.StudioPythonEditor={create,themeAll(value){for(const editor of editors)editor.theme(value);}};
