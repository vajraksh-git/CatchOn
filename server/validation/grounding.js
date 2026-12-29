import {renderToString} from 'katex';

export const slug=value=>typeof value==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(value);
const score=value=>Number.isFinite(value)&&value>=0&&value<=1;

export function unwrapMath(value){
 const text=String(value??'').trim();
 for(const [start,end] of [['$$','$$'],['$','$'],['\\[','\\]'],['\\(','\\)']]){
  if(text.startsWith(start)&&text.endsWith(end)&&text.length>start.length+end.length)return text.slice(start.length,-end.length).trim();
 }
 return text;
}

function canonical(value){
 return unwrapMath(value).replace(/\\(?:left|right)\b/g,'').replace(/\\(?:,|!|;|quad\b|qquad\b)|\s+/g,'');
}

export function responseIssue(code,message,field){
 return Object.assign(Error(message+(field?' ('+field+')':'')),{safe:true,code,field});
}

export function fieldError(value,field){
 throw responseIssue(value===undefined?'missing_field':'invalid_field',
  value===undefined?'Missing required field':'Schema validation failed',field);
}

export function isFenced(raw){
 return typeof raw==='string'&&(/^```(?:json\b)?(?=\s|\{)/i.test(raw.trim())||/^ {0,3}```json[ \t]*\r?$/im.test(raw));
}

