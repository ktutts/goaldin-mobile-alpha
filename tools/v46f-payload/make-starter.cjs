const fs=require('node:fs'),path=require('node:path');
// Build one PCM cue using the existing bundled voice. One second per word, GO at 5s.
function decodeWav(buf){
 if(buf.toString('ascii',0,4)!=='RIFF'||buf.toString('ascii',8,12)!=='WAVE')throw Error('Expected RIFF WAV');
 let fmt=null,data=null;
 for(let p=12;p+8<=buf.length;){const id=buf.toString('ascii',p,p+4),n=buf.readUInt32LE(p+4),a=p+8;if(a+n>buf.length)throw Error('Truncated WAV');if(id==='fmt ')fmt=buf.subarray(a,a+n);if(id==='data')data=buf.subarray(a,a+n);p=a+n+(n%2);}
 if(!fmt||fmt.length<16||!data)throw Error('Missing WAV format/data');
 const codec=fmt.readUInt16LE(0),ch=fmt.readUInt16LE(2),rate=fmt.readUInt32LE(4),bits=fmt.readUInt16LE(14),align=fmt.readUInt16LE(12);
 if(![1,3].includes(codec)||ch<1||ch>8||rate<8000||rate>192000||!(codec===1?[8,16,24,32]:[32]).includes(bits)||align!==ch*bits/8)throw Error('Unsupported voice WAV format');
 const frames=Math.floor(data.length/align);if(!frames||frames>rate*10)throw Error('Invalid voice clip length');
 function sample(i){let sum=0;for(let c=0;c<ch;c++){let p=i*align+c*bits/8;sum+=codec===3?data.readFloatLE(p):bits===8?(data[p]-128)/128:bits===16?data.readInt16LE(p)/32768:bits===24?data.readIntLE(p,3)/8388608:data.readInt32LE(p)/2147483648;}return Math.max(-1,Math.min(1,sum/ch));}
 return {frames,rate,sample};
}
function buildStarter(dir){
 const rate=24000,words=['five','four','three','two','one','go'],audio=Buffer.alloc(rate*6*2);
 words.forEach((word,i)=>{const d=decodeWav(fs.readFileSync(path.join(dir,word+'.wav')));let first=0,last=d.frames-1;
 while(first<last&&Math.abs(d.sample(first))<.006)first++;while(last>first&&Math.abs(d.sample(last))<.006)last--;
 if(last===first)throw Error('Silent cue: '+word);
 first=Math.max(0,first-Math.round(d.rate*.015));last=Math.min(d.frames-1,last+Math.round(d.rate*.025));
 const frames=last-first+1,n=Math.min(Math.round(rate*.94),Math.ceil(frames*rate/d.rate));
 for(let j=0;j<n;j++){const t=first+j*frames/n,k=Math.floor(t),frac=t-k;const value=d.sample(k)*(1-frac)+d.sample(Math.min(last,k+1))*frac;const fade=Math.min(1,(n-j)/Math.max(1,rate*.01));audio.writeInt16LE(Math.round(value*fade*32760),(i*rate+j)*2);}
 });
 const h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(36+audio.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(audio.length,40);return Buffer.concat([h,audio]);
}
module.exports={buildStarter,decodeWav};
