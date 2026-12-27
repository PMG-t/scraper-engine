(() => {
  'use strict';
  if(globalThis.__xpathMapperContent) return;
  globalThis.__xpathMapperContent=true;
  const X=globalThis.XPathMapper;
  let picking=false, selected=[], hovered=null, preview=[], lastXPath='', refreshQueued=false;
  const host=document.createElement('xpath-mapper-overlay');
  host.setAttribute('aria-hidden','true');
  Object.assign(host.style,{position:'fixed',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'2147483647',display:'block',margin:'0',padding:'0',border:'0'});
  const shadow=host.attachShadow({mode:'closed'});
  document.documentElement.append(host);
  const css=document.createElement('style');
  css.textContent='.mark{position:fixed;box-sizing:border-box;pointer-events:none;border:2px solid #21b7a0;background:#21b7a018;border-radius:3px}.selected{border-color:#6477ff;background:#6477ff24}.hover{border-color:#f59e0b;background:#f59e0b22;border-style:dashed}';
  shadow.append(css);
  const layer=document.createElement('div'); shadow.append(layer);
  function draw() {
    refreshQueued=false;
    layer.replaceChildren();
    if(!picking && !panelPorts.size) return;
    if(!host.isConnected) document.documentElement.append(host);
    const selectedSet=new Set(selected);
    function mark(el,cls) {
      if(!el?.isConnected) return;
      const r=el.getBoundingClientRect();
      if(r.width<=0||r.height<=0||r.bottom<0||r.right<0||r.top>innerHeight||r.left>innerWidth) return;
      const d=document.createElement('div');
      d.className='mark '+cls;
      Object.assign(d.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
      layer.append(d);
    }
    preview.slice(0,600).forEach(el=>{if(!selectedSet.has(el)) mark(el,'');});
    selected.forEach(el=>mark(el,'selected'));
    if(picking && hovered && !selectedSet.has(hovered)) mark(hovered,'hover');
  }
  function scheduleDraw(){if(!refreshQueued){refreshQueued=true;requestAnimationFrame(draw);}}
  function summary(el){
    const text=(el.innerText||el.textContent||el.getAttribute('aria-label')||el.getAttribute('alt')||'').trim().replace(/\s+/g,' ').slice(0,160);
    return {tag:el.localName,id:el.id||'',text,absolute:X.absolute(el)};
  }
  function state(){
    selected=selected.filter(el=>el.isConnected);
    return {picking, selected:selected.map(summary), candidates:X.generate(document,selected),url:location.href};
  }
  function broadcast(){
    chrome.runtime.sendMessage({type:'mapper:state',state:state()}).catch(()=>{});
  }
  function setPicking(value){
    picking=!!value; hovered=null;
    scheduleDraw();
  }
  function pickTarget(e){
    const target=e.target;
    return target instanceof Element && target!==host && target!==document.documentElement ? target : null;
  }
  function move(e){if(!picking)return;hovered=pickTarget(e);scheduleDraw();}
  function capture(e){
    if(!picking||!pickTarget(e)||e.button!==0)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(e.type==='click'){
      const el=pickTarget(e), index=selected.indexOf(el);
      if(index===-1) selected.push(el); else selected.splice(index,1);
      preview=[];lastXPath='';scheduleDraw();broadcast();
    }
  }
  document.addEventListener('pointermove',move,true);
  for(const name of ['pointerdown','pointerup','mousedown','mouseup','click','dblclick']) document.addEventListener(name,capture,true);
  window.addEventListener('keydown',e=>{if(picking&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();setPicking(false);broadcast();}},true);
  window.addEventListener('scroll',scheduleDraw,true);
  window.addEventListener('resize',scheduleDraw);
  window.addEventListener('blur',()=>{hovered=null;scheduleDraw();});
  function validation(xpath, highlight){
    const r=X.evaluate(document,xpath);
    if(highlight){preview=r.matches;lastXPath=xpath;scheduleDraw();}
    return {count:r.matches.length,selectedMatches:selected.filter(el=>r.matches.includes(el)).length,selectedCount:selected.length,error:r.error,samples:r.matches.slice(0,10).map(summary)};
  }
  // A port is tied to the side panel lifetime; closing the panel must never
  // leave the page in capture mode.
  const panelPorts=new Set();
  chrome.runtime.onConnect.addListener(port=>{
    if(port.name!=='mapper:panel')return;
    panelPorts.add(port);scheduleDraw();
    port.onDisconnect.addListener(()=>{
      panelPorts.delete(port);
      if(!panelPorts.size){preview=[];lastXPath='';setPicking(false);}
    });
  });
  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(!message.type?.startsWith('mapper:'))return;
    try {
      let result;
      switch(message.type){
        case 'mapper:get': result=state();break;
        case 'mapper:pick': setPicking(message.enabled);result=state();break;
        case 'mapper:clear': selected=[];preview=[];lastXPath='';hovered=null;scheduleDraw();result=state();break;
        case 'mapper:remove': selected.splice(message.index,1);preview=[];lastXPath='';scheduleDraw();result=state();break;
        case 'mapper:validate': result=validation(message.xpath,message.highlight!==false);break;
        case 'mapper:hide': preview=[];lastXPath='';setPicking(false);result=state();break;
        default:return;
      }
      respond({ok:true,result});
    } catch(e){respond({ok:false,error:e.message});}
  });
  // Refresh overlays after page mutations, including virtualized lists.
  let mutationTimer;
  new MutationObserver(records=>{
    if(records.every(r=>r.target===host||host.contains(r.target)))return;
    if(!selected.length&&!preview.length&&!picking)return;
    scheduleDraw();
    if(lastXPath){clearTimeout(mutationTimer);mutationTimer=setTimeout(()=>{if(lastXPath){preview=X.evaluate(document,lastXPath).matches;scheduleDraw();}},150);}
    if(selected.some(el=>!el.isConnected)){selected=selected.filter(el=>el.isConnected);broadcast();}
  }).observe(document.documentElement,{subtree:true,childList:true,attributes:true});
})();
