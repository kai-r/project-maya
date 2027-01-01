/* The Studio's trusted renderers. Model output is only validated declarative data. */
(() => {
  "use strict";
  const T=window.THREE, TAU=Math.PI*2, clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const rgba=(hex,a)=>hex+Math.round(clamp(a,0,1)*255).toString(16).padStart(2,"0");
  const font=(size,weight=500)=>weight+" "+size+"px system-ui, sans-serif";
  const round=(c,x,y,w,h,r=8)=>{c.beginPath();c.roundRect(x,y,w,h,r);};
  const ellipsis=(c,t,w)=>{if(c.measureText(t).width<=w)return t;let s=t;while(s.length>1&&c.measureText(s+"…").width>w)s=s.slice(0,-1);return s+"…";};
  const dist=(a,b)=>Math.sqrt(a.reduce((sum,v,i)=>sum+(v-b[i])**2,0));
  const intersects=(a,b,pad=5)=>a.x<b.x+b.w+pad&&a.x+a.w+pad>b.x&&a.y<b.y+b.h+pad&&a.y+a.h+pad>b.y;
  // Screen-space placement: labels are never stacked over one another. A leader
  // points back to the object when the preferred position is crowded.
  function label(c,entry,bounds,occupied,obstacles,detail,priority){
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
      this.disposeScene();this.data=scene;this.selection=null;this.hover=null;this.labelBoxes=[];this.neighbors=[];this.reset();this.pos=new Map();this.spatial=scene.type!=="graph"&&scene.type!=="timeline";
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
        const g=new T.BufferGeometry().setFromPoints(curve.getPoints(18));const line=new T.Line(g,new T.LineBasicMaterial({color:l.color,transparent:true,opacity:.46}));
        this.scene.add(line);this.linkGeom.push({l,curve});
      }
    }
    buildVector(){
      const s=this.data;this.clusterMap=new Map(s.clusters.map(c=>[c.id,c]));this.rawPoints=s.points;this.clusterCounts=new Map();
      for(const p of s.points)this.clusterCounts.set(p.cluster,(this.clusterCounts.get(p.cluster)||0)+1);
      this.positions=new Float32Array(s.points.length*3);const colors=new Float32Array(s.points.length*3);
      s.points.forEach((p,i)=>{const c=new T.Color(this.clusterMap.get(p.cluster).color);colors.set([c.r,c.g,c.b],i*3);this.positions.set(p.position.slice(0,3),i*3);});
      const geometry=new T.BufferGeometry();geometry.setAttribute("position",new T.BufferAttribute(this.positions,3));geometry.setAttribute("color",new T.BufferAttribute(colors,3));
      const dot=document.createElement("canvas");dot.width=dot.height=64;const cx=dot.getContext("2d");const grad=cx.createRadialGradient(32,32,0,32,32,32);
      grad.addColorStop(0,"rgba(255,255,255,1)");grad.addColorStop(.28,"rgba(255,255,255,.95)");grad.addColorStop(.6,"rgba(255,255,255,.23)");grad.addColorStop(1,"rgba(255,255,255,0)");
      cx.fillStyle=grad;cx.fillRect(0,0,64,64);
      const texture=new T.CanvasTexture(dot);
      const mat=new T.PointsMaterial({size:.29,map:texture,vertexColors:true,transparent:true,opacity:.98,depthWrite:false,blending:T.AdditiveBlending,sizeAttenuation:true});
      this.points=new T.Points(geometry,mat);this.points.frustumCulled=false;this.scene.add(this.points);
      this.centers=new Map();this.updateVector(0,"xw");this.fit([...s.points.map(p=>new T.Vector3(...p.position.slice(0,3)))]);
      // Allow W rotation to stay within the original framing, including a large fourth coordinate.
      if(s.dimensions===4){const max4=Math.max(...s.points.map(p=>Math.hypot(...p.position)));this.radius=Math.max(this.radius,max4*.95);}
    }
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
        this.neighbors=this.data.points.filter(p=>p.id!==obj.id).map(p=>({point:p,distance:dist(obj.position,p.position)})).sort((a,b)=>a.distance-b.distance).slice(0,5);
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
        const margin=this.data.type==="infrastructure"?1.8:.95;
        distance=3;
        for(const point of this.fitPositions){
          const p=point.clone().sub(target), depth=p.dot(back)+margin;
          distance=Math.max(distance,depth+(Math.abs(p.dot(right))+margin)/(tan*aspect*.83),
                                     depth+(Math.abs(p.dot(up))+margin)/(tan*.73));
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
      if(this.data.type==="graph")this.drawGraph(state);else if(this.data.type==="timeline")this.drawTimeline(state);else this.drawSpatial(state);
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
    adaptiveLabels(entries,state,obstacles=[]){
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
      const budget=mode==="more"?clamp(Math.ceil(bounds.w*bounds.h/7000),4,96):clamp(Math.ceil(bounds.w*bounds.h/20000),3,32);
      const occupied=[];
      for(const e of ordered){
        const priority=e.item===this.selection||e.item===this.hover;
        if(!priority&&(mode==="selected"||this.labelBoxes.length>=budget))break;
        const detailed=priority||(visible.length<=8&&mode!=="more");
        const box=label(this.c,e,bounds,occupied,obstacles,detailed,priority)||(detailed?label(this.c,e,bounds,occupied,obstacles,false,priority):null);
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
      if(state.orbit&&state.playing)this.az+=state.delta*.055*state.speed;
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
          for(const p of this.projected){if(!p.visible)continue;c.fillStyle=rgba(this.clusterMap.get(p.item.cluster).color,.65);c.beginPath();c.arc(p.x,p.y,2,0,TAU);c.fill();}
        }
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
        this.adaptiveLabels(entries,state);
        return;
      }
      if(!this.gl||this.glFailed){
        for(const {l,curve} of this.linkGeom){const a=this.project(curve.v0),b=this.project(curve.v2);c.strokeStyle=rgba(l.color,.4);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();}
      }
      // Infrastructure layer names remain in the legend; drawing them again
      // in the viewport would compete with the adaptive node labels.
      for(let i=0;i<this.linkGeom.length;i++){
        const {l,curve}=this.linkGeom[i],active=this.selection?.id===l.from||this.selection?.id===l.to;
        if(active){const a=this.project(curve.v0),b=this.project(curve.v2);c.lineWidth=1.2;c.strokeStyle=rgba(l.color,.75);c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();}
        for(let k=0;k<2;k++){const f=(state.elapsed*.18+i*.173+k*.5)%1;const p=this.project(curve.getPoint(f));if(!p.visible)continue;
          this.pulse(p.x,p.y,l.color,1.7+Math.min(l.weight,3)*.45);}
      }
      const nodes=s.nodes.map(n=>({n,p:this.project(this.pos.get(n.id))})).filter(a=>this.onScreen(a.p)).sort((a,b)=>b.p.z-a.p.z);
      for(const {n,p} of nodes){
        if(!this.gl||this.glFailed){c.fillStyle=rgba(n.color,.4);round(c,p.x-16,p.y-11,32,22,3);c.fill();c.strokeStyle=n.color;c.stroke();}
        this.hits.push({x:p.x-19,y:p.y-15,w:38,h:30,item:n});
        if(this.selection===n||this.hover===n){c.strokeStyle=n.color;c.lineWidth=this.selection===n?2:1;c.beginPath();c.arc(p.x,p.y,18,0,TAU);c.stroke();}
      }
      this.adaptiveLabels(nodes.map(({n,p})=>({item:n,p,color:n.color,sub:n.kind,group:n.layer})),state,
        nodes.map(({p})=>({x:p.x-9,y:p.y-9,w:18,h:18})));
    }
    pulse(x,y,color,r){
      const c=this.c;c.fillStyle=rgba(color,.14);c.beginPath();c.arc(x,y,r*3.4,0,TAU);c.fill();
      c.fillStyle=rgba(color,.45);c.beginPath();c.arc(x,y,r*1.7,0,TAU);c.fill();
      c.fillStyle="#e7f9ff";c.beginPath();c.arc(x,y,r*.75,0,TAU);c.fill();
    }
    graphPositions(scene){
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
      const columns=Math.min(5,ordered.length),rows=[];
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
      return scene.nodes.map(n=>n.position||result.get(n.id));
    }
    drawGraph(state){
      const c=this.c,s=this.data;const positions=this.graphPositions(s);
      const minX=Math.min(...positions.map(p=>p[0])),maxX=Math.max(...positions.map(p=>p[0]));const minY=Math.min(...positions.map(p=>p[1])),maxY=Math.max(...positions.map(p=>p[1]));
      const scale=Math.max(4,Math.min(Math.max(1,this.w-22)/Math.max(2.4,maxX-minX+2.4),Math.max(1,this.h-74)/Math.max(1.6,maxY-minY+1.6),105))*this.zoom;
      const w=clamp(1.95*scale,20,170),h=clamp(1.12*scale,18,92);
      const points=new Map(s.nodes.map((n,i)=>[n.id,{x:this.w/2+(positions[i][0]-(minX+maxX)/2)*scale+this.panX,y:this.h/2-(positions[i][1]-(minY+maxY)/2)*scale+this.panY}]));
      const arrow=(x,y,a,color)=>{c.fillStyle=color;c.beginPath();c.moveTo(x,y);c.lineTo(x-8*Math.cos(a-.45),y-8*Math.sin(a-.45));c.lineTo(x-8*Math.cos(a+.45),y-8*Math.sin(a+.45));c.closePath();c.fill();};
      for(let i=0;i<s.links.length;i++){
        const l=s.links[i],a=points.get(l.from),b=points.get(l.to),dx=b.x-a.x,dy=b.y-a.y;
        const pad=(Math.abs(dx)/(w/2+4)>Math.abs(dy)/(h/2+4))?(w/2+4)/Math.max(1,Math.abs(dx)):(h/2+4)/Math.max(1,Math.abs(dy));
        const start={x:a.x+dx*pad,y:a.y+dy*pad},end={x:b.x-dx*pad,y:b.y-dy*pad};
        if(pad>=.49)continue;
        const selected=this.selection?.id===l.from||this.selection?.id===l.to;
        c.strokeStyle=rgba(l.color,selected?.95:.52);c.lineWidth=selected?2.2:1.35;c.beginPath();c.moveTo(start.x,start.y);c.lineTo(end.x,end.y);c.stroke();
        arrow(end.x,end.y,Math.atan2(dy,dx),rgba(l.color,.9));
        const f=(state.elapsed*.22+i*.19)%1;this.pulse(mix(start.x,end.x,f),mix(start.y,end.y,f),l.color,2);
        if(l.label&&Math.hypot(end.x-start.x,end.y-start.y)>35){c.font=font(10);c.fillStyle="#93a9bf";c.textAlign="center";c.fillText(l.label,(start.x+end.x)/2,(start.y+end.y)/2-10);}
      }
      for(const n of s.nodes){const p=points.get(n.id),x=p.x-w/2,y=p.y-h/2,selected=this.selection?.id===n.id;
        round(c,x,y,w,h,9);const g=c.createLinearGradient(x,y,x,y+h);g.addColorStop(0,"#17283b");g.addColorStop(1,"#0f1c2c");c.fillStyle=g;c.fill();c.strokeStyle=rgba(n.color,selected?1:.55);c.lineWidth=selected?2:1;c.stroke();
        if(w<58||h<35){c.fillStyle=n.color;round(c,x+3,y+3,4,4,2);c.fill();c.font=font(8,650);c.textAlign="center";c.fillStyle="#e8f2ff";c.fillText(ellipsis(c,n.label,w-6),p.x,p.y+3);this.hits.push({x,y,w,h,item:n});continue;}
        c.fillStyle=n.color;round(c,x+9,y+9,6,6,3);c.fill();c.textAlign="left";c.font=font(10,600);c.fillStyle=n.color;c.fillText(ellipsis(c,n.kind.toUpperCase(),w-28),x+20,y+12);
        c.font=font(12,650);c.fillStyle="#e8f2ff";
        if(c.measureText(n.label).width<=w-18)c.fillText(n.label,x+9,y+h*.61);
        else{const words=n.label.split(/\s+/);let first=words.shift(),second="";while(words.length&&c.measureText(first+" "+words[0]).width<w-18)first+=" "+words.shift();second=words.join(" ");c.fillText(ellipsis(c,first,w-18),x+9,y+h*.48);if(second)c.fillText(ellipsis(c,second,w-18),x+9,y+h*.70);}
        this.hits.push({x,y,w,h,item:n});
      }
    }
    drawTimeline(state){
      const c=this.c,s=this.data;const lanes=[...new Set(s.events.map(e=>e.lane))],end=Math.max(1,...s.events.map(e=>e.time+e.duration));
      const left=clamp(this.w*.19,84,145),right=this.w-26,top=63,bottom=this.h-38,laneH=(bottom-top)/lanes.length;
      const plot=Math.max(1,right-left),x=t=>left+t/end*plot;const play=state.progress*end;
      c.font=font(11,550);c.textAlign="right";c.textBaseline="middle";
      for(let i=0;i<lanes.length;i++){const y=top+i*laneH;c.fillStyle=i%2?"#101e2d85":"#14253865";c.fillRect(left,y,plot,laneH-1);c.fillStyle="#a8bed3";c.fillText(ellipsis(c,lanes[i],left-15),left-10,y+laneH/2);}
      for(let i=0;i<=6;i++){const t=i*end/6,xx=x(t);c.strokeStyle="#2b435760";c.lineWidth=1;c.beginPath();c.moveTo(xx,top-10);c.lineTo(xx,bottom);c.stroke();c.textAlign=i===0?"left":i===6?"right":"center";c.fillStyle="#8da7bf";c.fillText(Number(t.toFixed(end<60?1:0))+" "+s.unit,xx,top-22);}
      for(const e of s.events){const y=top+lanes.indexOf(e.lane)*laneH+laneH*.2,h=Math.max(8,laneH*.56),xx=x(e.time),ww=Math.max(8,x(e.time+e.duration)-xx),active=play>=e.time&&play<=e.time+Math.max(e.duration,.2),selected=this.selection?.id===e.id;
        if(e.duration===0){const cy=y+h/2;c.fillStyle=e.color;c.beginPath();c.moveTo(xx,cy-6);c.lineTo(xx+6,cy);c.lineTo(xx,cy+6);c.lineTo(xx-6,cy);c.closePath();c.fill();c.font=font(10,650);c.fillStyle=e.color;c.textAlign=xx>right-110?"right":"left";c.fillText(ellipsis(c,e.label,100),xx+(xx>right-110?-9:9),y+6);}
        else{round(c,xx,y,ww,h,Math.min(5,h/2));c.fillStyle=rgba(e.color,active?.55:.23);c.fill();c.strokeStyle=rgba(e.color,selected||active?1:.62);c.lineWidth=selected?2:1;c.stroke();}
        if(ww>48&&h>14){c.textAlign="left";c.font=font(11,650);c.fillStyle="#e7f1ff";c.fillText(ellipsis(c,e.label,ww-10),xx+5,y+h/2);}
        this.hits.push({x:xx-(e.duration===0?8:0),y,w:e.duration===0?16:ww,h,item:e});
      }
      const px=x(play);c.strokeStyle="#e5f8ff";c.lineWidth=1.4;c.beginPath();c.moveTo(px,top-7);c.lineTo(px,bottom+5);c.stroke();
      c.fillStyle="#e5f8ff";c.beginPath();c.moveTo(px-6,top-7);c.lineTo(px+6,top-7);c.lineTo(px,top+1);c.fill();
      c.textAlign="left";c.textBaseline="middle";c.fillStyle="#93adc6";c.font=font(11);c.fillText(play.toFixed(2)+" / "+end.toFixed(2)+" "+s.unit,left,bottom+20);
    }
    pick(x,y){
      for(let i=this.hits.length-1;i>=0;i--){const h=this.hits[i];if(x>=h.x&&x<=h.x+h.w&&y>=h.y&&y<=h.y+h.h)return h.item;}
      if(this.data?.type==="vector"){let best=null,min=100;for(const p of this.projected){if(!p.visible)continue;const sq=(p.x-x)**2+(p.y-y)**2;if(sq<min){min=sq;best=p.item;}}return best;}
      return null;
    }
    drag(dx,dy){if(this.data.type==="timeline")return;if(this.spatial){this.az-=dx*.007;this.el=clamp(this.el+dy*.006,-.14,1.42);}else{this.panX+=dx;this.panY+=dy;}}
    magnify(f){if(this.data.type!=="timeline")this.zoom=clamp(this.zoom*f,.42,3.5);}
    png(){const out=document.createElement("canvas");out.width=this.canvas.width;out.height=this.canvas.height;const c=out.getContext("2d");
      const g=c.createRadialGradient(out.width*.5,out.height*.34,0,out.width*.5,out.height*.4,out.width*.75);g.addColorStop(0,"#192c41");g.addColorStop(1,"#091321");c.fillStyle=g;c.fillRect(0,0,out.width,out.height);
      if(this.spatial&&this.gl&&!this.glFailed)c.drawImage(this.glCanvas,0,0);c.drawImage(this.canvas,0,0);
      c.fillStyle="#e5f1ff";c.font="600 "+Math.round(14*this.dpr)+"px system-ui";c.fillText(this.data.title,16*this.dpr,24*this.dpr);
      c.fillStyle="#99adc2";c.font=Math.round(10*this.dpr)+"px system-ui";c.fillText("Maya Visualization Studio · "+this.data.origin,16*this.dpr,41*this.dpr);
      return new Promise(resolve=>out.toBlob(resolve,"image/png"));
    }
  }
  window.MayaVizRenderer=Renderer;
})();