export function parseJson(raw){
 if(typeof raw!=='string'||!raw.trim())throw responseIssue('missing_content','Provider returned no completion text');
 let content=raw.trim();
 if(isFenced(raw)){
  const sole=content.match(/^```(?:json\b)?\s*([\s\S]*?)\s*```$/i);
  const wrapped=[...content.matchAll(/^ {0,3}```json[ \t]*\r?\n([\s\S]*?)^ {0,3}```[ \t]*\r?$/gim)];
  if(sole&&!sole[1].includes('```'))content=sole[1];
  else if(wrapped.length===1&&(content.match(/^ {0,3}```/gm)||[]).length===2)content=wrapped[0][1];
  else throw responseIssue('malformed_json','Unclosed or ambiguous JSON code fence');
 }
 try{return JSON.parse(content);}
 catch{throw responseIssue('malformed_json','Malformed completion JSON');}
}

const optionalList=(value,max=16)=>Array.isArray(value)?value.filter(item=>typeof item==='string'&&item.length<=900).slice(0,max):[];

export function parseObservation(raw,input){
 const item=parseJson(raw);
 if(!item||typeof item!=='object'||Array.isArray(item))fieldError(item,'observation');
 if(item.topic===undefined)fieldError(undefined,'observation.topic');
 const topic=item.topic;
 if(topic!==null){
  if(!slug(topic?.id))fieldError(topic?.id,'observation.topic.id');
  if(typeof topic.name!=='string'||!topic.name.trim()||topic.name.length>160)fieldError(topic.name,'observation.topic.name');
 }
 const confidence=score(item.confidence)?item.confidence:topic ? .65 : 0;
 const quality=!input.hasBoard?'no_board': ['readable','partial','unreadable'].includes(item.quality)?item.quality:'partial';
 const headings=optionalList(item.headings),definitions=optionalList(item.definitions),notation=optionalList(item.notation);
 const diagrams=optionalList(item.diagrams),uncertain=optionalList(item.uncertain),equations=[];
 const sources=[input.hasBoard&&quality!=='unreadable'?'board':'',input.teacherSpeech?'audio':'',input.teacherNotes?'notes':''].filter(Boolean);
 const entries=Array.isArray(item.equations)?item.equations.slice(0,16):[];
 for(const [index,equation] of entries.entries()){
  const source=equation?.source??(sources.length===1?sources[0]:null);
  if(!sources.includes(source)||typeof equation?.latex!=='string'||!equation.latex.trim()||
     equation.latex.length>1000||equation.certain!==true||/[\x00-\x09\x0b-\x0c\x0e-\x1f]/.test(equation.latex)){
   uncertain.push('An observed equation was omitted because its notation or source was uncertain.');
   continue;
  }
  const latex=unwrapMath(equation.latex);
  try{renderToString(latex,{displayMode:true,trust:false,throwOnError:true,maxExpand:150,maxSize:12,strict:'ignore'});}
  catch{uncertain.push('An observed equation could not be parsed reliably.');continue;}
  equations.push({id:index+1,latex,source});
 }
 return {assumptions:optionalList(item.assumptions),derivation:optionalList(item.derivation),examples:optionalList(item.examples),topic:topic&&{id:topic.id,name:topic.name,domain:slug(topic.domain)?topic.domain:'',anchors:optionalList(topic.anchors,10).filter(slug)},
  confidence,quality,headings,definitions,notation,diagrams,uncertain:[...new Set(uncertain)],equations,conflict:item.conflict===true};
}

const overlap=(a,b)=>a?.anchors?.some(anchor=>b?.anchors?.includes(anchor));
const sameTopic=(a,b)=>!!(a&&b&&(a.id===b.id||a.domain===b.domain&&a.anchors?.filter(anchor=>b.anchors?.includes(anchor)).length>=2));

export function scopedContext(context,observation){
 const current=context.fingerprint||context.topic;
 const incoming=observation.topic;
 const different=!!(current&&incoming&&incoming.id!==current.id&&incoming.name!==current.name&&
  !overlap(incoming,current)&&(current.domain?!!incoming.domain&&incoming.domain!==current.domain:true)&&incoming.anchors.length>=2);
 const hasBoardEvidence=observation.quality==='readable'&&(observation.headings.length>0||
  observation.equations.some(equation=>equation.source==='board')||observation.diagrams.length>0);
 const hasHeading=(observation.quality==='partial'||observation.quality==='readable')&&observation.headings.length>0;
 const archives=Array.isArray(context.archives)?context.archives:[];
 const matched=incoming&&current&&archives.find(archive=>archive.topic.id!==current.id&&sameTopic(archive.fingerprint,incoming));
 const fresh=(different||matched)&&(hasBoardEvidence||hasHeading||observation.definitions.length>=2)&&observation.confidence>=.58;
 if(!fresh){
  const {archives,memory,...active}=context;
  const first=!current&&incoming&&hasBoardEvidence&&observation.confidence>=.90;
  return {input:active,fresh:false,strong:!!first,topic:first?{id:incoming.id,name:incoming.name}:null};
 }
 const topic=matched?.topic||{id:incoming.id,name:incoming.name};
 return {
  input:{topic:null,familyId:matched?.familyId,current:'',concepts:matched?.concepts||[],topicIndex:matched?[topic]:[],recent:[],
   pending:context.pending?.topic?.id===topic.id?context.pending:null},
  fresh:true,strong:observation.confidence>=.90&&(hasBoardEvidence||observation.definitions.length>=2),topic,revisit:!!matched
 };
}

// Exact after harmless formatting normalization. Never substitute mathematical symbols.
export function groundUpdate(update,observation,scope,contextCards=[]){
 const notes=[];
 const readable=new Map(observation.equations.map(equation=>[canonical(equation.latex),equation.latex]));
 const tokens=value=>canonical(value).match(/\\[a-zA-Z]+|[a-zA-Z0-9]|[^\s]/g)||[];
 const witnessed=new Map(readable);
 for(const card of contextCards)if(card.kind==='equation')witnessed.set(canonical(card.value),card.value);
 const notation=[...witnessed.keys(),...observation.notation,...contextCards.map(card=>card.value)].map(tokens);
 const observedFragment=part=>notation.some(source=>source.some((_,index)=>part.every((token,i)=>source[index+i]===token)));
 const chosen=observation.equations.find(equation=>equation.id===update.equationRef);
 const delimiters=/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([^\n]*?\\\)|\$[^$\n]+\$)/g;
 function prose(text){
  return text.replace(delimiters,math=>{
   const content=canonical(math);
   const relation=/[=<>]|\\(?:leq?|geq?|approx|sim|neq)\b/.test(content);
   if(relation?witnessed.has(content):observedFragment(tokens(math)))return math;
   notes.push(relation?'An equation in the explanation did not match the observation.':'Some notation in the explanation was omitted because it was not observed.');
   return relation?'an unverified equation':'unverified notation';
  });
 }
 const nodes=update.nodes.map(node=>{
  let equation=node.equation?readable.get(canonical(node.equation))||'':'';
  if(node.id===update.current&&chosen)equation=chosen.latex;
  if(node.equation&&!readable.has(canonical(node.equation)))notes.push('An equation differed from the independently read notation.');
  return {...node,name:prose(node.name),definition:prose(node.definition),equation};
 });
 const progress={...update.progress};
 if(scope.fresh){
  progress.topic=scope.topic;
  progress.classification=scope.revisit?'revisit':'topic_change';
  progress.confidence=scope.strong?observation.confidence:Math.min(observation.confidence,.84);
 }
 const step=prose(update.step),connection=prose(update.connection),assumptions=update.assumptions.map(prose);
 progress.uncertainty=[...new Set([prose(progress.uncertainty),...observation.uncertain,...notes].filter(Boolean))].join(' ');
 progress.topic={...progress.topic,name:prose(progress.topic.name)};
 progress.subtopic=prose(progress.subtopic);
 return {...update,nodes,progress,step,connection,assumptions,reason:prose(update.reason),
  board:[...observation.headings,...observation.definitions,...observation.diagrams].map(prose).join('\n\n'),
  observation,contextCards:contextCards.map(card=>({...card,why:prose(card.why)})),resetTopic:scope.fresh||progress.classification==='topic_change'
 };
}

// When reconciliation fails, only a clear independent topic and its observed equations can replace the old view.
export function observationOnly(observation,scope,index){
 const topic=scope.topic;
 const equation=observation.equations.find(item=>item.source==='board')||observation.equations[0];
 const definition='The topic was identified from the new lesson content. Its prerequisite explanation is pending.';
 const focus={id:'observed-'+topic.id.slice(0,55),name:topic.name,definition,equation:equation?.latex||'',
  explained:true,sources:[index],prerequisites:[]};
 return {
  decision:'update',equationRef:equation?.id||0,current:focus.id,nodes:[focus],assumptions:[],
  progress:{classification:scope.fresh?'topic_change':'new_concept',topic,subtopic:'',confidence:observation.confidence,earlier:[],uncertainty:''},
  step:'',connection:'',reason:'',board:''
 };
}
