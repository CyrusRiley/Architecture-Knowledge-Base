"use strict";

// Keep the original records on each edge so inspection uses the same evidence.
const nearEdges=[
  ...relations.map(r=>({id:r.id,a:r.start,b:r.end,relation:r})),
  ...links.filter(l=>l.parent).map(l=>({id:l.id,a:l.parent,b:l.child,link:l}))
];
const edgeIndex=index(nearEdges);
const adjacency=new Map(nodes.map(n=>[n.id,[]]));
for(const e of nearEdges){
  adjacency.get(e.a).push(e);
  if(e.b!==e.a)adjacency.get(e.b).push(e);
}
for(const [id,list] of adjacency){
  // Knowledge relations first, then parents, then children in catalogue order.
  const rank=e=>e.relation?0:e.b===id?1:2;
  list.sort((a,b)=>rank(a)-rank(b)||(a.link?.order??0)-(b.link?.order??0)||a.id.localeCompare(b.id,"zh-Hans"));
}
const claimCounts=new Map();
for(const c of claims)for(const id of c.nodes)claimCounts.set(id,(claimCounts.get(id)||0)+1);
const focusHistory=[], expandedBranches=new Set();
let panX=0,panY=0,zoom=.85;
const shownLimit=id=>id===current?6:3;

function computeNeighborhood(root,radius){
  const queue=[root], distance=new Map([[root,0]]), branches=new Map();
  const excluded=new Set(), beyond=new Set();
  for(let i=0;i<queue.length;i++){
    const id=queue[i],level=distance.get(id);
    for(const e of adjacency.get(id)){
      if(e.relation&&!active(e.relation)){excluded.add(e.id);continue}
      const next=e.a===id?e.b:e.a;
      if(distance.has(next))continue;
      if(level===radius){beyond.add(next);continue}
      distance.set(next,level+1);queue.push(next);
      if(!branches.has(id))branches.set(id,[]);
      branches.get(id).push(next);
    }
  }
  return {distance,branches,excluded,beyond};
}

