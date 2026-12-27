/* Bridge to PMG-t/xpath-picker/xpath.js. Runs only in the controlled Chrome page. */
(() => {
  if (window.__studioPicker) return;
  const X = window.XPathMapper;
  if (!X) throw Error("XPath generator not loaded");
  const host=document.createElement("studio-picker-overlay");
  Object.assign(host.style,{position:"fixed",inset:"0",pointerEvents:"none",zIndex:"2147483647"});
  const shadow=host.attachShadow({mode:"closed"}), layer=document.createElement("div");
  shadow.append(layer);document.documentElement.append(host);
  let selected=[],matches=[],hover=null,query=null;
  const api={
    active:false,
    clear(){selected=[];matches=[];query=null;draw();},
    stop(){api.active=false;selected=[];matches=[];hover=null;query=null;draw();},
    selectAt(x,y){const el=document.elementFromPoint(x,y);if(el)select(el)},
    state(xpath){
      selected=selected.filter(el=>el.isConnected);
      if(typeof xpath==="string")query=xpath;
      const candidates=X.generate(document,selected);
      if(query===null&&candidates.length)query=candidates[0].xpath;
      const r=query?X.evaluate(document,query):{matches:[],error:null};
      matches=r.matches.filter(e=>e!==host);
      draw();
      return {active:api.active,selected:selected.map(summary),candidates,
        validation:query?{count:matches.length,error:r.error,selectedMatches:selected.filter(e=>matches.includes(e)).length,
        samples:matches.slice(0,10).map(summary)}:null, xpath:query};
    }
  };
  function summary(el){return {tag:el.localName,text:(el.innerText||el.textContent||el.getAttribute("aria-label")||"").trim().replace(/\s+/g," ").slice(0,150),absolute:X.absolute(el)}}
  function select(el){if(el===host||el===document.documentElement)return;const i=selected.indexOf(el);if(i===-1)selected.push(el);else selected.splice(i,1);query=null;api.state();}
  function draw(){
    layer.replaceChildren();
    function mark(el,color,fill,dash=false){if(!el?.isConnected)return;const r=el.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>innerHeight)return;
      const d=document.createElement("div");Object.assign(d.style,{position:"fixed",pointerEvents:"none",left:r.left+"px",top:r.top+"px",width:r.width+"px",height:r.height+"px",boxSizing:"border-box",border:"2px "+(dash?"dashed":"solid")+" "+color,background:fill});layer.append(d);}
    matches.slice(0,500).forEach(e=>mark(e,"#28b38f","#28b38f15"));
    selected.forEach(e=>mark(e,"#587aef","#587aef20"));
    if(api.active)mark(hover,"#efa23b","#efa23b16",true);
  }
  for(const name of ["pointerdown","pointerup","mousedown","mouseup","click","dblclick"])document.addEventListener(name,e=>{
    if(!api.active||e.button!==0||!(e.target instanceof Element))return;
    e.preventDefault();e.stopImmediatePropagation();if(name==="click")select(e.target);
  },true);
  document.addEventListener("pointermove",e=>{if(api.active){hover=e.target;draw();}},true);
  window.addEventListener("scroll",draw,true);window.addEventListener("resize",draw);
  window.addEventListener("keydown",e=>{if(e.key==="Escape"&&api.active){api.stop();e.preventDefault();}},true);
  window.__studioPicker=api;
})();
