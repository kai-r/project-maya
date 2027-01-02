// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
// Optional, dependency-free schema and GIF timing regression tests.
// Run: node --test tests/test_visualization_schema.js
const assert=require("node:assert/strict");
const {test}=require("node:test");
global.window=global;
require("../maya_app/web/viz-schema.js");
require("../maya_app/web/viz-examples.js");
require("../maya_app/web/viz-gif.js");
const schema=window.MayaVizSchema;

function deck(){
  return {version:1,type:"presentation",title:"Validation regression",scenes:[
    {version:1,type:"chart",chart:"bar",title:"Files",unit:"file touches",labels:["A","B"],series:[{label:"Files",values:[23,8]}]},
    {version:1,type:"chart",chart:"scatter",title:"Churn",series:[{label:"Files",values:[[23,10000],[8,500]]}]},
    {version:1,type:"infrastructure",title:"Components",layers:[{id:"a",label:"Authors"},{id:"b",label:"Components"}],
      nodes:[{id:"a",label:"Author",layer:"a"},{id:"b",label:"Component A",layer:"b"},{id:"c",label:"Component B",layer:"b"}],
      links:[{from:"a",to:"b",label:"23 files",weight:23},{from:"a",to:"c",label:"8 files",weight:8}]},
    {version:1,type:"timeline",title:"Lifecycle",unit:"days",events:[{id:"a",label:"PR",time:.25,duration:1.5}]}
  ]};
}
const parse=x=>schema.parseWithRepair(JSON.stringify(x));
const error=x=>{try{parse(x);assert.fail("Invalid scene accepted");}catch(e){if(e.code==="ERR_ASSERTION")throw e;return e.message;}};

