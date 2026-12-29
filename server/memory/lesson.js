import {advance,recover} from './engine.js';
import {lectureMemory,memoryEntry} from './memory.js';

export const classifications=['continuation','new_concept','derivation_step','revisit','new_example','topic_change','insufficient'];
const potentialBoundary=new Set(['new_concept','revisit','topic_change']);

export function createLesson(session){
 return {session,memory:[],current:'',topic:null,subtopic:'',nodes:[],segments:[],observations:[],timeline:[],knownTopics:[],archives:[],fingerprint:null,pending:null,uncertainty:''};
}

function compact(node){
 return {
  id:node.id,name:node.name.slice(0,140),definition:node.definition.slice(0,250),equation:node.equation.slice(0,150),
  sources:node.sources.slice(-6),prerequisites:node.prerequisites.slice(0,8),explained:node.explained
 };
}

export function lessonContext(lesson){
 const graph=new Map(lesson.nodes.map(node=>[node.id,node]));
 const relevant=recover(lesson.nodes,lesson.current,200);
 const selected=new Set([lesson.current,...relevant.map(node=>node.id),...lesson.nodes.slice(-14).reverse().map(node=>node.id)]);
 const recent=lesson.observations.filter(item=>!lesson.topic||item.topicId===lesson.topic.id).slice(-3);
 return {
  topic:lesson.topic,familyId:lesson.familyId||lesson.topic?.id,current:lesson.current,subtopic:lesson.subtopic,fingerprint:lesson.fingerprint,
  concepts:[...selected].slice(0,19).filter(id=>graph.has(id)).map(id=>compact(graph.get(id))),
  topicIndex:lesson.knownTopics.slice(-20),
  recent:recent.map(({id,classification,status,transcript,board,assumptions,uncertainty,independent})=>({
   id,classification,status,transcript:transcript.slice(-650),board:board.slice(-300),
   independent:independent&&{topic:independent.topic,quality:independent.quality,equations:independent.equations.slice(0,3)},
   assumptions:assumptions.slice(0,4),uncertainty:uncertainty.slice(0,200)
  })),
  archives:(lesson.archives||[]).slice(-6).map(({topic,familyId,fingerprint,nodes,current})=>({
   topic,familyId,fingerprint,concepts:[...new Set([nodes.find(node=>node.id===current),...recover(nodes,current,180),...nodes.slice(-3)])].filter(Boolean).slice(0,7).map(compact)
  })),
  memory:lesson.memory||lectureMemory(lesson.observations),
  pending:lesson.pending&&{topic:lesson.pending.topic,observations:lesson.pending.count}
 };
}

