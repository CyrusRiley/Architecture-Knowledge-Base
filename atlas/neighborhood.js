"use strict";

const domains=["理论领域","技术领域","空间对象"];
const domain=id=>trees.indexOf([...homes.get(id)][0]);
const presets={"分类学习":[3,3,0],"综合探索":[2,2,1],"交叉探索":[1,1,2]};
const depthInputs=["up","down","hops"];
for(const key of depthInputs)$(key).innerHTML=[0,1,2,3,4].map(v=>'<option>'+v+'</option>').join("");
const nearEdges=[
  ...links.filter(l=>l.parent).sort((a,b)=>a.order-b.order).map(l=>({id:l.id,a:l.parent,b:l.child,link:l})),
  ...relations.map(r=>({id:r.id,a:r.start,b:r.end,relation:r}))
];
const edgeIndex=index(nearEdges), adj=new Map(nodes.map(n=>[n.id,[]]));
const factsByNode=new Map(nodes.map(n=>[n.id,0]));
for(const e of nearEdges){adj.get(e.a).push(e);adj.get(e.b).push(e)}
for(const c of claims)for(const id of c.nodes)factsByNode.set(id,factsByNode.get(id)+1);
const expanded=new Set(), past=[], future=[];
let scene, pendingView="focus", zoom=1, panX=0, panY=0;
const canvas=$("canvas"), world=$("world"), card=$("hoverCard");
const W=176,H=52,COL=246,ROW=70;

function setPreset(name){depthInputs.forEach((k,i)=>$(k).value=presets[name][i])}
setPreset("综合探索");

// First walk only knowledge edges. Around each reached anchor, walk ancestors
// and descendants separately; a parent never opens its unrelated descendants.
function computeNeighborhood(root){
  const candidates=new Map([[root,{id:root,cost:0}]]), steps=new Map([[root,0]]), queue=[root];
  function offer(id,owner,cost,role){
    if(!candidates.has(id)||cost<candidates.get(id).cost)candidates.set(id,{id,owner,cost,role});
  }
  for(let i=0;i<queue.length;i++){
    const id=queue[i],d=steps.get(id);
    if(d>=Number($("hops").value))continue;
    for(const e of adj.get(id)){
      if(!e.relation||!active(e.relation))continue;
      const next=id===e.a?e.b:e.a;
      if(steps.has(next))continue;
      steps.set(next,d+1);queue.push(next);
      offer(next,id,d+1,["理论关联","技术关联","空间对象关联"][domain(next)]);
    }
  }
  for(const anchor of queue)for(const direction of ["up","down"]){
    const seen=new Set([anchor]);let layer=[anchor];
    for(let depth=1;depth<=Number($(direction).value)&&layer.length;depth++){
      const following=[];
      for(const id of layer)for(const e of adj.get(id)){
        if(!e.link||(direction==="up"?e.b:e.a)!==id)continue;
        const next=direction==="up"?e.a:e.b;
        if(seen.has(next))continue;
        seen.add(next);following.push(next);
        offer(next,id,steps.get(anchor)+depth,direction==="up"?"上位概念":"下位概念");
      }
      layer=following;
    }
  }
  // A cheaper route to an owner always precedes its descendants in this order.
  const ordered=[...candidates.values()].sort((a,b)=>a.cost-b.cost);
  const visible=new Set(ordered.slice(0,Number($("budget").value)).map(p=>p.id));
  const groups=new Map();
  for(const p of ordered){
    if(visible.has(p.id)||!visible.has(p.owner))continue;
    const key=JSON.stringify([p.owner,p.role]);
    if(!groups.has(key))groups.set(key,{key,owner:p.owner,role:p.role,ids:[]});
    groups.get(key).ids.push(p.id);
    if(expanded.has(key))visible.add(p.id);
  }
  return {visible,groups,steps,total:candidates.size};
}

