// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
/* Maya Visualization Studio v1 — declarative, bounded scene data, never code. */
(() => {
  "use strict";
  const palette = ["#37d7c5", "#76a5ff", "#ba92ff", "#f5b96e", "#ef789d", "#8bdf9a"];
  const types = ["graph", "scene", "vector", "timeline", "infrastructure", "inference", "presentation", "chart"];
  const chartTypes = ["bar","line","scatter","histogram","heatmap","pie","donut","box"];
  const limits = {chartSeries:8, chartValues:1200, chartLabels:60, source: 600000, nodes: 96, links: 240, points: 6000, clusters: 12, events: 120, scenes: 12, queries: 12};
  const fail = msg => { throw new Error(msg); };
  // Collect independent schema violations without exposing any partially normalized scene.
  // Bound the diagnostics as well as the data. Paths are zero-based JSON array indexes.
  function normalize(raw) {
    const errors=[];
    let errorCount=0;
    const report=(at,msg)=>{
      errorCount++;
      if(errors.length<40)errors.push(at+": "+msg);
    };
    const obj=(v,at)=>{
      if(v&&typeof v==="object"&&!Array.isArray(v))return v;
      report(at,"must be an object.");return null;
    };
    const arr=(v,n,at,min=0)=>{
      if(Array.isArray(v)&&v.length>=min&&v.length<=n)return v;
      report(at,"must contain "+min+"–"+n+" items.");return [];
    };
    const str=(v,at,max=100,fallback)=>{
      if((v===undefined||v===""&&fallback==="")&&fallback!==undefined)return fallback;
      if(typeof v==="string"&&v.length<=max&&v.trim())return v.trim();
      report(at,"must be a non-empty string (max "+max+").");return fallback??"";
    };
    const num=(v,at,min=-10000,max=10000,fallback)=>{
      if(v===undefined&&fallback!==undefined)return fallback;
      if(typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max)return v;
      report(at,"must be a number within "+min+"–"+max+".");return fallback??min;
    };
    const color=(v,fallback,at)=>{
      if(v===undefined)return fallback;
      if(typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v))return v;
      report(at,"must be a #RRGGBB color.");return fallback;
    };
    const id=(v,at)=>{
      if(typeof v==="string"&&/^[A-Za-z0-9_-]{1,48}$/.test(v))return v;
      report(at,"must be an identifier (1–48 letters, digits, _ or -).");return null;
    };
    function unique(items,at){
      const ids=new Set();
      for(const item of items){
        if(item.id===null)continue;
        if(ids.has(item.id))report(at,"duplicate id "+item.id);
        ids.add(item.id);
      }
      return ids;
    }
    function coord(v,dim,at){
      if(!Array.isArray(v)||v.length!==dim){report(at,"must have "+dim+" coordinates.");return [];}
      return v.map((x,i)=>num(x,at+"["+i+"]",-1000,1000));
    }
    function objects(v,n,at,min,fn){
      return arr(v,n,at,min).flatMap((item,i)=>{
        const path=at+"["+i+"]",value=obj(item,path);
        return value?[fn(value,path,i)]:[];
      });
    }
    function scene(raw,depth=0,path=""){
      const at=key=>path+key, s=obj(raw,path?path.slice(0,-1):"Scene");
      if(!s)return null;
      if(s.version!==1)report(at("version"),"Scene version must be 1.");
      if(!types.includes(s.type)){report(at("type"),"Unknown scene type. Use "+types.join(", ")+".");return null;}
      const out={version:1,type:s.type,title:str(s.title,at("title"),100),description:str(s.description,at("description"),500,""),
        origin:["example","provided","recorded"].includes(s.origin)?s.origin:"provided"};
      if(s.type==="presentation"){
        if(depth){report(at("type"),"Nested presentations are not supported.");return null;}
        out.scenes=arr(s.scenes,limits.scenes,at("scenes"),1).map((x,i)=>scene(x,depth+1,"Slide "+(i+1)+" · scenes["+i+"]."));
        return out;
      }
      if(s.type==="chart")return normalizeChart(s,out,path);
      if(s.type==="vector"){
        const dim=num(s.dimensions,at("dimensions"),3,4,3);
        if(![3,4].includes(dim))report(at("dimensions"),"must be 3 or 4.");
        out.dimensions=[3,4].includes(dim)?dim:3;
        out.clusters=objects(s.clusters,limits.clusters,at("clusters"),1,(c,p,i)=>({
          id:id(c.id,p+".id"),label:str(c.label,p+".label"),color:color(c.color,palette[i%palette.length],p+".color"),
          description:str(c.description,p+".description",300,"")}));
        const clusters=unique(out.clusters,at("clusters"));
        out.points=objects(s.points,limits.points,at("points"),1,(p,k)=>{
          if(!clusters.has(p.cluster))report(k+".cluster","unknown cluster.");
          return {id:id(p.id,k+".id"),cluster:p.cluster,position:coord(p.position,out.dimensions,k+".position"),label:str(p.label,k+".label",100,"")};
        });
        const pointIds=unique(out.points,at("points"));
        out.links=normalizeLinks(s.links,pointIds,at("links"));
        out.queries=objects(s.queries===undefined?[]:s.queries,limits.queries,at("queries"),0,(q,p)=>{
          const k=num(q.k,p+".k",1,8,5);
          if(!Number.isInteger(k))report(p+".k","must be an integer.");
          return {id:id(q.id,p+".id"),label:str(q.label,p+".label"),position:coord(q.position,out.dimensions,p+".position"),k};
        });
        unique(out.queries,at("queries"));
        return out;
      }
      if(s.type==="timeline"){
        out.unit=str(s.unit,at("unit"),80,"s");
        out.events=objects(s.events,limits.events,at("events"),1,(e,p,i)=>({
          id:id(e.id,p+".id"),label:str(e.label,p+".label"),time:num(e.time,p+".time",0,1e9),
          duration:num(e.duration,p+".duration",0,1e9,0),lane:str(e.lane,p+".lane",48,"Events"),
          color:color(e.color,palette[i%palette.length],p+".color"),description:str(e.description,p+".description",500,"")
        })).sort((a,b)=>a.time-b.time);
        unique(out.events,at("events"));
        if(new Set(out.events.map(e=>e.lane)).size>16)report(at("events"),"Timeline supports at most 16 lanes.");
        return out;
      }
      const layers=objects(s.layers===undefined?[]:s.layers,12,at("layers"),0,(l,p,i)=>({
        id:id(l.id,p+".id"),label:str(l.label,p+".label"),color:color(l.color,palette[i%palette.length],p+".color")}));
      const layerIds=unique(layers,at("layers"));out.layers=layers;
      out.nodes=objects(s.nodes,limits.nodes,at("nodes"),1,(n,p,i)=>{
        if(n.layer!==undefined&&!layerIds.has(n.layer))report(p+".layer","unknown layer.");
        const node={id:id(n.id,p+".id"),label:str(n.label,p+".label"),description:str(n.description,p+".description",500,""),
          color:color(n.color,palette[i%palette.length],p+".color"),kind:str(n.kind,p+".kind",40,"Node")};
        if(n.layer!==undefined)node.layer=n.layer;
        if(n.position!==undefined)node.position=coord(n.position,s.type==="graph"?2:3,p+".position");
        if(n.value!==undefined)node.value=str(n.value,p+".value",80);
        if(n.candidates!==undefined)node.candidates=objects(n.candidates,20,p+".candidates",1,(c,k)=>({
          label:str(c.label,k+".label",80),probability:num(c.probability,k+".probability",0,1)}));
        if(n.calculation!==undefined){
          if(n.candidates!==undefined)report(p+".calculation","Use either calculation or candidates on a node, not both.");
          const calc=obj(n.calculation,p+".calculation");
          if(calc){
            const input=arr(calc.input,32,p+".calculation.input",1).map((v,j)=>num(v,p+".calculation.input["+j+"]",-100,100));
            const weights=objects(calc.weights,20,p+".calculation.weights",1,(row,k)=>({
              label:str(row.label,k+".label",80),values:coord(row.values,input.length,k+".values"),bias:num(row.bias,k+".bias",-100,100,0)}));
            const temperature=num(calc.temperature,p+".calculation.temperature",.01,10,1);
            node.calculation={input,weights,temperature};
          }
        }
        return node;
      });
      const nodeIds=unique(out.nodes,at("nodes"));
      out.links=normalizeLinks(s.links,nodeIds,at("links"));
      return out;
    }
    // Raw numeric chart data remains strict; no guessing or rescaling observations.
    function normalizeChart(s,out,path){
      const at=key=>path+key,kind=s.chart;
      if(!chartTypes.includes(kind)){report(at("chart"),"must be one of "+chartTypes.join(", ")+".");return out;}
      out.chart=kind;
      out.xLabel=str(s.xLabel,at("xLabel"),80,"");out.yLabel=str(s.yLabel,at("yLabel"),80,"");
      out.unit=str(s.unit,at("unit"),24,"");
      const categories=["bar","line","heatmap","pie","donut"].includes(kind);
      const single=["histogram","pie","donut"].includes(kind);
      const cap=["pie","donut"].includes(kind)?12:kind==="heatmap"?40:limits.chartLabels;
      if(categories){
        out.labels=arr(s.labels,cap,at("labels"),1).map((v,i)=>str(v,at("labels["+i+"]"),80));
        if(new Set(out.labels).size!==out.labels.length)report(at("labels"),"Chart labels must be unique.");
      }
      const rowCap=kind==="heatmap"?24:limits.chartSeries;
      let count=0;
      const value=(v,at)=>num(v,at,-1e12,1e12);
      out.series=objects(s.series,single?1:rowCap,at("series"),1,(a,p,i)=>{
        const label=str(a.label,p+".label",80);
        const values=arr(a.values,categories?out.labels.length:limits.chartValues,p+".values",categories?out.labels.length:1);
        count+=values.length;
        // Do not process excess chart data even when gathering diagnostics.
        if(count>limits.chartValues){report(at("series"),"Chart supports at most "+limits.chartValues+" values or points.");return {label,values:[]};}
        return {label,color:color(a.color,[...palette,"#a3cde7","#ec9c78"][i%8],p+".color"),
          values:values.map((v,j)=>kind==="scatter"
            ?arr(v,2,p+".values["+j+"]",2).map((x,k)=>value(x,p+".values["+j+"]["+k+"]"))
            :value(v,p+".values["+j+"]"))};
      });
      if(new Set(out.series.map(a=>a.label)).size!==out.series.length)report(at("series"),"Chart series labels must be unique.");
      if((kind==="pie"||kind==="donut")&&out.series.length){
        const values=out.series[0].values;
        if(values.some(v=>v<0)||!values.some(v=>v>0))report(at("series[0].values"),"Pie and donut need nonnegative values with a positive total.");
      }
      if(kind==="histogram"){
        out.bins=num(s.bins,at("bins"),1,50,Math.min(50,Math.ceil(Math.sqrt(count))));
        if(!Number.isInteger(out.bins))report(at("bins"),"must be an integer.");
      }
      return out;
    }
    function normalizeLinks(links,nodeIds,at){
      return objects(links===undefined?[]:links,limits.links,at,0,(l,p)=>{
        if(!nodeIds.has(l.from)||!nodeIds.has(l.to)||l.from===l.to)report(p,"Unknown or identical endpoints.");
        return {from:l.from,to:l.to,label:str(l.label,p+".label",100,""),color:color(l.color,"#6584a4",p+".color"),
          weight:num(l.weight,p+".weight",0.1,5,1)};
      });
    }
    const result=scene(raw);
    if(errorCount){
      if(errorCount>errors.length)errors.push("… "+(errorCount-errors.length)+" more validation errors.");
      fail(errors.join("\n"));
    }
    return result;
  }
  // Only positive finite explicit link weights can be repaired. Scale the
  // scene's weights together so relative thickness is retained, respecting
  // the minimum visible width. Never modify chart values, labels, endpoints,
  // positions or time coordinates. A full strict validation still follows.
  function repairLinkWeights(raw){
    if(!raw||typeof raw!=="object")return 0;
    const scenes=raw.type==="presentation"?raw.scenes:[raw];
    if(!Array.isArray(scenes)||scenes.length>limits.scenes)return 0;
    let changed=0;
    for(const scene of scenes){
      if(!scene||!["graph","scene","infrastructure","inference","vector"].includes(scene.type)||
        !Array.isArray(scene.links)||scene.links.length>limits.links)continue;
      const links=scene.links.filter(l=>l&&typeof l.weight==="number"&&Number.isFinite(l.weight)&&l.weight>0);
      const max=Math.max(5,...links.map(l=>l.weight));
      for(const link of links){
        const weight=Math.max(.1,max>5?link.weight/max*5:link.weight);
        if(weight!==link.weight){link.weight=weight;changed++;}
      }
    }
    return changed;
  }
  // Recognition is deliberately narrower than explicit maya-viz parsing.
  // A generic JSON block must have an unmistakable scene shape, and no
  // unknown root keys. It is offered for manual rendering only.
  const signatures={
    chart:["chart","series"], graph:["nodes","links"], scene:["nodes","links"],
    infrastructure:["layers","nodes","links"], inference:["nodes","links"],
    vector:["dimensions","clusters","points"], timeline:["events"], presentation:["scenes"]
  };
  const extraKeys={chart:["labels","unit","xLabel","yLabel","bins"],graph:["layers"],scene:["layers"],
    inference:["layers"],vector:["links","queries"],timeline:["unit"]};
  function signature(raw,depth=0){
    if(!raw||typeof raw!=="object"||Array.isArray(raw)||typeof raw.title!=="string"||
      !Object.hasOwn(signatures,raw.type)||depth>1)return false;
    const keys=signatures[raw.type];
    if(!keys.every(k=>Object.hasOwn(raw,k)))return false;
    if(!Object.keys(raw).every(k=>["type","version","id","title","description","origin",...keys,...(extraKeys[raw.type]||[])].includes(k)))return false;
    if(raw.type==="presentation")return depth===0&&Array.isArray(raw.scenes)&&raw.scenes.length<=limits.scenes&&raw.scenes.every(x=>signature(x,depth+1));
    return true;
  }
  function repairVersions(raw){
    if(!signature(raw))return 0;
    let count=0;
    for(const s of [raw,...(raw.type==="presentation"?raw.scenes:[])]){
      if(!Object.hasOwn(s,"version")||s.version==="1"){s.version=1;count++;}
    }
    return count;
  }
  // Repair only literal control characters, unambiguous trailing commas and
  // the known version marker. Never guess missing syntax or observed data.
  function parseWithRepair(source,recognition=false) {
    if(typeof source!=="string"||source.length>limits.source)fail("Scene source is too large (600 KB limit).");
    let raw,repairs=0,commaRepairs=0,text=source;
    try{raw=JSON.parse(source);}catch(original){
      let quoted=false,escaped=false,parts=[],start=0,previous="";
      for(let i=0;i<source.length;i++){
        const ch=source[i];
        if(escaped){escaped=false;continue;}
        if(quoted&&ch==="\\"){escaped=true;continue;}
        if(ch==='"'){quoted=!quoted;if(!quoted)previous='"';continue;}
        if(quoted&&ch.charCodeAt(0)<32){
          parts.push(source.slice(start,i),JSON.stringify(ch).slice(1,-1));
          start=i+1;repairs++;
        }else if(!quoted){
          if(ch===","&&previous&&!["[","{",",",":"].includes(previous)){
            let j=i+1;while(j<source.length&&/\s/.test(source[j]))j++;
            if(source[j]==="]"||source[j]==="}"){parts.push(source.slice(start,i));start=i+1;commaRepairs++;}
          }
          if(!/\s/.test(ch))previous=ch;
        }
      }
      if(!repairs&&!commaRepairs)fail("Invalid JSON: "+original.message);
      text=parts.join("")+source.slice(start);
      if(text.length>limits.source)fail("Repaired source is too large.");
      try{raw=JSON.parse(text);}catch(e){fail("Invalid JSON: "+e.message);}
    }
    if(recognition&&!signature(raw))fail("Not a recognized visualization.");
    const schemaRepairs=repairVersions(raw);
    let scene,weightRepairs=0;
    try{scene=normalize(raw);}
    catch(original){
      weightRepairs=repairLinkWeights(raw);
      if(!weightRepairs)throw original;
      try{scene=normalize(raw);}catch{throw original;}
    }
    if(schemaRepairs||weightRepairs)text=JSON.stringify(raw,null,2);
    if(text.length>limits.source)fail("Repaired source is too large.");
    return {scene,source:text,repairs,commaRepairs,schemaRepairs,weightRepairs};
  }
  function recognize(source){
    if(typeof source!=="string"||!source.trimStart().startsWith("{"))return false;
    try{parseWithRepair(source,true);return true;}catch{return false;}
  }
  // Query matches use full-dimensional Euclidean distance, unaffected by projection.
  function nearest(points,position,k,excludeId){
    return points.filter(p=>p.id!==excludeId).map(point=>({point,distance:Math.hypot(...point.position.map((v,i)=>v-position[i]))}))
      .sort((a,b)=>a.distance-b.distance||(a.point.id<b.point.id?-1:a.point.id>b.point.id?1:0)).slice(0,k);
  }
  function parse(source){return parseWithRepair(source).scene;}
  // Stable softmax of actual dot products; no pretend model execution.
  function calculate(calc){
    const rows=calc.weights.map(row=>{const products=row.values.map((w,i)=>w*calc.input[i]);const logit=products.reduce((a,b)=>a+b,row.bias);return {...row,products,logit};});
    const max=Math.max(...rows.map(r=>r.logit/calc.temperature));
    const normalizer=rows.reduce((sum,r)=>sum+Math.exp(r.logit/calc.temperature-max),0);
    return rows.map(r=>({...r,probability:Math.exp(r.logit/calc.temperature-max)/normalizer})).sort((a,b)=>b.probability-a.probability);
  }
  (globalThis.window||globalThis).MayaVizSchema = Object.freeze({parse,parseWithRepair,recognize,normalize,calculate,nearest,types,chartTypes,limits,palette});
})();
