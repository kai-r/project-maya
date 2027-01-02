// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
/* Studio UI, inside Maya's opaque, network-restricted renderer frame. */
(() => {
  "use strict";
  const {parse,parseWithRepair,normalize,limits}=MayaVizSchema, examples=MayaVizExamples;
  const $=id=>document.getElementById(id);
  // All markup below is static application UI. User/model strings are inserted only with textContent.
  document.body.innerHTML=`
  <div id="studio" class="focused-mode">
    <header class="top">
      <div class="brand"><span class="brand-mark" aria-hidden="true">M</span><div><strong id="workspaceName">Visualization Studio</strong><small>Maya / workspace</small></div></div>
      <div class="doc"><span id="documentName">Untitled scene</span><span id="origin" class="tag">EXAMPLE</span></div>
      <div class="top-actions">
        <div id="exampleActions" class="example-actions" hidden>
          <button id="copyExamplePrompt" type="button" title="Copy this example's prompt to the clipboard">Copy prompt</button>
          <button id="useExamplePrompt" type="button" title="Add this example's prompt to your chat without sending it">Use in chat</button>
        </div>
        <button id="sourceBtn" title="Edit the scene's JSON">Source</button><button id="importBtn" hidden>Import</button><button id="exportJson">JSON</button><button id="exportPng">PNG</button><button id="exportGif" title="Export animated GIF at the selected data speed (Orbit on: fixed 16-second full turn)" hidden>GIF</button><button id="fullscreenBtn" hidden>Full screen</button><button id="presentBtn" class="primary">Present</button><input id="importFile" type="file" accept=".json,application/json" hidden></div>
    </header>
    <div class="workspace">
      <aside class="left pane">
        <div id="libraryHeading" class="section-label" hidden>Scene library</div>
        <nav id="library" aria-label="Scene library" hidden></nav>
        <div id="libraryRule" class="rule" hidden></div>
        <div class="section-label outline-title"><span>Scene outline</span><span id="outlineCount" class="subtle"></span></div>
        <input id="search" type="search" placeholder="Filter outline" aria-label="Filter outline">
        <div id="outline" role="list" aria-label="Scene outline"></div>
        <div class="left-footer"><span class="dot"></span> Local rendering<br><small>No network requests from scenes</small></div>
      </aside>
      <main class="main">
        <div class="scene-title">
          <div><div id="sceneType" class="section-label"></div><h1 id="sceneTitle"></h1><p id="sceneDescription"></p></div>
          <div class="scene-nav" id="slides" hidden><button id="prevSlide" title="Previous scene" aria-label="Previous scene">‹</button><span id="slideCount"></span><button id="nextSlide" title="Next scene" aria-label="Next scene">›</button></div><div id="inlineActions" class="inline-actions" hidden></div>
        </div>
        <div id="viewport" class="viewport" tabindex="0" aria-label="Interactive scene. Drag to rotate or pan, scroll to zoom. Select an object using the scene outline.">
          <canvas id="webgl" aria-hidden="true"></canvas><canvas id="canvas" aria-label="Scene visualization"></canvas>
          <div class="viewport-meta"><span id="viewLabel"></span><span id="renderMode" class="subtle"></span></div>
          <div class="viewtools"><select id="labels" aria-label="Label density" title="Adaptive 3D labels: show more, or only selected and hovered objects"><option value="auto">Labels: Auto</option><option value="more">Labels: More</option><option value="selected">Labels: Focus</option></select><button id="orbit" aria-pressed="false" title="Automatic camera orbit at a fixed speed, independent of animation playback">Orbit</button><button id="zoomIn" aria-label="Zoom in" title="Zoom in">+</button><button id="zoomOut" aria-label="Zoom out" title="Zoom out">−</button><button id="resetView" title="Reset camera">Reset</button><button id="inspectBtn" aria-pressed="false">Inspect</button></div>
          <div id="legend" class="legend"></div>
          <div id="viewHint" class="viewhint"></div>
        </div>
        <div id="fourControls" class="four" hidden><div class="four-label"><span class="dimension">4D</span><span>W projection</span></div><label>Plane <select id="plane" aria-label="Rotation plane"><option value="xw">X–W</option><option value="yw">Y–W</option><option value="zw">Z–W</option></select></label><input id="angle" type="range" min="-180" max="180" step="1" value="0" aria-label="Fourth dimension rotation"><output id="angleValue">0°</output><button id="spin" aria-pressed="false">Spin W</button></div>
        <div class="transport">
          <button id="play" class="play primary" aria-label="Pause animation">Ⅱ</button><span id="timeLabel" class="mono">00.0 s</span><input id="scrub" type="range" min="0" max="1000" value="0" aria-label="Animation position"><label class="speed-label">Speed <select id="speed" aria-label="Animation speed"><option value=".25">0.25×</option><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
        </div>
      </main>
      <aside class="right pane">
        <div class="section-label">Scene information</div><div id="summary" class="summary"></div><div class="rule"></div>
        <div class="section-label inspector-heading">Inspector <button id="inspectClose" aria-label="Close inspector">×</button></div><div id="inspector" aria-live="polite"></div>
      </aside>
    </div>
    <footer class="status"><span id="status" role="status">Ready</span><span id="sceneStats"> </span><span class="subtle">Maya Viz · schema 1</span></footer>
    <section id="sourcePanel" class="source-panel" hidden aria-label="Scene source">
      <div class="source-head"><div><div class="section-label">Declarative scene</div><h2>Edit scene JSON</h2><p>Change fields, then apply. Only the supported scene schema is rendered; no arbitrary scripts execute.</p></div><button id="closeSource" aria-label="Close source">×</button></div>
      <textarea id="sourceText" spellcheck="false" aria-label="Scene JSON"></textarea><div id="sourceError" role="alert"></div>
      <div class="source-actions"><button id="restoreSource">Restore</button><button id="applySource" class="primary">Apply scene</button></div>
    </section>
  </div>`;
  const library=[["graph","Flow graph","2D"],["scene","Spatial scene","3D"],["vector","Vector space","3D / 4D"],["qdrant","Living Qdrant","3D / 4D"],["timeline","Timeline","2D"],["infrastructure","Infrastructure","LAYERS"],["inference","LLM inference","3D"],["presentation","Presentation","DECK"],["bar","Bar chart","CHART"],["line","Line chart","CHART"],["scatter","Scatter plot","CHART"],["histogram","Histogram","CHART"],["heatmap","Heatmap","CHART"],["pie","Pie chart","CHART"],["donut","Donut chart","CHART"],["box","Box plot","CHART"]];
  const r=new MayaVizRenderer($("viewport"),$("webgl"),$("canvas"));
  let doc=null,active=null,page=0,activeKey="graph",source="",customSource="",selection=null,initialReceived=false;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  let st={playing:false,orbit:false,spin:false,angle:0,plane:"xw",labels:"auto",speed:1,elapsed:0,progress:0,delta:0};
  let frameDirty=true,presenting=false,lastTime=0,lastDraw=0,inline=false,exampleMode=false;
  let gifJob=null;
  const write=(id,value)=>{$(id).textContent=value;};
  const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;};
  const notice=message=>write("status",message);
  function appliedNotice(result){
    const details=[];
    if(result.schemaRepairs)details.push("corrected "+result.schemaRepairs+" version marker(s)");
    if(result.commaRepairs)details.push("removed "+result.commaRepairs+" trailing comma(s)");
    if(result.repairs)details.push("escaped "+result.repairs+" control character(s)");
    if(result.weightRepairs)details.push("scaled "+result.weightRepairs+" visual link weight(s)");
    return ["Scene applied",...details].join(" · ");
  }
  const setPressed=(id,on)=>$(id).setAttribute("aria-pressed",String(on));
  const fmt=n=>Number(n.toFixed(3)).toString();
  function safeName(name){return (name.toLowerCase().replace(/[^a-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"")||"maya-scene").slice(0,70);}
  function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function labelText(title,value){const row=el("div","kv");row.append(el("span","",title),el("strong","",value));return row;}
  function renderLibrary(){
    const nav=$("library");nav.replaceChildren();
    $("exampleActions").hidden=!exampleMode||activeKey==="custom";
    // The Settings gallery is the only workspace that can browse examples.
    // Even model-generated scenes marked origin:example are focused documents.
    for(const id of ["libraryHeading","library","libraryRule","importBtn"])$(id).hidden=!exampleMode;
    if(!exampleMode)return;
    const entries=customSource?[["custom","Custom scene","JSON"],...library]:library;
    for(const [key,title,type] of entries){if(key==="bar")nav.append(el("div","library-group","Charts"));const b=el("button","library-item");b.type="button";b.setAttribute("aria-current",String(key===activeKey));
      const icon=el("span","library-icon",({graph:"⌘",scene:"◇",vector:"✥",qdrant:"✥",timeline:"≋",infrastructure:"▱",inference:"◈",presentation:"▤",bar:"▥",line:"⌁",scatter:"⋰",histogram:"▥",heatmap:"▦",pie:"◔",donut:"◉",box:"⊞",custom:"{ }"})[key]);icon.setAttribute("aria-hidden","true");
      const content=el("span","library-copy");content.append(el("strong","",title),el("small","",type));b.append(icon,content);b.addEventListener("click",()=>loadKey(key));nav.append(b);}
  }
  function loadKey(key){
    if(!exampleMode)return;
    try{const text=key==="custom"?customSource:JSON.stringify(examples[key],null,2);setDocument(parse(text),text,key);}
    catch(e){showSourceError(e.message,key==="custom"?customSource:"");}
  }
  function setDocument(next,text,key){
    doc=next;source=text;page=0;activeKey=key;renderLibrary();write("documentName",doc.title);
    $("sourcePanel").hidden=true;$("sourceError").textContent="";
    loadScene();
  }
  function loadScene(){
    cancelGif();
    active=doc.type==="presentation"?doc.scenes[page]:doc;
    r.set(active);selection=null;st.elapsed=0;st.angle=0;st.plane="xw";st.spin=false;st.orbit=false;
    $("angle").value="0";$("plane").value="xw";write("angleValue","0°");setPressed("spin",false);setPressed("orbit",false);
    $("slides").hidden=doc.type!=="presentation";write("slideCount",doc.type==="presentation"?(page+1)+" / "+doc.scenes.length:"");
    $("prevSlide").disabled=page===0;$("nextSlide").disabled=doc.type!=="presentation"||page>=doc.scenes.length-1;
    const isChart=active.type==="chart";
    const chartNames={bar:"Bar chart",line:"Line chart",scatter:"Scatter plot",histogram:"Histogram",heatmap:"Heatmap",pie:"Pie chart",donut:"Donut chart",box:"Box plot"};
    const kind=isChart?chartNames[active.chart]:{graph:"2D graph",scene:"3D spatial scene",vector:active.dimensions+"D vector space",timeline:"Timeline",infrastructure:"Layered infrastructure",inference:"LLM inference"}[active.type];
    write("sceneType",kind);write("sceneTitle",active.title);write("sceneDescription",active.description);write("origin",active.origin.toUpperCase());
    $("origin").title=active.origin==="example"?"Sample data — not a live system":active.origin==="recorded"?"Marked recorded by source; not verified by this viewer":"User/model provided data — not independently verified";
    $("fourControls").hidden=!(active.type==="vector"&&active.dimensions===4);
    $("studio").classList.toggle("chart-mode",isChart);
    document.querySelector(".transport").hidden=isChart;
    $("exportGif").hidden=isChart;
    $("labels").hidden=!r.spatial;$("orbit").hidden=!r.spatial;$("zoomIn").hidden=isChart||active.type==="timeline";$("zoomOut").hidden=isChart||active.type==="timeline";
    $("resetView").hidden=isChart||active.type==="timeline";
    write("viewLabel",isChart?"Data chart":r.spatial?"Perspective · "+(active.type==="vector"&&active.dimensions===4?"XYZ projection":"XYZ"):"Orthographic");
    write("renderMode",r.spatial?(r.glFailed?"Canvas fallback":"WebGL"):"Canvas");
    write("viewHint",isChart?"Select a value to inspect":inline&&active.type!=="timeline"?"Drag to rotate/pan · Ctrl + scroll to zoom":active.type==="timeline"?"Scrub the playhead · select an event":r.spatial?"Drag to orbit · scroll to zoom · select objects":"Drag to pan · scroll to zoom · select nodes");
    buildLegend();renderSummary();$("search").value="";renderOutline();renderInspector();
    if(active.origin==="example"&&active.type==="vector"&&!active.links.length&&!active.queries.length)select(active.points[0]);
    if(active.origin==="example"&&active.type==="inference")select(active.nodes[active.nodes.length-1]);
    notice("Ready");frameDirty=true;
  }
  function buildLegend(){
    const l=$("legend");l.replaceChildren();
    const rows=active.type==="vector"?active.clusters:active.type==="infrastructure"?active.layers:[];
    for(const item of rows){const child=el("span","legend-entry"),dot=el("i","");dot.style.backgroundColor=item.color;child.append(dot,document.createTextNode(item.label));l.append(child);}
    l.hidden=!rows.length;
  }
  function items(){return active.type==="chart"?r.chartModel.items:active.type==="vector"?active.clusters:active.type==="timeline"?active.events:active.nodes;}
  function summaryMetrics(){
    if(active.type==="chart")return [["Series",active.series.length],["Values",active.series.reduce((sum,a)=>sum+a.values.length,0)],...(active.chart==="histogram"?[["Bins",active.bins]]:[])];
    if(active.type==="vector")return [["Vectors",active.points.length.toLocaleString()],["Clusters",active.clusters.length],["Dimensions",active.dimensions],...(active.queries.length?[["Queries",active.queries.length]]:[]),...(active.links.length?[["Provided links",active.links.length]]:[])];
    if(active.type==="timeline")return [["Events",active.events.length],["Lanes",new Set(active.events.map(e=>e.lane)).size],["Duration",fmt(duration())+" "+active.unit]];
    return [["Nodes",active.nodes.length],["Links",active.links.length],...(active.layers.length?[["Layers",active.layers.length]]:[])];
  }
  function renderSummary(){
    const sum=$("summary"),pairs=summaryMetrics();sum.replaceChildren();
    for(const [k,v] of pairs){const b=el("div","metric");b.append(el("span","",k),el("strong","",String(v)));sum.append(b);}
    write("sceneStats",pairs.map(([k,v])=>v+" "+k.toLowerCase()).join(" · "));
  }
  function renderOutline(){
    const out=$("outline");out.replaceChildren();
    if(!active){write("outlineCount","0");return;}
    const q=$("search").value.toLowerCase();
    const all=items().filter(n=>(n.label+" "+(n.kind||n.lane||"")).toLowerCase().includes(q));
    write("outlineCount",String(all.length));
    for(const item of all){
      const b=el("button","outline-item");b.type="button";b.setAttribute("aria-pressed",String(selection?.id===item.id));const dot=el("i","");dot.style.backgroundColor=item.color||"#76a5ff";
      b.append(dot,el("span","",item.label));b.title=item.label;b.addEventListener("click",()=>select(item));out.append(b);
    }
    if(!all.length)out.append(el("p","empty","No matching objects."));
  }
  function select(item){if(!active)return;selection=item;r.setSelection(item);renderOutline();renderInspector();frameDirty=true;}
  function renderInspector(){
    const out=$("inspector");out.replaceChildren();
    if(!selection){out.append(el("p","empty","Select an object or data value to inspect its properties."));return;}
    out.append(el("h3","",selection.label||selection.id),el("div","inspect-id",selection.id));
    if(selection.description)out.append(el("p","inspect-description",selection.description));
    if(active.type==="chart"){
      for(const [k,v] of selection.detail)out.append(labelText(k,v));
    }else if(active.type==="vector"){
      if(selection.position){
        const names=["X","Y","Z","W"];selection.position.forEach((n,i)=>out.append(labelText(names[i],fmt(n))));
        const cl=active.clusters.find(c=>c.id===selection.cluster);out.append(labelText("Cluster",cl.label));
        const supplied=active.links.filter(l=>l.from===selection.id||l.to===selection.id);
        if(supplied.length){out.append(el("h4","","Provided connections"));for(const l of supplied){
          const target=active.points.find(p=>p.id===(l.from===selection.id?l.to:l.from));
          const b=el("button","neighbor");b.append(el("span","",target.label||target.id),el("strong","",l.label||"Link"));b.addEventListener("click",()=>select(target));out.append(b);
        }}
        out.append(el("h4","","Nearest neighbors · "+active.dimensions+"D"),el("small","muted","Calculated Euclidean distances from the supplied coordinates."));
        for(const n of r.neighbors){const button=el("button","neighbor");button.append(el("span","",n.point.label||n.point.id),el("strong","",fmt(n.distance)));button.addEventListener("click",()=>select(n.point));out.append(button);}
      }else{
        const points=active.points.filter(p=>p.cluster===selection.id);out.append(labelText("Points",String(points.length)),labelText("Dimensions",String(active.dimensions)));
        out.append(el("h4","","Sample point"));if(points.length){const b=el("button","neighbor","Inspect "+points[0].id);b.addEventListener("click",()=>select(points[0]));out.append(b);}
      }
    }else if(active.type==="timeline"){
      out.append(labelText("Lane",selection.lane),labelText("Start",fmt(selection.time)+" "+active.unit),labelText("Duration",fmt(selection.duration)+" "+active.unit));
      const b=el("button","inspect-action","Go to event");b.addEventListener("click",()=>{st.elapsed=selection.time;st.playing=false;updatePlay();frameDirty=true;});out.append(b);
    }else{
      out.append(labelText("Kind",selection.kind));if(selection.value!==undefined)out.append(labelText("Value",selection.value));if(selection.layer)out.append(labelText("Layer",active.layers.find(l=>l.id===selection.layer)?.label||selection.layer));
      if(selection.position)selection.position.forEach((n,i)=>out.append(labelText(["X","Y","Z"][i],fmt(n))));
      const computed=selection.calculation?MayaVizSchema.calculate(selection.calculation):null;
      const candidates=selection.candidates||computed;
      if(candidates){
        out.append(el("h4","","Token candidates"));
        for(const item of candidates){const group=el("div","prob");group.append(labelText(item.label,(100*item.probability).toFixed(1)+" %"));const bg=el("div","prob-bg"),bar=el("div","prob-bar");bar.style.width=(100*item.probability)+"%";bg.append(bar);group.append(bg);out.append(group);}
        out.append(el("small","muted",computed?(active.origin==="example"?"Calculated from illustrative weights (not a live model)":"Calculated from provided weights"):(active.origin==="example"?"Illustrative probabilities":"Provided probabilities; source not verified")));
      }
      if(computed){
        const calc=selection.calculation;out.append(el("h4","","LM-head calculation"),labelText("Greedy token",computed[0].label),labelText("Temperature",fmt(calc.temperature)));
        const picker=el("select","calc-picker");picker.setAttribute("aria-label","Weight row");
        for(const row of computed){const opt=el("option","",row.label);opt.value=row.label;picker.append(opt);}out.append(picker);
        const detail=el("div","calc-detail");out.append(detail);
        function drawRow(){const row=computed.find(x=>x.label===picker.value)||computed[0];detail.replaceChildren();let sum=row.bias;detail.append(labelText("Bias",fmt(sum)));
          row.products.forEach((product,i)=>{sum+=product;detail.append(labelText(fmt(calc.input[i])+" × "+fmt(row.values[i]),fmt(product)));});
          detail.append(labelText("Logit",fmt(row.logit)),labelText("Softmax",(100*row.probability).toFixed(2)+" %"));}
        picker.addEventListener("change",drawRow);drawRow();
      }
      const links=active.links.filter(l=>l.from===selection.id||l.to===selection.id);if(links.length){out.append(el("h4","","Connections"));for(const l of links){const target=active.nodes.find(n=>n.id===(l.from===selection.id?l.to:l.from));const b=el("button","neighbor");b.append(el("span","",target.label),el("small","",l.label||"link"));b.addEventListener("click",()=>select(target));out.append(b);}}
    }
  }
  function durationFor(scene){return scene?.type==="timeline"?Math.max(.1,...scene.events.map(e=>e.time+e.duration)):16;}
  function duration(){return durationFor(active);}
  function updatePlay(){write("play",st.playing?"Pause":"Play");$("play").setAttribute("aria-label",st.playing?"Pause animation":"Play animation");}
  function tick(now){
    requestAnimationFrame(tick);if(!active)return;
    const delta=lastTime?Math.min(.1,(now-lastTime)/1000):0;
    // Render at up to 30 FPS; when paused, repaint only for input or resize.
    if(now-lastDraw<30)return;lastTime=now;lastDraw=now;st.delta=delta;
    if(st.playing&&active.type!=="chart"){st.elapsed=(st.elapsed+delta*st.speed)%duration();if(st.spin&&active.dimensions===4){st.angle=((st.angle+delta*22*st.speed+180)%360)-180;$("angle").value=String(Math.round(st.angle));write("angleValue",Math.round(st.angle)+"°");}frameDirty=true;}
    if(!frameDirty)return;
    st.progress=st.elapsed/duration();$("scrub").value=String(Math.round(st.progress*1000));write("timeLabel",st.elapsed.toFixed(1)+" "+(active.type==="timeline"?active.unit:"s"));
    r.draw(st);frameDirty=false;
  }
  function openSource(){if(!doc&&!customSource)return;$("sourceText").value=doc?source:customSource;$("sourceError").textContent="";$("sourcePanel").hidden=false;$("sourceText").focus();}
  function showSourceError(message,text){$("sourceText").value=text;$("sourceError").textContent=message;$("sourcePanel").hidden=false;notice("Scene not applied");}
  function applySource(text){
    try{const result=parseWithRepair(text);customSource=result.source;setDocument(result.scene,result.source,"custom");notice(appliedNotice(result));}
    catch(e){showSourceError(e.message,text);}
  }
  function examplePrompt(action){
    if(exampleMode&&activeKey!=="custom")parent.postMessage({type:"maya-viz-example-prompt",key:activeKey,action},"*");
  }
  $("copyExamplePrompt").addEventListener("click",()=>examplePrompt("copy"));
  $("useExamplePrompt").addEventListener("click",()=>examplePrompt("use"));
  $("sourceBtn").addEventListener("click",openSource);$("closeSource").addEventListener("click",()=>{$("sourcePanel").hidden=true;});
  $("restoreSource").addEventListener("click",()=>{$("sourceText").value=doc?source:customSource;$("sourceError").textContent="";});
  $("applySource").addEventListener("click",()=>applySource($("sourceText").value));
  $("importBtn").addEventListener("click",()=>$("importFile").click());
  $("importFile").addEventListener("change",async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;if(f.size>limits.source*4){notice("Import is too large");return;}try{applySource(await f.text());}catch(err){notice("Import failed: "+err.message);}});
  $("exportJson").addEventListener("click",()=>{if(doc){download(new Blob([JSON.stringify(doc,null,2)],{type:"application/json"}),safeName(doc.title)+".json");notice("JSON export requested");}});
  $("exportPng").addEventListener("click",async()=>{if(!active)return;try{r.draw(st);const blob=await r.png();if(!blob)throw Error("No image");download(blob,safeName(active.title)+".png");notice("PNG export requested");}catch(e){notice("PNG export failed: "+e.message);}});
  function cancelGif(){
    if(!gifJob)return;
    gifJob.cancelled=true;gifJob=null;write("exportGif","GIF");notice("GIF export cancelled");
  }
  $("exportGif").addEventListener("click",async()=>{
    if(gifJob){cancelGif();return;}
    if(!active||active.type==="chart")return;
    const job={cancelled:false},scene=active,speed=st.speed,settings={...st};
    const orbit=r.spatial&&settings.orbit,plan=MayaVizGif.plan(durationFor(scene),speed,{orbit});
    const orbitNote=orbit?" · 360° orbit (16 s)":"";
    gifJob=job;write("exportGif","Cancel GIF");notice("Preparing GIF…"+orbitNote);
    let capture;
    try{
      capture=r.exportRenderer(800);
      const encoder=new MayaVizGif.Encoder(capture.canvas.width,capture.canvas.height);
      const out=document.createElement("canvas"),initialAz=capture.az;
      for(let i=0;i<plan.frames;i++){
        // Yield between frames to keep the chat and cancel button responsive.
        await new Promise(resolve=>setTimeout(resolve,0));
        if(job.cancelled)return;
        const {elapsed,played,delay,azimuthOffset}=plan.sample(i);
        const angle=settings.spin&&scene.dimensions===4?((settings.angle+played*22+180)%360+360)%360-180:settings.angle;
        capture.az=initialAz+azimuthOffset;
        capture.draw({...settings,playing:true,orbit:false,angle,elapsed,progress:elapsed/durationFor(scene),delta:0});
        capture.capture(out);
        encoder.frame(out.getContext("2d").getImageData(0,0,out.width,out.height).data,delay);
        notice("Exporting GIF · "+Math.round((i+1)/plan.frames*100)+"%"+orbitNote);
      }
      if(!job.cancelled){
        download(encoder.finish(),safeName(scene.title)+".gif");
        notice("GIF export requested · "+speed+"× animation"+orbitNote+(plan.clipped?" · first 64 s":""));
      }
    }catch(e){if(!job.cancelled)notice("GIF export failed: "+e.message);}
    finally{capture?.disposeExport();if(gifJob===job){gifJob=null;write("exportGif","GIF");}}
  });
  function present(on){presenting=on; $("fullscreenBtn").hidden=!on; $("studio").classList.remove("show-inspector");setPressed("inspectBtn",false);$("studio").classList.toggle("presenting",on);write("presentBtn",on?"Exit presentation":"Present");$("presentBtn").setAttribute("aria-pressed",String(on));frameDirty=true;}
  $("presentBtn").addEventListener("click",()=>{if(presenting&&document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});present(!presenting);});
  $("fullscreenBtn").addEventListener("click",async()=>{try{if(document.fullscreenElement){await document.exitFullscreen();}else{await document.documentElement.requestFullscreen();}}catch(e){notice("Full screen is not available in this browser.");}});
  function setEmbedded(on){
    $("studio").classList.toggle("embedded",on);
    $("inlineActions").hidden=!on;
    if(on) $("inlineActions").append($("exportPng"),$("exportGif"),$("fullscreenBtn"));
    else $("presentBtn").before($("exportPng"),$("exportGif"),$("fullscreenBtn"));
  }
  document.addEventListener("fullscreenchange",()=>{write("fullscreenBtn",document.fullscreenElement?"Exit full screen":"Full screen");if(inline)setEmbedded(!document.fullscreenElement);});
  $("inspectBtn").addEventListener("click",()=>{const on=$("studio").classList.toggle("show-inspector");setPressed("inspectBtn",on);});
  $("inspectClose").addEventListener("click",()=>{$("studio").classList.remove("show-inspector");setPressed("inspectBtn",false);});
  $("prevSlide").addEventListener("click",()=>{if(page>0){page--;loadScene();}});
  $("nextSlide").addEventListener("click",()=>{if(doc.type==="presentation"&&page<doc.scenes.length-1){page++;loadScene();}});
  $("search").addEventListener("input",renderOutline);
  $("play").addEventListener("click",()=>{st.playing=!st.playing;updatePlay();frameDirty=true;});
  $("labels").addEventListener("change",e=>{st.labels=e.target.value;frameDirty=true;});
  $("speed").addEventListener("change",e=>{st.speed=Number(e.target.value);});
  $("scrub").addEventListener("input",e=>{st.elapsed=Number(e.target.value)/1000*duration();st.playing=false;updatePlay();frameDirty=true;});
  $("orbit").addEventListener("click",()=>{st.orbit=!st.orbit;setPressed("orbit",st.orbit);frameDirty=true;});
  $("angle").addEventListener("input",e=>{st.angle=Number(e.target.value);st.spin=false;setPressed("spin",false);write("angleValue",st.angle+"°");frameDirty=true;});
  $("plane").addEventListener("change",e=>{st.plane=e.target.value;frameDirty=true;});
  $("spin").addEventListener("click",()=>{st.spin=!st.spin;setPressed("spin",st.spin);frameDirty=true;});
  $("zoomIn").addEventListener("click",()=>{r.magnify(1.18);frameDirty=true;});$("zoomOut").addEventListener("click",()=>{r.magnify(1/1.18);frameDirty=true;});
  $("resetView").addEventListener("click",()=>{if(!active)return;r.resetView();st.angle=0;st.spin=false;$("angle").value=0;write("angleValue","0°");setPressed("spin",false);frameDirty=true;});
  const view=$("viewport");let pointer=null;
  view.addEventListener("pointerdown",e=>{if(!active||e.target.closest("button,select")||e.button!==0)return;const rect=view.getBoundingClientRect();pointer={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,item:r.pick(e.clientX-rect.left,e.clientY-rect.top)};view.setPointerCapture(e.pointerId);});
  view.addEventListener("pointermove",e=>{if(!pointer){
    if(active&&e.pointerType==="mouse"){
      const rect=view.getBoundingClientRect(),item=e.target.closest(".viewtools")?null:r.pick(e.clientX-rect.left,e.clientY-rect.top);
      if(item!==r.hover){r.hover=item;frameDirty=true;}
    }return;
  }if(e.pointerId!==pointer.id)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;if(Math.abs(dx)+Math.abs(dy)>2||pointer.moved){pointer.moved=true;r.hover=null;r.drag(dx,dy);st.orbit=false;setPressed("orbit",false);frameDirty=true;pointer.x=e.clientX;pointer.y=e.clientY;}});
  view.addEventListener("pointerup",e=>{if(pointer&&!pointer.moved)select(pointer.item);pointer=null;});
  view.addEventListener("pointerleave",()=>{r.hover=null;frameDirty=true;});
  view.addEventListener("pointercancel",()=>{pointer=null;});view.addEventListener("wheel",e=>{if(!active||["timeline","chart"].includes(active.type)||(inline&&!document.fullscreenElement&&!e.ctrlKey))return;e.preventDefault();r.magnify(Math.exp(-e.deltaY*.001));frameDirty=true;},{passive:false});
  window.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("sourcePanel").hidden){$("sourcePanel").hidden=true;return;}if(e.key==="Escape"&&presenting){present(false);return;}if(/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement?.tagName))return;
    if(e.code==="Space"&&active?.type!=="chart"){e.preventDefault();$("play").click();}
    if(doc?.type==="presentation"&&e.key==="ArrowRight")$("nextSlide").click();
    if(doc?.type==="presentation"&&e.key==="ArrowLeft")$("prevSlide").click();
  });
  new ResizeObserver(()=>{r.resize();frameDirty=true;}).observe(view);
  r.resize();updatePlay();requestAnimationFrame(tick);
  window.addEventListener("message",e=>{
    if(e.source!==parent)return;
    const applyTheme=()=>{
      document.documentElement.dataset.theme=e.data.theme==="light"?"light":"dark";
      document.documentElement.dataset.scheme=e.data.scheme==="violet"?"violet":"default";
    };
    if(e.data?.type==="maya-viz-prompt-result"){if(exampleMode)notice(e.data.copied?"Example prompt copied":"Could not copy prompt — try Use in chat");return;}
    if(e.data?.type==="maya-viz-theme"){if(initialReceived)applyTheme();return;}
    if(e.data?.type!=="maya-viz-open"||initialReceived)return;initialReceived=true;applyTheme();st.playing=e.data.autoplay===true&&!reduced;updatePlay();
    inline=e.data.inline===true;exampleMode=e.data.examples===true&&!inline&&typeof e.data.source!=="string";
    $("studio").classList.toggle("focused-mode",!exampleMode);
    $("studio").classList.toggle("examples-mode",exampleMode);
    if(exampleMode){write("workspaceName","Viz Examples");loadKey("graph");}
    if(inline){setEmbedded(true);$("fullscreenBtn").hidden=false;write("viewHint","Drag to rotate · Ctrl + scroll to zoom");}
    if(typeof e.data.source==="string"){
      customSource=e.data.source;renderLibrary();
      try{const result=parseWithRepair(e.data.source);customSource=result.source;setDocument(result.scene,result.source,"custom");notice(appliedNotice(result));}
      catch(err){cancelGif();$("exportGif").hidden=true;doc=null;active=null;r.disposeScene();write("documentName","Invalid scene");write("origin","INVALID");write("sceneTitle","Invalid scene");write("sceneDescription","The provided JSON could not be rendered.");write("sceneStats","");r.begin();r.gl?.clear();showSourceError(err.message,e.data.source);}
    }else if(!exampleMode){
      // No document was supplied. Never substitute a bundled example.
      write("sceneTitle","No scene");write("sceneDescription","Apply scene JSON to start.");
      $("exportGif").hidden=true;showSourceError("Provide a scene in the editor.","");
    }
  });
  parent.postMessage({type:"maya-viz-ready"},"*");
})();
