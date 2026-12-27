/* XPath 1.0 selector generation. No extension APIs; usable in other projects. */
(function(root) {
  "use strict";
  const HTML = 'http://www.w3.org/1999/xhtml';
  const ATTRS = ['id','data-testid','data-test','data-qa','name','aria-label','role','itemprop','type','title','alt'];
  const lit = value => {
    const s = String(value);
    if (!s.includes("'")) return "'" + s + "'";
    if (!s.includes('"')) return '"' + s + '"';
    return 'concat(' + s.split("'").map(part => "'" + part + "'").join(', "\'", ') + ')';
  };
  function tag(el) {
    return el.namespaceURI === HTML ? el.localName.toLowerCase() : '*[local-name()=' + lit(el.localName) + ']';
  }
  function sameTag(a,b) { return a.localName === b.localName && a.namespaceURI === b.namespaceURI; }
  function siblings(el) { return el.parentElement ? Array.from(el.parentElement.children).filter(x=>sameTag(x,el)) : [el]; }
  function step(el, indexed = true) {
    const list = siblings(el);
    return tag(el) + (indexed && list.length > 1 ? '[' + (list.indexOf(el) + 1) + ']' : '');
  }
  function ancestors(el) {
    const chain = [];
    while(el && el.nodeType === 1) { chain.unshift(el); el = el.parentElement; }
    return chain;
  }
  function absolute(el, indexed = true) { return '/' + ancestors(el).map(x=>step(x,indexed)).join('/'); }
  function tokens(el) { return (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean); }
  const stable = s => s && s.length <= 160 && !/^[0-9a-f]{12,}$/i.test(s) && !/[a-f0-9]{16,}/i.test(s) && !/^\d+$/.test(s);
  function classPred(t) { return 'contains(concat(" ", normalize-space(@class), " "), ' + lit(' '+t+' ') + ')'; }
  function descriptors(el) {
    const result = [];
    for(const a of ATTRS) {
      const value = el.getAttribute(a);
      if(stable(value)) result.push({predicate:'@'+a+'='+lit(value), weight: a==='id'?0:a.startsWith('data-')?1:3, kind:a==='id'?'ID':'Attributo'});
    }
    for(const c of tokens(el).filter(stable).slice(0,8)) result.push({predicate:classPred(c), weight:6, kind:'Classe'});
    return result;
  }
  function evaluate(doc, xpath) {
    try {
      const result = doc.evaluate(xpath, doc, null, 7, null); // ORDERED_NODE_SNAPSHOT_TYPE
      const matches = [];
      for(let i=0;i<result.snapshotLength;i++) {
        const node=result.snapshotItem(i);
        if(node.nodeType!==1) return {matches:[], error:'XPath deve restituire elementi del DOM.'};
        matches.push(node);
      }
      return {matches,error:null};
    } catch(e) { return {matches:[], error:'XPath non valido o non supportato: '+e.message}; }
  }
  function generate(doc, elements) {
    const selected = [...new Set(elements)].filter(el=>el && el.isConnected && el.ownerDocument===doc);
    if(!selected.length) return [];
    const candidates = new Map();
    function add(xpath, weight, kind) {
      if(!xpath || xpath.length>12000) return;
      const previous = candidates.get(xpath);
      if(!previous || weight<previous.weight) candidates.set(xpath,{xpath,weight,kind});
    }
    const first = selected[0], multi=selected.length>1;
    const chains=selected.map(ancestors);
    const same = selected.every(x=>sameTag(x,first));
    if(same) {
      const desc=descriptors(first).filter(d=>selected.every(el=>descriptors(el).some(e=>e.predicate===d.predicate)));
      for(const d of desc) {
        add('//' + tag(first)+'['+d.predicate+']', d.weight, d.kind);
        if(d.kind==='ID') add('//*[@'+d.predicate.slice(1)+']', d.weight, d.kind);
      }
      for(let i=0;i<desc.length;i++) for(let j=i+1;j<desc.length;j++) {
        add('//' + tag(first)+'['+desc[i].predicate+' and '+desc[j].predicate+']', 8+desc[i].weight+desc[j].weight, 'Attributi combinati');
      }
      add('//'+tag(first),30,'Tag');
      // Common suffix of ancestor tags, with shared stable attributes as anchors.
      const depth=Math.min(8,...chains.map(c=>c.length));
      for(let d=1;d<depth;d++) {
        const group=chains.map(c=>c[c.length-1-d]);
        if(!group.every(x=>sameTag(x,group[0]))) break;
        const suffix=chains[0].slice(-d).map(tag).join('/');
        add('//'+tag(group[0])+'/'+suffix, 12+d, 'Struttura');
        const common=descriptors(group[0]).filter(desc=>group.every(el=>descriptors(el).some(x=>x.predicate===desc.predicate)));
        for(const desc of common) {
          const anchor='//'+tag(group[0])+'['+desc.predicate+']';
          add(anchor+'/'+suffix,desc.weight+d+3,'Contesto');
          if(d>1) add(anchor+'//'+tag(first),desc.weight+d+5,'Contesto');
        }
      }
      // A shared ancestor even if selected elements have different depths.
      const commonAnc=chains[0].filter(x=>chains.every(c=>c.includes(x))).reverse().slice(0,7);
      for(const a of commonAnc) if(a!==first) {
        for(const d of descriptors(a)) add('//'+tag(a)+'['+d.predicate+']//'+tag(first),d.weight+10,'Contesto comune');
      }
      const structural=absolute(first,false);
      if(selected.every(el=>absolute(el,false)===structural)) add(structural,40,'Percorso senza indici');
    }
    if(!multi) {
      const chain=chains[0];
      for(let i=chain.length-2;i>=Math.max(0,chain.length-9);i--) {
        for(const d of descriptors(chain[i])) {
          add('//'+tag(chain[i])+'['+d.predicate+']/'+chain.slice(i+1).map(x=>step(x)).join('/'),d.weight+chain.length-i+6,'Percorso ancorato');
        }
      }
      add(absolute(first),60,'Assoluto');
    } else {
      add(selected.map(el=>absolute(el)).join(' | '),90,'Unione esatta');
    }
    // Evaluate every candidate against the actual document. Never suggest a selector
    // missing any selected example. Keep both generalized and exact candidates.
    const out=[];
    const sorted=[...candidates.values()].sort((a,b)=>a.weight-b.weight||a.xpath.length-b.xpath.length);
    for(const c of sorted.slice(0,250).concat(sorted.filter(c=>c.kind==='Assoluto'||c.kind==='Unione esatta'))) {
      if(out.some(x=>x.xpath===c.xpath)) continue;
      const r=evaluate(doc,c.xpath);
      if(r.error || !selected.every(el=>r.matches.includes(el))) continue;
      const extra=r.matches.length-selected.length;
      // Single selection prefers uniqueness; multi-selection prefers reusable
      // patterns, while broad selectors and brittle unions are ranked below.
      const score=c.weight + Math.min(60, Math.log2(1+extra)* (multi?4:18)) + c.xpath.length/150;
      out.push({...c, count:r.matches.length, extra, score});
    }
    out.sort((a,b)=>a.score-b.score||a.xpath.length-b.xpath.length);
    const top=out.slice(0,15);
    const exact=out.find(x=>x.kind==='Assoluto'||x.kind==='Unione esatta');
    if(exact&&!top.includes(exact)) top.push(exact);
    return top;
  }
  root.XPathMapper = {lit,tag,absolute,evaluate,generate};
  if(typeof module!=='undefined' && module.exports) module.exports=root.XPathMapper;
})(globalThis);
