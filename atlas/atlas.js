"use strict";
const {sources,nodes,relations,claims,tree_links:links}=window.ATLAS;
const $=id=>document.getElementById(id);
const index=arr=>new Map(arr.map(v=>[v.id,v]));
const N=index(nodes), S=index(sources);
const trees=["理论","技术","形态"], titles=["理论","技术","空间形态"];
const colors=[["#365b8d","#edf2fa"],["#246656","#eaf3ee"],["#8a582d","#f8f0e5"]];
const icons=['<path d="m3 9 13-6 13 6-13 6z m0 6 13 6 13-6 m-26 6 13 6 13-6"/>','<path d="M5 24 15 7l12 17z M5 24l13-7 9 7 M15 7l3 10"/><circle cx="15" cy="7" r="3"/><circle cx="5" cy="24" r="3"/><circle cx="27" cy="24" r="3"/>','<path d="M3 26V13l7-3v16zm10 0V6l7-3v23zm10 0V15l6-3v14z"/>'];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const btn=(attr,id,label,cls="")=>'<button class="'+cls+'" '+attr+'="'+esc(id)+'">'+esc(label)+'</button>';
const tag=s=>'<span class="tag '+(/核|失去/.test(s)?"pending":"")+'">'+esc(s)+'</span>';
const children=new Map(), parents=new Map(), homes=new Map();
for(const l of [...links].sort((a,b)=>a.order-b.order)){
  const k=l.tree+"/"+(l.parent||""); if(!children.has(k))children.set(k,[]);children.get(k).push(l.child);
  if(!parents.has(l.child))parents.set(l.child,[]);if(l.parent)parents.get(l.child).push(l.parent);
  if(!homes.has(l.child))homes.set(l.child,new Set());homes.get(l.child).add(l.tree);
}
function ancestors(ids){
  const all=new Set(ids), stack=[...all];while(stack.length){for(const p of parents.get(stack.pop())||[])if(!all.has(p)){all.add(p);stack.push(p)}}
  return all;
}
const cross=r=>[...homes.get(r.start)].some(t=>!homes.get(r.end).has(t));
const initial=N.has("S4")?"S4":nodes[0].id;
let current=initial, pinned=null, edge=null, more=false;
let isNear=false, inspected=null, hierarchy=null;
let opened=new Set(), closed=new Set();
function options(id,values,title){$(id).innerHTML='<option value="">'+title+'</option>'+[...new Set(values)].sort().map(v=>'<option>'+esc(v)+'</option>').join("")}
options("kind",relations.map(r=>r.kind),"全部类型");options("status",relations.map(r=>r.state),"全部状态");
$("stats").innerHTML=[[nodes.length,"节点"],[claims.length,"主张"],[relations.filter(cross).length,"跨树关系"]].map(([n,s])=>'<div><b>'+n+'</b><small>'+s+'</small></div>').join("");
const active=r=>(!$("kind").value||r.kind===$("kind").value)&&(!$("status").value||r.state===$("status").value);
const touches=(r,id)=>r.start===id||r.end===id;
const other=(r,id)=>r.start===id?r.end:r.start;
function showNode(id,remember=true){
  if(isNear && id!==current)changeFocus(current,remember);
  inspected=hierarchy=null;
  current=id;edge=null;more=false;closed.clear();$("search").value="";
  for(const p of ancestors([id]))if(p!==id)opened.add(p);
  for(const r of relations.filter(r=>touches(r,id)&&active(r))){
    const target=other(r,id);
    for(const p of ancestors([target]))if(p!==target)opened.add(p);
  }
  render();
  if(isNear)$("neighborhood").scrollIntoView({block:"nearest"});
  else document.querySelector(".selected")?.scrollIntoView({block:"nearest"});
}
function matchingNodes(query){
  const q=query.trim().toLowerCase();
  return nodes.filter(n=>[n.name,n.id,...n.aliases].some(v=>v.toLowerCase().includes(q)));
}
function drawForest(direct){
  const q=$("search").value.trim().toLowerCase();
  const hits=new Set(matchingNodes(q).map(n=>n.id));
  const allowed=ancestors(hits), related=new Set(direct.map(r=>other(r,current))), branch=ancestors([...related,current]);
  $("forest").innerHTML=trees.map((t,i)=>{
    function row(id,depth,path){
      if(q&&!allowed.has(id))return "";
      const kids=children.get(t+"/"+id)||[], key=path+"/"+id, expand=(opened.has(id)||q)&&!closed.has(id);
      const code=/^[A-Z][\d.]*(?:-[\w]+)?$/.test(id)?'<span class="code">'+esc(id)+'</span>':"";
      return '<div class="row '+(id===current?"selected":related.has(id)?"related":branch.has(id)?"lineage":"")+'" style="--indent:'+Math.min(depth*14,70)+'px">'+(kids.length?'<button class="toggle" data-fold="'+esc(id)+'" aria-label="'+esc((expand?"折叠":"展开")+N.get(id).name)+'" aria-expanded="'+!!expand+'">'+(expand?"⌄":"›")+'</button>':'<span class="toggle">·</span>')+'<button class="label" data-node="'+esc(id)+'">'+code+esc(N.get(id).name)+'</button></div>'+(expand?kids.map(k=>row(k,depth+1,key)).join(""):"");
    }
    const roots=children.get(t+"/")||[];
    return '<article class="column" style="--accent:'+colors[i][0]+';--wash:'+colors[i][1]+'"><div class="colhead"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.4">'+icons[i]+'</svg><h2>'+titles[i]+'</h2><small>'+roots.length+' 个一级分支</small></div><div class="tree">'+(roots.map(k=>row(k,0,t)).join("")||'<p class="empty">无匹配节点</p>')+'</div></article>';
  }).join("");
}
function refs(record,open=false){
  return Object.keys(record.basis).map(k=>{
    const s=S.get(k), linkify=text=>esc(text).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    const history=(s.history||[]).map(v=>'<details><summary>历史摘录 · '+esc(v.version)+'</summary><p>'+linkify(v.text)+'</p></details>').join("");
    return '<details class="source" '+(open?"open":"")+'><summary>'+esc(s.file)+' · 第 '+s.line+' 行'+(!s.active?" · 已移除":"")+'</summary><small>'+esc(s.path.join(" / "))+'</small>'+(s.columns&&s.columns!==s.text?'<p><small>'+esc(s.columns)+'</small></p>':'')+'<p>'+linkify(s.text)+'</p><small>'+esc(s.verification)+' · 版本 '+s.version+' · '+esc(s.id)+'</small>'+history+'</details>';
  }).join("");
}
function claimHtml(c){return '<div class="claim">'+tag(c.state)+esc(c.text)+'<p class="note">'+esc(c.conditions)+' · '+esc(c.evidence)+'</p>'+refs(c)+'</div>'}
function nodeFact(c){
  if(!isNear)return claimHtml(c);
  return '<details class="fact-entry"><summary>'+esc(c.text)+'</summary>'+tag(c.state)+'<p class="note">'+esc(c.conditions)+' · '+esc(c.evidence)+'</p>'+refs(c)+'</details>';
}
function displayEdge(id){
  hierarchy=inspected=null;
  edge=relations.find(r=>r.id===id);
  render();$("detail").scrollIntoView({block:"nearest"});
}
function treeWires(){
  const forest=$("forest");
  forest.querySelector(".treeWires")?.remove();
  if(isNear||innerWidth<=800)return;
  const area=forest.getBoundingClientRect();
  function end(id){
    for(const el of forest.querySelectorAll('button[data-node="'+CSS.escape(id)+'"]')){
      const row=el.getBoundingClientRect(), col=el.closest(".tree").getBoundingClientRect();
      if(row.top>=col.top && row.bottom<=col.bottom)return {x:col.left-area.left,w:col.width,y:(row.top+row.bottom)/2-area.top};
    }
  }
  const head=end(current);
  if(!head)return;
  const paths=[];
  for(const r of relations.filter(r=>touches(r,current)&&active(r)&&cross(r))){
    const tail=end(other(r,current));if(!tail||tail.x===head.x)continue;
    const [left,right]=head.x<tail.x?[head,tail]:[tail,head];
    const x=left.x+left.w-4, y=right.x+4;
    const d=y-x<50?'M '+x+' '+left.y+' C '+(x+15)+' '+left.y+' '+(y-15)+' '+right.y+' '+y+' '+right.y:
      'M '+x+' '+left.y+' H '+(x+8)+' V '+(area.height+4)+' H '+(y-8)+' V '+right.y+' H '+y;
    paths.push('<path data-wire="'+esc(r.id)+'" d="'+d+'" '+(r.state==="综合待核"?'stroke-dasharray="4 4"':'')+'><title>'+esc(r.kind+" · "+r.reason)+'</title></path>');
  }
  forest.insertAdjacentHTML("beforeend",'<svg class="treeWires" aria-hidden="true">'+paths.join("")+'</svg>');
}
document.addEventListener("scroll",treeWires,true);
window.addEventListener("resize",treeWires);
$("forest").addEventListener("click",e=>{if(e.target.dataset.wire)displayEdge(e.target.dataset.wire)});
function graph(direct){
  $("graphTitle").textContent=N.get(current).name+"的直接联系";
  $("pin").textContent=pinned===current?"取消固定":"固定此节点比较";
  const sorted=[...direct].sort((a,b)=>Number(cross(b))-Number(cross(a)));
  $("map").innerHTML='<div class="links">'+(more?sorted:sorted.slice(0,4)).map(r=>'<div class="edgeRow">'+btn("data-node",r.start,N.get(r.start).name)+'<button data-edge="'+esc(r.id)+'" class="wire '+(r.state==="综合待核"?"candidate ":"")+(edge?.id===r.id?"selEdge":"")+'" aria-label="'+esc(r.kind+"："+r.reason)+'"><svg aria-hidden="true" viewBox="0 0 200 24" preserveAspectRatio="none"><path d="M1 12 H198 m-7 -5 7 5 -7 5" fill="none" stroke="#588877" stroke-width="1.6"/></svg><span>'+esc(r.kind)+'</span></button>'+btn("data-node",r.end,N.get(r.end).name)+'</div>').join("")+'</div>'+(direct.length?'<p class="note">点击连线查看依据。虚线表示综合待核。</p>':'<p class="empty">当前筛选下没有直接联系。</p>')+(direct.length>4?btn("data-more","1",more?"收起联系":"展开全部 "+direct.length+" 条联系"):"");
}
function compare(){
  if(!pinned){$("comparison").innerHTML="";return}
  let html=tag("已固定")+esc(N.get(pinned).name)+" "+btn("data-unpin","1","移除固定");
  if(current===pinned){$("comparison").innerHTML=html+'<p class="note">选择另一棵树的节点，查看共同主张、问题和方法。</p>';return}
  const joint=claims.filter(c=>c.nodes.includes(pinned)&&c.nodes.includes(current)&&(!$("status").value||$("status").value===c.state));
  const near=id=>relations.filter(r=>active(r)&&touches(r,id));
  const first=near(pinned), second=near(current);
  html+='<h3>与「'+esc(N.get(current).name)+'」共同命中</h3><p class="note">共同主张须同时标注两个节点。共同问题与方法须分别有一条直接关系。</p>';
  html+='<h4>共同主张（'+joint.length+'）</h4>'+joint.map(claimHtml).join("");
  for(const type of ["研究问题","技术或方法"]){
    const common=[...new Set(first.map(r=>other(r,pinned)))].filter(k=>N.get(k).type===type&&second.some(r=>other(r,current)===k));
    html+='<h4>'+type+'（'+common.length+'）</h4>'+common.map(k=>btn("data-node",k,N.get(k).name)+[...first.filter(r=>other(r,pinned)===k),...second.filter(r=>other(r,current)===k)].map(r=>btn("data-edge",r.id,N.get(r.start).name+" · "+r.kind+" · "+N.get(r.end).name)).join(" ")).join("<br>");
  }
  $("comparison").innerHTML=html;
}
function render(){
  const direct=relations.filter(r=>touches(r,current)&&active(r));
  if(isNear)drawNeighborhood();
  else{
  const scroll=[...document.querySelectorAll(".tree")].map(e=>e.scrollTop);
  drawForest(direct);document.querySelectorAll(".tree").forEach((el,i)=>el.scrollTop=scroll[i]||0);
  }
  graph(direct);compare();treeWires();
  renderDetail();
}
function renderDetail(){
  const id=inspected||current, n=N.get(id);
  const direct=relations.filter(r=>touches(r,id)&&active(r));
  if(hierarchy){
    $("detail").innerHTML='<small>分类层级 · '+esc(hierarchy.tree)+'</small><h2>'+esc(N.get(hierarchy.parent).name)+' › '+esc(N.get(hierarchy.child).name)+'</h2><p>上位分类 · '+esc(N.get(hierarchy.parent).name)+'</p><p>下位条目 · '+esc(N.get(hierarchy.child).name)+'</p>';return;
  }
  if(edge){
    $("detail").innerHTML='<div class="split"><div><div class="kicker">关系详情</div><h2>'+esc(edge.kind)+'</h2>'+tag(edge.state)+'<p>'+esc(edge.reason)+'</p><p class="note">'+esc(N.get(edge.start).name)+" → "+esc(N.get(edge.end).name)+'</p></div><div><h3>原文依据</h3>'+refs(edge,true)+'</div></div>';return;
  }
  const facts=claims.filter(c=>c.nodes.includes(id));
  $("detail").innerHTML='<div class="split"><div><div class="kicker">节点详情 · '+esc(n.type)+'</div><h2>'+esc(n.name)+'</h2><p>'+esc(n.definition)+'</p><p class="note">'+esc([n.id,...n.aliases].join(" · "))+'</p>'+tag(n.state)+(isNear && id!==current?btn('data-node',id,'以此为中心'):'')+'<h3>相关方法与研究问题</h3><div class="relatedList">'+(direct.filter(r=>["研究问题","技术或方法"].includes(N.get(other(r,id)).type)).map(r=>btn("data-node",other(r,id),N.get(other(r,id)).name)).join("")||"暂无已整理条目")+'</div><h3>节点来源</h3>'+refs(n)+'</div><div><h3>知识主张（'+facts.length+'）</h3>'+(facts.map(nodeFact).join("")||'<p class="empty">尚未整理相关主张。</p>')+'</div></div>';
}
document.addEventListener("click",e=>{
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.node)showNode(b.dataset.node);
  if(b.dataset.edge)displayEdge(b.dataset.edge);
  if(b.dataset.fold){const id=b.dataset.fold;if(b.getAttribute("aria-expanded")==="true"){opened.delete(id);closed.add(id)}else{opened.add(id);closed.delete(id)}render()}
  if(b.dataset.more){more=!more;render()}
  if(b.dataset.unpin){pinned=null;render()}
});
$("search").oninput=()=>{closed.clear();render()};
for(const id of ["kind","status"])$(id).onchange=()=>{edge=inspected=hierarchy=null;more=false;render()};
$("pin").onclick=()=>{pinned=pinned===current?null:current;render()};
$("reset").onclick=()=>{resetNeighborhood();current=initial;pinned=edge=inspected=hierarchy=null;more=false;opened.clear();closed.clear();for(const id of ["kind","status","search"])$(id).value="";render()};
function library(){
  const q=$("sourceSearch").value.toLowerCase(), found=sources.filter(s=>(s.file+s.path.join("/")+s.text+s.id).toLowerCase().includes(q));
  $("libraryList").innerHTML='<p class="note">'+found.length+' 段 · 显示前 80 段，可按段落锚点精确定位。</p>'+found.slice(0,80).map(s=>refs({basis:{[s.id]:1}})).join("");
}
$("library").onclick=()=>{library();$("dialog").showModal()};
$("close").onclick=()=>$("dialog").close();$("sourceSearch").oninput=library;
render();