// Choose the deepest visible parent, using catalogue order to break ties.
// This preserves the left-to-right order even for secondary parents.
function branchLayout(model){
  const {visible}=model, points=new Map(), primary=new Set(), ranks=new Map();
  const childrenById=new Map([...visible].map(id=>[id,[]])), roots=[];
  function rank(id){
    if(ranks.has(id))return ranks.get(id);
    const ps=adj.get(id).filter(e=>e.link&&e.b===id&&visible.has(e.a));
    let best=null,depth=0;
    for(const e of ps){const d=rank(e.a)+1;if(d>depth){depth=d;best=e}}
    ranks.set(id,depth);
    if(best){primary.add(best.id);childrenById.get(best.a).push(id)}else roots.push(id);
    return depth;
  }
  for(const id of visible)rank(id);
  const order=new Map(links.map(l=>[l.child,l.order]));
  for(const kids of childrenById.values())kids.sort((a,b)=>order.get(a)-order.get(b));
  const badges=[];
  for(const group of model.groups.values()){
    const key=group.key;
    badges.push(key);childrenById.get(group.owner).push(key);childrenById.set(key,[]);
  }
  // Each subtree owns a contiguous vertical interval. Children share a trunk
  // and their parent's center bisects the first and last child centers.
  function subtree(id,col,items,top){
    const kids=childrenById.get(id);let bottom=top;
    for(const child of kids)bottom=subtree(child,col+1,items,bottom)+8;
    const y=kids.length?(items.get(kids[0]).y+items.get(kids.at(-1)).y)/2:top+ROW/2;
    items.set(id,{id,x:col*COL,y});
    return kids.length?bottom-8:top+ROW;
  }
  const fragments=roots.map(root=>{
    const items=new Map(),height=subtree(root,0,items,0);
    return {root,items,height,tree:domain(root),min:0,max:Math.max(...[...items.values()].map(p=>p.x))};
  });
  // Anchor the focus fragment first. Align subsequent fragments with linked
  // nodes already placed. Pack disconnected fragments into short rows.
  fragments.sort((a,b)=>Number(b.items.has(current))-Number(a.items.has(current)));
  // Primary trees sharing a secondary parent edge belong to one horizontal
  // coordinate system. Their rows can move independently, their columns cannot.
  const owners=new Map(), component=new Map();
  for(const f of fragments){
    component.set(f,f);
    for(const id of f.items.keys())owners.set(id,f);
  }
  function representative(f){
    while(component.get(f)!==f)f=component.get(f);
    return f;
  }
  for(const e of nearEdges)if(e.link&&visible.has(e.a)&&visible.has(e.b)&&!primary.has(e.id)){
    component.set(representative(owners.get(e.b)),representative(owners.get(e.a)));
  }
  const origins=new Map(),occupied=[[],[],[]];
  for(const f of fragments){
    const targets=[];
    for(const p of f.items.values())for(const e of adj.get(p.id)||[]){
      if(!e.relation||!active(e.relation)||!Number($("hops").value))continue;
      const target=points.get(e.a===p.id?e.b:e.a);
      if(target)targets.push(target.x-p.x);
    }
    targets.sort((a,b)=>a-b);
    const family=representative(f),locked=origins.has(family);
    const preferred=locked?origins.get(family):f.items.has(current)?-f.items.get(current).x:(targets[Math.floor(targets.length/2)]||0);
    let best;
    for(const offset of (locked?[0]:[0,-1,1,-2,2])){
      const x=preferred+offset*COL;
      const overlaps=occupied[f.tree].filter(r=>r.left<=x+f.max&&r.right>=x);
      const top=Math.max(0,...overlaps.map(r=>r.bottom+24));
      const score=top+Math.abs(offset)*(targets.length?120:70);
      if(!best||score<best.score)best={x,top,score};
    }
    origins.set(family,best.x);
    occupied[f.tree].push({left:best.x,right:best.x+f.max,bottom:best.top+f.height});
    for(const p of f.items.values())points.set(p.id,{...p,tree:f.tree,x:p.x+best.x,y:p.y+best.top});
  }
  const coords=[...points.values()];
  const left=Math.min(...coords.map(p=>p.x))-W/2-48,right=Math.max(...coords.map(p=>p.x))+W/2+48;
  let top=0;
  const bands=trees.map((_,tree)=>{
    const height=Math.max(0,...occupied[tree].map(r=>r.bottom))+46;
    const band={tree,left,right,top,bottom:top+height,height};
    for(const p of coords)if(p.tree===tree)p.y+=top+37;
    top+=height+26;
    return band;
  });
  return {points,primary,bands,badges,bounds:{left,right,top:0,bottom:bands.at(-1).bottom}};
}

