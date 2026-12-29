import {frameMoving,imageQuality,speechLike,wave} from './quality.js';

const idlePacket=label=>({audio:'',board:'',label,commit(){}});
export function capturePanel(el,imports){
 const q=selector=>el.querySelector(selector);
 const iq=selector=>imports.querySelector(selector);
 const video=q('video'),image=iq('img'),meter=q('meter'),player=iq('audio');
 const authorize=q('[data-authorize]'),importConsent=iq('.consent input');
 const liveCrop=cropSelection(q('.frame'),()=>{authorize.checked=false;stopRecording();notify();});
 const importCrop=cropSelection(iq('.frame'),()=>{importConsent.checked=false;});
 let mic,camera,decoder,meterContext,meterTimer,recorder,flushTimer;
 let permissionEpoch=0,microphoneEpoch=0,cameraEpoch=0,audioEpoch=0,recorded=[],permissionPending=false;
 let photoURL,audioURL,recording,offset=0,photoEpoch=0,recordingEpoch=0;
 let lastBoard=null,lastImportBoard=null;

 function notify(message){
  if(message!==undefined)q('.capture-status').textContent=message;
  q('[data-mic]').textContent=mic?'Teacher microphone ready':'Enable teacher microphone';
  q('[data-camera]').textContent=camera?'Board camera ready':'Preview board camera';
  q('[data-mic]').disabled=permissionPending;
  q('[data-camera]').disabled=permissionPending;
  q('.crop-help').hidden=!camera;
  el.dispatchEvent(new Event('mediachange'));
 }
 async function decode(blob){
  decoder??=new AudioContext({sampleRate:16000});
  return decoder.decodeAudioData(await blob.arrayBuffer());
 }
 function recordWindow(){
  if(!mic||!authorize.checked)return;
  const token=audioEpoch;
  const parts=[];
  const active=new MediaRecorder(mic);
  recorder=active;
  active.ondataavailable=event=>{if(event.data.size)parts.push(event.data);};
  active.onstop=()=>{
   if(token!==audioEpoch)return;
   const blob=new Blob(parts,{type:active.mimeType});
   if(blob.size){
    recorded.push(decode(blob).then(buffer=>buffer.getChannelData(0),()=>null));
    if(recorded.length>4)recorded.shift();
   }
   recorder=null;
   recordWindow();
  };
  active.start();
  flushTimer=setTimeout(()=>{if(active.state==='recording')active.stop();},6000);
 }
 function stopRecording(){
  audioEpoch++;
  clearTimeout(flushTimer);
  if(recorder?.state==='recording')recorder.stop();
  recorder=null;
  recorded=[];
 }
 function stopMic(){
  microphoneEpoch++;
  stopRecording();
  mic?.getTracks().forEach(track=>track.stop());
  mic=null;
  clearInterval(meterTimer);
  meterContext?.close().catch(()=>{});
  meterContext=null;
  meter.hidden=true;
 }
 function stopCamera(){
  cameraEpoch++;
  camera?.getTracks().forEach(track=>track.stop());
  camera=null;
  video.srcObject=null;
  q('.frame').hidden=true;
  liveCrop.reset();
 }
 function pause(){
  permissionEpoch++;
  permissionPending=false;
  stopMic();
  stopCamera();
  authorize.checked=false;
  notify('');
 }
 async function device(type){
  if(permissionPending)return;
  const generation=permissionEpoch;
  permissionPending=true;
  notify('');
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Capture requires a browser with microphone and camera permissions.');
   const stream=await navigator.mediaDevices.getUserMedia(type==='audio'
    ?{audio:{channelCount:1,echoCancellation:true},video:false}:{audio:false,video:{width:{ideal:2560},height:{ideal:1440}}});
   if(generation!==permissionEpoch){stream.getTracks().forEach(track=>track.stop());return;}
   if(type==='audio'){
    mic=stream;
    const token=++microphoneEpoch;
    stream.getAudioTracks()[0]?.addEventListener('ended',()=>{if(token===microphoneEpoch){stopMic();notify('Teacher microphone disconnected.');}});
    meterContext=new AudioContext();
    const analyser=meterContext.createAnalyser();
    meterContext.createMediaStreamSource(stream).connect(analyser);
    const values=new Float32Array(analyser.fftSize);
    meter.hidden=false;
    meterTimer=setInterval(()=>{
     analyser.getFloatTimeDomainData(values);
     meter.value=Math.sqrt(values.reduce((sum,value)=>sum+value*value,0)/values.length);
    },100);
    await meterContext.resume();
   }else{
    camera=stream;
    const token=++cameraEpoch;
    stream.getVideoTracks()[0]?.addEventListener('ended',()=>{if(token===cameraEpoch){stopCamera();notify('Board camera disconnected.');}});
    video.srcObject=stream;
    q('.frame').hidden=false;
    await video.play();
   }
   authorize.checked=false;
  }catch(error){
   if(generation!==permissionEpoch)return;
   if(type==='audio')stopMic();else stopCamera();
   notify(error.name==='NotAllowedError'?'Browser permission was declined.':error.message);
  }finally{
   if(generation===permissionEpoch){permissionPending=false;notify();}
  }
 }
 q('[data-mic]').onclick=()=>{if(mic){stopMic();notify();}else device('audio');};
 q('[data-camera]').onclick=()=>{if(camera){stopCamera();notify();}else device('video');};
 authorize.onchange=()=>{
  if(!authorize.checked)stopRecording();
  notify();
 };
 iq('[data-photo]').onchange=async event=>{
  const file=event.target.files[0];
  if(!file)return;
  const token=++photoEpoch;
  URL.revokeObjectURL(photoURL);
  image.src=photoURL=URL.createObjectURL(file);
  importConsent.checked=false;
  importCrop.reset();
  try{
   await image.decode();
   if(token!==photoEpoch)return;
   iq('.frame').hidden=false;
   iq('.consent').hidden=false;
  }catch{if(token===photoEpoch)iq('.capture-status').textContent='Unable to open this board photo.';}
 };
 iq('[data-recording]').onchange=async event=>{
  const file=event.target.files[0];
  if(!file)return;
  const token=++recordingEpoch;
  importConsent.checked=false;
  try{
   if(file.size>40e6)throw Error('Choose a recording smaller than 40 MB.');
   const buffer=await decode(file);
   if(token!==recordingEpoch)return;
   recording=buffer;
   offset=0;
   URL.revokeObjectURL(audioURL);
   player.src=audioURL=URL.createObjectURL(file);
   player.hidden=false;
   iq('.consent').hidden=false;
  }catch(error){if(token===recordingEpoch)iq('.capture-status').textContent=error.message;}
 };
 function clear(){
  pause();
  photoEpoch++;
  recordingEpoch++;
  URL.revokeObjectURL(photoURL);
  URL.revokeObjectURL(audioURL);
  photoURL=audioURL=undefined;
  decoder?.close().catch(()=>{});
  decoder=null;
  importConsent.checked=false;
  iq('.capture-status').textContent='';
  image.removeAttribute('src');
  player.removeAttribute('src');
  player.load();
  player.hidden=true;
  iq('.frame').hidden=true;
  iq('.consent').hidden=true;
  iq('[data-photo]').value='';
  iq('[data-recording]').value='';
  importCrop.reset();
  recording=null;
  offset=0;
  lastBoard=null;
  lastImportBoard=null;
 }
 function begin(){
  if(!mic&&!camera)throw Error('Enable the teacher microphone, board camera, or both.');
  if(!authorize.checked)throw Error('Confirm capture authorization before starting.');
  if(mic&&!recorder)recordWindow();
 }
 async function collectLive(){
  if(!authorize.checked){stopRecording();return idlePacket('Capture paused until you confirm authorization.');}
  if(mic&&!recorder)recordWindow();
  const epoch=permissionEpoch;
  const cameraVersion=cameraEpoch;
  let snapshot=null;
  if(camera){
   const first=boardFrame(video,video.videoWidth,video.videoHeight,liveCrop.rect,null,false);
   if(first.sample){
    await new Promise(resolve=>setTimeout(resolve,330));
    if(epoch!==permissionEpoch||!authorize.checked)return idlePacket('Capture stopped.');
    if(cameraVersion===cameraEpoch){
     snapshot=boardFrame(video,video.videoWidth,video.videoHeight,liveCrop.rect,lastBoard,false);
     if(snapshot.usable&&frameMoving(first.sample,snapshot.sample))snapshot={label:'Board moving; waiting for a stable frame'};
     else if(snapshot.usable)snapshot.board=encodeBoard(snapshot.frame);
    }
   }else snapshot=first;
  }
  const parts=(await Promise.all(recorded.splice(0))).filter(Boolean);
  if(epoch!==permissionEpoch||!authorize.checked)return idlePacket('Capture stopped.');
  const voice=parts.filter(part=>speechLike(part,16000));
  const labels=[mic&&(voice.length?'Teacher speech detected':'No usable speech'),snapshot?.label].filter(Boolean);
  return {
   audio:voice.length?encodeAudio(voice):'',board:snapshot?.board||'',label:labels.join(' · ')||'Waiting for lesson content.',
   commit(){if(snapshot?.board)lastBoard=snapshot.sample;}
  };
 }
 async function collectImport(){
  const photo=!iq('.frame').hidden;
  const audioReady=!!recording&&offset<recording.length;
  if((photo||audioReady)&&!importConsent.checked)throw Error('Confirm authorization before analyzing imported media.');
  const snapshot=photo?boardFrame(image,image.naturalWidth,image.naturalHeight,importCrop.rect,lastImportBoard):null;
  const end=audioReady?Math.min(recording.length,offset+16000*24):offset;
  const pcm=audioReady?recording.getChannelData(0).subarray(offset,end):null;
  const audio=pcm&&speechLike(pcm,16000)?encodeAudio([pcm]):'';
  return {
   audio,board:snapshot?.board||'',label:[snapshot?.label,pcm&&(audio?'Teacher speech detected':'No usable speech')].filter(Boolean).join(' · '),
   commit(){if(snapshot?.board)lastImportBoard=snapshot.sample;offset=end;}
  };
 }
 return {el,imports,clear,pause,begin,collectLive,collectImport,active:()=>!!(mic||camera),authorized:()=>authorize.checked};
}

