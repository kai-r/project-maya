// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
/* Local GIF89a encoder for bounded visualization exports. No dependencies or network. */
(() => {
  "use strict";
  // Shared by the live camera and the export: one turn in 16 real seconds,
  // independent of the data animation's playback multiplier.
  const ORBIT_SECONDS=16;
  const orbitAngle=seconds=>2*Math.PI*seconds/ORBIT_SECONDS;
  const palette=[];
  for(let r=0;r<6;r++)for(let g=0;g<6;g++)for(let b=0;b<6;b++)palette.push([r*51,g*51,b*51]);
  // Extra dark blue and neutral shades preserve Maya's viewport gradient and labels.
  for(let i=0;i<24;i++)palette.push([Math.round(9+i*.9),Math.round(19+i*1.7),Math.round(33+i*2.7)]);
  for(let i=0;i<16;i++)palette.push([i*17,i*17,i*17]);
  let lookup;
  function colorLookup(){
    if(lookup)return lookup;
    lookup=new Uint8Array(32768);
    for(let i=0;i<lookup.length;i++){
      const r=((i>>10)&31)*255/31,g=((i>>5)&31)*255/31,b=(i&31)*255/31;
      let best=Infinity,index=0;
      for(let j=0;j<256;j++){
        const p=palette[j],d=(r-p[0])**2+(g-p[1])**2+(b-p[2])**2;
        if(d<best){best=d;index=j;}
      }
      lookup[i]=index;
    }
    return lookup;
  }
  function lzw(pixels){
    // GIF uses least-significant-bit-first codes, growing from 9 to 12 bits.
    // The encoder's dictionary is one entry ahead of the decoder's.
    const clear=256,end=257,dict=new Map(),bytes=[];
    let next=258,bits=9,acc=0,used=0;
    const emit=code=>{acc|=code<<used;used+=bits;while(used>=8){bytes.push(acc&255);acc>>>=8;used-=8;}};
    const grow=()=>{if(next===(1<<bits)&&bits<12)bits++;};
    emit(clear);
    let prefix=pixels[0];
    for(let i=1;i<pixels.length;i++){
      const symbol=pixels[i],key=prefix*256+symbol,found=dict.get(key);
      if(found!==undefined){prefix=found;continue;}
      emit(prefix);
      if(next<4096){grow();dict.set(key,next++);}
      else{emit(clear);dict.clear();next=258;bits=9;}
      prefix=symbol;
    }
    emit(prefix);grow();emit(end);
    if(used)bytes.push(acc&255);
    return Uint8Array.from(bytes);
  }
  class Encoder {
    constructor(width,height){
      if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>800||height>800)throw Error("Invalid GIF dimensions");
      this.width=width;this.height=height;this.frames=0;this.parts=[];
      this.add([71,73,70,56,57,97,...this.word(width),...this.word(height),0xf7,0,0]);
      this.add(palette.flat());
      // Netscape extension: repeat the captured clip indefinitely.
      this.add([0x21,0xff,11,78,69,84,83,67,65,80,69,50,46,48,3,1,0,0,0]);
    }
    word(n){return [n&255,(n>>8)&255];}
    add(bytes){this.parts.push(bytes instanceof Uint8Array?bytes:Uint8Array.from(bytes));}
    frame(rgba,delay){
      if(this.frames>=160||rgba.length!==this.width*this.height*4||!Number.isInteger(delay)||delay<1||delay>65535)throw Error("Invalid GIF frame");
      const table=colorLookup(),pixels=new Uint8Array(this.width*this.height);
      for(let i=0,j=0;i<pixels.length;i++,j+=4)pixels[i]=table[((rgba[j]>>3)<<10)|((rgba[j+1]>>3)<<5)|(rgba[j+2]>>3)];
      const compressed=lzw(pixels);
      this.add([0x21,0xf9,4,4,...this.word(delay),0,0,0x2c,0,0,0,0,...this.word(this.width),...this.word(this.height),0,8]);
      for(let i=0;i<compressed.length;i+=255){const block=compressed.subarray(i,i+255);this.add([block.length]);this.add(block);}
      this.add([0]);this.frames++;
    }
    finish(){
      if(!this.frames)throw Error("No GIF frames");
      return new Blob([...this.parts,Uint8Array.of(0x3b)],{type:"image/gif"});
    }
  }
  // Keep data playback speed and one cycle's timing when Orbit is off.
  // With Orbit on, capture one fixed-period camera turn; the data may loop.
  // Sample fewer frames for long/slow clips. Very long timelines are clipped.
  function plan(duration,speed,{orbit=false}={}){
    const seconds=orbit?ORBIT_SECONDS:duration/speed,total=Math.max(2,Math.min(6400,Math.round(seconds*100)));
    const frames=Math.min(160,Math.max(1,Math.ceil(total/10)));
    return {frames,total,clipped:seconds>64,sample(i){
      const start=Math.round(i*total/frames),end=Math.round((i+1)*total/frames);
      // Data time follows its own speed and wraps just like live playback.
      // Keep unwrapped time for continuous W-spin. The loop supplies the
      // 360° camera endpoint; don't duplicate the first view at the end.
      const played=start/100*speed;
      return {elapsed:orbit?played%duration:played,played,delay:end-start,azimuthOffset:orbit?orbitAngle(start/100):0};
    }};
  }
  window.MayaVizGif=Object.freeze({Encoder,plan,orbitAngle});
})();
