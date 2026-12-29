import {classifications} from '../memory/lesson.js';
import {fieldError,parseJson,slug} from './grounding.js';

export function parseUpdate(raw,index,context){
 const d=parseJson(raw);
 if(!d||typeof d!=='object'||Array.isArray(d))fieldError(d,'reconciliation');
 if(!['update','conflict','insufficient'].includes(d.decision))fieldError(d.decision,'reconciliation.decision');
 const text=value=>typeof value==='string'?value.slice(0,2000):'';
 const reason=text(d.reason);
 if(d.decision!=='update')return {decision:d.decision,reason};
 const proposed=d.progress?.topic;
 if(!slug(proposed?.id))fieldError(proposed?.id,'reconciliation.progress.topic.id');
 if(typeof proposed.name!=='string'||!proposed.name.trim()||proposed.name.length>160)fieldError(proposed.name,'reconciliation.progress.topic.name');
 if(!Array.isArray(d.nodes)||!d.nodes.length||d.nodes.length>32)fieldError(d.nodes,'reconciliation.nodes');
 const current=d.current??(d.nodes.length===1?d.nodes[0]?.id:undefined);
 if(!slug(current))fieldError(current,'reconciliation.current');
 const concepts=Array.isArray(context.concepts)?context.concepts:[];
 const prior=Array.isArray(context.recent)?context.recent:[];
 const known=new Set(concepts.map(node=>node?.id));
 const sources=new Set([index,...prior.map(item=>item?.id),...(context.earlierEvidence||[]).map(item=>item.id),...concepts.flatMap(node=>Array.isArray(node?.sources)?node.sources:[])]);
 const ids=new Set();
 const nodes=d.nodes.map((node,i)=>{
  const prefix='reconciliation.nodes['+i+']';
  if(!slug(node?.id)||ids.has(node.id))fieldError(node?.id,prefix+'.id');
  if(!text(node.name).trim())fieldError(node?.name,prefix+'.name');
  if(!text(node.definition).trim())fieldError(node?.definition,prefix+'.definition');
  ids.add(node.id);
  const observed=node.explained===true&&Array.isArray(node.sources)
   ?[...new Set(node.sources.filter(id=>Number.isInteger(id)&&id>0&&id<=index&&sources.has(id)))]:[];
  return {id:node.id,name:node.name,definition:node.definition,equation:text(node.equation),
   prerequisites:Array.isArray(node.prerequisites)?[...new Set(node.prerequisites.filter(slug).slice(0,16))]:[],
   sources:observed,explained:observed.length>0};
 });
 const active=nodes.find(node=>node.id===current);
 if(!active)fieldError(current,'reconciliation.current (does not reference a returned node)');
 const progress=d.progress;
 const classification=classifications.includes(progress.classification)&&progress.classification!=='insufficient'
  ?progress.classification:proposed.id===context.topic?.id?'continuation':'new_concept';
 const confidence=Number.isFinite(progress.confidence)&&progress.confidence>=0&&progress.confidence<=1
  ?progress.confidence:.65;
 const earlier=Array.isArray(progress.earlier)?progress.earlier.filter(id=>slug(id)&&id!==current&&known.has(id)):[];
 active.prerequisites=[...new Set([...active.prerequisites,...earlier])];
 return {decision:d.decision,current,nodes,reason,contextRefs:Array.isArray(d.contextRefs)?d.contextRefs.slice(0,12).map(ref=>({observation:ref?.observation,fact:ref?.fact,why:text(ref?.why)})):[],
  equationRef:Number.isInteger(d.equationRef)&&d.equationRef>0?d.equationRef:0,
  step:text(d.step),connection:text(d.connection),assumptions:Array.isArray(d.assumptions)?d.assumptions.filter(value=>typeof value==='string'&&value.length<=900).slice(0,16):[],
  progress:{topic:{id:proposed.id,name:proposed.name},classification,confidence,
   subtopic:text(progress.subtopic),uncertainty:text(progress.uncertainty),earlier}
 };
}