test("all four slides report independent field paths",()=>{
  const d=deck();
  d.scenes[0].unit="unit length is more than twenty-four characters";
  d.scenes[1].series[0].values[1][1]="not numeric";
  d.scenes[3].unit="a second overlong unit in the timeline".repeat(4);
  const message=error(d);
  for(const path of ["scenes[0].unit","scenes[1].series[0].values[1][1]","scenes[2].links[0].weight","scenes[2].links[1].weight","scenes[3].unit"]){
    assert.ok(message.includes(path),message);
  }
  assert.ok(message.includes("Slide 3"),message);
});
test("only positive finite link styles are scaled, with source and observed values preserved",()=>{
  const d=deck(),original=structuredClone(d);
  assert.throws(()=>schema.normalize(d),/links\[0\].weight/);
  assert.deepEqual(d,original);
  const result=parse(d),corrected=JSON.parse(result.source);
  assert.equal(result.weightRepairs,2);
  assert.equal(corrected.scenes[2].links[0].weight,5);
  assert.equal(corrected.scenes[2].links[1].weight,8/23*5);
  for(const i of [0,1,3])assert.deepEqual(corrected.scenes[i],original.scenes[i]);
  for(let i=0;i<2;i++)assert.equal(corrected.scenes[2].links[i].label,original.scenes[2].links[i].label);
  assert.equal(schema.parseWithRepair(result.source).weightRepairs,0);
  assert.deepEqual(d,original);
  const small=deck();small.scenes[2].links[1].weight=.0001;
  assert.equal(parse(small).scene.scenes[2].links[1].weight,.1);
  for(const weight of [0,-1,"23",null]){
    const bad=deck();bad.scenes[2].links[0].weight=weight;
    assert.match(error(bad),/scenes\[2\].links\[0\].weight/);
  }
  const bad=deck();bad.scenes[2].links[0].to="unknown";
  assert.match(error(bad),/Unknown or identical endpoints/);
  const missing=deck();delete missing.scenes[2].links[1].weight;
  assert.equal(parse(missing).scene.scenes[2].links[1].weight,1);
  assert.match(error({...deck(),scenes:[deck()]}),/Nested presentations/);
});
test("examples and normalized data round-trip without repairs",()=>{
  for(const example of Object.values(window.MayaVizExamples)){
    const n=schema.normalize(example),r=parse(n);
    assert.deepEqual(r.scene,n);
    assert.equal(r.weightRepairs,0);
  }
  const raw=JSON.stringify(deck()).replace("23 files","23\tfiles");
  const r=schema.parseWithRepair(raw);
  assert.equal(r.repairs,1);
  assert.equal(r.weightRepairs,2);
  assert.equal(r.scene.scenes[2].links[0].label,"23\tfiles");
  assert.throws(()=>schema.parseWithRepair(raw.slice(0,-1)),/Invalid JSON/);
});
test("diagnostics are bounded and invalid chart data is rejected",()=>{
  const bad=deck();
  bad.scenes[0].labels=Array.from({length:60},(_,i)=>"Label "+i);
  bad.scenes[0].series[0].values=Array(60).fill("invalid");
  const message=error(bad);
  assert.equal(message.split("\n").length,41);
  assert.match(message,/more validation errors/);
  const chart={version:1,type:"chart",chart:"pie",title:"Bad share",labels:["a","b"],series:[{label:"Series",values:[1,-1]}]};
  assert.match(error(chart),/nonnegative/);
  assert.match(error({...chart,series:[{label:"Series",values:[0,0]}]}),/positive total/);
});
test("GIF speed, duration, sample and export limits",async()=>{
  const gif=window.MayaVizGif;
  for(const [speed,expected] of [[2,100],[.5,400]]){
    const plan=gif.plan(2,speed);
    assert.equal(plan.total,expected);
    let delay=0;
    for(let i=0;i<plan.frames;i++){
      const sample=plan.sample(i);
      assert.ok(sample.delay>0);
      assert.ok(sample.elapsed<2);
      delay+=sample.delay;
    }
    assert.equal(delay,expected);
    const enc=new gif.Encoder(8,8);
    const rgba=new Uint8Array(8*8*4);
    for(let i=0;i<plan.frames;i++){
      rgba.fill(i%2?255:0);
      enc.frame(rgba,plan.sample(i).delay);
    }
    const bytes=new Uint8Array(await enc.finish().arrayBuffer());
    assert.equal(Buffer.from(bytes.slice(0,6)).toString(),"GIF89a");
    assert.equal(bytes.at(-1),0x3b);
  }
  const long=gif.plan(1000,.25);
  assert.equal(long.frames,160);
  assert.equal(long.total,6400);
  assert.equal(long.clipped,true);
  assert.throws(()=>new gif.Encoder(801,20));
});
test("GIF orbit is fixed and data playback is independent at every speed",()=>{
  const gif=window.MayaVizGif,turn=2*Math.PI;
  const fixedOrbit=gif.plan(16,1,{orbit:true});
  assert.equal(gif.orbitAngle(16),turn);
  assert.equal(gif.orbitAngle(8),Math.PI);
  for(const speed of [.25,.5,1,2,4]){
    const plan=gif.plan(16,speed,{orbit:true});
    const fixed=gif.plan(16,speed);
    assert.equal(plan.total,1600);
    assert.equal(plan.frames,160);
    assert.equal(fixed.total,1600/speed);
    assert.equal(plan.sample(0).azimuthOffset,0);
    let time=0;
    for(let i=0;i<plan.frames;i++){
      const sample=plan.sample(i),reference=fixedOrbit.sample(i);
      assert.equal(sample.azimuthOffset,reference.azimuthOffset);
      assert.equal(sample.delay,reference.delay);
      assert.equal(sample.played,time/100*speed);
      assert.equal(sample.elapsed,sample.played%16);
      assert.ok(Math.abs(sample.azimuthOffset-turn*time/plan.total)<1e-12);
      assert.ok(sample.azimuthOffset<turn);
      time+=sample.delay;
      // The final angular step lands on the first view at loop restart.
      const next=i+1===plan.frames?turn:plan.sample(i+1).azimuthOffset;
      assert.ok(Math.abs(next-sample.azimuthOffset-turn*sample.delay/plan.total)<1e-12);
    }
    assert.equal(time,plan.total);
    assert.equal(plan.clipped,false);
    for(let i=0;i<fixed.frames;i++){
      const sample=fixed.sample(i);
      assert.equal(sample.azimuthOffset,0);
      assert.equal(sample.elapsed,sample.played);
    }
  }
  assert.equal(gif.plan(16,4,{orbit:true}).sample(40).elapsed,0);
  assert.equal(gif.plan(16,.25,{orbit:true}).sample(80).elapsed,2);
});

