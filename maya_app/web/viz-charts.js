// SPDX-License-Identifier: MIT
// Spec: docs/maya-core/spec/web-ui.md
/* Static Canvas charts. Only bounded and normalized numbers/labels enter this renderer. */
(() => {
  "use strict";
  const {palette}=MayaVizSchema;
  const colors=[...palette,"#a3cde7","#ec9c78","#d5d67b","#a5a4ee","#67b8a8","#d69cc3"];
  const TAU=2*Math.PI;
  const fmt=n=>n===0?"0":Math.abs(n)>=1e6||Math.abs(n)<.001?n.toExponential(2):Number(n.toPrecision(8)).toString();
  const axisFmt=n=>n===0?"0":Math.abs(n)>=1e6||Math.abs(n)<.001?n.toExponential(2):Number(n.toPrecision(5)).toString();
  const extent=values=>[Math.min(...values),Math.max(...values)];
  const quantile=(sorted,p)=>{
    const i=(sorted.length-1)*p,j=Math.floor(i);
    return sorted[j]+(sorted[Math.min(j+1,sorted.length-1)]-sorted[j])*(i-j);
  };
  function boxStats(values){
    const sorted=values.slice().sort((a,b)=>a-b),q1=quantile(sorted,.25),median=quantile(sorted,.5),q3=quantile(sorted,.75);
    const iqr=q3-q1,lo=q1-1.5*iqr,hi=q3+1.5*iqr;
    const inside=sorted.filter(v=>v>=lo&&v<=hi);
    return {count:sorted.length,min:sorted[0],q1,median,q3,max:sorted.at(-1),low:inside[0],high:inside.at(-1),outliers:sorted.filter(v=>v<lo||v>hi)};
  }
  function histogram(values,bins){
    let [min,max]=extent(values);
    if(max-min<Math.max(1e-12,Math.max(Math.abs(min),Math.abs(max))*1e-12)){const pad=Math.max(Math.abs(min)*.05,.5);min-=pad;max+=pad;}
    const width=(max-min)/bins,counts=Array(bins).fill(0);
    for(const v of values)counts[Math.max(0,Math.min(bins-1,Math.floor((v-min)/width)))]++;
    return counts.map((count,i)=>({low:min+i*width,high:i===bins-1?max:min+(i+1)*width,count}));
  }
  function prepare(s){
    const items=[],groups=[],unit=s.unit?" "+s.unit:"";
    const value=v=>fmt(v)+unit, rawValue=v=>String(v)+unit;
    const item=(label,color,detail,extra={})=>{
      const o={id:"data-"+items.length,label,color,detail,...extra};items.push(o);return o;
    };
    let legend=[];
    if(s.chart==="histogram"){
      const bins=histogram(s.series[0].values,s.bins);
      groups.push(bins.map((b,i)=>item(fmt(b.low)+" – "+fmt(b.high),s.series[0].color,
        [["Interval", "["+value(b.low)+", "+value(b.high)+(i===bins.length-1?"]":")")],["Count",String(b.count)]],{...b,value:b.count,tooltip:b.count+" samples"})));
    }else if(s.chart==="box"){
      groups.push(s.series.map(a=>{
        const b=boxStats(a.values);
        return item(a.label,a.color,[["Samples",String(b.count)],["Minimum",value(b.min)],["Q1",value(b.q1)],["Median",value(b.median)],["Q3",value(b.q3)],["Maximum",value(b.max)],["Lower whisker",value(b.low)],["Upper whisker",value(b.high)],["Outliers",b.outliers.length?b.outliers.map(value).join(", "):"None"]],{...b,tooltip:"Median "+value(b.median)});
      }));
    }else if(s.chart==="pie"||s.chart==="donut"){
      const total=s.series[0].values.reduce((a,b)=>a+b,0);
      groups.push(s.series[0].values.map((v,i)=>item(s.labels[i],colors[i],[
        ["Value",rawValue(v)],["Share",fmt(v/total*100)+"%"]
      ],{value:v,share:v/total,tooltip:value(v)+" · "+(v/total*100).toFixed(1)+"%"})));
      legend=groups[0];
    }else if(s.chart==="heatmap"){
      const [min,max]=extent(s.series.flatMap(a=>a.values));
      const mix=(a,b,t)=>"#"+a.map((v,i)=>Math.round(v+(b[i]-v)*t).toString(16).padStart(2,"0")).join("");
      const shade=v=>min<0&&max>0
        ?v<0?mix([29,47,65],[92,152,241],v/min):mix([29,47,65],[246,179,90],v/max)
        :mix([24,45,66],[55,215,197],max===min?.65:(v-min)/(max-min));
      s.series.forEach(a=>groups.push(a.values.map((v,i)=>item(a.label+" · "+s.labels[i],shade(v),[["Row",a.label],["Column",s.labels[i]],["Value",rawValue(v)]],{value:v,tooltip:value(v)}))));
      return {items,groups,legend,min,max,shade};
    }else{
      s.series.forEach(a=>groups.push(a.values.map((v,i)=>s.chart==="scatter"
        ?item(a.label+" · "+(i+1),a.color,[[s.xLabel||"X",String(v[0])],[s.yLabel||"Y",rawValue(v[1])]],{x:v[0],value:v[1],tooltip:fmt(v[0])+", "+value(v[1])})
        :item(a.label+" · "+s.labels[i],a.color,[["Category",s.labels[i]],["Series",a.label],["Value",rawValue(v)]],{value:v,tooltip:value(v)}))));
      legend=s.series;
    }
    return {items,groups,legend};
  }
  function text(c,t,x,y,align="center",size=11,color="#c4d8e9",weight=500){
    c.font=weight+" "+size+"px system-ui, sans-serif";c.fillStyle=color;c.textAlign=align;c.textBaseline="middle";c.fillText(t,x,y);
  }
  function fit(c,t,w){
    if(c.measureText(t).width<=w)return t;
    let a=t;while(a.length&&c.measureText(a+"…").width>w)a=a.slice(0,-1);
    return a?a+"…":"";
  }
  function line(c,x1,y1,x2,y2,color="#39536c",width=1){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();
  }
  function rect(r,o,x,y,w,h){
    const c=r.c;c.fillStyle=o.color;c.fillRect(x,y,w,h);
    if(r.selection===o||r.hover===o){c.strokeStyle="#f2f7ff";c.lineWidth=1.5;c.strokeRect(x,y,w,h);}
    r.hits.push({item:o,x,y,w:Math.max(1,w),h:Math.max(1,h)});
  }
  function point(r,o,x,y,radius=4){
    const c=r.c;c.beginPath();c.arc(x,y,radius,0,TAU);c.fillStyle=o.color;c.fill();
    if(r.selection===o||r.hover===o){c.strokeStyle="#ffffff";c.lineWidth=2;c.stroke();}
    r.hits.push({item:o,x:x-7,y:y-7,w:14,h:14});
  }
  // Rounded tick domains, including exact zero for bars and histogram counts.
  function scale(values,zero=false,integer=false){
    let [lo,hi]=extent(values);
    if(zero){lo=Math.min(lo,0);hi=Math.max(hi,0);}
    if(hi-lo<Math.max(1e-12,Math.max(Math.abs(lo),Math.abs(hi))*1e-12)){const pad=Math.max(Math.abs(lo)*.05,.5);lo-=zero&&lo===0?0:pad;hi+=pad;}
    const rough=(hi-lo)/5,power=10**Math.floor(Math.log10(rough)),step=Math.max(integer?1:0,[1,2,2.5,5,10].find(x=>x*power>=rough)*power);
    lo=Math.floor(lo/step)*step;hi=Math.ceil(hi/step)*step;
    const ticks=Array.from({length:Math.round((hi-lo)/step)+1},(_,i)=>Number((lo+i*step).toPrecision(12)));
    return {lo,hi,ticks};
  }
  function draw(r){
    const c=r.c,s=r.data,m=r.chartModel,{groups,legend}=m,W=r.w,H=r.h;
    // Leave space for the surrounding viewport controls and PNG header.
    let top=55,left=64,right=W-22,bottom=H-48;
    if(legend.length){
      c.font="500 11px system-ui";let x=18,y=top;
      for(const l of legend){
        const name=fit(c,l.label,Math.max(55,Math.min(170,W-60))),w=c.measureText(name).width+27;
        if(x+w>W-12&&x>18){x=18;y+=18;}
        c.fillStyle=l.color;c.fillRect(x,y-4,9,9);text(c,name,x+14,y,"left");x+=w;
      }
      top=y+29;
    }
    if(right-left<55||bottom-top<45){text(c,"Enlarge the view to explore the chart",W/2,H/2);return;}
    const showX=s.xLabel||s.chart==="histogram"?" "+(s.xLabel||"Value"):"";
    const axisTitle=s.yLabel|| (s.chart==="histogram"?"Count":s.unit);
    const catLabels=labels=>{
      const step=(right-left)/labels.length,stride=Math.max(1,Math.ceil(68/step));
      c.font="500 11px system-ui";
      labels.forEach((label,i)=>{if(i%stride===0)text(c,fit(c,label,Math.max(10,step*stride-6)),left+(i+.5)*step,bottom+14);});
    };
    if(s.chart==="pie"||s.chart==="donut"){
      const cx=W/2,cy=(top+bottom)/2,radius=Math.min((bottom-top)/2-4,W*.34),inner=s.chart==="donut"?radius*.57:0;
      if(radius<12)return;
      let start=-Math.PI/2;
      for(const o of groups[0]){
        const end=start+TAU*o.share;if(o.share<=0)continue;
        c.beginPath();c.arc(cx,cy,radius,start,end);
        if(inner)c.arc(cx,cy,inner,end,start,true);else c.lineTo(cx,cy);
        c.closePath();c.fillStyle=o.color;c.fill();
        c.strokeStyle=r.selection===o||r.hover===o?"#ffffff":"#162738";c.lineWidth=2;c.stroke();
        const a=(start+end)/2,rr=(radius+inner)/2;
        if(o.share>=.065)text(c,(o.share*100).toFixed(1)+"%",cx+Math.cos(a)*rr,cy+Math.sin(a)*rr,"center",11,"#091624",700);
        const from=start,to=end;
        r.hits.push({item:o,x:cx-radius,y:cy-radius,w:radius*2,h:radius*2,contains:(x,y)=>{
          const d=Math.hypot(x-cx,y-cy),a=((Math.atan2(y-cy,x-cx)+Math.PI/2+TAU)%TAU)-Math.PI/2;
          return d>=inner&&d<=radius&&a>=from&&a<=to;
        }});start=end;
      }
      if(inner){text(c,"Total",cx,cy-9,"center",11);text(c,fmt(groups[0].reduce((a,o)=>a+o.value,0))+(s.unit?" "+s.unit:""),cx,cy+10,"center",16,"#e5f1ff",650);}
      return;
    }
    if(s.chart==="heatmap"){
      left=Math.min(118,Math.max(65,W*.23));right=W-22;bottom=H-62;
      const dx=(right-left)/s.labels.length,dy=(bottom-top)/groups.length;
      if(dx<=0||dy<=0)return;
      const stride=Math.max(1,Math.ceil(15/dy));
      groups.forEach((g,j)=>{
        c.font="500 11px system-ui";
        if(j%stride===0)text(c,fit(c,s.series[j].label,left-12),left-7,top+(j+.5)*dy,"right");
        g.forEach((o,i)=>{
          const x=left+i*dx,y=top+j*dy;
          rect(r,o,x+1,y+1,Math.max(.5,dx-2),Math.max(.5,dy-2));
          const col=o.color,lum=(parseInt(col.slice(1,3),16)*.2126+parseInt(col.slice(3,5),16)*.7152+parseInt(col.slice(5,7),16)*.0722);
          c.font="500 11px system-ui";
          if(dy>=17&&c.measureText(fmt(o.value)).width<dx-6)text(c,fmt(o.value),x+dx/2,y+dy/2,"center",11,lum>145?"#071724":"#e5f1ff");
        });
      });
      catLabels(s.labels);
      const y=H-20,x1=left,x2=right;
      const grad=c.createLinearGradient(x1,y,x2,y);
      grad.addColorStop(0,m.shade(m.min));if(m.min<0&&m.max>0)grad.addColorStop(-m.min/(m.max-m.min),m.shade(0));grad.addColorStop(1,m.shade(m.max));
      c.fillStyle=grad;c.fillRect(x1,y-13,x2-x1,6);
      text(c,fmt(m.min),x1,y,"left",10);text(c,fmt(m.max)+(s.unit?" "+s.unit:""),x2,y,"right",10);
      if(m.min<0&&m.max>0)text(c,"0",x1+(x2-x1)*(-m.min/(m.max-m.min)),y,"center",10);
      return;
    }
    const values=s.chart==="box"?groups[0].flatMap(o=>[o.min,o.max]):m.items.map(o=>o.value);
    const ys=scale(values,["bar","histogram"].includes(s.chart),s.chart==="histogram"); 
    c.font="500 11px system-ui";left=Math.max(52,Math.min(W*.3,Math.max(...ys.ticks.map(v=>c.measureText(axisFmt(v)).width))+22));
    if(right-left<45)return;
    const Y=v=>bottom-(v-ys.lo)/(ys.hi-ys.lo)*(bottom-top);
    ys.ticks.forEach(v=>{const y=Y(v);line(c,left,y,right,y,v===0?"#a1bbd2":"#365068",v===0?1.5:1);text(c,axisFmt(v),left-8,y,"right",10);});
    if(axisTitle){c.font="500 11px system-ui";text(c,fit(c,axisTitle+(s.yLabel&&s.unit?" ("+s.unit+")":""),right-left),left,top-12,"left");}
    const n=s.labels?.length||groups[0].length,dx=(right-left)/n,X=i=>left+(i+.5)*dx;
    if(s.chart==="bar"){
      const bw=dx*.76/groups.length;
      groups.forEach((g,j)=>g.forEach((o,i)=>{
        const x=X(i)-dx*.38+j*bw,y=Y(o.value),base=Y(0);
        rect(r,o,x+1,Math.min(y,base),Math.max(.5,bw-2),Math.max(1,Math.abs(y-base)));
        c.font="500 11px system-ui";
        const label=axisFmt(o.value),ly=o.value>=0?y-9:y+9;
        if(m.items.length<=24&&bw>c.measureText(label).width+7){
          if(ly>=top+6&&ly<=bottom-6)text(c,label,x+bw/2,ly,"center",11,"#e5f1ff",600);
          else if(Math.abs(y-base)>22){
            const rgb=[1,3,5].map(k=>parseInt(o.color.slice(k,k+2),16));
            const lum=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
            text(c,label,x+bw/2,o.value>=0?y+10:y-10,"center",11,lum>145?"#091624":"#eef5ff",650);
          }
        }
      }));catLabels(s.labels);
    }else if(s.chart==="line"){
      groups.forEach(g=>{
        g.slice(1).forEach((o,i)=>line(c,X(i),Y(g[i].value),X(i+1),Y(o.value),o.color,2));
        g.forEach((o,i)=>point(r,o,X(i),Y(o.value),n>30?2.5:4));
      });catLabels(s.labels);
    }else if(s.chart==="scatter"){
      const xs=scale(m.items.map(o=>o.x)),x=v=>left+(v-xs.lo)/(xs.hi-xs.lo)*(right-left);
      xs.ticks.forEach(v=>{line(c,x(v),top,x(v),bottom,"#29445a");text(c,axisFmt(v),x(v),bottom+14,"center",10);});
      for(const o of m.items)point(r,o,x(o.x),Y(o.value),m.items.length>200?3:4);
    }else if(s.chart==="histogram"){
      const bin=groups[0],base=Y(0);
      bin.forEach((o,i)=>rect(r,o,left+i*dx+.5,Y(o.count),Math.max(.5,dx-1),Math.max(1,base-Y(o.count))));
      const stride=Math.max(1,Math.ceil(58/dx));
      bin.forEach((o,i)=>{if(i%stride===0&&(n-i)*dx>=46)text(c,axisFmt(o.low),left+i*dx,bottom+14,"center",10);});
      text(c,axisFmt(bin.at(-1).high),right,bottom+14,"right",10);
    }else if(s.chart==="box"){
      groups[0].forEach((o,i)=>{
        const x=X(i),bw=Math.min(54,dx*.55);
        line(c,x,Y(o.low),x,Y(o.high),o.color,1.5);
        for(const v of [o.low,o.high])line(c,x-bw*.32,Y(v),x+bw*.32,Y(v),o.color,1.5);
        rect(r,o,x-bw/2,Y(o.q3),bw,Math.max(1,Y(o.q1)-Y(o.q3)));
        line(c,x-bw/2,Y(o.median),x+bw/2,Y(o.median),"#101c29",2.5);
        o.outliers.forEach(v=>point(r,o,x,Y(v),3));
        r.hits.push({item:o,x:x-bw/2,y:Y(o.high)-5,w:bw,h:Y(o.low)-Y(o.high)+10});
      });catLabels(s.series.map(a=>a.label));
    }
    if(showX){c.font="500 11px system-ui";text(c,fit(c,showX.trim(),right-left),(left+right)/2,H-14);}
  }
  window.MayaVizCharts=Object.freeze({prepare,draw,histogram,boxStats,scale});
})();
