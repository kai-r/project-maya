/* Built-in scenes are explicitly illustrative, not connected to production systems. */
(() => {
  "use strict";
  const C = ["#37d7c5","#76a5ff","#ba92ff","#f5b96e","#ef789d","#8bdf9a"];
  const scene=(type,title,description,rest)=>({version:1,type,title,description,origin:"example",...rest});
  const node=(id,label,kind,description,color,position,extra={})=>({id,label,kind,description,color,position,...extra});
  const link=(from,to,label,color,weight=1)=>({from,to,label,color,weight});
  const graph=scene("graph","Knowledge retrieval pipeline","A retrieval-augmented generation request from user input to grounded response.",{
    nodes:[
      node("prompt","User prompt","Input","Text supplied by the user.",C[0],[-5,0]),
      node("embed","Embedding","Transform","Convert the prompt to a numerical vector.",C[1],[-2.5,0]),
      node("qdrant","Vector search","Retrieval","Find relevant passages by vector similarity.",C[2],[0,1.4]),
      node("sql","Metadata","Retrieval","Filter and enrich the retrieved results.",C[3],[0,-1.4]),
      node("context","Context assembly","Transform","Combine the relevant passages and conversation.",C[1],[2.6,0]),
      node("llm","Local LLM","Inference","Generate an answer one token at a time.",C[0],[5.3,0]),
      node("answer","Grounded answer","Output","Return the answer with its sources.",C[5],[7.9,0]),
    ],links:[link("prompt","embed","text",C[0]),link("embed","qdrant","vector",C[1]),link("embed","sql","filters",C[3]),link("qdrant","context","matches",C[2]),link("sql","context","metadata",C[3]),link("context","llm","context",C[1]),link("llm","answer","tokens",C[5])]
  });
  const layers=[{id:"access",label:"01 · Access",color:C[0]},{id:"services",label:"02 · Services",color:C[1]},{id:"compute",label:"03 · Compute",color:C[2]},{id:"data",label:"04 · Storage",color:C[3]}];
  const infra=scene("infrastructure","Local AI infrastructure","Illustrative four-tier LAN architecture. The connections are not a live network scan.",{
    layers,nodes:[
      node("client","Browser","Client","User interface on the local network.",C[0],[-2,0,0],{layer:"access"}),
      node("api","Maya API","Gateway","Local API endpoint and session orchestration.",C[1],[1.2,0,0],{layer:"access"}),
      node("mcp","MCP knowledge","Service","Tool interface for approved retrieval operations.",C[1],[-2,0,0],{layer:"services"}),
      node("rag","RAG pipeline","Service","Embedding and context assembly.",C[1],[1.5,0,0],{layer:"services"}),
      node("cpu","Host CPU","Compute","Host-side processing and orchestration.",C[2],[-2,0,0],{layer:"compute"}),
      node("gpu","Local GPU","Compute","Model inference and KV cache.",C[2],[1.5,0,0],{layer:"compute"}),
      node("vectors","Qdrant","Vector store","Vector collections on local storage.",C[3],[-3.2,0,0],{layer:"data"}),
      node("db","MariaDB","SQL store","Structured knowledge and metadata.",C[3],[0,0,0],{layer:"data"}),
      node("nas","Model archive","NAS","Local model and file archive.",C[3],[3.2,0,0],{layer:"data"})
    ],links:[link("client","api","HTTPS / LAN",C[0]),link("api","mcp","tool call",C[1]),link("api","rag","query",C[1]),link("rag","gpu","inference",C[2]),link("mcp","vectors","lookup",C[3]),link("mcp","db","metadata",C[3]),link("cpu","gpu","compute",C[2]),link("gpu","nas","model",C[3]),link("rag","vectors","embedding",C[1])]
  });
  const cube=scene("scene","Distributed compute fabric","A spatial view of an illustrative compute fabric, with animated link traffic.",{
    nodes:[
      node("switch","Fabric switch","Switch","Routes traffic between compute and storage.",C[0],[0,1.7,0]),
      ...Array.from({length:8},(_,i)=>node("g"+i,"Worker "+(i+1),"GPU node","Compute resource "+(i+1),C[i%3],[(i%4-1.5)*2.7,-.7,i<4?-2.4:2.4])),
      node("store","Shared storage","Storage","Model assets and checkpoints.",C[3],[0,-2.8,0])
    ],links:Array.from({length:8},(_,i)=>link("switch","g"+i,"traffic",C[i%3])).concat(Array.from({length:8},(_,i)=>link("g"+i,"store","I/O",C[3],.5)))
  });
  // A seeded random generator makes the sample reproducible; each point actually has four coordinates.
  let seed=147;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  const centers=[[-3.7,1.2,-2,1.8],[2.6,1.8,-2,-2.3],[-3.2,-1.6,2.5,-2.1],[2.8,-1.5,2.3,2.5],[0,3.1,1.5,-.2],[0,-3.1,-1.9,.5]];
  const clusterNames=["Infrastructure","Security","Knowledge","Documents","Operations","Research"];
  const clusters=clusterNames.map((label,i)=>({id:"c"+i,label,color:C[i],description:"Synthetic cluster of related vectors."}));
  const vector=scene("vector","Semantic vector space","Explore six synthetic clusters in four dimensions. The W-axis is rotated into the visible XYZ projection.",{
    dimensions:4,clusters,points:centers.flatMap((c,k)=>Array.from({length:180},(_,i)=>({id:"p"+k+"_"+i,cluster:"c"+k,position:c.map(x=>x+(rnd()+rnd()+rnd()-1.5)*1.65)})))
  });
  const timeline=scene("timeline","Deployment and verification","An illustrative deployment trace, arranged by execution lane.",{
    unit:"s",events:[
      {id:"e1",label:"Gather facts",time:0,duration:2.4,lane:"Control",color:C[0],description:"Read facts and inventory."},
      {id:"e2",label:"Validate config",time:2.4,duration:2.2,lane:"Control",color:C[0]},
      {id:"e3",label:"Stage changes",time:4.6,duration:3.6,lane:"Target A",color:C[1]},
      {id:"e4",label:"Stage changes",time:4.6,duration:4.8,lane:"Target B",color:C[2]},
      {id:"e5",label:"Restart service",time:8.2,duration:1.6,lane:"Target A",color:C[1]},
      {id:"e6",label:"Restart service",time:9.4,duration:1.6,lane:"Target B",color:C[2]},
      {id:"e7",label:"Health checks",time:11,duration:2.7,lane:"Verification",color:C[3]},
      {id:"e8",label:"Verified",time:13.7,lane:"Verification",color:C[5],description:"All targets passed the illustrative verification."}
    ]
  });
  const inference=scene("inference","Inside a transformer","Educational transformer architecture with a calculated miniature LM-head example. Actual model tensors require engine instrumentation.",{
    nodes:[
      node("tokens","Token IDs","Input","Tokenization maps text to IDs.",C[0],[-6,0,0],{value:"[41, 19, 84]"}),
      node("embed","Embedding","Lookup","Read the learned vector for the token.",C[1],[-4,0,0]),
      node("attn","Attention","Transformer","Q, K and V projections; contextual weighted sum.",C[2],[-2,1,0]),
      node("cache","KV cache","State","Store keys and values for previously processed tokens.",C[3],[-2,-1.5,1]),
      node("ffn","Feed forward","Transformer","Apply learned matrix projections and nonlinear activation.",C[2],[0,1,0]),
      node("head","LM head","Logits","Project the hidden state onto vocabulary scores.",C[1],[2,0,0]),
      node("choice","Next token","Sampling","Compute logits and softmax from an illustrative hidden vector and output weight matrix; this is not a trained model trace.",C[5],[4,0,0],{calculation:{input:[.5,-.7,1.2,.3],temperature:1,weights:[{label:"server",values:[.7,-.9,1.1,.5],bias:.1},{label:"database",values:[.2,-.5,.8,.1],bias:.05},{label:"system",values:[.4,-.1,.45,.2]},{label:"client",values:[-.1,.4,.1,.1]},{label:"other",values:[-.3,.2,-.1,.1]}]}})
    ],links:[link("tokens","embed","IDs",C[0]),link("embed","attn","vectors",C[1]),link("attn","cache","K/V",C[3]),link("cache","attn","history",C[3]),link("attn","ffn","residual",C[2]),link("ffn","head","hidden state",C[1]),link("head","choice","logits",C[5])]
  });
  const presentation=scene("presentation","Local AI — architecture walkthrough","A multi-scene presentation with independent interactive views.",{scenes:[graph,infra,vector,inference,timeline]});
  window.MayaVizExamples=Object.freeze({graph,scene:cube,vector,timeline,infrastructure:infra,inference,presentation});
})();
