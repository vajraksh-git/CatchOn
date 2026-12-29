import {capturePanel} from './capture.js'
import {liveLoop} from './live.js'
import {createLesson,integrateObservation} from '../server/memory/lesson.js'
import {replay} from '../components/replay.js'

function clearLegacyLectureStorage(){
 for(const storage of [localStorage,sessionStorage]){
  for(let i=storage.length-1;i>=0;i--){
   const key=storage.key(i);
   if(key==='catchon.lecture'){storage.removeItem(key);continue;}
   if(!/\.(?:lecture|lesson\.v\d+)$/.test(key||''))continue;
   try{
    const value=JSON.parse(storage.getItem(key));
    if(typeof value?.session==='string'&&Array.isArray(value.nodes)&&Array.isArray(value.segments))storage.removeItem(key);
   }catch{}
  }
 }
}

export function classroomController(root,projector,update){
 const key='catchon.activeSession';
 const newLesson=()=>createLesson(crypto.randomUUID());
 const owner=crypto.randomUUID();
 const channel=new BroadcastChannel('catchon-classroom');
 const notes=root.querySelector('#notes');
 const media=projector?null:capturePanel(root.querySelector('#capture'),root.querySelector('#import-media'));
 const lifetime=new AbortController();
 const pendingDeletes=new Set();
 let lesson=newLesson(),source,locked=false,ready=null,resetting=false,busy=false;
 let status='',quality='',board='',diagnostics=[],importController,queued;
 const loop=liveLoop(signal=>analyze(true,signal),{
  onError(error){
   status=error.message;
   if(!loop.running)media.pause();
   show();
  }
 });

 function show(){
  if(lifetime.signal.aborted)return;
  const view={lesson,status,quality,live:loop.running,busy,resetting,authorized:!!media?.authorized(),locked,board,diagnostics,ready};
  update(view);
  if(!projector)channel.postMessage({type:'lesson',owner,view:{...view,board:'',diagnostics:[]}});
 }

 channel.onmessage=({data})=>{
  if(!data||typeof data!=='object')return;
  if(!projector){
   if(data.type==='request')show();
   return;
  }
  if(data.type==='closed'&&data.owner===source){
   source=undefined;
   lesson=newLesson();
   show();
   channel.postMessage({type:'request'});
  }
  if(data.type==='lesson'&&(!source||source===data.owner)&&data.view?.lesson?.session){
   source=data.owner;
   update(data.view);
  }
 };

 function report(data){
  const rows=(data.logs||[]).map(attempt=>[attempt.provider,attempt.model,attempt.ms+' ms',attempt.error||'Succeeded'].join(' · '));
  for(const provider of data.providerStatus||[]){
   const details=['text','vision','audio'].map(kind=>{
    const entry=provider[kind];
    return [kind,entry.state,entry.reason].filter(Boolean).join(' · ');
   });
   rows.push([provider.name,...details].join(' / '));
  }
  diagnostics=rows;
 }

 async function refresh(){
  const signal=AbortSignal.any([lifetime.signal,AbortSignal.timeout(8000)]);
  try{
   const response=await fetch('/api/status',{signal,cache:'no-store'});
   const data=await response.json();
   if(signal.aborted)return;
   locked=response.status===401;
   ready=!!data.ready;
   report(data);
   const saved=sessionStorage.getItem(key);
   if(response.ok&&saved&&!lesson.sample&&!lesson.segments.length){
    const snapshot=await fetch('/api/session/'+encodeURIComponent(saved),{signal,cache:'no-store'});
    if(snapshot.ok){
     const restored=await snapshot.json();
     if(saved===sessionStorage.getItem(key)&&!lesson.sample)lesson=restored.lesson;
    }else if(snapshot.status===404){
     sessionStorage.removeItem(key);
     status='Previous session expired.';
     show();
     return;
    }
   }
   status=data.error||(!ready?'No inference provider configured. Try the sample lecture replay.':'');
  }catch{status='Could not reach the studio server.';}
  show();
 }

 async function clearBackend(session,keepalive=false){
  const response=await fetch('/api/session/'+session,{method:'DELETE',keepalive,signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Could not confirm deletion on the server.');
  pendingDeletes.delete(session);
 }

 async function analyze(live,signal){
  const snapshot=lesson;
  busy=true;
  show();
  try{
   const text=live?'':notes.value.trim();
   const packet=queued?.packet||await (live?media.collectLive():media.collectImport());
   if(signal.aborted||lesson!==snapshot)return;
   quality=packet.label;
   if(!packet.audio&&!packet.board&&!text){
    packet.commit();
    status=live?'':packet.label||'Add notes, a photo or teacher audio.';
    return 'quiet';
   }
   if(pendingDeletes.size)await Promise.all([...pendingDeletes].map(session=>clearBackend(session)));
   if(signal.aborted||lesson!==snapshot||live&&!media.authorized())return;
   if(packet.board)board=packet.board;
   const index=snapshot.segments.length+1;
   sessionStorage.setItem(key,snapshot.session);
   const body=JSON.stringify({session:snapshot.session,index,segment:text,board:packet.board,audio:packet.audio});
   const deadline=AbortSignal.timeout(90000);
   const response=await fetch('/api/extract',{
    signal:AbortSignal.any([signal,deadline]),method:'POST',headers:{'Content-Type':'application/json'},body
   });
   const data=await response.json();
   if(signal.aborted||lesson!==snapshot)return;
   report(data);
   if(!response.ok){
    if(response.status===409){
     const snapshot=await fetch('/api/session/'+lesson.session,{signal:AbortSignal.any([signal,deadline])});
     if(snapshot.ok&&!signal.aborted){
      const restored=await snapshot.json();
      if(signal.aborted||lesson.session!==restored.lesson.session)return;
      lesson=restored.lesson;
      queued=undefined;
      status='Restored the latest lesson update. You can retry this material.';
      return 'active';
     }
    }
    if(response.status===401){locked=true;end('Studio access expired.');return;}
    const delay=data.retryMs||30000;
    if(data.error?.startsWith('Session budget reached')){
     end(data.error);
     return;
    }
    if(live&&delay<=30000&&response.status>=500&&!queued)queued={packet};
    else queued=undefined;
    throw Object.assign(Error(data.error||'Analysis failed.'),{temporary:live,retryMs:delay});
   }
   if(data.session!==snapshot.session||data.index!==index)throw Error('Outdated response. Retrying shortly.');
   queued=undefined;
   packet.commit();
   const modalities=[text&&'notes',data.result.speech&&'audio',packet.board&&'board'].filter(Boolean);
   lesson=integrateObservation(snapshot,data.result,{text,modalities},data.time);
   status=data.result.audioNote||'';
   if(!live&&text===notes.value.trim())notes.value='';
   return lesson.pending?'pending':data.result.decision==='update'?'active':'quiet';
  }catch(error){
   if(signal.aborted||lesson.session!==snapshot.session)return;
   if(error.name==='TimeoutError'||error.name==='AbortError')throw Object.assign(Error('Analysis timed out. Check Diagnostics.'),{temporary:live});
   if(error instanceof TypeError||error instanceof SyntaxError)throw Object.assign(Error('Could not read the studio response.'),{temporary:live});
   throw Object.assign(error,{temporary:live});
  }finally{
   if(lesson.session===snapshot.session){busy=false;show();}
  }
 }

 function end(message){
  loop.stop();
  queued=undefined;
  media.pause();
  quality='';
  status=message;
  show();
 }

 function toggle(){
  if(resetting||locked)return;
  if(loop.running){end('Session ended.');return;}
  if(busy)return;
  try{
   if(!ready)throw Error('No inference provider configured. Try the sample lecture replay.');
   media.begin();
   loop.start();
   status='';
   show();
  }catch(error){status=error.message;show();}
 }

 function clear(){
  const stored=sessionStorage.getItem(key);
  if(stored)pendingDeletes.add(stored);
  if(!lesson.sample&&(lesson.segments.length||busy))pendingDeletes.add(lesson.session);
  sessionStorage.removeItem(key);
  lesson=newLesson();
  loop.stop();
  importController?.abort();
  importController=undefined;
  queued=undefined;
  busy=false;
  notes.value='';
  quality=status=board='';
  media.clear();
  show();
 }

 async function reset(){
  if(resetting)return;
  resetting=true;
  clear();
  try{await Promise.all([...pendingDeletes].map(session=>clearBackend(session)));}
  catch{status='Lecture cleared in this tab. Server deletion could not be confirmed.';}
  finally{resetting=false;show();}
 }

 async function importLesson(){
  if(loop.running||busy||resetting||locked)return;
  if(!ready){status='No inference provider configured. Try the sample lecture replay.';show();return;}
  const request=new AbortController();
  importController=request;
  try{await analyze(false,request.signal);}
  catch(error){if(!request.signal.aborted){status=error.message;show();}}
  finally{if(importController===request)importController=undefined;}
 }

 function sample(page){
  if(loop.running||busy||resetting||(!lesson.sample&&lesson.segments.length))return;
  if(!lesson.sample)media.clear();
  lesson=replay(lesson.session,page);
  show();
 }

 function close(){
  loop.stop();
  importController?.abort();
  queued=undefined;
  media.clear();
  channel.postMessage({type:'closed',owner});
  for(const session of pendingDeletes)clearBackend(session,true).catch(()=>{});
 }

 if(projector)channel.postMessage({type:'request'});
 else{
  clearLegacyLectureStorage();
  media.el.addEventListener('mediachange',()=>{
   if(loop.running&&!media.active())end('Classroom sources disconnected.');
   else{
    if(!media.authorized())queued=undefined;
    show();
   }
  },{signal:lifetime.signal});
  window.addEventListener('pagehide',close,{signal:lifetime.signal});
  window.addEventListener('pageshow',event=>{if(event.persisted)refresh();},{signal:lifetime.signal});
  refresh();
 }
 show();
 return {toggle,reset,refresh,importLesson,sample,dispose(){
  lifetime.abort();
  if(!projector)close();
  channel.close();
 }};
}