export function integrateObservation(lesson,result,evidence,time=Date.now()){
 const index=lesson.segments.length+1;
 const progress=result.progress;
 const uncertainty=progress?.uncertainty||result.reason||'';
 const record={
  id:index,time,classification:progress?.classification||'insufficient',status:result.decision,
  transcript:[evidence.text,result.speech].filter(Boolean).join('\n'),board:result.board||'',
  modalities:evidence.modalities,assumptions:result.assumptions||[],uncertainty,
  step:result.step||'',connection:result.connection||'',independent:result.observation||null
 };
 record.topicId=lesson.topic?.id;
 const sourceText=[record.transcript,record.board].filter(Boolean).join('\n');
 const next={
  ...lesson,segments:[...lesson.segments,sourceText],observations:[...lesson.observations,record],
  uncertainty
 };
 if(result.decision!=='update'){
  if(result.candidate)next.pending={topic:result.candidate,count:0,nodes:[],index};
  else if(result.decision==='conflict')next.pending=null;
  return next;
 }

 const previousTopic=lesson.topic;
 const proposed=progress.topic;
 const boundary=!previousTopic||proposed.id!==previousTopic.id&&potentialBoundary.has(progress.classification);
 const candidate=boundary?proposed:previousTopic;
 if(boundary&&progress.confidence<.85&&(lesson.pending?.topic.id!==candidate.id||!lesson.pending.count)){
  return {...next,pending:{topic:candidate,count:1,nodes:result.nodes,index},uncertainty:uncertainty||'Waiting for another observation to confirm the topic.'};
 }

 const confirming=boundary&&lesson.pending?.topic.id===candidate.id&&lesson.pending.count;
 const provisional=confirming?lesson.pending.nodes:[];
 const mergedNodes=new Map(result.nodes.map(node=>[node.id,node]));
 for(const node of provisional)if(!mergedNodes.has(node.id)&&mergedNodes.size<32)mergedNodes.set(node.id,node);
 const archives=lesson.archives||[];
 const previousArchive=archives.find(entry=>entry.topic.id===candidate.id);
 const reset=boundary&&result.resetTopic;
 const familyId=reset?previousArchive?.familyId||candidate.id:lesson.familyId||previousTopic?.id||candidate.id;
 const graphBase=reset?(previousArchive?.nodes||[]):lesson.nodes;
 const known=new Set([...graphBase.map(node=>node.id),...mergedNodes.keys()]);
 const updates=[...mergedNodes.values()].map(node=>({...node,prerequisites:node.prerequisites.filter(id=>known.has(id)&&id!==node.id)}));
 const graph=advance({...lesson,nodes:graphBase},sourceText,{...result,nodes:updates});
 const nodes=graph.nodes.map(node=>{
  if(node.status!=='review')return node;
  const previous=graphBase.find(current=>current.id===node.id);
  if(previous?.explained&&!node.explained)return previous;
  return {...node,equation:node.equation||previous?.equation||'',prerequisites:[...new Set([...(previous?.prerequisites||[]),...node.prerequisites])],sources:[...new Set([...(previous?.sources||[]),...node.sources])],status:'AI interpreted'};
 });
 const event={id:index,time,topic:candidate,subtopic:progress.subtopic,classification:progress.classification,boundary};
 const last=lesson.timeline.at(-1);
 const addEvent=boundary||!last||last.subtopic!==event.subtopic||last.classification!==event.classification;
 const memory=lesson.memory||lectureMemory(lesson.observations);
 // A confirmed boundary can span two pages. Preserve the first page's
 // independent reading and provenance even after its board is erased.
 if(confirming){
  const position=lesson.pending.index-1;
  const prior={...lesson.observations[position],status:'accepted',topicId:candidate.id,familyId,
   concepts:provisional.filter(node=>node.explained&&node.sources.includes(position+1))};
  next.observations[position]=prior;
  const entry=memoryEntry(prior);
  if(entry)next.memory=[...memory,entry];
 }
 record.status='accepted';
 record.concepts=updates.filter(node=>node.explained&&node.sources.includes(index)).map(node=>({
  id:node.id,name:node.name,definition:node.definition,equation:node.equation,prerequisites:node.prerequisites,sources:node.sources
 }));
 record.topicId=candidate.id;
 record.familyId=familyId;
 return {
  ...next,memory:[...(next.memory||memory),memoryEntry(record)].filter(Boolean),nodes,familyId,current:graph.current,updated:time,topic:candidate,subtopic:progress.subtopic,pending:null,
  fingerprint:boundary||!lesson.fingerprint?result.observation?.topic||null:lesson.fingerprint,
  board:result.board||'',archives:boundary&&previousTopic?[
   ...archives.filter(archive=>archive.topic.id!==previousTopic.id&&archive.topic.id!==candidate.id),
   {topic:previousTopic,familyId:lesson.familyId||previousTopic.id,fingerprint:lesson.fingerprint,nodes:lesson.nodes,current:lesson.current}
  ]:archives,
  knownTopics:boundary?[...lesson.knownTopics.filter(topic=>topic.id!==candidate.id),candidate]:lesson.knownTopics,
  timeline:addEvent?[...lesson.timeline,event]:lesson.timeline,
  step:result.step,connection:result.connection||'',contextCards:result.contextCards||[]
 };
}
