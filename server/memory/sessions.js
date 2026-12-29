import {createHash} from 'node:crypto';
import {createLesson, integrateObservation, lessonContext} from './lesson.js';

const fail=(statusCode,message)=>Object.assign(Error(message),{statusCode});

export function classroom(engine){
 const sessions=new Map();
 const lifetime=8*60*60*1000;
 function clear(session){
  clearTimeout(sessions.get(session)?.expiry);
  sessions.delete(session);
  return engine.resetSession(session);
 }
 return {
  clear,
  snapshot(session){return sessions.get(session)?.lesson;},
  async analyze(input,logs,signal){
   const {session,index,segment,board,audio}=input;
   const previous=sessions.get(session);
   const lesson=previous?.lesson||createLesson(session);
   const signature=createHash('sha256').update(JSON.stringify([index,segment,board,audio])).digest('hex');
   if(previous?.signature===signature)return previous.receipt;
   if(index!==lesson.segments.length+1)throw fail(409,'This lesson has moved ahead. Reload the studio to resume the latest page.');
   if(!previous&&sessions.size>=32)throw fail(503,'Classroom capacity reached.');
   const result=await engine.analyze({session,index,segment,board,audio,context:lessonContext(lesson)},logs,signal);
   signal?.throwIfAborted();
   const time=Date.now();
   const modalities=[segment&&'notes',result.speech&&'audio',board&&'board'].filter(Boolean);
   const next=integrateObservation(lesson,result,{text:segment,modalities},time);
   const receipt={session,index,result,time};
   clearTimeout(previous?.expiry);
   const expiry=setTimeout(()=>clear(session),lifetime);
   expiry.unref();
   sessions.set(session,{lesson:next,signature,receipt,expiry});
   return receipt;
  }
 };
}
