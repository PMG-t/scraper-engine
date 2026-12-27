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
  // Longest shared prefix by DOM identity, not by class or repeated tag name.
  function commonPrefix(chains) {
    let count=0;
    while(count<chains[0].length&&chains.every(c=>c[count]===chains[0][count])) count++;
    return count;
  }
  function childPath(chain) {
    return chain.length ? '/'+step(chain[0])+chain.slice(1).map(el=>'/child::'+step(el)).join('') : '';
  }
  function structuralCandidates(chains, add) {
    const shared=commonPrefix(chains);
    // For one selection retain the absolute ancestry, but allow positional
    // predicates to be omitted if the real DOM proves they are unnecessary.
    const anchorLength=chains.length===1?Math.min(1,shared):shared;
    const anchor=childPath(chains[0].slice(0,anchorLength));
    const paths=chains.map(c=>c.slice(anchorLength));
    const depth=paths[0].length;
    if(paths.every(p=>p.length===depth)&&depth>0) {
      const levels=[];
      for(let i=0;i<depth;i++) {
        const examples=paths.map(p=>p[i]), first=examples[0];
        const same=examples.every(el=>sameTag(el,first));
        const test=same?tag(first):'*';
        const base='child::'+test;
        const types=[...new Set(examples.map(tag))];
        const positions=[...new Set(examples.map(el=>{
          const list=same?siblings(el):(el.parentElement?Array.from(el.parentElement.children):[el]);
          return list.indexOf(el)+1;
        }))].sort((a,b)=>a-b);
        const size=examples.map(el=>same?siblings(el).length:(el.parentElement?.children.length||1));
        const typeFilter=!same&&types.length>1?'['+types.map(t=>'self::'+t).join(' or ')+']':'';
        const indexed=positions.length===1
          ?(size.some(n=>n>1)?base+'['+positions[0]+']':base)
          :base+'['+positions.map(n=>'position()='+n).join(' or ')+']';
        // Position restrictions use the unfiltered child axis. A tag filter
        // is an independent candidate, so indices never refer to the wrong set.
        levels.push({base,types:base+typeFilter,indexed,fixed:positions.length===1?indexed:base});
      }
      const make=(key,kind,weight)=>add(anchor+'/'+levels.map(l=>l[key]).join('/'),weight,kind,0);
      make('base','Struttura comune',0);
      make('types','Struttura per tipo',1);
      make('fixed','Posizioni comuni',2);
      make('indexed','Posizioni selezionate',5+levels.filter(l=>l.indexed!==l.base).length);
      // Relax one level at a time: find short exact paths without always
      // freezing every sibling position.
      for(let i=0;i<levels.length&&i<24;i++) {
        const l=levels[i];
        if(l.indexed!==l.base) {
          add(anchor+'/'+levels.map((x,j)=>j===i?x.indexed:x.base).join('/'),3,'Posizioni selezionate',0);
          add(anchor+'/'+levels.map((x,j)=>j===i?x.base:x.indexed).join('/'),4+levels.filter(x=>x.indexed!==x.base).length,'Struttura con indici',0);
        }
      }
      return;
    }
    if(!depth&&paths.every(p=>!p.length)) {
      add(anchor,0,'Struttura comune',0);
      return;
    }
    // Unequal depths: use a descendant axis only at the divergent depth,
    // keeping the longest common terminal child path.
    const includeSelf=paths.some(p=>p.length===0);
    const suffix=[];
    if(!includeSelf) {
      const limit=Math.min(...paths.map(p=>p.length));
      for(let i=1;i<=limit;i++) {
        const examples=paths.map(p=>p[p.length-i]);
        if(!examples.every(el=>sameTag(el,examples[0]))) break;
        suffix.unshift(tag(examples[0]));
      }
    }
    if(suffix.length) add(anchor+'/descendant::'+suffix[0]+suffix.slice(1).map(t=>'/child::'+t).join(''),8,'Struttura a profondità variabile',0);
    const terminal=chains.map(c=>c[c.length-1]);
    const types=[...new Set(terminal.map(tag))];
    const axis=includeSelf?'descendant-or-self::':'descendant::';
    if(types.length===1) add(anchor+'/'+axis+types[0],10,'Discendenti comuni',0);
    else {
      add(anchor+'/'+axis+'*['+types.map(t=>'self::'+t).join(' or ')+']',11,'Discendenti per tipo',0);
      add(anchor+'/'+axis+'*',16,'Discendenti generici',0);
    }
  }
  function generate(doc, elements) {
    const selected = [...new Set(elements)].filter(el=>el && el.isConnected && el.ownerDocument===doc);
    if(!selected.length) return [];
    const candidates = new Map();
    function add(xpath, weight, kind, tier=1) {
      if(!xpath || xpath.length>12000) return;
      const previous = candidates.get(xpath);
      if(!previous || tier<previous.tier || tier===previous.tier&&weight<previous.weight) candidates.set(xpath,{xpath,weight,kind,tier});
    }
    const first = selected[0], multi=selected.length>1;
    const chains=selected.map(ancestors);
    structuralCandidates(chains,add);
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
      add(absolute(first),60,'Assoluto',2);
    } else {
      add(selected.map(el=>absolute(el)).join(' | '),90,'Unione esatta',2);
    }
    // A suggested XPath must cover every selected element. Rank first by
    // real extra matches, then prefer structural paths over attributes.
    const out=[];
    const sorted=[...candidates.values()].sort((a,b)=>a.tier-b.tier||a.weight-b.weight||a.xpath.length-b.xpath.length);
    const selectedSet=new Set(selected);
    for(const c of sorted.slice(0,160).concat(sorted.filter(c=>c.kind==='Assoluto'||c.kind==='Unione esatta'))) {
      if(out.some(x=>x.xpath===c.xpath)) continue;
      const r=evaluate(doc,c.xpath);
      if(r.error) continue;
      const hits=r.matches.filter(el=>selectedSet.has(el)).length;
      if(hits!==selected.length) continue;
      const extra=r.matches.length-hits;
      out.push({...c,count:r.matches.length,extra,selectedMatches:hits,selectedCount:selected.length,score:c.weight+c.xpath.length/150});
    }
    const rank=(a,b)=>a.extra-b.extra||a.tier-b.tier||a.score-b.score||a.xpath.length-b.xpath.length;
    out.sort(rank);
    // Keep an exact fallback and at least one wider structural family for
    // intentionally selecting additional repeated items.
    const exact=out.find(x=>x.kind==='Assoluto'||x.kind==='Unione esatta');
    const family=out.find(x=>x.tier===0&&x.extra>0);
    const common=out.find(x=>x.kind==='Struttura comune');
    const keep=[...new Set([exact,family,common].filter(Boolean))];
    return out.filter(c=>!keep.includes(c)).slice(0,12-keep.length).concat(keep).sort(rank);
  }
  root.XPathMapper = {lit,tag,absolute,evaluate,generate};
  if(typeof module!=='undefined' && module.exports) module.exports=root.XPathMapper;
})(globalThis);
