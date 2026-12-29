export const words=s=>s.trim().split(/\s+/u).filter(Boolean).length;
export const lengthOf=c=>words([c.name,c.definition,c.equation].join(' '));
export function recover(nodes,current,budget=80){
 const map=new Map(nodes.map(n=>[n.id,n])), seen=new Set([current]), selected=[];
 const queue=[...(map.get(current)?.prerequisites||[])];
 let used=0;
 for(let i=0;i<queue.length;i++){
  const id=queue[i], n=map.get(id);
  if(seen.has(id)||!n)continue;
  seen.add(id);queue.push(...n.prerequisites);
  const cost=lengthOf(n);
  if(n.status!=='review' && used+cost<=budget && selected.length<4){selected.push(n);used+=cost;}
 }
 return selected;
}
export function validate(delta){
 const ids=new Set();
 if(!delta||typeof delta.current!=='string'||!Array.isArray(delta.nodes)||!delta.nodes.length||delta.nodes.length>32)throw Error('Invalid concept response');
 for(const n of delta.nodes){
  if(!n||!['id','name','definition','equation'].every(k=>typeof n[k]==='string')||!/^([a-z][a-z0-9-]{0,63})$/.test(n.id)||!n.name.trim()||!n.definition.trim()||ids.has(n.id)||!Array.isArray(n.prerequisites)||!n.prerequisites.every(x=>typeof x==='string')||typeof n.explained!=='boolean'||!Array.isArray(n.sources)||!n.sources.every(Number.isInteger))throw Error('Invalid concept fields');
  ids.add(n.id);
 }
 if(!ids.has(delta.current))throw Error('Current concept missing');
}
export function advance(state,segment,delta,prepared=false){
 validate(delta);
 const segments=[...state.segments,segment], map=new Map(state.nodes.map(n=>[n.id,n]));
 for(const n of delta.nodes){
  if(map.get(n.id)?.status==='approved')continue;
  const supported=n.sources.length>0&&n.sources.every(i=>i>=1&&i<=segments.length);
  map.set(n.id,{...n,status:prepared&&supported?'prepared':'review'});
 }
 const nodes=[...map.values()],warnings=[];
 for(const n of nodes)for(const p of n.prerequisites)if(!map.has(p))warnings.push('Missing prerequisite: '+p);
 const visiting=new Set(),done=new Set();
 function visit(id){if(visiting.has(id)){warnings.push('Circular dependency: '+id);return;}if(done.has(id))return;visiting.add(id);for(const p of map.get(id)?.prerequisites||[])visit(p);visiting.delete(id);done.add(id);}
 nodes.forEach(n=>visit(n.id));
 return {...state,segments,nodes,current:delta.current,warnings,updated:Date.now()};
}
// Budget-matched extractive baseline: coverage of frequently recurring content words,
// with a small recency bonus. Return selected passages in lecture order.
export function baseline(nodes,current,budget){
 const pool=nodes.filter(n=>n.id!==current&&n.status!=='review');
 const terms=n=>[...new Set(n.definition.toLowerCase().match(/[a-z]{4,}/g)||[])].filter(w=>!['with','from','this','that','across','each','their'].includes(w));
 const freq=new Map();for(const n of pool)for(const t of terms(n))freq.set(t,(freq.get(t)||0)+1);
 const score=(n,i)=>terms(n).reduce((s,t)=>s+freq.get(t),0)/Math.max(1,terms(n).length)+0.15*(i+1)/pool.length;
 const ranked=pool.map((n,i)=>({n,i,s:score(n,i)})).sort((a,b)=>b.s-a.s);
 const picked=[];for(const {n} of ranked)if(lengthOf(n)<=budget){picked.push(n);budget-=lengthOf(n);}
 return pool.filter(n=>picked.includes(n));
}
export function metrics(picks,expected,segments){
 return {words:picks.reduce((s,n)=>s+lengthOf(n),0),covered:picks.filter(n=>expected.includes(n.id)).length,required:expected.length,irrelevant:picks.filter(n=>!expected.includes(n.id)).length,unsupported:picks.filter(n=>!n.sources.some(i=>segments[i-1]?.includes(n.definition)&&segments[i-1]?.includes(n.equation))).length};
}
