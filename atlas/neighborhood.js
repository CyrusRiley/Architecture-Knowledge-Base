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
const branchModes=new Map();
let scene, pendingView="focus", zoom=1, panX=0, panY=0;
const canvas=$("canvas"), world=$("world"), card=$("hoverCard");
const W=176,H=52,COL=294,ROW=64;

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
  // Within each distance, give each discovery branch a turn before taking
  // its next sibling. A long catalogue list cannot exhaust the entire budget.
  const siblingOrder=new Map(),counts=new Map();
  for(const p of candidates.values()){
    const key=JSON.stringify([p.cost,p.owner,p.role]),n=counts.get(key)||0;
    siblingOrder.set(p.id,n);counts.set(key,n+1);
  }
  const ordered=[...candidates.values()].sort((a,b)=>a.cost-b.cost||siblingOrder.get(a.id)-siblingOrder.get(b.id));
  const visible=new Set(ordered.slice(0,Number($("budget").value)).map(p=>p.id));
  const groups=new Map();
  for(const p of ordered){
    if(visible.has(p.id)||!visible.has(p.owner))continue;
    const key=JSON.stringify([p.owner,p.role]);
    if(!groups.has(key))groups.set(key,{key,owner:p.owner,role:p.role,ids:[]});
    groups.get(key).ids.push(p.id);
    if(expanded.has(key))visible.add(p.id);
  }
  return pruneBranches(root,candidates,visible,groups,steps);
}

// Classify each candidate once, including children outside the initial budget.
// A multi-parent child follows its deepest catalogue parent for branch controls.
function pruneBranches(root,candidates,base,groups,steps){
  const parent=new Map(),depth=new Map(),kids=new Map();
  function level(id){
    if(depth.has(id))return depth.get(id);
    let d=0;
    for(const e of adj.get(id)){
      if(!e.link||e.b!==id||!candidates.has(e.a))continue;
      const next=level(e.a)+1;
      if(next>d){d=next;parent.set(id,e.a)}
    }
    depth.set(id,d);return d;
  }
  for(const id of candidates.keys())level(id);
  for(const [id,p] of parent){
    if(!kids.has(p))kids.set(p,[]);
    kids.get(p).push(id);
  }
  const protectedPath=new Set();
  for(let p=root;p!=null;p=parent.get(p))protectedPath.add(p);
  // A manually opened relationship entry may also be a classification child.
  // Keep it accessible even if the automatic column allowance is exhausted.
  const requested=new Set();
  for(const [key,g] of groups)if(expanded.has(key))for(const id of g.ids)requested.add(id);
  const columnLoad=new Map(),weight=new Map();
  function footprint(id){
    if(weight.has(id))return weight.get(id);
    const sum=(kids.get(id)||[]).filter(k=>base.has(k)).reduce((n,k)=>n+footprint(k),0);
    const size=Math.max(1,sum);weight.set(id,size);return size;
  }
  for(const id of candidates.keys())if(!weight.has(id))footprint(id);
  const column=id=>domain(id)+"/"+depth.get(id);
  for(const id of base){
    const col=column(id);
    columnLoad.set(col,(columnLoad.get(col)||0)+weight.get(id));
  }
  const visible=new Set(),states=new Map();
  function visit(id,blocked,forced){
    const show=protectedPath.has(id)||requested.has(id)||!blocked&&(base.has(id)||forced);
    if(show)visible.add(id);
    const children=kids.get(id)||[],mode=branchModes.get(id)||(forced?"all":"partial");
    const demand=children.filter(k=>base.has(k)).reduce((n,k)=>n+weight.get(k),0);
    const total=columnLoad.get(domain(id)+"/"+(depth.get(id)+1))||1;
    // Share a vertical budget among branches using the same domain and depth.
    const quota=Math.min(6,Math.max(2,Math.round(10*demand/total)));
    let used=0;
    for(const child of children){
      const partial=base.has(child)&&used<quota;
      if(partial)used+=Math.min(3,weight.get(child));
      const hide=show&&(mode==="closed"||mode==="partial"&&!partial);
      visit(child,(blocked&&!protectedPath.has(id))||hide,show&&mode==="all");
    }
    if(show&&children.some(k=>!protectedPath.has(k))){
      const hidden=children.filter(k=>!visible.has(k));
      states.set(id,{mode,hidden,total:children.length});
    }
  }
  for(const id of candidates.keys())if(!parent.has(id))visit(id,false,false);
  // Budget badges for knowledge and upper-classification paths are independent.
  for(const [key,g] of groups){
    if(!expanded.has(key))g.ids=g.ids.filter(id=>!visible.has(id));
    if(!g.ids.length||!visible.has(g.owner)||g.role==="下位概念")groups.delete(key);
  }
  for(const [owner,s] of states)if(s.mode!=="closed"&&s.hidden.length){
    const key=JSON.stringify([owner,"下位概念"]);
    groups.set(key,{key,owner,role:"下位概念",ids:s.hidden,branch:true});
  }
  return {visible,groups,states,steps,total:candidates.size};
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
    for(const child of kids){
      const gap=childrenById.get(child).length?17:3;
      if(bottom>top)bottom+=gap;
      bottom=subtree(child,col+1,items,bottom);
    }
    const y=kids.length?(items.get(kids[0]).y+items.get(kids.at(-1)).y)/2:top+ROW/2;
    items.set(id,{id,x:col*COL,y});
    return kids.length?bottom:top+ROW;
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
  // Widen busy inter-column gutters after packing so all domains stay aligned.
  const columns=[...new Set(coords.map(p=>p.x))].sort((a,b)=>a-b);
  const xs=new Map([[columns[0],columns[0]]]);
  const drawnEdges=nearEdges.filter(e=>visible.has(e.a)&&visible.has(e.b)&&(!e.relation||Number($("hops").value)&&active(e.relation)));
  for(let i=1;i<columns.length;i++){
    const prev=columns[i-1],next=columns[i];
    let traffic=0;
    for(const e of drawnEdges){
      const a=points.get(e.a),b=points.get(e.b);
      if(Math.min(a.x,b.x)<=prev&&Math.max(a.x,b.x)>=next)traffic+=a.tree===b.tree?1:3;
    }
    xs.set(next,xs.get(prev)+next-prev+Math.min(74,traffic*3));
  }
  for(const p of coords)p.x=xs.get(p.x);
  const left=Math.min(...coords.map(p=>p.x))-W/2-48,right=Math.max(...coords.map(p=>p.x))+W/2+48;
  let top=0;
  const bands=trees.map((_,tree)=>{
    const height=Math.max(0,...occupied[tree].map(r=>r.bottom))+46;
    const band={tree,left,right,top,bottom:top+height,height};
    for(const p of coords)if(p.tree===tree)p.y+=top+37;
    top+=height+48;
    return band;
  });
  return {points,primary,bands,badges,bounds:{left,right,top:0,bottom:bands.at(-1).bottom}};
}

