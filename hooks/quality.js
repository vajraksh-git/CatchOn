// Test 20 ms windows for energy and speech-band zero crossing rates.
export function speechLike(pcm,rate){
 const window=Math.round(rate/50);let active=0;
 for(let i=0;i+window<=pcm.length;i+=window){
  let power=0,cross=0;for(let j=i;j<i+window;j++){power+=pcm[j]**2;if(j>i&&(pcm[j]>0)!==(pcm[j-1]>0))cross++;}
  if(Math.sqrt(power/window)>.007&&cross/window>.002&&cross/window<.45)active++;
 }
 return active>=8;
}
export function imageQuality(gray,w,previous){
 let sum=0,squares=0,edges=0,changes=0;
 for(let i=0;i<gray.length;i++){
  const v=gray[i];sum+=v;squares+=v*v;
  if(i>w&&i%w&&i+w<gray.length&&i%w!==w-1)edges+=(4*v-gray[i-1]-gray[i+1]-gray[i-w]-gray[i+w])**2;
  if(previous&&Math.abs(v-previous[i])>22)changes++;
 }
 const mean=sum/gray.length,contrast=Math.sqrt(squares/gray.length-mean**2),sharpness=Math.sqrt(edges/gray.length);
 const issue=mean<12&&contrast<10?'Too dark':mean>251&&contrast<10?'Overexposed':contrast<7?'Blank or low contrast':sharpness<5?'Blurred':previous&&previous.length===gray.length&&changes<Math.max(5,gray.length*.00025)?'Unchanged':'';
 return {usable:!issue,label:issue||'Board visible',mean,contrast,sharpness};
}
export function wave(pcm){
 const b=new ArrayBuffer(44+pcm.length*2),v=new DataView(b);
 const tag=(pos,s)=>[...s].forEach((c,i)=>v.setUint8(pos+i,c.charCodeAt(0)));
 tag(0,'RIFF');v.setUint32(4,b.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,pcm.length*2,true);
 pcm.forEach((n,i)=>v.setInt16(44+i*2,Math.max(-1,Math.min(1,n))*32767,true));return b;
}



// Compare two near-consecutive samples, never a fresh frame against yesterday's board.
export function frameMoving(before,after){
 if(!before||before.length!==after.length)return true;
 let moved=0;
 for(let i=0;i<after.length;i++)if(Math.abs(before[i]-after[i])>24)moved++;
 return moved/after.length>.027;
}