function edgeGeometry(e,layout,lane){
  const a=layout.points.get(e.a),b=layout.points.get(e.b);
  const direction=b.x>=a.x?1:-1;
  const x1=a.x+direction*W/2,x2=b.x-direction*W/2;
  if(e.link&&layout.primary.has(e.id)){
    const trunk=(x1+x2)/2;
    return {d:'M '+x1+' '+a.y+' H '+trunk+' V '+b.y+' H '+x2,x:trunk,y:b.y};
  }
  // Vertical runs use gutters between fixed-width columns. Long horizontal
  // runs use the free strip at the edge of a domain.
  const offset=13+lane%5*4, sameColumn=a.x===b.x;
  const end=sameColumn?b.x+W/2:x2;
  const out=x1+direction*offset, into=sameColumn?out:end-direction*offset;
  const band=layout.bands[a.tree];
  const bridge=a.tree<=b.tree?band.bottom+5+lane%4*4:band.top-5-lane%4*4;
  if(sameColumn)return {d:'M '+x1+' '+a.y+' H '+out+' V '+b.y+' H '+end,x:out,y:(a.y+b.y)/2};
  return {d:'M '+x1+' '+a.y+' H '+out+' V '+bridge+' H '+into+' V '+b.y+' H '+end,x:(out+into)/2,y:bridge};
}
function svgEdge(e,i,layout){
  const g=edgeGeometry(e,layout,i),r=e.relation;
  const kind=r?r.kind:"分类层级",full=N.get(e.a).name+" → "+N.get(e.b).name+" · "+kind+(r?" · "+r.state:"");
  const classes=r?["knowledge",domain(e.a)===domain(e.b)?"within":"across",["综合待核","待复核","失去来源"].includes(r.state)?"uncertain":"",touches(r,current)?"direct":"secondary"]:["level",layout.primary.has(e.id)?"primary":"auxiliary"];
  return '<g role="button" tabindex="0" class="diagram-edge '+classes.join(" ")+'" data-near-edge="'+esc(e.id)+'" aria-label="'+esc(full)+'"><title>'+esc(full)+'</title><path class="edge-hit" d="'+g.d+'"/><path class="stroke" d="'+g.d+'" '+(r?'marker-end="url(#arrow)"':'')+'/>'+(r?'<text x="'+g.x+'" y="'+(g.y-3)+'">'+esc(kind)+'</text>':'')+'</g>';
}
const measure=document.createElement("canvas").getContext("2d");
function placeLabels(){
  const obstacles=[...scene.points.values()].map(p=>({x:p.x,y:p.y,w:W+8,h:H+6}));
  for(const el of world.querySelectorAll(".diagram-edge.direct text")){
    const path=el.parentElement.querySelector(".stroke"),len=path.getTotalLength();
    const width=el.getComputedTextLength()+8;
    let best,least=Infinity;
    for(const t of [.5,.3,.7,.16,.84,.4,.6,.22,.78])for(const offset of [-9,11]){
      const p=path.getPointAtLength(len*t),y=p.y+offset;
      let score=0;
      for(const o of obstacles){
        const dx=(o.w+width)/2-Math.abs(o.x-p.x),dy=(o.h+18)/2-Math.abs(o.y-y);
        if(dx>0&&dy>0)score+=Math.min(dx,width)*Math.min(dy,18);
      }
      if(score<least){least=score;best={x:p.x,y,w:width,h:18}}
    }
    el.setAttribute("x",best.x);el.setAttribute("y",best.y+4);obstacles.push(best);
  }
}
function shortName(name){
  measure.font='600 15px "Microsoft YaHei",system-ui,sans-serif';
  if(measure.measureText(name).width<=W-18)return name;
  let s="";for(const char of name){if(measure.measureText(s+char+"…").width>W-18)break;s+=char}
  return s+"…";
}
function svgNode(p,model){
  const n=N.get(p.id), color=colors[p.tree], step=model.steps.get(p.id);
  const cls=p.id===current?"root":step===1?"first-relation":step>1?"remote-relation":"classification";
  const meta=n.type+" · "+factsByNode.get(p.id)+" 条主张";
  return '<g role="button" tabindex="0" class="diagram-node '+cls+'" data-inspect="'+esc(p.id)+'" aria-label="'+esc(n.name+" · "+meta)+'" transform="translate('+p.x+' '+p.y+')" style="--accent:'+color[0]+';--wash:'+color[1]+'"><rect x="-88" y="-26" width="176" height="52" rx="8"/><text class="node-name" y="-1">'+esc(shortName(n.name))+'</text><text class="node-meta" y="17">'+esc(meta)+'</text></g>';
}
function drawNeighborhood(){
  clearHover(true);
  const q=$("search").value.trim(), results=$("nearResults");results.hidden=!q;
  if(q){const hits=matchingNodes(q);results.innerHTML='<small>全库搜索 · '+hits.length+' 项</small> '+hits.map(n=>btn("data-node",n.id,n.name)).join("")}
  const model=computeNeighborhood(current);scene=branchLayout(model);
  const edges=nearEdges.filter(e=>model.visible.has(e.a)&&model.visible.has(e.b)&&(!e.relation||Number($("hops").value)>0&&active(e.relation)));
  const bands=scene.bands.map(b=>'<g class="zone" data-zone="'+b.tree+'"><rect x="'+b.left+'" y="'+b.top+'" width="'+(b.right-b.left)+'" height="'+b.height+'" rx="14" fill="'+colors[b.tree][1]+'"/><text class="band-label" x="'+(b.left+15)+'" y="'+(b.top+22)+'" fill="'+colors[b.tree][0]+'">'+domains[b.tree]+'</text></g>');
  const badges=scene.badges.map(key=>{
    const g=model.groups.get(key),p=scene.points.get(key),owner=scene.points.get(g.owner),open=expanded.has(key);
    const label=(open?"− 收起 ":"＋ 其他 ")+g.ids.length+" 项"+g.role;
    return '<path class="more-path" d="M '+(owner.x+W/2)+' '+owner.y+' H '+(p.x-COL/2)+' V '+p.y+' H '+(p.x-W/2)+'"/><g role="button" tabindex="0" class="more-nodes" aria-expanded="'+open+'" data-expand="'+esc(key)+'" transform="translate('+p.x+' '+p.y+')"><rect x="-88" y="-17" width="176" height="34" rx="16"/><text y="5">'+esc(label)+'</text></g>';
  });
  world.innerHTML=bands.join("")+edges.map((e,i)=>svgEdge(e,i,scene)).join("")+badges.join("")+[...model.visible].map(id=>svgNode(scene.points.get(id),model)).join("");
  placeLabels();
  if(selectedNear&&!model.visible.has(selectedNear))selectedNear=null;
  $("focusName").textContent=N.get(current).name;
  $("nearStatus").textContent="显示 "+model.visible.size+" 个节点 · 折叠 "+(model.total-model.visible.size)+" 个";
  $("budgetValue").textContent=$("budget").value;
  for(const b of $("presets").children)b.setAttribute("aria-pressed",presets[b.dataset.preset].every((v,i)=>v===Number($(depthInputs[i]).value)));
  $("previousFocus").disabled=!past.length;$("nextFocus").disabled=!future.length;
  paintSelection();
  if(pendingView){frame(pendingView);pendingView=null}else camera();
}
function paintSelection(){
  const selectedEdge=edge?.id||hierarchy?.id,neighbors=new Set();
  for(const el of world.querySelectorAll("[data-near-edge]")){
    const e=edgeIndex.get(el.dataset.nearEdge),incident=e.a===selectedNear||e.b===selectedNear;
    el.classList.toggle("highlight",incident||e.id===selectedEdge);
    if(incident){neighbors.add(e.a);neighbors.add(e.b)}
  }
  for(const el of world.querySelectorAll("[data-inspect]")){
    const id=el.dataset.inspect;
    el.classList.toggle("chosen",id===selectedNear);el.classList.toggle("neighbor",neighbors.has(id));el.classList.toggle("fixed",id===pinned);
  }
  $("pinNear").textContent=pinned===(selectedNear||current)?"取消固定":"固定选中项";
  $("pinnedJump").hidden=!pinned;
  if(pinned)$("pinnedJump").textContent="已固定 · "+N.get(pinned).name;
}
function camera(){
  world.setAttribute("transform","translate("+(canvas.clientWidth/2+panX)+" "+(canvas.clientHeight/2+panY)+") scale("+zoom+")");
  canvas.dataset.lod=zoom<.32?"far":zoom<.72?"mid":"near";
  $("scale").textContent=Math.round(zoom*100)+"%";
}
function frame(mode){
  if(!scene||!canvas.clientWidth)return;
  const b=scene.bounds,f=scene.points.get(current);
  const fit=Math.min((canvas.clientWidth-24)/(b.right-b.left),(canvas.clientHeight-20)/(b.bottom-b.top),1.2);
  zoom=mode==="all"?fit:Math.max(.52,fit);
  const x=mode==="all"?(b.left+b.right)/2:f.x,y=mode==="all"?(b.top+b.bottom)/2:f.y;
  panX=-x*zoom;panY=-y*zoom;camera();
}
function changeFocus(previous,remember){
  if(remember){past.push(previous);future.length=0}
  expanded.clear();pendingView="focus";clearHover(true);
}
function resetNeighborhood(){
  past.length=future.length=0;selectedNear=null;expanded.clear();setPreset("综合探索");$("budget").value=35;pendingView="focus";clearHover(true);
}
function switchView(value){
  isNear=value;selectedNear=edge=hierarchy=null;clearHover(true);
  $("forest").hidden=value;$("neighborhood").hidden=!value;
  $("treeView").setAttribute("aria-pressed",String(!value));$("nearView").setAttribute("aria-pressed",String(value));
  pendingView="focus";render();
}
$("nearView").onclick=()=>switchView(true);$("treeView").onclick=()=>switchView(false);
function parametersChanged(){expanded.clear();selectedNear=edge=hierarchy=null;pendingView="focus";render()}
for(const key of depthInputs)$(key).onchange=parametersChanged;
$("budget").oninput=parametersChanged;
$("presets").onclick=e=>{if(e.target.dataset.preset){setPreset(e.target.dataset.preset);parametersChanged()}};
$("defaultNear").onclick=()=>{setPreset("综合探索");$("budget").value=35;$("kind").value=$("status").value="";parametersChanged()};
$("previousFocus").onclick=()=>{if(past.length){future.push(current);showNode(past.pop(),false)}};
$("nextFocus").onclick=()=>{if(future.length){past.push(current);showNode(future.pop(),false)}};
$("pinNear").onclick=()=>{const id=selectedNear||current;pinned=pinned===id?null:id;render()};
$("pinnedJump").onclick=()=>{if(pinned)showNode(pinned)};
$("fitGraph").onclick=()=>frame("all");$("homeFocus").onclick=()=>frame("focus");
function magnify(factor,x=0,y=0){
  const next=Math.max(.04,Math.min(3,zoom*factor)),ratio=next/zoom;
  panX=x+(panX-x)*ratio;panY=y+(panY-y)*ratio;zoom=next;camera();clearHover(true);
}
$("zoomIn").onclick=()=>magnify(1.2);$("zoomOut").onclick=()=>magnify(1/1.2);
canvas.addEventListener("wheel",e=>{
  e.preventDefault();const r=canvas.getBoundingClientRect();
  magnify(e.deltaY<0?1.15:1/1.15,e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
},{passive:false});

let hovering=null,openTimer,hideTimer,drag=null,wasDragged=false;
function clearHover(immediate){
  clearTimeout(openTimer);clearTimeout(hideTimer);hovering=null;
  card.classList.remove("shown");card.setAttribute("aria-hidden","true");
  if(immediate)card.hidden=true;
}
function openCard(el){
  if(!el.isConnected||drag)return;
  const id=el.dataset.inspect,n=N.get(id),tree=domain(id);
  card.innerHTML='<small>'+domains[tree]+' · '+esc(n.type)+'</small><h3>'+esc(n.name)+'</h3><p>'+esc(n.summary||n.definition)+'</p><small>'+factsByNode.get(id)+' 条主张 · '+adj.get(id).filter(e=>e.relation).length+' 条知识关系 · '+Object.keys(n.basis).length+' 处依据</small>';
  card.hidden=false;card.style.setProperty("--accent",colors[tree][0]);
  const plot=$("plot").getBoundingClientRect(),r=el.getBoundingClientRect();
  const x=r.right-plot.left+card.offsetWidth<plot.width?r.right-plot.left-4:r.left-plot.left-card.offsetWidth+4;
  card.style.left=Math.max(4,Math.min(plot.width-card.offsetWidth-4,x))+"px";
  card.style.top=Math.max(4,Math.min(plot.height-card.offsetHeight-4,r.top-plot.top))+"px";
  card.getBoundingClientRect();card.classList.add("shown");card.setAttribute("aria-hidden","false");
}
function scheduleClose(){
  if(!card.classList.contains("shown")){clearHover(true);return}
  clearTimeout(openTimer);clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>clearHover(false),100);
}
canvas.onpointerover=e=>{
  const el=e.target.closest("[data-inspect]");if(!el||drag)return;
  clearTimeout(hideTimer);if(el===hovering)return;
  clearHover(true);hovering=el;openTimer=setTimeout(()=>openCard(el),1000);
};
canvas.onpointerout=e=>{
  if(hovering&&!hovering.contains(e.relatedTarget)&&!card.contains(e.relatedTarget))scheduleClose();
};
card.onpointerenter=()=>clearTimeout(hideTimer);
card.onpointerleave=e=>{if(!hovering?.contains(e.relatedTarget))scheduleClose()};
function selectNode(id){
  selectedNear=id;edge=hierarchy=null;paintSelection();renderDetail();
}
canvas.onpointerdown=e=>{
  wasDragged=false;if(e.button!==0||e.target.closest('[role="button"]'))return;
  clearHover(true);drag={x:e.clientX,y:e.clientY,panX,panY};canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(!drag)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.abs(dx)+Math.abs(dy)>3)wasDragged=true;
  panX=drag.panX+dx;panY=drag.panY+dy;camera();
};
canvas.onlostpointercapture=()=>{drag=null};
function activate(target){
  clearHover(true);
  const item=target.closest("[data-inspect],[data-expand],[data-near-edge]");
  if(!item){if(!wasDragged)selectNode(null);return}
  if(item.dataset.inspect){selectNode(item.dataset.inspect);return}
  if(item.dataset.expand){
    const key=item.dataset.expand,old=scene.points.get(current);
    if(expanded.has(key))expanded.delete(key);else expanded.add(key);
    render();const next=scene.points.get(current);
    panX+=(old.x-next.x)*zoom;panY+=(old.y-next.y)*zoom;camera();return;
  }
  const e=edgeIndex.get(item.dataset.nearEdge);
  selectedNear=null;if(e.relation){displayEdge(e.id);return}
  edge=null;hierarchy=e.link;paintSelection();renderDetail();$("detail").scrollIntoView({block:"nearest"});
}
canvas.onclick=e=>activate(e.target);
canvas.ondblclick=e=>{const id=e.target.closest("[data-inspect]")?.dataset.inspect;if(id)showNode(id)};
canvas.onkeydown=e=>{
  const id=e.target.closest("[data-inspect]")?.dataset.inspect;
  if(e.key==="Enter"&&id){e.preventDefault();showNode(id)}
  else if([" ","Enter"].includes(e.key)){e.preventDefault();activate(e.target)}
};
new ResizeObserver(()=>{if(isNear)camera()}).observe(canvas);