function edgePorts(edges,layout){
  const buckets=new Map(),ports=new Map();
  for(const e of edges)for(const end of ["a","b"]){
    const p=layout.points.get(e[end]),q=layout.points.get(e[end==="a"?"b":"a"]);
    const vertical=!e.link&&p.tree!==q.tree&&Math.abs(q.x-p.x)<Math.abs(q.y-p.y)*.85;
    const side=vertical?(q.y>p.y?"bottom":"top"):e.link?(end==="a"?"right":"left"):(q.x>=p.x?"right":"left");
    const key=JSON.stringify([p.id,side]);
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push({e,end,p,side,vertical,sort:vertical?q.x:q.y});
  }
  for(const batch of buckets.values()){
    batch.sort((a,b)=>a.sort-b.sort||a.e.id.localeCompare(b.e.id));
    batch.forEach(({e,end,p,side,vertical},i)=>{
      const spread=(i-(batch.length-1)/2)*Math.min(7,(vertical?W-36:H-12)/batch.length);
      const dx=side==="right"?1:side==="left"?-1:0,dy=side==="bottom"?1:side==="top"?-1:0;
      if(!ports.has(e.id))ports.set(e.id,{});
      ports.get(e.id)[end]={x:p.x+dx*W/2+(vertical?spread:0),y:p.y+dy*H/2+(vertical?0:spread),dx,dy};
    });
  }
  return ports;
}
const offsetPoint=(p,d)=>({x:p.x+p.dx*d,y:p.y+p.dy*d});
function curvePath(segments){
  const point=p=>p.x+" "+p.y;
  return "M "+point(segments[0][0])+segments.map(s=>" C "+s.slice(1).map(point).join(" ")).join("");
}
// Round routing waypoints with tangent-continuous cubic segments.
function roundedRoute(points){
  points=points.filter((p,i)=>i===0||p.x!==points[i-1].x||p.y!==points[i-1].y);
  const segments=[];let last=points[0];
  function toward(a,b,ratio){return {x:a.x+(b.x-a.x)*ratio,y:a.y+(b.y-a.y)*ratio}}
  const line=end=>segments.push([last,toward(last,end,1/3),toward(last,end,2/3),end]);
  for(let i=1;i<points.length-1;i++){
    const p=points[i],prev=points[i-1],next=points[i+1];
    const inset=q=>toward(p,q,Math.min(.48,40/(Math.hypot(p.x-q.x,p.y-q.y)||1)));
    const enter=inset(prev),leave=inset(next);
    line(enter);segments.push([enter,toward(enter,p,2/3),toward(leave,p,2/3),leave]);last=leave;
  }
  line(points.at(-1));return segments;
}
function edgeGeometry(e,layout,lane){
  const {a,b}=layout.ports.get(e.id),from=layout.points.get(e.a),to=layout.points.get(e.b);
  const length=Math.hypot(a.x-b.x,a.y-b.y);
  const reach=Math.min(170,Math.max(34,length*.44));
  const direct=[[a,offsetPoint(a,reach),offsetPoint(b,reach),b]];
  const obstacles=[...layout.points.values()].filter(p=>p!==from&&p!==to);
  // Charge for travelling alongside a previously drawn knowledge edge.
  // A crossing at a different angle occupies a different direction bucket.
  const traffic=layout.traffic??=new Map();
  function evaluate(route){
    const hits=new Set(),cells=new Set();
    let distance=0,overlap=0;
    for(const [p,c,d,q] of route){
      const extent=Math.hypot(c.x-p.x,c.y-p.y)+Math.hypot(d.x-c.x,d.y-c.y)+Math.hypot(q.x-d.x,q.y-d.y);
      if(!extent)continue;
      const left=Math.min(p.x,c.x,d.x,q.x)-W/2-4,right=Math.max(p.x,c.x,d.x,q.x)+W/2+4;
      const top=Math.min(p.y,c.y,d.y,q.y)-H/2-4,bottom=Math.max(p.y,c.y,d.y,q.y)+H/2+4;
      const nearby=obstacles.filter(o=>o.x>=left&&o.x<=right&&o.y>=top&&o.y<=bottom);
      const steps=Math.max(4,Math.ceil(extent/10));
      let px=p.x,py=p.y;
      for(let i=1;i<=steps;i++){
        const t=i/steps,u=1-t;
        const x=u**3*p.x+3*u*u*t*c.x+3*u*t*t*d.x+t**3*q.x;
        const y=u**3*p.y+3*u*u*t*c.y+3*u*t*t*d.y+t**3*q.y;
        for(const o of nearby)if(Math.abs(o.x-x)<W/2+4&&Math.abs(o.y-y)<H/2+4)hits.add(o.id);
        if(e.relation){
          const angle=(Math.round(Math.atan2(y-py,x-px)*4/Math.PI)+8)%4;
          const cell=[Math.round(x/12),Math.round(y/12),angle].join();
          if(!cells.has(cell)){cells.add(cell);overlap+=traffic.get(cell)||0}
        }
        distance+=Math.hypot(x-px,y-py);px=x;py=y;
      }
    }
    return {route,hits:hits.size,overlap,cells,score:distance+overlap*28};
  }
  let best=evaluate(direct);
  if(best.hits||best.overlap||from.tree!==to.tree){
    const band=layout.bands[from.tree],gap=12+lane%5*5;
    const outward=offsetPoint(a,24),inward=offsetPoint(b,24);
    const lanes=from.tree<=to.tree?[band.bottom+gap,band.top-gap]:[band.top-gap,band.bottom+gap];
    for(const y of lanes)for(const side of (a.dy||b.dy?[1,-1]:[1])){
      const exitX=a.dx?outward.x:from.x+side*(to.x>=from.x?1:-1)*(W/2+gap);
      const entryX=b.dx?inward.x:to.x+side*(from.x>=to.x?1:-1)*(W/2+gap);
      const route=roundedRoute([a,outward,{x:exitX,y:outward.y},{x:exitX,y},{x:entryX,y},{x:entryX,y:inward.y},inward,b]);
      const alternative=evaluate(route);
      if(alternative.hits<best.hits||alternative.hits===best.hits&&alternative.score<best.score)best=alternative;
    }
  }
  for(const cell of best.cells)traffic.set(cell,(traffic.get(cell)||0)+1);
  const label=best.route[Math.floor(best.route.length/2)];
  return {d:curvePath(best.route),x:(label[0].x+label[3].x)/2,y:(label[0].y+label[3].y)/2};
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
  scene.ports=edgePorts(edges,scene);
  const bands=scene.bands.map(b=>'<g class="zone" data-zone="'+b.tree+'"><rect x="'+b.left+'" y="'+b.top+'" width="'+(b.right-b.left)+'" height="'+b.height+'" rx="14" fill="'+colors[b.tree][1]+'"/><text class="band-label" x="'+(b.left+15)+'" y="'+(b.top+22)+'" fill="'+colors[b.tree][0]+'">'+domains[b.tree]+'</text></g>');
  const badges=scene.badges.map(key=>{
    const g=model.groups.get(key),p=scene.points.get(key),owner=scene.points.get(g.owner),open=expanded.has(key);
    const label=(open?"− 收起 ":"＋ 其他 ")+g.ids.length+" 项"+g.role;
    const start={x:owner.x+W/2,y:owner.y},end={x:p.x-W/2,y:p.y},mid=(start.x+end.x)/2;
    const d=curvePath([[start,{x:mid,y:start.y},{x:mid,y:end.y},end]]);
    return '<path class="more-path" d="'+d+'"/><g role="button" tabindex="0" class="more-nodes" aria-expanded="'+open+'" data-expand="'+esc(key)+'" transform="translate('+p.x+' '+p.y+')"><rect x="-88" y="-17" width="176" height="34" rx="16"/><text y="5">'+esc(label)+'</text></g>';
  });
  const toggles=[];
  for(const [id,state] of model.states){
    const p=scene.points.get(id);
    function control(x,mode,icon,label){
      const title=N.get(id).name+" · "+label;
      return '<g class="branch-control" role="button" tabindex="0" data-branch="'+esc(id)+'" data-mode="'+mode+'" aria-label="'+esc(title)+'" transform="translate('+x+' '+(p.y+20)+')"><title>'+esc(title)+'</title><rect x="-11" y="-10" width="22" height="20" rx="5"/><text y="5">'+icon+'</text></g>';
    }
    const closed=state.mode==="closed";
    toggles.push(control(p.x+W/2-4,closed?"partial":"closed",closed?"＋":"−",closed?"恢复部分展开":"收起子树"));
    toggles.push(state.mode==="all"?control(p.x+W/2+20,"partial","◐","恢复部分展开"):control(p.x+W/2+20,"all","»","全部展开"));
  }
  scene.groups=model.groups;
  world.innerHTML=bands.join("")+edges.map((e,i)=>svgEdge(e,i,scene)).join("")+badges.join("")+[...model.visible].map(id=>svgNode(scene.points.get(id),model)).join("")+toggles.join("");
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
  zoom=mode==="all"?fit:Math.max(.84,fit);
  const x=mode==="all"?(b.left+b.right)/2:f.x,y=mode==="all"?(b.top+b.bottom)/2:f.y;
  panX=-x*zoom;panY=-y*zoom;camera();
}
function changeFocus(previous,remember){
  if(remember){past.push(previous);future.length=0}
  expanded.clear();branchModes.clear();pendingView="focus";clearHover(true);
}
function resetNeighborhood(){
  past.length=future.length=0;selectedNear=null;expanded.clear();branchModes.clear();setPreset("综合探索");$("budget").value=35;pendingView="focus";clearHover(true);
}
function switchView(value){
  isNear=value;selectedNear=edge=hierarchy=null;clearHover(true);
  $("forest").hidden=value;$("neighborhood").hidden=!value;
  $("treeView").setAttribute("aria-pressed",String(!value));$("nearView").setAttribute("aria-pressed",String(value));
  pendingView="focus";render();
}
$("nearView").onclick=()=>switchView(true);$("treeView").onclick=()=>switchView(false);
function parametersChanged(){expanded.clear();branchModes.clear();selectedNear=edge=hierarchy=null;pendingView="focus";render()}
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
  const item=target.closest("[data-inspect],[data-expand],[data-near-edge],[data-branch]");
  if(!item){if(!wasDragged)selectNode(null);return}
  if(item.dataset.inspect){selectNode(item.dataset.inspect);return}
  if(item.dataset.expand||item.dataset.branch){
    const key=item.dataset.expand,old=scene.points.get(current),group=scene.groups.get(key);
    if(item.dataset.branch)branchModes.set(item.dataset.branch,item.dataset.mode);
    else if(group.branch)branchModes.set(group.owner,"all");
    else if(expanded.has(key))expanded.delete(key);else expanded.add(key);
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

