const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const X=require('../xpath.js');
const C=require('../config.js');
const html='http://www.w3.org/1999/xhtml';
const all=[];
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function E(localName,attrs={},children=[],namespaceURI=html){
  const n={localName,namespaceURI,nodeType:1,isConnected:true,parentElement:null,children,attrs,getAttribute(a){return this.attrs[a]??null;}};
  n.i=all.length;all.push(n);children.forEach(child=>child.parentElement=n);return n;
}
const a=E('h2',{class:'product-title prominent'});
const b=E('h2',{class:'product-title'});
const c=E('h2',{class:'product-title prominent'});
const quote=E('button',{'aria-label':"Bob's \"favorite\""});
const svg=E('path',{id:'symbol'},[],'http://www.w3.org/2000/svg');
const mixedA=E('h3',{class:'same'}),mixedB=E('p',{class:'same'}),mixedExtra=E('span',{class:'same'});
const deepA=E('strong'),deepB=E('strong'),deepExtra=E('strong');
const matrixA=E('label'),matrixB=E('label'),matrixC=E('label'),matrixD=E('label');
const soleA=E('i'),soleB=E('i'),soleExtra=E('i'),soleExtra2=E('i');
const docroot=E('html',{},[E('body',{},[
  E('main',{id:'catalog'},[E('article',{class:'product'},[a]),E('article',{class:'product'},[b]),E('article',{class:'product'},[c])]),
  E('h2',{class:'product-title prominent'}),quote,E('svg',{},[svg],'http://www.w3.org/2000/svg'),
  E('aside',{},[mixedA,mixedB,mixedExtra]),
  E('section',{},[E('div',{},[deepA]),E('article',{},[E('div',{},[deepB])]),deepExtra]),
  E('table',{},[E('tr',{},[E('td',{},[matrixA]),E('td',{},[matrixB])]),E('tr',{},[E('td',{},[matrixC]),E('td',{},[matrixD])])]),
  E('footer',{},[E('div',{},[soleA,soleExtra]),E('div',{},[soleB,soleExtra2])])
])]);
function xml(n){return '<'+n.localName+' _test_idx="'+n.i+'"'+Object.entries(n.attrs).map(([k,v])=>' '+k+'="'+escape(v)+'"').join('')+'>'+n.children.map(xml).join('')+'</'+n.localName+'>';}
const fixture=xml(docroot);
const cache=new Map();
const doc={
  evaluate(path){
    if(cache.has(path))return cache.get(path);
    const py=spawnSync('python3',['-c',
      'import sys,json\nfrom lxml import etree\nd=json.load(sys.stdin)\nr=etree.fromstring(d["xml"].encode()).xpath(d["path"])\nif not isinstance(r,list): raise ValueError("not a node set")\nprint(json.dumps([int(e.get("_test_idx")) if isinstance(e,etree._Element) else -1 for e in r]))'
    ],{input:JSON.stringify({xml:fixture,path}),encoding:'utf8'});
    if(py.status!==0)throw Error(py.stderr);
    const nodes=JSON.parse(py.stdout).map(i=>i<0?{nodeType:3}:all[i]);
    const result={snapshotLength:nodes.length,snapshotItem:i=>nodes[i]};cache.set(path,result);return result;
  }
};
all.forEach(n=>n.ownerDocument=doc);
assert.equal(X.lit("a'b\"c"),"concat('a', \"'\", 'b\"c')");
assert.equal(X.absolute(b),'/html/body/main/article[2]/h2');
const single=X.generate(doc,[b]);
assert(single.length>0&&single[0].count===1);
assert.match(single[0].xpath,/child::/);
assert(single.some(c=>c.kind==='Assoluto'));
const multi=X.generate(doc,[a,b]);
assert(multi.some(c=>c.count===3));
assert(multi.some(c=>c.kind==='Unione esatta'&&c.count===2));
assert.equal(multi[0].count,2,multi[0].xpath);
assert.equal(multi[0].extra,0);
assert.match(multi[0].xpath,/child::article/);
assert.match(multi[0].xpath,/position\(\)=1 or position\(\)=2/);
assert.equal(multi[0].selectedMatches,2);
assert.equal(multi[0].selectedCount,2);
assert(!multi[0].xpath.includes('@class'));
const family=X.generate(doc,[a,b,c]);
assert.equal(family[0].count,3);
assert.match(family[0].xpath,/child::article\/child::h2$/);
assert(!family[0].xpath.includes('@class'));
assert(!family[0].xpath.includes('position()'));
const mixed=X.generate(doc,[mixedA,mixedB]);
assert.equal(mixed[0].count,2);
assert.match(mixed[0].xpath,/child::\*/);
assert(mixed.some(c=>c.xpath.includes('self::h3 or self::p')&&c.count===2));
assert(mixed.some(c=>c.extra>0));
const deep=X.generate(doc,[deepA,deepB]);
assert.equal(deep[0].count,2);
assert.match(deep[0].xpath,/descendant::div\/child::strong/);
const diagonal=X.generate(doc,[matrixA,matrixD]);
assert.equal(diagonal[0].count,2);
assert.equal(diagonal[0].kind,'Unione esatta');
const fixed=X.generate(doc,[soleA,soleB]);
assert.equal(fixed[0].count,2);
assert.match(fixed[0].xpath,/child::i\[1\]/);
for(const [examples,choices] of [[[a,b,c],family],[[mixedA,mixedB],mixed],[[deepA,deepB],deep],[[matrixA,matrixD],diagonal],[[soleA,soleB],fixed]]) {
 for(const candidate of choices){
   const matches=X.evaluate(doc,candidate.xpath).matches;
   assert(examples.every(el=>matches.includes(el)));
   assert.equal(candidate.extra,matches.length-examples.length);
 }
 assert.equal(choices[0].extra,0);
}
for(const candidate of multi){const matched=X.evaluate(doc,candidate.xpath).matches;assert(matched.includes(a)&&matched.includes(b));}
assert(X.generate(doc,[quote]).some(c=>c.xpath.includes('concat(')&&c.count===1));
assert(X.generate(doc,[svg]).some(c=>c.xpath.includes('local-name()')&&c.count===1));
assert(X.evaluate(doc,'//*[').error);
assert(X.evaluate(doc,'//button/@aria-label').error);
assert.equal(X.evaluate(doc,'//missing').matches.length,0);
const entries=[{group:'catalog',label:'title',xpath:'//h2'},{group:'detail.images',label:'src',xpath:'//img'},{group:'',label:'next_page',xpath:'//button'}];
assert.deepEqual(JSON.parse(JSON.stringify(C.toJSON(entries))),{catalog:{title:'//h2'},detail:{images:{src:'//img'}},next_page:'//button'});
assert.throws(()=>C.toJSON([...entries,entries[0]]),/duplicata/);
assert.throws(()=>C.toJSON([...entries,{group:'',label:'catalog',xpath:'//body'}]),/conflitto/);
assert.throws(()=>C.toJSON([{group:'catalog.title',label:'thing',xpath:'//x'},entries[0]]),/conflitto/);
assert.throws(()=>C.pathParts('__proto__','bad'));
assert.throws(()=>C.pathParts('catalog','class'));
assert.throws(()=>C.pathParts('catalog..title','thing'));
console.log('PASS: XPath quote escaping, structural LCA/positional/wildcard/depth/exact union, namespace, validation and JSON conflicts.');
console.log('Best multi-element XPath:',multi[0].xpath,'('+multi[0].count+' matches)');
