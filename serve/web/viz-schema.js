/* Maya Visualization Studio v1 — declarative, bounded scene data, never code. */
(() => {
  "use strict";
  const palette = ["#37d7c5", "#76a5ff", "#ba92ff", "#f5b96e", "#ef789d", "#8bdf9a"];
  const types = ["graph", "scene", "vector", "timeline", "infrastructure", "inference", "presentation", "chart"];
  const chartTypes = ["bar","line","scatter","histogram","heatmap","pie","donut","box"];
  const limits = {chartSeries:8, chartValues:1200, chartLabels:60, source: 600000, nodes: 96, links: 240, points: 6000, clusters: 12, events: 120, scenes: 12};
  const fail = msg => { throw new Error(msg); };
  const obj = (v, at) => v && typeof v === "object" && !Array.isArray(v) ? v : fail(at + " must be an object.");
  const arr = (v, n, at, min = 0) => Array.isArray(v) && v.length >= min && v.length <= n ? v : fail(at + " must contain " + min + "–" + n + " items.");
  const str = (v, at, max = 100, fallback) => (v === undefined || v === "" && fallback === "") && fallback !== undefined ? fallback :
    typeof v === "string" && v.length <= max && v.trim() ? v.trim() : fail(at + " must be a non-empty string (max " + max + ").");
  const num = (v, at, min = -10000, max = 10000, fallback) => v === undefined && fallback !== undefined ? fallback :
    typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : fail(at + " must be a number within " + min + "–" + max + ".");
  const color = (v, fallback, at) => v === undefined ? fallback : typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fail(at + " must be a #RRGGBB color.");
  const id = (v, at) => typeof v === "string" && /^[A-Za-z0-9_-]{1,48}$/.test(v) ? v : fail(at + " must be an identifier (letters, digits, _ or -).");
  function unique(items, at) {
    const ids = new Set();
    for (const item of items) { if (ids.has(item.id)) fail(at + ": duplicate id " + item.id); ids.add(item.id); }
    return ids;
  }
  function coord(v, dim, at) {
    if (!Array.isArray(v) || v.length !== dim) fail(at + " must have " + dim + " coordinates.");
    return v.map((x,i) => num(x, at + "[" + i + "]", -1000, 1000));
  }
  function normalize(raw, depth = 0) {
    const s = obj(raw,"Scene");
    if (s.version !== 1) fail("Scene version must be 1.");
    if (!types.includes(s.type)) fail("Unknown scene type. Use " + types.join(", ") + ".");
    const out = {version:1, type:s.type, title:str(s.title,"title",100), description:str(s.description,"description",500,""),
      origin: ["example","provided","recorded"].includes(s.origin) ? s.origin : "provided"};
    if (s.type === "presentation") {
      if (depth) fail("Nested presentations are not supported.");
      out.scenes = arr(s.scenes,limits.scenes,"scenes",1).map(x=>normalize(x,depth+1));
      return out;
    }
    if (s.type === "chart") return normalizeChart(s,out);
    if (s.type === "vector") {
      out.dimensions = num(s.dimensions,"dimensions",3,4,3);
      if (![3,4].includes(out.dimensions)) fail("dimensions must be 3 or 4.");
      out.clusters = arr(s.clusters,limits.clusters,"clusters",1).map((c,i) => {
        c=obj(c,"cluster");
        return {id:id(c.id,"cluster.id"),label:str(c.label,"cluster.label"),color:color(c.color,palette[i%palette.length],"cluster.color"),
          description:str(c.description,"cluster.description",300,"")};
      });
      const clusters=unique(out.clusters,"clusters");
      out.points=arr(s.points,limits.points,"points",1).map((p,i)=>{
        p=obj(p,"point");
        if (!clusters.has(p.cluster)) fail("Point " + i + " has an unknown cluster.");
        return {id:id(p.id,"point.id"),cluster:p.cluster,position:coord(p.position,out.dimensions,"point.position"),label:str(p.label,"point.label",100,"")};
      });
      const pointIds=unique(out.points,"points");
      out.links=normalizeLinks(s.links,pointIds);
      return out;
    }
    if (s.type === "timeline") {
      out.unit=str(s.unit,"unit",24,"s");
      out.events=arr(s.events,limits.events,"events",1).map((e,i)=>{
        e=obj(e,"event");
        return {id:id(e.id,"event.id"),label:str(e.label,"event.label"),time:num(e.time,"event.time",0,1e9),
          duration:num(e.duration,"event.duration",0,1e9,0),lane:str(e.lane,"event.lane",48,"Events"),color:color(e.color,palette[i%palette.length],"event.color"),
          description:str(e.description,"event.description",500,"")};
      }).sort((a,b)=>a.time-b.time);
      unique(out.events,"events");
      if(new Set(out.events.map(e=>e.lane)).size>16)fail("Timeline supports at most 16 lanes.");
      return out;
    }
    const layers=arr(s.layers===undefined?[]:s.layers,12,"layers").map((l,i)=>{
      l=obj(l,"layer");
      return {id:id(l.id,"layer.id"),label:str(l.label,"layer.label"),color:color(l.color,palette[i%palette.length],"layer.color")};
    });
    const layerIds=unique(layers,"layers");out.layers=layers;
    out.nodes=arr(s.nodes,limits.nodes,"nodes",1).map((n,i)=>{
      n=obj(n,"node");
      if(n.layer!==undefined&&!layerIds.has(n.layer))fail("Unknown layer on node " + i);
      const node={id:id(n.id,"node.id"),label:str(n.label,"node.label"),description:str(n.description,"node.description",500,""),
        color:color(n.color,palette[i%palette.length],"node.color"),kind:str(n.kind,"node.kind",40,"Node")};
      if(n.layer!==undefined)node.layer=n.layer;
      if(n.position!==undefined)node.position=coord(n.position,s.type==="graph"?2:3,"node.position");
      if(n.value!==undefined)node.value=str(n.value,"node.value",80);
      if(n.candidates!==undefined)node.candidates=arr(n.candidates,20,"candidates",1).map(c=>{
        c=obj(c,"candidate");return {label:str(c.label,"candidate.label",80),probability:num(c.probability,"candidate.probability",0,1)};
      });
      if(n.calculation!==undefined){
        if(n.candidates!==undefined)fail("Use either calculation or candidates on a node, not both.");
        const calc=obj(n.calculation,"calculation");
        const input=arr(calc.input,32,"calculation.input",1).map(v=>num(v,"input element",-100,100));
        const weights=arr(calc.weights,20,"calculation.weights",1).map(row=>{
          row=obj(row,"weight row");return {label:str(row.label,"weight label",80),values:coord(row.values,input.length,"weight values"),bias:num(row.bias,"bias",-100,100,0)};
        });
        const temperature=num(calc.temperature,"temperature",.01,10,1);
        node.calculation={input,weights,temperature};
      }
      return node;
    });
    const nodeIds=unique(out.nodes,"nodes");
    out.links=normalizeLinks(s.links,nodeIds);
    return out;
  }
  // Raw numeric data only: calculations and display coordinates are owned by the renderer.
  function normalizeChart(s,out){
    const kind=s.chart;
    if(!chartTypes.includes(kind))fail("chart must be one of "+chartTypes.join(", ")+".");
    out.chart=kind;
    out.xLabel=str(s.xLabel,"xLabel",80,"");out.yLabel=str(s.yLabel,"yLabel",80,"");
    out.unit=str(s.unit,"unit",24,"");
    const categories=["bar","line","heatmap","pie","donut"].includes(kind);
    const single=["histogram","pie","donut"].includes(kind);
    const cap=["pie","donut"].includes(kind)?12:kind==="heatmap"?40:limits.chartLabels;
    if(categories){
      out.labels=arr(s.labels,cap,"labels",1).map((v,i)=>str(v,"labels["+i+"]",80));
      if(new Set(out.labels).size!==out.labels.length)fail("Chart labels must be unique.");
    }
    const rowCap=kind==="heatmap"?24:limits.chartSeries;
    let count=0;
    const value=(v,at)=>num(v,at,-1e12,1e12);
    out.series=arr(s.series,single?1:rowCap,"series",1).map((a,i)=>{
      a=obj(a,"series["+i+"]");
      const label=str(a.label,"series.label",80);
      const values=arr(a.values,categories?out.labels.length:limits.chartValues,"series.values",categories?out.labels.length:1);
      count+=values.length;
      if(count>limits.chartValues)fail("Chart supports at most "+limits.chartValues+" values or points.");
      return {label,color:color(a.color,[...palette,"#a3cde7","#ec9c78"][i%8],"series.color"),
        values:values.map((v,j)=>kind==="scatter"
          ?arr(v,2,"scatter point",2).map((x,k)=>value(x,"point["+j+"]["+k+"]"))
          :value(v,"series.values["+j+"]"))};
    });
    if(new Set(out.series.map(a=>a.label)).size!==out.series.length)fail("Chart series labels must be unique.");
    if(kind==="pie"||kind==="donut"){
      const values=out.series[0].values;
      if(values.some(v=>v<0)||!values.some(v=>v>0))fail("Pie and donut need nonnegative values with a positive total.");
    }
    if(kind==="histogram"){
      out.bins=num(s.bins,"bins",1,50,Math.min(50,Math.ceil(Math.sqrt(count))));
      if(!Number.isInteger(out.bins))fail("bins must be an integer.");
    }
    return out;
  }
  function normalizeLinks(links,nodeIds){
    return arr(links===undefined?[]:links,limits.links,"links").map((l,i)=>{
      l=obj(l,"link");
      if(!nodeIds.has(l.from)||!nodeIds.has(l.to)||l.from===l.to)fail("Unknown or identical endpoints on link " + i);
      return {from:l.from,to:l.to,label:str(l.label,"link.label",100,""),color:color(l.color,"#6584a4","link.color"),
        weight:num(l.weight,"link.weight",0.1,5,1)};
    });
  }
  // Repair only literal control characters inside JSON strings. Never guess
  // missing quotes, delimiters, endpoints or other model-generated data.
  function parseWithRepair(source) {
    if(typeof source!=="string"||source.length>limits.source)fail("Scene source is too large (600 KB limit).");
    let raw,repairs=0,text=source;
    try{raw=JSON.parse(source);}catch(original){
      let quoted=false,escaped=false,parts=[],start=0;
      for(let i=0;i<source.length;i++){
        const ch=source[i];
        if(escaped){escaped=false;continue;}
        if(quoted&&ch==="\\"){escaped=true;continue;}
        if(ch==='"'){quoted=!quoted;continue;}
        if(quoted&&ch.charCodeAt(0)<32){
          parts.push(source.slice(start,i),JSON.stringify(ch).slice(1,-1));
          start=i+1;repairs++;
        }
      }
      if(!repairs)fail("Invalid JSON: "+original.message);
      text=parts.join("")+source.slice(start);
      if(text.length>limits.source)fail("Repaired source is too large.");
      try{raw=JSON.parse(text);}catch(e){fail("Invalid JSON: "+e.message);}
    }
    return {scene:normalize(raw),source:text,repairs};
  }
  function parse(source){return parseWithRepair(source).scene;}
  // Stable softmax of actual dot products; no pretend model execution.
  function calculate(calc){
    const rows=calc.weights.map(row=>{const products=row.values.map((w,i)=>w*calc.input[i]);const logit=products.reduce((a,b)=>a+b,row.bias);return {...row,products,logit};});
    const max=Math.max(...rows.map(r=>r.logit/calc.temperature));
    const normalizer=rows.reduce((sum,r)=>sum+Math.exp(r.logit/calc.temperature-max),0);
    return rows.map(r=>({...r,probability:Math.exp(r.logit/calc.temperature-max)/normalizer})).sort((a,b)=>b.probability-a.probability);
  }
  window.MayaVizSchema = Object.freeze({parse,parseWithRepair,normalize,calculate,types,chartTypes,limits,palette});
})();