// Place each shortest-path subtree in its own vertical band on either side.
function branchLayout(model){
  const points=new Map([[current,{id:current,x:0,y:0}]]), badges=[];
  function childrenOf(id){
    const all=model.branches.get(id)||[];
    const count=expandedBranches.has(id)?all.length:Math.min(all.length,shownLimit(id));
    const items=all.slice(0,count).map(child=>({id:child,kids:childrenOf(child)}));
    if(count<all.length)items.push({parent:id,count:all.length-count,kids:[]});
    return items;
  }
  function measure(item){
    item.height=Math.max(1,item.kids.reduce((sum,k)=>sum+measure(k),0));
    return item.height;
  }
  function place(items,side,depth,top){
    for(const item of items){
      const x=side*depth*295,y=(top+item.height/2)*78;
      if(item.id)points.set(item.id,{id:item.id,x,y});else badges.push({...item,x,y});
      place(item.kids,side,depth+1,top);top+=item.height;
    }
  }
  const first=childrenOf(current);
  const fullOrder=[...new Set(adjacency.get(current).map(e=>e.a===current?e.b:e.a))];
  for(const side of [-1,1]){
    const group=first.filter(item=>(item.id?fullOrder.indexOf(item.id):fullOrder.length)%2===(side===1?0:1));
    const total=group.reduce((sum,k)=>sum+measure(k),0);
    place(group,side,1,-total/2);
  }
  return {points,badges};
}
function edgeGeometry(a,b){
  if(a.x===b.x){
    const sign=a.x<0?-1:1,x=a.x+sign*84,m=(a.y+b.y)/2;
    return {d:'M '+x+' '+a.y+' C '+(x+sign*76)+' '+a.y+' '+(x+sign*76)+' '+b.y+' '+x+' '+b.y,x:x+sign*57,y:m};
  }
  const sign=Math.sign(b.x-a.x), start=a.x+sign*84,end=b.x-sign*84,mid=(start+end)/2;
  return {d:'M '+start+' '+a.y+' C '+mid+' '+a.y+' '+mid+' '+b.y+' '+end+' '+b.y,x:mid,y:(a.y+b.y)/2};
}
function svgEdge(e,points){
  const g=edgeGeometry(points.get(e.a),points.get(e.b)), r=e.relation;
  const caption=r?r.kind:"分类层级", full=N.get(e.a).name+" → "+N.get(e.b).name+" · "+caption+(r?" · "+r.state:"");
  const pending=r&&["综合待核","待复核","失去来源"].includes(r.state);
  return '<g role="button" tabindex="0" data-near-edge="'+esc(e.id)+'" aria-label="'+esc(full)+'" class="diagram-edge '+(r?"knowledge":"level")+(pending?" uncertain":"")+'"><title>'+esc(full)+'</title><path class="edge-hit" d="'+g.d+'"/><path class="stroke" d="'+g.d+'" '+(r?'marker-end="url(#arrow)"':'')+'/>'+(r?'<text x="'+g.x+'" y="'+(g.y-5)+'">'+esc(caption)+'</text>':'')+'</g>';
}
function svgNode(p,distance){
  const n=N.get(p.id),color=colors[trees.indexOf([...homes.get(p.id)][0])];
  const letters=[...n.name], label=letters.length>11?letters.slice(0,10).join("")+"…":n.name;
  const count=claimCounts.get(n.id)||0;
  const meta=(distance===0?"焦点":distance+" 步")+(n.type==="研究问题"?" · 研究问题":"")+(count?" · "+count+" 条主张":"");
  return '<g role="button" tabindex="0" class="diagram-node '+(distance===0?'root':'')+(inspected===p.id?' inspected':'')+'" style="--accent:'+color[0]+';--wash:'+color[1]+'" transform="translate('+p.x+' '+p.y+')" data-inspect="'+esc(p.id)+'" data-distance="'+distance+'" aria-label="'+esc(n.name+" · "+meta)+'"><title>'+esc(n.name+" · "+n.id)+'</title><rect x="-84" y="-25" width="168" height="50" rx="8"/><text y="-2">'+esc(label)+'</text><text class="node-meta" y="16">'+esc(meta)+'</text></g>';
}
function drawNeighborhood(){
  const q=$("search").value.trim(), results=$("nearResults");
  results.hidden=!q;
  if(q){
    const matches=matchingNodes(q);
    results.innerHTML='<small>全库搜索 · '+matches.length+' 项</small> '+matches.map(n=>btn("data-node",n.id,n.name)).join("");
  }
  const model=computeNeighborhood(current,Number($("radius").value));
  const {points,badges}=branchLayout(model);
  const edges=nearEdges.filter(e=>points.has(e.a)&&points.has(e.b)&&(!e.relation||active(e.relation)));
  const extra=badges.map(b=>{
    const path=edgeGeometry(points.get(b.parent),b);
    return '<path class="more-path" d="'+path.d+'"/><g class="more-nodes" role="button" tabindex="0" data-expand="'+esc(b.parent)+'" transform="translate('+b.x+' '+b.y+')"><rect x="-84" y="-16" width="168" height="32" rx="16"/><text y="5">还有 '+b.count+' 项 ＋</text></g>';
  });
  $("world").innerHTML=edges.map(e=>svgEdge(e,points)).join("")+extra.join("")+[...points.values()].map(p=>svgNode(p,model.distance.get(p.id))).join("");
  $("focusName").textContent=N.get(current).name;
  $("previousFocus").disabled=!focusHistory.length;
  $("nearStatus").textContent=(model.distance.size===1?"当前条件下没有更多近邻。 ":"")+"已显示 "+points.size+" 个节点 · 分支暂折叠 "+(model.distance.size-points.size)+" 个节点 · 步数边界外紧邻 "+model.beyond.size+" 个节点 · 邻域内筛除 "+model.excluded.size+" 条关联";
  camera();
}
function camera(){
  const canvas=$("canvas");
  $("world").setAttribute("transform","translate("+(canvas.clientWidth/2+panX)+" "+(canvas.clientHeight/2+panY)+") scale("+zoom+")");
  $("scale").textContent=Math.round(zoom*100)+"%";
}
function homeCamera(){panX=panY=0;zoom=.85;camera()}
function changeFocus(previous,remember){
  if(remember)focusHistory.push(previous);
  expandedBranches.clear();homeCamera();
}
function resetNeighborhood(){
  focusHistory.length=0;expandedBranches.clear();$("radius").value="2";homeCamera();
}
function switchView(value){
  isNear=value;inspected=edge=hierarchy=null;
  $("forest").hidden=value;$("neighborhood").hidden=!value;
  if(value)homeCamera();
  $("treeView").setAttribute("aria-pressed",String(!value));$("nearView").setAttribute("aria-pressed",String(value));
  render();
}
$("treeView").onclick=()=>switchView(false);
$("nearView").onclick=()=>switchView(true);
$("radius").onchange=()=>{inspected=edge=hierarchy=null;render()};
$("previousFocus").onclick=()=>{
  const prev=focusHistory.pop();if(!prev)return;
  showNode(prev,false);
};
$("homeFocus").onclick=homeCamera;
function magnify(factor,x=0,y=0){
  const next=Math.max(.25,Math.min(2.5,zoom*factor)),ratio=next/zoom;
  panX=x+(panX-x)*ratio;panY=y+(panY-y)*ratio;zoom=next;camera();
}
$("zoomIn").onclick=()=>magnify(1.2);
$("zoomOut").onclick=()=>magnify(1/1.2);
const canvas=$("canvas");
canvas.addEventListener("wheel",e=>{
  e.preventDefault();const r=canvas.getBoundingClientRect();
  magnify(e.deltaY<0?1.15:1/1.15,e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
},{passive:false});
let drag=null;
canvas.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('[role="button"]'))return;
  drag={x:e.clientX-panX,y:e.clientY-panY};canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{if(drag){panX=e.clientX-drag.x;panY=e.clientY-drag.y;camera()}};
canvas.onlostpointercapture=()=>{drag=null};
function inspectDiagram(target){
  const item=target.closest("[data-inspect],[data-near-edge],[data-expand]");
  if(!item)return;
  if(item.dataset.expand){expandedBranches.add(item.dataset.expand);drawNeighborhood();return}
  if(item.dataset.nearEdge){
    const e=edgeIndex.get(item.dataset.nearEdge);
    if(e.relation){displayEdge(e.id);return}
    hierarchy=e.link;edge=inspected=null;
  }else{
    inspected=item.dataset.inspect;edge=hierarchy=null;
  }
  render();$("detail").scrollIntoView({block:"nearest"});
}
canvas.onclick=e=>inspectDiagram(e.target);
canvas.onkeydown=e=>{if(["Enter"," "].includes(e.key)){e.preventDefault();inspectDiagram(e.target)}};
new ResizeObserver(()=>{if(isNear)camera()}).observe(canvas);

