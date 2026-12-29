export const sessionId=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);

export function packet(value){
 if(!value||!sessionId(value.session)||!Number.isSafeInteger(value.index)||value.index<1)return null;
 const {session,index,segment,board='',audio=''}=value;
 if(typeof segment!=='string'||segment.length>8000||typeof board!=='string'||typeof audio!=='string')return null;
 if(!segment.trim()&&!board&&!audio)return null;
 if(board&&(!board.startsWith('data:image/jpeg;base64,/9j/')||!validBase64(board.slice(23))))return null;
 if(audio){
  if(audio.length>2560100||!validBase64(audio))return null;
  const wav=Buffer.from(audio,'base64');
  if(wav.length<=44||wav.length>1920044||wav.length%2||wav.toString('ascii',0,4)!=='RIFF'||
     wav.toString('ascii',8,16)!=='WAVEfmt '||wav.readUInt16LE(20)!==1||wav.readUInt16LE(22)!==1||
     wav.readUInt32LE(24)!==16000||wav.readUInt16LE(34)!==16||wav.toString('ascii',36,40)!=='data'||
     wav.readUInt32LE(40)!==wav.length-44)return null;
 }
 return {session,index,segment,board,audio};
}

function validBase64(value){
 return value.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(value);
}