test("mislabelled scenes are recognized only with a validated signature",()=>{
  const scene={type:"infrastructure",title:"Network",layers:[{id:"a",label:"LAN"}],
    nodes:[{id:"n",label:"Server",layer:"a"}],links:[]};
  const text=JSON.stringify(scene);
  assert.equal(schema.recognize(text),true);
  const fixed=schema.parseWithRepair(text);
  assert.equal(fixed.schemaRepairs,1);
  assert.equal(fixed.scene.version,1);
  assert.equal(JSON.parse(fixed.source).nodes[0].label,"Server");
  for(const bad of [{type:"chart",title:"Regular configuration"},{...scene,version:2},{...scene,config:true},
    {...scene,links:[{from:"n",to:"missing"}]},{type:"vector",title:"Ordinary JSON",points:[]}])
    assert.equal(schema.recognize(JSON.stringify(bad)),false);
  assert.equal(schema.recognize(text.slice(0,-1)),false);
  const trailing=JSON.stringify({...scene,version:"1",title:"comma, } stays"}).slice(0,-1)+",}";
  assert.equal(schema.recognize(trailing),true);
  const repaired=schema.parseWithRepair(trailing);
  assert.equal(repaired.commaRepairs,1);
  assert.equal(repaired.schemaRepairs,1);
  assert.equal(repaired.scene.title,"comma, } stays");
  assert.throws(()=>schema.parseWithRepair(text.replace('"links":[]','"links":[,]')), /Invalid JSON/);
});

test("Qdrant animation matches actual vectors in full dimensions",()=>{
  const q=schema.normalize(window.MayaVizExamples.qdrant);
  assert.equal(q.queries.length,6);
  assert.equal(q.points.length,1080);
  for(const query of q.queries){
    const matches=schema.nearest(q.points,query.position,query.k);
    assert.equal(matches.length,5);
    assert.ok(matches.every((m,i)=>!i||matches[i-1].distance<=m.distance));
    assert.ok(q.points.every(p=>Math.hypot(...p.position.map((n,i)=>n-query.position[i]))>=matches[0].distance));
  }
  const points=[{id:"a",position:[0,0,0,5]},{id:"b",position:[1,0,0,0]}];
  assert.equal(schema.nearest(points,[0,0,0,0],1)[0].point.id,"b");
  for(const changes of [{k:2.5},{k:100},{position:[0,0,0]}]){
    const bad=structuredClone(q);Object.assign(bad.queries[0],changes);
    assert.throws(()=>schema.normalize(bad),/queries\[0\]/);
  }
});

test("timeline draws readable, non-overlapping numeric ticks and keeps event hit targets",()=>{
  require("../maya_app/web/viz-renderers.js");
  const labels=[];
  const ctx=new Proxy({measureText:t=>({width:String(t).length*6}),fillText(t,x,y){labels.push({t,x,y,align:this.textAlign});}},
    {get:(o,k)=>k in o?o[k]:(()=>{})});
  const r=Object.create(window.MayaVizRenderer.prototype);
  Object.assign(r,{c:ctx,w:320,h:300,hits:[],data:schema.normalize({version:1,type:"timeline",title:"Short trace",
    unit:"milliseconds after processing began",events:[{id:"a",label:"First operation",time:0,duration:.01},
      {id:"b",label:"Second operation",time:.02,duration:.01},{id:"c",label:"Done",time:.04}]})});
  r.drawTimeline({progress:.5});
  const ticks=labels.filter(l=>l.y===46).map(l=>({...l,left:l.x-(l.align==="right"?l.t.length*6:l.align==="center"?l.t.length*3:0)}));
  assert.ok(ticks.length>=2);
  assert.ok(ticks.every((l,i)=>i===0||l.left>=ticks[i-1].left+ticks[i-1].t.length*6+8));
  assert.equal(r.hits.length,3);
  assert.equal(labels.filter(l=>l.t.includes("milliseconds")).length,1);
  assert.ok(ticks.every(l=>!l.t.includes("milliseconds")));
});

test("query playback visits every query and preserves the final return frame",()=>{
  const r=Object.create(window.MayaVizRenderer.prototype);
  r.queries=[{id:"a"},{id:"b"},{id:"c"}];
  assert.deepEqual(r.queryFrame({progress:0}),{query:r.queries[0],phase:0});
  assert.deepEqual(r.queryFrame({progress:.5}),{query:r.queries[1],phase:.5});
  assert.deepEqual(r.queryFrame({progress:1}),{query:r.queries[2],phase:1});
});
