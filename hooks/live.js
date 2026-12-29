// One in-flight cycle. A stopped session cannot publish a late response.
export function liveLoop(cycle,{onError=()=>{},setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let session,timer;
 function schedule(current,delay){
  timer=setTimer(async()=>{
   if(current!==session)return;
   try{
    const activity=await cycle(current.signal);
    if(current!==session)return;
    current.quiet=activity==='quiet'?current.quiet+1:0;
    const delay=activity==='pending'?8000:activity==='quiet'?Math.min(30000,12000+current.quiet*4000):12000;
    schedule(current,delay);
   }catch(error){
    if(current!==session)return;
    if(error.temporary){
     onError(error);
     if(current===session)schedule(current,error.retryMs||30000);
    }else{
     stop();
     onError(error);
    }
   }
  },delay);
 }
 function stop(){
  session?.controller.abort();
  session=null;
  clearTimer(timer);
 }
 return {
  start(){
   if(session)return;
   const controller=new AbortController();
   session={controller,signal:controller.signal,quiet:0};
   schedule(session,8500);
  },
  stop,
  get running(){return !!session;}
 };
}
