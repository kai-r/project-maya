// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
/* The Studio's trusted renderers. Model output is only validated declarative data. */
(() => {
  "use strict";
  const T=window.THREE, TAU=Math.PI*2, clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const rgba=(hex,a)=>hex+Math.round(clamp(a,0,1)*255).toString(16).padStart(2,"0");
  const font=(size,weight=500)=>weight+" "+size+"px system-ui, sans-serif";
  const round=(c,x,y,w,h,r=8)=>{c.beginPath();c.roundRect(x,y,w,h,r);};
  const ellipsis=(c,t,w)=>{if(c.measureText(t).width<=w)return t;let s=t;while(s.length>1&&c.measureText(s+"…").width>w)s=s.slice(0,-1);return s+"…";};
  const intersects=(a,b,pad=5)=>a.x<b.x+b.w+pad&&a.x+a.w+pad>b.x&&a.y<b.y+b.h+pad&&a.y+a.h+pad>b.y;
  const length=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
  // Liang-Barsky clipping: a label must not cover a connection or another object.
  function crosses(a,b,box,pad=0){
    const dx=b.x-a.x,dy=b.y-a.y;
    let lo=0,hi=1;
    for(const [p,q] of [[-dx,a.x-box.x+pad],[dx,box.x+box.w+pad-a.x],[-dy,a.y-box.y+pad],[dy,box.y+box.h+pad-a.y]]){
      if(Math.abs(p)<1e-9){if(q<0)return false;continue;}
      const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return false;
    }
    return true;
  }
  function segments(path){return path.slice(1).map((b,i)=>[path[i],b]);}
  function arrow(c,a,b,color,size=7){
    if(length(a,b)<1)return;
    const angle=Math.atan2(b.y-a.y,b.x-a.x);
    c.fillStyle=color;c.beginPath();c.moveTo(b.x,b.y);
    c.lineTo(b.x-size*Math.cos(angle-.48),b.y-size*Math.sin(angle-.48));
    c.lineTo(b.x-size*Math.cos(angle+.48),b.y-size*Math.sin(angle+.48));c.closePath();c.fill();
  }
  function pathDraw(c,path,color,width,head=true){
    if(path.length<2)return;c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(path[0].x,path[0].y);
    for(const p of path.slice(1))c.lineTo(p.x,p.y);c.stroke();
    if(head)arrow(c,path.at(-2),path.at(-1),color,clamp(width*3.8,5,9));
  }
  function atPath(path,t){
    const lengths=segments(path).map(([a,b])=>length(a,b)),total=lengths.reduce((a,b)=>a+b,0);
    let d=t*total;for(let i=0;i<lengths.length;i++){if(d<=lengths[i]||i===lengths.length-1){const a=path[i],b=path[i+1],f=lengths[i]?clamp(d/lengths[i],0,1):0;return {x:mix(a.x,b.x,f),y:mix(a.y,b.y,f)};}d-=lengths[i];}
    return path[0];
  }
  // Screen-space placement: labels are never stacked over one another. A leader
  // points back to the object when the preferred position is crowded.
  function label(c,entry,bounds,occupied,obstacles,detail,priority,paths=[]){
    const {p,item,color,sub,above}=entry;
    const maxW=Math.min(priority?300:154,bounds.w-12);
    if(maxW<40||bounds.h<25)return null;
    c.font=font(12,650);const t=ellipsis(c,item.label||item.id,maxW-20);
    const tw=c.measureText(t).width;
    c.font=font(10);const s=detail&&sub?ellipsis(c,sub,maxW-20):"";
    const w=Math.min(maxW,Math.max(tw,c.measureText(s).width)+20),h=s?39:25;
    if(bounds.h<h)return null;
    const y=above?p.y-h-16:p.y+17;
    const candidates=[[p.x-w/2,y],[p.x-w/2,above?p.y+17:p.y-h-17],
      [p.x+21,p.y-h/2],[p.x-w-21,p.y-h/2],
      [p.x+17,p.y+17],[p.x-w-17,p.y+17],
      [p.x+17,p.y-h-17],[p.x-w-17,p.y-h-17],
      [p.x-w/2,y+(above?-1:1)*(h+12)]];
    let chosen=null;
    for(const [x,y] of candidates){
      const box={x:clamp(x,bounds.x,bounds.x+bounds.w-w),y:clamp(y,bounds.y,bounds.y+bounds.h-h),w,h};
      if(occupied.some(other=>intersects(box,other)))continue;
      if(Math.hypot(clamp(p.x,box.x,box.x+w)-p.x,clamp(p.y,box.y,box.y+h)-p.y)>82&&!priority)continue;
      if(!priority&&obstacles.some(other=>intersects(box,other,2)))continue;
      if(!priority&&paths.some(([a,b])=>crosses(a,b,box,2)))continue;
      chosen=box;break;
    }
    if(!chosen)return null;
    occupied.push(chosen);
    return {...chosen,entry,title:t,subtitle:s,color,priority};
  }
  function paintLabel(c,box,selected){
    const {x,y,w,h,entry,title,subtitle,color}=box,{p}=entry;
    c.strokeStyle=rgba(color,selected?.95:.58);c.lineWidth=1;c.beginPath();c.moveTo(p.x,p.y);c.lineTo(clamp(p.x,x,x+w),clamp(p.y,y,y+h));c.stroke();
    round(c,x,y,w,h,6);c.fillStyle=selected?"#1b3446":"#101c2bee";c.fill();c.strokeStyle=rgba(color,selected?.95:.38);c.lineWidth=selected?1.6:1;c.stroke();
    c.fillStyle=color;c.fillRect(x+1,y+6,2,h-12);c.textAlign="left";c.textBaseline="top";c.fillStyle="#e5efff";c.font=font(12,650);c.fillText(title,x+10,y+6,w-20);
    if(subtitle){c.fillStyle="#94a8bf";c.font=font(10);c.fillText(subtitle,x+10,y+21,w-20);}
  }
  class Renderer {
    constructor(host,glCanvas,canvas){
      this.host=host;this.glCanvas=glCanvas;this.canvas=canvas;this.c=canvas.getContext("2d");this.w=1;this.h=1;this.dpr=1;
      this.camera=new T.PerspectiveCamera(44,1,.05,500);
      this.gl=null;this.glFailed=false;this.scene=null;this.hits=[];this.projected=[];this.selection=null;this.hover=null;this.labelBoxes=[];
      this.reset();
    }
    reset(){this.az=.73;this.el=.40;this.zoom=1;this.panX=0;this.panY=0;this.target=new T.Vector3();this.angle=0;this.plane="xw";this.lastAngle=null;this.fitPositions=null;this.boundsSize=null;}
    resize(){
      const r=this.host.getBoundingClientRect();const d=Math.min(window.devicePixelRatio||1,1.7);
      this.w=Math.max(1,Math.round(r.width));this.h=Math.max(1,Math.round(r.height));this.dpr=d;
      this.canvas.width=Math.round(this.w*d);this.canvas.height=Math.round(this.h*d);
      this.camera.aspect=this.w/this.h;this.camera.updateProjectionMatrix();
      if(this.gl){this.gl.setPixelRatio(d);this.gl.setSize(this.w,this.h,false);}
    }
    disposeScene(){
      if(!this.scene)return;
      this.scene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>{if(m.map)m.map.dispose();m.dispose();});}});
      this.scene=null;
    }
    set(scene){
      this.disposeScene();this.data=scene;this.graphRoutes=null;this.selection=null;this.hover=null;this.labelBoxes=[];this.neighbors=[];this.reset();this.pos=new Map();this.spatial=!["graph","timeline","chart"].includes(scene.type);
      this.chartModel=scene.type==="chart"?MayaVizCharts.prepare(scene):null;
      this.glCanvas.hidden=!this.spatial;
      if(!this.spatial)return;
      if(!this.gl&&!this.glFailed){
        try{this.gl=new T.WebGLRenderer({canvas:this.glCanvas,alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:"low-power"});
          this.gl.setClearColor(0x000000,0);this.gl.setPixelRatio(this.dpr);this.gl.setSize(this.w,this.h,false);}
        catch(e){this.glFailed=true;this.glCanvas.hidden=true;}
      }

      this.scene=new T.Scene();this.scene.add(new T.HemisphereLight(0xb4ddff,0x1a2639,2));
      const light=new T.DirectionalLight(0xcce6ff,2);light.position.set(4,9,5);this.scene.add(light);
      if(scene.type==="vector")this.buildVector();else this.buildNodes();
      this.resetView();
      this.lastAngle=null;
    }
    fit(positions){
      let box=new T.Box3();positions.forEach(p=>box.expandByPoint(p));
      if(box.isEmpty())box.setFromCenterAndSize(new T.Vector3(),new T.Vector3(2,2,2));
      box.getCenter(this.target);const size=box.getSize(new T.Vector3());this.radius=Math.max(2,size.length()*.54);
      this.boundsSize=size;this.fitPositions=positions;
      this.floorY=box.min.y-1.1;this.floorSize=Math.max(12,Math.ceil(this.radius*3));
      const grid=new T.GridHelper(this.floorSize,Math.min(32,Math.ceil(this.floorSize)),0x38516a,0x1c3146);
      grid.position.set(this.target.x,this.floorY,this.target.z);grid.material.transparent=true;grid.material.opacity=.36;this.scene.add(grid);
    }
    buildNodes(){
      const s=this.data;const layerIndex=new Map(s.layers.map((l,i)=>[l.id,i]));
      const used=new Map();const vec=n=>{
        if(s.type==="infrastructure"&&n.layer!==undefined){
          const idx=layerIndex.get(n.layer),k=used.get(n.layer)||0;used.set(n.layer,k+1);
          const p=n.position||[(k%3-1)*3.3,0,Math.floor(k/3)*2.6];
          return new T.Vector3(p[0],(s.layers.length-1-idx)*2.65,p[2]);
        }
        if(n.position)return new T.Vector3(...n.position);
        const i=s.nodes.indexOf(n);return new T.Vector3(Math.cos(i*TAU/s.nodes.length)*4,0,Math.sin(i*TAU/s.nodes.length)*4);
      };
      for(const n of s.nodes)this.pos.set(n.id,vec(n));
      this.fit([...this.pos.values()]);
      if(s.type==="infrastructure"){
        for(let i=0;i<s.layers.length;i++){
          const layer=s.layers[i],y=(s.layers.length-1-i)*2.65-.38;
          const pts=s.nodes.filter(n=>n.layer===layer.id).map(n=>this.pos.get(n.id));
          if(!pts.length)continue;
          const bound=new T.Box3().setFromPoints(pts),center=bound.getCenter(new T.Vector3()),size=bound.getSize(new T.Vector3());
          const platform=new T.Mesh(new T.BoxGeometry(Math.max(5,size.x+3.4),.10,Math.max(3.5,size.z+2.8)),new T.MeshStandardMaterial({color:layer.color,transparent:true,opacity:.13,roughness:.9}));
          platform.position.set(center.x,y,center.z);this.scene.add(platform);
          const edges=new T.LineSegments(new T.EdgesGeometry(platform.geometry),new T.LineBasicMaterial({color:layer.color,transparent:true,opacity:.55}));edges.position.copy(platform.position);this.scene.add(edges);
        }
      }
      this.nodeMeshes=new Map();
      for(const n of s.nodes){
        const p=this.pos.get(n.id);let group=new T.Group();group.position.copy(p);
        const material=new T.MeshStandardMaterial({color:n.color,emissive:n.color,emissiveIntensity:.13,roughness:.48,metalness:.38,transparent:true,opacity:.86});
        let geometry=n.kind.toLowerCase().includes("switch")?new T.BoxGeometry(1.65,.35,.72):new T.BoxGeometry(1.05,.64,.8);
        if(s.type==="inference")geometry=new T.BoxGeometry(.85,1.1,.55);
        if(/storage|store|database/i.test(n.kind))geometry=new T.CylinderGeometry(.46,.46,.72,32);
        const m=new T.Mesh(geometry,material);group.add(m);
        group.add(new T.LineSegments(new T.EdgesGeometry(geometry),new T.LineBasicMaterial({color:n.color,transparent:true,opacity:.92})));
        const led=new T.Mesh(new T.BoxGeometry(.62,.05,.035),new T.MeshBasicMaterial({color:n.color}));led.position.set(0,-.15,.43);group.add(led);
        this.scene.add(group);this.nodeMeshes.set(n.id,group);
      }
      this.linkGeom=[];
      for(const l of s.links){
        const a=this.pos.get(l.from),b=this.pos.get(l.to);
        // A shallow raised route separates lines from the equipment body.
        const mid=a.clone().lerp(b,.5);mid.y+=.27;
        const curve=new T.QuadraticBezierCurve3(a,mid,b);
        this.linkGeom.push({l,curve,samples:curve.getPoints(12)});
      }
    }
    buildVector(){
      const s=this.data;this.clusterMap=new Map(s.clusters.map(c=>[c.id,c]));this.rawPoints=s.points;this.clusterCounts=new Map();
      for(const p of s.points)this.clusterCounts.set(p.cluster,(this.clusterCounts.get(p.cluster)||0)+1);
      this.queries=s.queries.map(q=>({...q,matches:MayaVizSchema.nearest(s.points,q.position,q.k)}));
      this.positions=new Float32Array(s.points.length*3);const colors=new Float32Array(s.points.length*3);
      s.points.forEach((p,i)=>{const c=new T.Color(this.clusterMap.get(p.cluster).color);colors.set([c.r,c.g,c.b],i*3);this.positions.set(p.position.slice(0,3),i*3);});
      const geometry=new T.BufferGeometry();geometry.setAttribute("position",new T.BufferAttribute(this.positions,3));geometry.setAttribute("color",new T.BufferAttribute(colors,3));
      const dot=document.createElement("canvas");dot.width=dot.height=64;const cx=dot.getContext("2d");const grad=cx.createRadialGradient(32,32,0,32,32,32);
      grad.addColorStop(0,"rgba(255,255,255,1)");grad.addColorStop(.48,"rgba(255,255,255,.98)");grad.addColorStop(.78,"rgba(255,255,255,.35)");grad.addColorStop(1,"rgba(255,255,255,0)");
      cx.fillStyle=grad;cx.fillRect(0,0,64,64);
      const texture=new T.CanvasTexture(dot);
      const mat=new T.PointsMaterial({size:this.vectorPointSize(),map:texture,vertexColors:true,transparent:true,opacity:.98,depthWrite:false,blending:T.AdditiveBlending,sizeAttenuation:false});
      this.points=new T.Points(geometry,mat);this.points.frustumCulled=false;this.scene.add(this.points);
      this.centers=new Map();this.updateVector(0,"xw");this.fit([...s.points.map(p=>new T.Vector3(...p.position.slice(0,3)))]);
      // Allow W rotation to stay within the original framing, including a large fourth coordinate.
      if(s.dimensions===4){const max4=Math.max(...s.points.map(p=>Math.hypot(...p.position)));this.radius=Math.max(this.radius,max4*.95);}
    }
    vectorPointSize(){return clamp(11-Math.log2(Math.max(1,this.data.points.length/30))*1.5,3,11);}
    updateVector(angle,plane){
      const s=this.data,theta=angle*Math.PI/180,axis={xw:0,yw:1,zw:2}[plane]??0,cos=Math.cos(theta),sin=Math.sin(theta);
      const sums=new Map();s.points.forEach((p,i)=>{
        const q=p.position.slice(0,3);
        if(s.dimensions===4)q[axis]=p.position[axis]*cos-p.position[3]*sin;
        this.positions.set(q,3*i);
        let a=sums.get(p.cluster);if(!a){a=[0,0,0,0];sums.set(p.cluster,a);}
        for(let j=0;j<3;j++)a[j]+=q[j];a[3]++;
      });
      this.points.geometry.attributes.position.needsUpdate=true;this.centers=new Map([...sums].map(([k,a])=>[k,new T.Vector3(a[0]/a[3],a[1]/a[3],a[2]/a[3])]));
      this.lastAngle=angle;this.lastPlane=plane;
    }
    setSelection(obj){this.selection=obj;
      if(this.data.type==="vector"&&obj&&obj.position){
        this.neighbors=MayaVizSchema.nearest(this.data.points,obj.position,5,obj.id);
      }else this.neighbors=[];
    }
    resetView(){
      const type=this.data.type;
      this.az=type==="vector"?.19:type==="inference"?.32:.73;
      this.el=type==="vector"?.28:type==="inference"?.30:.40;
      // Long pipelines drawn along Z are much easier to read from the side rather than end-on.
      if(type!=="vector"&&this.boundsSize?.z>this.boundsSize.x*1.4)this.az=1.18;
      this.zoom=type==="vector"?1.30:1;this.panX=this.panY=0;
    }
    cameraUpdate(){
      const target=this.target.clone(), aspect=this.w/this.h, tan=Math.tan(this.camera.fov*Math.PI/360);
      const back=new T.Vector3(Math.sin(this.az)*Math.cos(this.el),Math.sin(this.el),Math.cos(this.az)*Math.cos(this.el));
      const right=new T.Vector3(Math.cos(this.az),0,-Math.sin(this.az)), up=back.clone().cross(right);
      let distance=this.radius/tan*1.21/Math.min(1,aspect);
      if(this.data.type!=="vector"&&this.fitPositions?.length){
        // Fit the actual centers along the current camera axes, with room for mesh extents and labels.
        // This avoids the very small framing of long, thin scenes caused by a bounding sphere.
        const margin=this.data.type==="infrastructure"?1.45:.82;
        distance=3;
        for(const point of this.fitPositions){
          const p=point.clone().sub(target), depth=p.dot(back)+margin;
          distance=Math.max(distance,depth+(Math.abs(p.dot(right))+margin)/(tan*aspect*.86),
                                     depth+(Math.abs(p.dot(up))+margin)/(tan*.80));
        }
      }
      const d=distance/this.zoom;
      this.camera.far=Math.max(500,d+this.radius*4);this.camera.updateProjectionMatrix();
      this.camera.position.copy(target).addScaledVector(back,d);
      this.camera.lookAt(target);this.camera.updateMatrixWorld();
    }
    project(p){
      const q=p.clone().project(this.camera);
      return {x:(q.x*.5+.5)*this.w,y:(.5-q.y*.5)*this.h,z:q.z,visible:q.z>=-1&&q.z<=1};
    }
    begin(){
      const c=this.c;c.setTransform(this.dpr,0,0,this.dpr,0,0);c.clearRect(0,0,this.w,this.h);
      c.lineCap="round";c.lineJoin="round";c.textBaseline="middle";c.textAlign="center";this.hits=[];this.labelBoxes=[];
    }
    draw(state){
      if(!this.data)return;
      this.begin();
      if(this.data.type==="graph")this.drawGraph(state);else if(this.data.type==="timeline")this.drawTimeline(state);else if(this.data.type==="chart")MayaVizCharts.draw(this);else this.drawSpatial(state);
      if(!this.spatial)this.drawTooltip();
    }
    onScreen(p){return p.visible&&p.x>=0&&p.x<=this.w&&p.y>=0&&p.y<=this.h;}
    labelBounds(){
      const host=this.host.getBoundingClientRect();
      const overlay=selector=>{const el=this.host.querySelector(selector);return el?.getBoundingClientRect();};
      const toolbar=overlay(".viewtools"),legend=overlay(".legend"),hint=overlay(".viewhint");
      const top=Math.max(42,toolbar?.height?toolbar.bottom-host.top+5:0);
      const bottom=Math.min(this.h-8,legend?.height?legend.top-host.top-6:this.h-8,hint?.height?hint.top-host.top-5:this.h-8);
      return {x:6,y:top,w:Math.max(0,this.w-12),h:Math.max(0,bottom-top)};
    }
    adaptiveLabels(entries,state,obstacles=[],paths=[]){
      const bounds=this.labelBounds(),mode=state.labels||"auto";
      const visible=entries.filter(e=>this.onScreen(e.p));
      // Group coverage (e.g. infrastructure layers) before filling in remaining
      // labels, nearer objects first. The ordering depends only on the camera.
      const groups=new Map();
      for(const e of visible.filter(e=>e.item!==this.selection&&e.item!==this.hover).sort((a,b)=>a.p.z-b.p.z)){
        const key=e.group||"";if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);
      }
      const ordered=visible.filter(e=>e.item===this.selection||e.item===this.hover).sort((a,b)=>(b.item===this.selection)-(a.item===this.selection));
      if(mode!=="selected"){
        while([...groups.values()].some(g=>g.length))for(const g of groups.values())if(g.length)ordered.push(g.shift());
      }
      const budget=mode==="more"?clamp(Math.ceil(bounds.w*bounds.h/7000),4,96):clamp(Math.ceil(bounds.w*bounds.h/24000),3,32);
      const occupied=[];
      for(const e of ordered){
        const priority=e.item===this.selection||e.item===this.hover;
        if(!priority&&(mode==="selected"||this.labelBoxes.length>=budget))break;
        const detailed=priority||(visible.length<=8&&mode!=="more");
        const box=label(this.c,e,bounds,occupied,obstacles,detailed,priority,paths)||(detailed?label(this.c,e,bounds,occupied,obstacles,false,priority,paths):null);
        if(box)this.labelBoxes.push(box);
      }
      // Paint selected last, after meshes, pulses and other labels.
      for(const box of [...this.labelBoxes].reverse()){
        paintLabel(this.c,box,box.entry.item===this.selection);
        this.hits.push({x:box.x,y:box.y,w:box.w,h:box.h,item:box.entry.item});
      }
    }
    drawSpatial(state){
      const c=this.c,s=this.data;
      if(state.orbit&&state.playing)this.az+=MayaVizGif.orbitAngle(state.delta);
      if(s.type==="vector"&&(this.lastAngle!==state.angle||this.lastPlane!==state.plane))this.updateVector(state.angle,state.plane);
      this.cameraUpdate();
      if(this.gl&&!this.glFailed){
        this.scene.traverse(o=>{if(o.isMesh&&o.material&&o.material.emissiveIntensity!==undefined)o.material.emissiveIntensity=.12;});
        if(this.selection&&this.nodeMeshes?.has(this.selection.id)){const g=this.nodeMeshes.get(this.selection.id);if(g.children[0]?.material)g.children[0].material.emissiveIntensity=.7;}
        this.gl.render(this.scene,this.camera);
      }
      if(s.type==="vector"){
        this.projected=s.points.map((p,i)=>({...this.project(new T.Vector3().fromArray(this.positions,i*3)),item:p}));
        if(!this.gl||this.glFailed){
          for(const p of this.projected){if(!p.visible)continue;c.fillStyle=rgba(this.clusterMap.get(p.item.cluster).color,.95);c.beginPath();c.arc(p.x,p.y,this.vectorPointSize()*.34,0,TAU);c.fill();}
        }
        const pointMap=new Map(this.projected.map(p=>[p.item.id,p])),paths=[];
        for(const l of s.links){
          const a=pointMap.get(l.from),b=pointMap.get(l.to);
          if(!a.visible||!b.visible||length(a,b)<2)continue;
          pathDraw(c,[a,b],rgba(l.color,.92),clamp(1.4+l.weight*.3,1.5,3),true);paths.push([a,b]);
        }
        if(this.queries.length)this.drawQueries(state,pointMap,paths);
        // Cluster titles project from the actual centroids; selected or hovered
        // points get priority without labelling thousands of individual vectors.
        const entries=s.clusters.filter(cluster=>this.centers.has(cluster.id)).map(cluster=>({item:cluster,p:this.project(this.centers.get(cluster.id)),
          color:cluster.color,sub:this.clusterCounts.get(cluster.id)+" vectors",above:true,group:cluster.id}));
        if(this.selection?.position){
          const selected=this.projected.find(p=>p.item===this.selection);
          if(selected?.visible){c.lineWidth=1.2;for(const n of this.neighbors){const p=this.projected.find(x=>x.item.id===n.point.id);if(!p?.visible)continue;c.strokeStyle="#d4f5ff9e";c.beginPath();c.moveTo(selected.x,selected.y);c.lineTo(p.x,p.y);c.stroke();c.fillStyle="#e1ffff";c.beginPath();c.arc(p.x,p.y,3,0,TAU);c.fill();const f=(state.elapsed*.48+n.distance*.17)%1;this.pulse(mix(selected.x,p.x,f),mix(selected.y,p.y,f),"#80ddff",2.5);}
            c.strokeStyle="#f3ffff";c.lineWidth=2;c.beginPath();c.arc(selected.x,selected.y,9,0,TAU);c.stroke();
            entries.push({item:this.selection,p:selected,sub:"Nearest 5 in "+s.dimensions+"D",color:"#80ddff"});}
        }
        if(this.hover?.position&&this.hover!==this.selection){
          const hovered=this.projected.find(p=>p.item===this.hover);
          if(hovered)entries.push({item:this.hover,p:hovered,sub:"Vector",color:this.clusterMap.get(this.hover.cluster).color});
        }
        this.adaptiveLabels(entries,state,this.projected.filter(p=>this.onScreen(p)).map(p=>({x:p.x-4,y:p.y-4,w:8,h:8})),paths);
        if(this.queries.length)this.drawQueryStatus(state);
        return;
      }
      // Use projected, curved paths even when WebGL line widths are restricted.
      // Trim near each equipment body; don't hide links solely due to label density.
      const paths=[];
      for(let i=0;i<this.linkGeom.length;i++){
        const {l,samples}=this.linkGeom[i],active=this.selection?.id===l.from||this.selection?.id===l.to;
        const projected=samples.map(p=>this.project(p));
        if(projected.some(p=>!p.visible))continue;
        const total=segments(projected).reduce((sum,[a,b])=>sum+length(a,b),0);
        const trim=Math.min(.31,9/Math.max(1,total));
        const path=[atPath(projected,trim),...projected.slice(Math.ceil(trim*12),Math.floor((1-trim)*12)+1),atPath(projected,1-trim)];
        pathDraw(c,path,rgba(l.color,active?1:.88),active?2.7:clamp(1.35+l.weight*.3,1.5,2.8));
        paths.push(...segments(path));
        if(state.playing||state.elapsed>0){const p=atPath(path,(state.elapsed*.18+i*.173)%1);this.pulse(p.x,p.y,l.color,1.9+Math.min(l.weight,3)*.35);}
      }
      const nodes=s.nodes.map(n=>({n,p:this.project(this.pos.get(n.id))})).filter(a=>this.onScreen(a.p)).sort((a,b)=>b.p.z-a.p.z);
      for(const {n,p} of nodes){
        if(!this.gl||this.glFailed){c.fillStyle=rgba(n.color,.4);round(c,p.x-16,p.y-11,32,22,3);c.fill();c.strokeStyle=n.color;c.stroke();}
        this.hits.push({x:p.x-19,y:p.y-15,w:38,h:30,item:n});
        if(this.selection===n||this.hover===n){c.strokeStyle=n.color;c.lineWidth=this.selection===n?2:1;c.beginPath();c.arc(p.x,p.y,18,0,TAU);c.stroke();}
      }
      this.adaptiveLabels(nodes.map(({n,p})=>({item:n,p,color:n.color,sub:n.kind,group:n.layer})),state,
        nodes.map(({p})=>({x:p.x-11,y:p.y-11,w:22,h:22})),paths);
    }
    queryFrame(state){
      const cycle=clamp(state.progress,0,1)*this.queries.length;
      const index=Math.min(this.queries.length-1,Math.floor(cycle));
      return {query:this.queries[index],phase:cycle-index};
    }
    drawQueries(state,pointMap,paths){
      const c=this.c,s=this.data,{query,phase}=this.queryFrame(state);
      const p=query.position.slice(0,3);
      if(s.dimensions===4){
        const axis={xw:0,yw:1,zw:2}[state.plane]??0,angle=state.angle*Math.PI/180;
        p[axis]=query.position[axis]*Math.cos(angle)-query.position[3]*Math.sin(angle);
      }
      const start=this.project(new T.Vector3(0,0,0)),target=this.project(new T.Vector3(...p));
      if(!this.onScreen(target))return;
      const color="#80ddff",resultColor="#8bdf9a";
      // The request travels from a virtual client at the origin, then
      // highlights the computed matches and returns results to that client.
      if(this.onScreen(start)){
        c.strokeStyle=color;c.lineWidth=1.5;c.beginPath();c.arc(start.x,start.y,8,0,TAU);c.stroke();
        pathDraw(c,phase>=.75?[target,start]:[start,target],rgba(phase>=.75?resultColor:color,.6),1.6);
        paths.push([start,target]);
        const f=phase<.25?phase/.25:phase>=.75?1-(phase-.75)/.25:1;
        this.pulse(mix(start.x,target.x,f),mix(start.y,target.y,f),phase>=.75?resultColor:color,3);
      }
      c.strokeStyle=color;c.lineWidth=1.8;c.beginPath();c.arc(target.x,target.y,10,0,TAU);c.stroke();
      if(phase>=.25)for(const [i,match] of query.matches.entries()){
        const hit=pointMap.get(match.point.id);if(!hit||!this.onScreen(hit))continue;
        pathDraw(c,[target,hit],rgba(resultColor,.75),1.4,false);paths.push([target,hit]);
        c.strokeStyle=resultColor;c.lineWidth=1.6;c.beginPath();c.arc(hit.x,hit.y,6,0,TAU);c.stroke();
        const f=((phase-.25)*3+i*.13)%1;this.pulse(mix(target.x,hit.x,1-f),mix(target.y,hit.y,1-f),resultColor,2);
      }
    }
    drawQueryStatus(state){
      const c=this.c,{query,phase}=this.queryFrame(state),bounds=this.labelBounds();
      const title=query.label+" · "+(phase<.25?"Searching":phase<.75?query.matches.length+" nearest matches":"Returning "+query.matches.length+" results");
      c.font=font(11,650);const max=Math.min(320,bounds.w-12);
      if(max<60)return;
      const t=ellipsis(c,title,max-16),w=c.measureText(t).width+16,x=bounds.x+6,y=bounds.y+bounds.h-26;
      round(c,x,y,w,22,5);c.fillStyle="#101c2bee";c.fill();c.strokeStyle="#80ddff70";c.lineWidth=1;c.stroke();
      c.fillStyle="#d4f5ff";c.textAlign="left";c.textBaseline="middle";c.fillText(t,x+8,y+11);
    }
    pulse(x,y,color,r){
      const c=this.c;c.fillStyle=rgba(color,.14);c.beginPath();c.arc(x,y,r*3.4,0,TAU);c.fill();
      c.fillStyle=rgba(color,.45);c.beginPath();c.arc(x,y,r*1.7,0,TAU);c.fill();
      c.fillStyle="#e7f9ff";c.beginPath();c.arc(x,y,r*.75,0,TAU);c.fill();
    }
    graphPositions(scene,automatic=false){
      // Layer acyclic flows from roots to sinks; cyclic/disconnected remainder gets its own rows.
      const ids=scene.nodes.map(n=>n.id),degree=new Map(ids.map(id=>[id,0])),rank=new Map(ids.map(id=>[id,0]));
      const next=new Map(ids.map(id=>[id,[]]));
      for(const l of scene.links){degree.set(l.to,degree.get(l.to)+1);next.get(l.from).push(l.to);}
      const queue=ids.filter(id=>degree.get(id)===0),done=new Set();
      while(queue.length){const id=queue.shift();done.add(id);for(const target of next.get(id)){
        rank.set(target,Math.max(rank.get(target),rank.get(id)+1));degree.set(target,degree.get(target)-1);
        if(degree.get(target)===0)queue.push(target);
      }}
      const groups=new Map();
      // Preserve partial ranks for cycles; give all-cyclic graphs a deterministic spread.
      let extra=Math.max(0,...[...done].map(id=>rank.get(id)))+1;
      for(const id of ids){
        const k=done.has(id)?rank.get(id):extra++;
        if(!groups.has(k))groups.set(k,[]);groups.get(k).push(id);
      }
      const result=new Map(),ordered=[...groups].sort((a,b)=>a[0]-b[0]);
      // Wrap long flows into alternating rows so a chat-width diagram remains useful.
      const columns=Math.min(clamp(Math.floor((this.w||760)/140),2,5),ordered.length),rows=[];
      for(let i=0;i<ordered.length;i+=columns)rows.push(ordered.slice(i,i+columns));
      let centerY=0,previousHalf=0;
      rows.forEach((row,j)=>{
        const half=Math.max(...row.map(([,items])=>(items.length-1)*.825));
        if(j)centerY-=previousHalf+half+2.05;
        row.forEach(([,items],k)=>items.forEach((id,i)=>{
          const column=j%2?columns-1-k:k;
          result.set(id,[column*2.5,centerY+((items.length-1)/2-i)*1.65]);
        }));
        previousHalf=half;
      });
      return scene.nodes.map(n=>!automatic&&n.position||result.get(n.id));
    }
    drawGraph(state){
      const c=this.c,s=this.data,bounds=this.labelBounds();
      let positions=this.graphPositions(s);
      const layout=()=>{
        const minX=Math.min(...positions.map(p=>p[0])),maxX=Math.max(...positions.map(p=>p[0])),minY=Math.min(...positions.map(p=>p[1])),maxY=Math.max(...positions.map(p=>p[1]));
        const scale=Math.max(4,Math.min(Math.max(1,bounds.w-10)/Math.max(2.4,maxX-minX+2.4),Math.max(1,bounds.h-10)/Math.max(1.6,maxY-minY+1.6),105));
        return {scale,minX,maxX,minY,maxY};
      };
      let fit=layout();
      const overlap=positions.some((p,i)=>positions.slice(i+1).some(q=>Math.abs(p[0]-q[0])<2.1&&Math.abs(p[1]-q[1])<1.28));
      if(s.nodes.some(n=>n.position)&&(overlap||fit.scale<42)){
        positions=this.graphPositions(s,true);fit=layout();
      }
      const {minX,maxX,minY,maxY}=fit,scale=fit.scale*this.zoom;
      const w=clamp(1.95*scale,18,170),h=clamp(1.12*scale,16,92);
      const points=new Map(s.nodes.map((n,i)=>[n.id,{x:this.w/2+(positions[i][0]-(minX+maxX)/2)*scale+this.panX,y:bounds.y+bounds.h/2-(positions[i][1]-(minY+maxY)/2)*scale+this.panY}]));
      const cards=new Map([...points].map(([id,p])=>[id,{x:p.x-w/2,y:p.y-h/2,w,h}]));
      const endpoint=(p,q)=>{const dx=q.x-p.x,dy=q.y-p.y,ratio=Math.max(Math.abs(dx)/(w/2+2),Math.abs(dy)/(h/2+2),1e-6);return {x:p.x+dx/ratio,y:p.y+dy/ratio};};
      const edgeLabels=[],routeKey=[this.w,this.h,this.zoom,this.panX,this.panY,bounds.y,bounds.h].join(":");
      if(this.graphRoutes?.key!==routeKey)this.graphRoutes={key:routeKey,paths:[]};
      for(let i=0;i<s.links.length;i++){
        const l=s.links[i],a=points.get(l.from),b=points.get(l.to),dx=b.x-a.x,dy=b.y-a.y;
        const others=[...cards].filter(([id])=>id!==l.from&&id!==l.to).map(([,box])=>box);
        const route=via=>{const p=[a,...via,b];return [endpoint(a,p[1]),...via,endpoint(b,p.at(-2))];};
        const collision=path=>segments(path).reduce((num,[a,b])=>num+others.filter(box=>crosses(a,b,box,4)).length,0);
        let path=this.graphRoutes.paths[i];
        if(!path){
        path=route([]);let best=collision(path),bestLength=length(a,b);
        if(best){
          // Try lanes in the gaps between columns/rows. Prefer the least
          // obstructed route, then the shortest route. Don't modify the source.
          const candidates=(values,mid)=>[...new Set(values)].sort((x,y)=>Math.abs(x-mid)-Math.abs(y-mid)).slice(0,12);
          const xLanes=candidates([(a.x+b.x)/2,...others.flatMap(q=>[q.x-8,q.x+q.w+8])],(a.x+b.x)/2);
          const yLanes=candidates([(a.y+b.y)/2,...others.flatMap(q=>[q.y-8,q.y+q.h+8])],(a.y+b.y)/2);
          const consider=via=>{
            if(length(a,via[0])<.5||length(b,via.at(-1))<.5)return;
            const candidate=route(via);
            const score=collision(candidate),cost=segments(candidate).reduce((t,[x,y])=>t+length(x,y),0);
            if(score<best||score===best&&cost<bestLength){path=candidate;best=score;bestLength=cost;}
          };
          for(const x of xLanes)if(Math.abs(x-a.x)>w/2+4&&Math.abs(x-b.x)>w/2+4)
            consider([{x,y:a.y},{x,y:b.y}]);
          for(const y of yLanes)if(Math.abs(y-a.y)>h/2+4&&Math.abs(y-b.y)>h/2+4)
            consider([{x:a.x,y},{x:b.x,y}]);
          // L-shaped connections often avoid an unrelated middle card.
          if(Math.abs(dx)>w/2+4&&Math.abs(dy)>h/2+4){consider([{x:a.x,y:b.y}]);consider([{x:b.x,y:a.y}]);}
        }
        this.graphRoutes.paths[i]=path;
        }
        const selected=this.selection?.id===l.from||this.selection?.id===l.to;
        pathDraw(c,path,rgba(l.color,selected?1:.86),selected?2.5:clamp(1.4+l.weight*.25,1.5,2.7));
        if(state.playing||state.elapsed>0){const p=atPath(path,(state.elapsed*.22+i*.19)%1);this.pulse(p.x,p.y,l.color,2);}
        if(l.label){
          c.font=font(10,550);const t=ellipsis(c,l.label,120),tw=c.measureText(t).width+8,center=atPath(path,.5);
          for(const offset of [-13,14,-25,26]){
            const box={x:center.x-tw/2,y:center.y+offset-7,w:tw,h:14};
            if(box.x<0||box.x+box.w>this.w||box.y<bounds.y||box.y+box.h>bounds.y+bounds.h||[...cards.values(),...edgeLabels].some(q=>intersects(box,q,2)))continue;
            edgeLabels.push({...box,t});break;
          }
        }
      }
      for(const box of edgeLabels){c.font=font(10,550);c.textAlign="center";c.textBaseline="middle";c.fillStyle="#a9c2d9";c.fillText(box.t,box.x+box.w/2,box.y+7);}
      for(const n of s.nodes){const p=points.get(n.id),x=p.x-w/2,y=p.y-h/2,selected=this.selection?.id===n.id;
        round(c,x,y,w,h,9);const g=c.createLinearGradient(x,y,x,y+h);g.addColorStop(0,"#17283b");g.addColorStop(1,"#0f1c2c");c.fillStyle=g;c.fill();c.strokeStyle=rgba(n.color,selected?1:.55);c.lineWidth=selected?2:1;c.stroke();
        const showKind=h>=55&&w>=92&&n.kind.toLowerCase()!=="node";
        if(showKind){
          c.fillStyle=n.color;round(c,x+9,y+9,6,6,3);c.fill();c.textAlign="left";c.font=font(10,600);c.fillText(ellipsis(c,n.kind.toUpperCase(),w-28),x+20,y+12);
        }
        const size=clamp(Math.min(w/7,h/2.8),9,12),lineH=size+2,pad=w<68?5:9;
        c.font=font(size,650);c.fillStyle="#e8f2ff";c.textAlign="left";c.textBaseline="middle";
        const maxLines=clamp(Math.floor((h-(showKind?21:8))/lineH),1,3);
        const words=n.label.split(/\s+/),lines=[];let current="";
        for(const word of words){
          if(current&&c.measureText(current+" "+word).width>w-pad*2&&lines.length<maxLines-1){lines.push(current);current=word;}else current+=(current?" ":"")+word;
        }
        if(current)lines.push(current);
        const available=h-(showKind?21:0),center=y+(showKind?21:0)+available/2;
        lines.forEach((line,i)=>c.fillText(ellipsis(c,line,w-pad*2),x+pad,center+(i-(lines.length-1)/2)*lineH));
        this.hits.push({x,y,w,h,item:n});
      }
    }
    drawTimeline(state){
      const c=this.c,s=this.data,lanes=[...new Set(s.events.map(e=>e.lane))],end=Math.max(.1,...s.events.map(e=>e.time+e.duration));
      const left=clamp(this.w*.19,70,145),right=this.w-20,top=63,bottom=this.h-38,laneH=Math.max(1,(bottom-top)/lanes.length);
      const plot=Math.max(1,right-left),x=t=>left+t/end*plot,play=state.progress*end;
      c.font=font(11,550);c.textAlign="right";c.textBaseline="middle";
      for(let i=0;i<lanes.length;i++){const y=top+i*laneH;c.fillStyle=i%2?"#101e2d85":"#14253865";c.fillRect(left,y,plot,Math.max(0,laneH-1));c.fillStyle="#a8bed3";if(laneH>=12)c.fillText(ellipsis(c,lanes[i],left-15),left-10,y+laneH/2);}
      // Unit appears once; choose labels by measured width, not string length.
      const ticks=clamp(Math.floor(plot/76),1,8),precision=clamp(Math.ceil(-Math.log10(end/ticks))+1,0,8);
      const fmt=t=>Number(t.toFixed(precision)).toLocaleString(undefined,{maximumFractionDigits:precision,useGrouping:false});
      c.font=font(11,550);let lastRight=-Infinity;
      const lastW=c.measureText(fmt(end)).width;
      for(let i=0;i<=ticks;i++){
        const t=i*end/ticks,xx=x(t),label=fmt(t),w=c.measureText(label).width,align=i===0?"left":i===ticks?"right":"center",lx=align==="left"?xx:align==="right"?xx-w:xx-w/2;
        c.strokeStyle="#2b435760";c.lineWidth=1;c.beginPath();c.moveTo(xx,top-10);c.lineTo(xx,bottom);c.stroke();
        if(i===ticks?lx>=lastRight+8:lx>=lastRight+8&&lx+w<=right-lastW-8){c.textAlign=align;c.fillStyle="#8da7bf";c.fillText(label,xx,top-17);lastRight=lx+w;}
      }
      // First draw every event, then place labels in unoccupied row space.
      const marks=s.events.map(e=>{const y=top+lanes.indexOf(e.lane)*laneH+laneH*.19,h=Math.max(1,laneH*.6),xx=x(e.time),ww=Math.max(1,x(e.time+e.duration)-xx),marker=e.duration===0;
        const selected=this.selection?.id===e.id,active=play>=e.time&&play<=e.time+e.duration;
        if(marker){const cy=y+h/2,r=Math.min(6,h/2);c.fillStyle=e.color;c.beginPath();c.moveTo(xx,cy-r);c.lineTo(xx+r,cy);c.lineTo(xx,cy+r);c.lineTo(xx-r,cy);c.closePath();c.fill();}
        else{round(c,xx,y,ww,h,Math.min(5,h/2,ww/2));c.fillStyle=rgba(e.color,active?.55:.23);c.fill();c.strokeStyle=rgba(e.color,selected||active?1:.62);c.lineWidth=selected?2:1;c.stroke();}
        const hit={x:xx-(marker?7:0),y,w:marker?14:Math.max(5,ww),h,item:e};this.hits.push(hit);
        return {...hit,xx,ww,marker,selected};
      });
      const labels=[];
      if(laneH>=16)for(const m of [...marks].sort((a,b)=>Number(b.selected)-Number(a.selected))){
        const e=m.item,cy=m.y+m.h/2;c.font=font(11,650);const full=c.measureText(e.label).width;
        const inside=!m.marker&&m.ww>=Math.min(full+8,36);
        for(const [lx,available,inBar] of [[m.xx+4,m.ww-8,true],[m.x+m.w+5,right-(m.x+m.w+5),false],[left,m.x-left-5,false]]){
          if(inBar&&!inside||available<24)continue;
          const text=ellipsis(c,e.label,available),w=c.measureText(text).width;
          const tx=inBar||lx!==left?lx:m.x-5-w;
          const box={x:tx,y:cy-7,w,h:14};
          if(box.x<left||box.x+box.w>right||labels.some(b=>intersects(b,box,3))||marks.some(b=>b!==m&&intersects(b,box,2)))continue;
          c.fillStyle=inBar?"#e7f1ff":e.color;c.textAlign="left";c.fillText(text,tx,cy);labels.push(box);break;
        }
      }
      const px=x(play);c.strokeStyle="#e5f8ff";c.lineWidth=1.4;c.beginPath();c.moveTo(px,top-7);c.lineTo(px,bottom+5);c.stroke();
      c.fillStyle="#e5f8ff";c.beginPath();c.moveTo(px-6,top-7);c.lineTo(px+6,top-7);c.lineTo(px,top+1);c.fill();
      c.textAlign="left";c.textBaseline="middle";c.fillStyle="#93adc6";c.font=font(11);
      c.fillText(ellipsis(c,fmt(play)+" / "+fmt(end)+" "+s.unit,plot),left,bottom+20);
    }
    drawTooltip(){
      const item=this.hover||this.selection,hit=this.hits.find(h=>h.item===item);if(!hit)return;
      const c=this.c,bounds=this.labelBounds(),max=Math.min(bounds.w-12,320);
      if(max<50)return;c.font=font(12,650);
      const title=ellipsis(c,item.label||item.id,max-18),detail=this.data.type==="timeline"?item.time+"–"+(item.time+item.duration)+" "+this.data.unit:this.data.type==="chart"?(item.tooltip||""):"";
      const width=Math.min(max,Math.max(c.measureText(title).width,c.measureText(detail).width)+18),height=detail?42:26;
      const x=clamp(hit.x+hit.w/2-width/2,bounds.x,bounds.x+bounds.w-width),y=clamp(hit.y-height-8,bounds.y,bounds.y+bounds.h-height);
      round(c,x,y,width,height,5);c.fillStyle="#101c2bf5";c.fill();c.strokeStyle=item.color||"#a4c3e6";c.lineWidth=1;c.stroke();c.fillStyle="#e6f1ff";c.textAlign="left";c.textBaseline="top";c.fillText(title,x+9,y+6);
      if(detail){c.font=font(11);c.fillStyle="#a9c1d8";c.fillText(ellipsis(c,detail,width-18),x+9,y+23);}
    }
    pick(x,y){
      for(let i=this.hits.length-1;i>=0;i--){const h=this.hits[i];if(h.contains?h.contains(x,y):x>=h.x&&x<=h.x+h.w&&y>=h.y&&y<=h.y+h.h)return h.item;}
      if(this.data?.type==="vector"){let best=null,min=100;for(const p of this.projected){if(!p.visible)continue;const sq=(p.x-x)**2+(p.y-y)**2;if(sq<min){min=sq;best=p.item;}}return best;}
      return null;
    }
    drag(dx,dy){if(["timeline","chart"].includes(this.data.type))return;if(this.spatial){this.az-=dx*.007;this.el=clamp(this.el+dy*.006,-.14,1.42);}else{this.panX+=dx;this.panY+=dy;}}
    magnify(f){if(!["timeline","chart"].includes(this.data.type))this.zoom=clamp(this.zoom*f,.42,3.5);}
    // Capture from a separate renderer so exports never move the visible camera,
    // change the playhead or include live hover tooltips.
    exportRenderer(maxEdge){
      const copy=new Renderer(this.host,document.createElement("canvas"),document.createElement("canvas"));
      copy.w=this.w;copy.h=this.h;copy.dpr=Math.min(this.dpr,maxEdge/Math.max(this.w,this.h));
      copy.canvas.width=Math.max(1,Math.floor(copy.w*copy.dpr));copy.canvas.height=Math.max(1,Math.floor(copy.h*copy.dpr));
      copy.camera.aspect=copy.w/copy.h;copy.camera.updateProjectionMatrix();
      const bounds=this.labelBounds();copy.labelBounds=()=>bounds;
      try{
        copy.set(this.data);
        for(const key of ["az","el","zoom","panX","panY"])copy[key]=this[key];
        copy.target.copy(this.target);copy.setSelection(this.selection);
        return copy;
      }catch(e){copy.disposeExport();throw e;}
    }
    disposeExport(){this.disposeScene();if(this.gl){this.gl.dispose();this.gl.forceContextLoss();}}
    capture(out=document.createElement("canvas")){
      if(out.width!==this.canvas.width)out.width=this.canvas.width;
      if(out.height!==this.canvas.height)out.height=this.canvas.height;
      const c=out.getContext("2d",{willReadFrequently:true});
      const g=c.createRadialGradient(out.width*.5,out.height*.34,0,out.width*.5,out.height*.4,out.width*.75);g.addColorStop(0,"#192c41");g.addColorStop(1,"#091321");c.fillStyle=g;c.fillRect(0,0,out.width,out.height);
      if(this.spatial&&this.gl&&!this.glFailed)c.drawImage(this.glCanvas,0,0,out.width,out.height);c.drawImage(this.canvas,0,0);
      c.fillStyle="#e5f1ff";c.font="600 "+Math.round(14*this.dpr)+"px system-ui";c.fillText(this.data.title,16*this.dpr,24*this.dpr);
      c.fillStyle="#99adc2";c.font=Math.round(10*this.dpr)+"px system-ui";c.fillText("Maya Visualization Studio · "+this.data.origin,16*this.dpr,41*this.dpr);
      return out;
    }
    png(){const out=this.capture();return new Promise(resolve=>out.toBlob(resolve,"image/png"));
    }
  }
  window.MayaVizRenderer=Renderer;
})();