function cropSelection(frame,changed){
 const box=frame.querySelector('i');
 let start,rect=[0,0,1,1];
 const point=event=>{
  const bounds=frame.getBoundingClientRect();
  return [Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width)),Math.max(0,Math.min(1,(event.clientY-bounds.top)/bounds.height))];
 };
 function reset(){rect=[0,0,1,1];start=null;box.hidden=true;}
 frame.onpointerdown=event=>{start=point(event);frame.setPointerCapture(event.pointerId);changed();};
 frame.onpointermove=event=>{
  if(!start)return;
  const [x,y]=point(event);
  rect=[Math.min(x,start[0]),Math.min(y,start[1]),Math.abs(x-start[0]),Math.abs(y-start[1])];
  box.hidden=false;
  ['left','top','width','height'].forEach((side,index)=>box.style[side]=rect[index]*100+'%');
 };
 frame.onpointerup=()=>{start=null;if(rect[2]<.02||rect[3]<.02)reset();};
 frame.onpointercancel=reset;
 return {reset,get rect(){return rect;}};
}

function encodeBoard(frame){
 return frame.toDataURL('image/jpeg',.96);
}

function boardFrame(source,width,height,rect,previous,encode=true){
 if(!width||!height)return {label:'Board camera warming up'};
 const [x,y,w,h]=rect;
 const cropWidth=width*w,cropHeight=height*h,scale=Math.min(1,2560/Math.max(cropWidth,cropHeight));
 const frame=document.createElement('canvas');
 frame.width=Math.max(1,Math.round(cropWidth*scale));
 frame.height=Math.max(1,Math.round(cropHeight*scale));
 frame.getContext('2d').drawImage(source,x*width,y*height,cropWidth,cropHeight,0,0,frame.width,frame.height);
 const small=document.createElement('canvas');
 small.width=512;
 small.height=Math.max(1,Math.min(600,Math.round(small.width*cropHeight/cropWidth)));
 const ctx=small.getContext('2d');
 ctx.drawImage(frame,0,0,small.width,small.height);
 const pixels=ctx.getImageData(0,0,small.width,small.height).data;
 const sample=Uint8Array.from({length:pixels.length/4},(_,i)=>pixels[4*i]*.299+pixels[4*i+1]*.587+pixels[4*i+2]*.114);
 const quality=imageQuality(sample,small.width,previous);
 return {label:quality.label,sample,usable:quality.usable,frame,board:quality.usable&&encode?encodeBoard(frame):''};
}

function encodeAudio(parts){
 const pcm=new Float32Array(parts.reduce((length,part)=>length+part.length,0));
 let offset=0;
 for(const part of parts){pcm.set(part,offset);offset+=part.length;}
 const bytes=new Uint8Array(wave(pcm));
 let binary='';
 for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(binary);
}
