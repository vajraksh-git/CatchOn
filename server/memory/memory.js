const stop=new Set('the a an of and in on for with using this that from into what how are was were is be to then let where use equation formula page definition current show has have'.split(' '));
const indexed=/([a-zA-Z][a-zA-Z0-9]*)_\{?([a-zA-Z]+)(?:\s*[+-]\s*\d+)?/g;

function terms(text){
 const math=[...text.matchAll(indexed)].map(match=>'index:'+match[1]+':'+match[2]);
 for(const match of text.matchAll(/([a-zA-Z])\^\{?([a-zA-Z])/g))math.push('power:'+match[1]+':'+match[2]);
 if(/(?:\\exp\s*\(?x|e\^\{?x)/.test(text))math.push('power:e:x');
 const words=text.toLowerCase().match(/[a-z][a-z-]{2,}/g)||[];
 return new Set([...math,...words.filter(word=>!stop.has(word))]);
}

export function memoryEntry(observation){
 const observed=observation.independent||{};
 const facts=[];
 const add=(kind,values)=>{
  for(const value of values||[]){
   if(typeof value!=='string'||!value.trim()||facts.some(fact=>fact.value===value))continue;
   facts.push({id:facts.length+1,kind,value});
  }
 };
 add('definition',observed.definitions);
 add('notation',observed.notation);
 add('equation',observed.equations?.map(equation=>equation.latex));
 add('assumption',observed.assumptions);
 add('assumption',observation.assumptions);
 add('derivation',observed.derivation);
 add('example',observed.examples);
 add('definition',observation.concepts?.map(concept=>concept.definition));
 add('equation',observation.concepts?.map(concept=>concept.equation));
 add('transcript',[observation.transcript]);
 if(!facts.length)return null;
 return {id:observation.id,time:observation.time,topicId:observation.topicId,familyId:observation.familyId||observation.topicId,
  heading:observed.headings?.join(' ')||observed.topic?.name||'',
  concepts:observation.concepts||[],facts};
}

// Only selected facts leave the server during reconciliation.
export function lectureMemory(observations){
 return observations.filter(item=>item.status==='accepted').map(memoryEntry).filter(Boolean);
}

export function retrieveEvidence(memory,reading,topicId,activeConcepts=[],familyId=topicId){
 const scoped=(Array.isArray(memory)?memory:[]).filter(entry=>(entry?.topicId===topicId||entry?.familyId===familyId)&&Array.isArray(entry.facts));
 const queryText=[reading.topic?.name,...(reading.topic?.anchors||[]),...reading.headings,
  ...reading.definitions,...reading.notation,...(reading.derivation||[]),...(reading.assumptions||[]),...reading.equations.map(equation=>equation.latex)].filter(Boolean).join(' ');
 const query=terms(queryText);
 const frequencies=new Map();
 for(const entry of scoped){
  for(const term of terms([entry.heading,...entry.facts.map(fact=>fact.value)].join(' '))){
   frequencies.set(term,(frequencies.get(term)||0)+1);
  }
 }
 const graph=new Map(activeConcepts.map(node=>[node.id,node]));
 const ranks=scoped.map(entry=>{
  const factScores=entry.facts.map(fact=>{
   const overlap=[...terms(fact.value)].filter(term=>query.has(term));
   const score=overlap.reduce((sum,term)=>sum+(term.startsWith('index:')?12:term.startsWith('power:')?4:2/Math.sqrt(frequencies.get(term)||1)),0);
   return {fact,score};
  });
  return {entry,factScores,score:Math.max(0,...factScores.map(item=>item.score))};
 });
 const seeds=ranks.filter(item=>item.score>0).sort((a,b)=>b.score-a.score||b.entry.id-a.entry.id).slice(0,5);
 const linked=new Set();
 for(const {entry} of seeds)for(const concept of entry.concepts||[]){
  for(const id of concept.prerequisites||[])linked.add(id);
  for(const id of graph.get(concept.id)?.prerequisites||[])linked.add(id);
 }
 const selected=[...seeds];
 // One dependency hop supplies the defining rule, rather than the whole derivation history.
 for(const item of ranks){
  if(selected.includes(item)||!item.entry.concepts?.some(concept=>linked.has(concept.id)))continue;
  selected.push(item);
 }
 const unique=new Set();
 return selected.slice(0,6).map(({entry,factScores})=>({
  id:entry.id,time:entry.time,heading:entry.heading,conceptIds:(entry.concepts||[]).slice(0,8).map(concept=>concept.id),
  facts:factScores.sort((a,b)=>b.score-a.score||Number(a.fact.kind==='transcript')-Number(b.fact.kind==='transcript'))
   .filter(({fact})=>{
    if(fact.value.length>1000||unique.has(fact.value))return false;
    unique.add(fact.value);return true;
   }).slice(0,5).map(({fact})=>fact)
 })).filter(entry=>entry.facts.length);
}

export function citedContext(references,evidence){
 const result=[];
 for(const reference of Array.isArray(references)?references:[]){
  const source=evidence.find(item=>item.id===reference?.observation);
  const fact=source?.facts.find(item=>item.id===reference.fact);
  if(!fact||typeof reference.why!=='string'||!reference.why.trim()||
     result.some(item=>item.observation===source.id&&item.fact===fact.id))continue;
  result.push({observation:source.id,time:source.time,fact:fact.id,kind:fact.kind,value:fact.value,why:reference.why.slice(0,500)});
  if(result.length===4)break;
 }
 return result;
}

// Preserve an explicit earlier definition when the new formula reuses its indexed symbol.
export function requiredDefinition(entries,reading){
 const names=new Set(reading.equations.flatMap(equation=>[...terms(equation.latex)].filter(term=>term.startsWith('index:'))));
 for(const entry of entries){
  for(const fact of entry.facts){
   if(fact.kind!=='definition'&&fact.kind!=='equation')continue;
   const defined=fact.value.split('=')[0];
   if(fact.kind==='equation'&&!fact.value.includes('='))continue;
   if(![...terms(defined)].some(term=>names.has(term)))continue;
   return {...fact,observation:entry.id,time:entry.time,why:'This earlier definition gives the meaning of the indexed quantity in the current equation.'};
  }
 }
}
