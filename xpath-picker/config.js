/* Configuration compatible with scraper_engine.config.Object. */
(function(root){
  'use strict';
  const reserved=new Set(['config','setup','from_dict','from_json','__proto__','prototype','constructor']);
  const pythonKeywords=new Set(('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield').split(' '));
  function pathParts(group,label){
    const groups=group.trim()?group.trim().split('.').map(s=>s.trim()):[];
    const parts=[...groups,label.trim()];
    for(const s of parts){
      if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)||reserved.has(s)||pythonKeywords.has(s)||s.startsWith('__'))throw new Error('Gruppo e label devono essere identificatori Python validi (es. product_detail.title).');
    }
    return parts;
  }
  function toJSON(entries){
    const result=Object.create(null);
    for(const e of entries){
      const parts=pathParts(e.group,e.label);
      if(!e.xpath?.trim())throw new Error('XPath mancante per '+parts.join('.'));
      let target=result;
      for(const p of parts.slice(0,-1)){
        if(typeof target[p]==='string')throw new Error('Conflitto fra gruppo e label: '+parts.join('.'));
        if(!Object.hasOwn(target,p))target[p]=Object.create(null);
        target=target[p];
      }
      const leaf=parts.at(-1);
      if(Object.hasOwn(target,leaf))throw new Error('Label duplicata o conflitto: '+parts.join('.'));
      target[leaf]=e.xpath;
    }
    return result;
  }
  root.MapperConfig={pathParts,toJSON};
  if(typeof module!=='undefined'&&module.exports)module.exports=root.MapperConfig;
})(globalThis);
