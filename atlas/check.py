"""Run sample, update checks, or full browser acceptance against local files."""
from pathlib import Path
import argparse
from contextlib import closing
import json
import os
import re
import shutil
import sqlite3
import subprocess
import tempfile

from import_kb import BASE, FILES, GROUPS, build, dump, reconcile, validate


def browser(directory, full):
    html=(BASE/"index.html").read_text(encoding="utf8")
    script=r"""
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const click=(sel)=>{const e=document.querySelector(sel);check(e,sel);e.click()};
const findNode=(id)=>click('.tree [data-node="'+id+'"]');
const query=(v)=>{search.value=v;search.dispatchEvent(new Event("input"))};
try{
  check(document.querySelectorAll(".tree").length===3,"tree count");
  click('.wire');check(detail.querySelector(".source[open]"),"source location");
  query("ENVI-met");check(document.querySelector(".tree").innerText.includes("无匹配"),"filter");
  const method=nodes.find(n=>n.name==="ENVI-met").id;findNode(method);
  check(map.innerText.includes("用于模拟"),"simulation");
  click(".wire");check(detail.innerText.includes("地中海")&&detail.querySelector('a[href*="sciencedirect.com"]'),"excerpt and reference");
  if(FULL){
    nearView.click();
    check(focusName.textContent==="ENVI-met" && radius.value==="2","shared focus and default radius");
    const svgClick=el=>{check(el,"SVG item missing");el.dispatchEvent(new MouseEvent("click",{bubbles:true}))};
    const edgeFor=(a,b)=>relations.find(r=>r.start===a&&r.end===b);
    const drawnEdge=id=>document.querySelector('[data-near-edge="'+CSS.escape(id)+'"]');
    svgClick(drawnEdge(edgeFor(method,"S4").id));
    check(detail.innerText.includes("5.1")&&detail.innerText.includes("形态.md")&&detail.querySelector('a[href*="sciencedirect"]'),"graph edge evidence");
    const choose=id=>click('#nearResults [data-node="'+id+'"]');
    const change=(id,v)=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event("change"))};
    const drawn=()=>[...document.querySelectorAll("[data-inspect]")];
    function expandAll(){
      for(let i=0;i<nodes.length;i++){
        const toggle=document.querySelector("[data-expand]");
        if(!toggle)return;
        svgClick(toggle);
      }
      throw Error("branch expansion did not finish");
    }
    // Independent distance oracle over the persisted endpoints.
    function audit(root,steps){
      const paths=links.filter(l=>l.parent).map(l=>[l.parent,l.child]).concat(
        relations.filter(r=>(!kind.value||r.kind===kind.value)&&(!$("status").value||r.state===$("status").value)).map(r=>[r.start,r.end]));
      const dist=new Map([[root,0]]);
      for(let depth=1;depth<=steps;depth++){
        const last=new Set([...dist].filter(([,d])=>d===depth-1).map(([k])=>k));
        for(const [a,b] of paths){
          if(last.has(a)&&!dist.has(b))dist.set(b,depth);
          if(last.has(b)&&!dist.has(a))dist.set(a,depth);
        }
      }
      expandAll();
      const items=drawn();
      check(items.length===dist.size && new Set(items.map(e=>e.dataset.inspect)).size===dist.size,"reachable set and uniqueness");
      check(items.every(e=>dist.get(e.dataset.inspect)===Number(e.dataset.distance)),"shortest distances");
      const positions=new Map(items.map(el=>[el.dataset.inspect,el.transform.baseVal.getItem(0).matrix]));
      for(const l of links){
        if(positions.has(l.parent)&&positions.has(l.child))
          check(positions.get(l.parent).e<positions.get(l.child).e,"parent on left: "+l.id);
      }
      check(positions.get(root).e===0&&positions.get(root).f===0,"focus centered");
      check(new Set([...positions.values()].map(m=>[m.e,m.f].join())).size===items.length,"separate node positions");
      return dist.size;
    }
    query("建筑群之间");choose("S4.4");change("radius","1");
    const first=audit("S4.4",1);change("radius","2");const second=audit("S4.4",2);
    check(second>first,"two-step growth");
    const column=id=>document.querySelector('[data-inspect="'+id+'"]').transform.baseVal.getItem(0).matrix.e;
    check(column("S4.1")===column("S4.4"),"siblings in same column");
    svgClick(document.querySelector('[data-inspect="publicness"] text'));
    check(current==="publicness"&&focusName.textContent==="空间公共性"&&detail.querySelector(".fact-entry")&&radius.value==="2","single click changes focus and shows claims");
    previousFocus.click();check(current==="S4.4","back");
    svgClick(drawnEdge(links.find(l=>l.parent==="S4"&&l.child==="S4.4").id));
    check(detail.innerText.includes("上位分类")&&detail.innerText.includes("组团之间的组织"),"hierarchy inspection");
    change("kind","用于观测");change("status","综合待核");
    check(audit("S4.4",2)<second,"filtered traversal");
    check([...document.querySelectorAll(".diagram-edge.knowledge")].every(el=>el.classList.contains("uncertain")&&el.textContent.includes("用于观测")),"filtered relations");
    change("kind","");change("status","");change("radius","1");query("T07");choose("T07");
    const folded=document.querySelector('[data-expand="T07"]'),before=drawn().length;
    check(folded,"high-degree branch");const hidden=Number(folded.textContent.match(/\d+/)[0]);svgClick(folded);
    check(drawn().length===before+hidden,"exact fold count");audit("T07",1);
    query("H02");choose("H02");audit("H02",1);
    query("T07");choose("T07");
    const transform=world.getAttribute("transform");zoomIn.click();check(world.getAttribute("transform")!==transform,"zoom");
    homeFocus.click();check(world.getAttribute("transform")===transform,"home camera");
    treeView.click();check(!forest.hidden&&neighborhood.hidden&&current==="T07","return to tree");
    $("library").click();check(dialog.open&&libraryList.querySelector(".source"),"source index");$("close").click();
    document.documentElement.dataset.qaCounts=[first,second,hidden].join("/");
    reset.click();click('.tree [data-fold="A"]');check(document.querySelector('.tree [data-node="A1"]'),"expand");
    click('.tree [data-fold="A"]');check(!document.querySelector('.tree [data-node="A1"]'),"collapse");
    query("建筑群之间");findNode("S4.4");pin.click();
    query("publicness");findNode("publicness");
    check(comparison.innerText.includes("现场行为观察")&&comparison.innerText.includes("共同主张（1）"),"intersection");
    const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event("change"))};
    set("kind","用于观测");set("status","综合待核");check(map.querySelectorAll(".wire").length===1,"filters");
    click(".wire");check(detail.innerText.includes("综合待核")&&detail.innerText.includes("形态.md"),"candidate provenance");
  }
  document.body.innerHTML='<output>ATLAS_QA_PASS</output>';
}catch(e){document.body.textContent='ATLAS_QA_FAIL '+e.message}
""".replace("FULL","true" if full else "false")
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp)
        for name in ["atlas.js","atlas.css","neighborhood.js"]:
            shutil.copy(BASE/name,tmp/name)
        shutil.copy(directory/"data.js",tmp/"data.js")
        test=tmp/"test.html"
        test.write_text(html.replace("</html>","<script>"+script+"</script></html>"),encoding="utf8")
        executable=os.environ.get("ATLAS_BROWSER") or next((str(p) for p in [
            Path(os.environ.get("ProgramFiles(x86)",""))/"Microsoft/Edge/Application/msedge.exe",
            Path(os.environ.get("ProgramFiles",""))/"Google/Chrome/Application/chrome.exe"] if p.is_file()),None) or shutil.which("chromium")
        if not executable:
            raise RuntimeError("设置 ATLAS_BROWSER 指向 Chromium 浏览器")
        proc=subprocess.run([executable,"--headless","--disable-gpu","--no-first-run","--disable-extensions","--disable-background-networking","--user-data-dir="+str(tmp/"profile"),"--dump-dom",test.as_uri()],capture_output=True,timeout=55)
        output=proc.stdout.decode("utf8",errors="replace")
        if "<output>ATLAS_QA_PASS</output>" not in output:
            raise RuntimeError((output[-600:] or proc.stderr.decode(errors="replace")[-800:]))
        print("Browser PASS:", "full" if full else "sample")
        if full:
            print("S4.4 nodes at 1/2 steps; T07 folded neighbors:",re.search(r'data-qa-counts="([0-9/]+)"',output)[1])


def sample():
    all_records=json.loads((BASE/"records.json").read_text(encoding="utf8"))
    chosen={"S4","F","F2","T04",next(n["id"] for n in all_records["nodes"] if n["name"]=="ENVI-met")}
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        rec=dict(nodes=[n for n in all_records["nodes"] if n["id"] in chosen],
                 tree_links=[l for l in all_records["tree_links"] if l["child"] in chosen and (not l["parent"] or l["parent"] in chosen)],
                 claims=[c for c in all_records["claims"] if c["id"]=="courtyard-temp"],
                 relations=[r for r in all_records["relations"] if r["start"] in chosen and r["end"] in chosen and r["kind"]=="用于模拟"])
        originals,_=reconcile(BASE.parent,{})
        needed={k for group in ("nodes","claims","relations") for r in rec[group] for k in r["basis"]}
        for file in FILES:
            paths={tuple(originals[k]["path"]) for k in needed if originals[k]["file"]==file}
            rows=[s for s in originals.values() if s["file"]==file and (tuple(s["path"]) in paths or s["text"].startswith("#") or file=="技术.md" and re.match(r"^([一二三四五六七八九十]+、|\d+\.\d+ )",s["text"]) or s["line"]==1)]
            # Preserve blank lines, fences and table context in selected sections.
            keep={s["line"] for s in rows}
            original=(BASE.parent/file).read_text(encoding="utf8").splitlines()
            (root/file).write_text("\n".join(v if i in keep or re.fullmatch(r"\|[\s:|\-]+\|",v.strip()) or v.strip().startswith(chr(96)*3) else "" for i,v in enumerate(original,1)),encoding="utf8")
        rec["claims"][0]["reviewer_note"]="测试人工审核记录"
        dump(root/"records.json",rec)
        first=build(root,root)
        assert not first["unsupported"] and not first["review"]
        browser(root,False)
        repeat=build(root,root)
        assert not any(repeat[k] for k in ("added","modified","removed","new_records","updated_records"))
        src=root/"形态.md"
        src.write_text(src.read_text(encoding="utf8").replace("七种居住建筑布局","七种居住建筑布局（测试修订）"),encoding="utf8")
        rep=build(root,root)
        assert "courtyard-temp" in rep["review"] and len(rep["modified"])==1
        with closing(sqlite3.connect(root/"atlas.sqlite")) as db:
            saved=json.loads(db.execute("SELECT data FROM claims").fetchone()[0])
            assert saved["reviewer_note"]=="测试人工审核记录" and saved["status"]=="笔记明确"
            assert chosen=={k for k, in db.execute("SELECT id FROM nodes")}
        src.write_text("\n".join(v for v in src.read_text(encoding="utf8").splitlines() if "七种居住建筑布局（测试修订）" not in v),encoding="utf8")
        assert "courtyard-temp" in build(root,root)["unsupported"]
        sources=json.loads((root/"sources.json").read_text(encoding="utf8"))
        assert any(s["history"] and not s["active"] for s in sources.values())
        for fault in ("cycle","ref","field"):
            bad=json.loads(json.dumps(rec))
            if fault=="cycle":
                bad["tree_links"][0]["parent"]=bad["tree_links"][0]["child"]
            elif fault=="ref":
                bad["relations"][0]["end"]="missing"
            else:
                bad["claims"][0]["text"]=""
            try:
                validate(bad,sources)
            except ValueError:
                continue
            raise AssertionError(fault)
        print("PASS: sample, repeat import, modified/removed evidence, stable IDs, review retention, cycles, reference and field validation")


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--full-browser",action="store_true")
    if p.parse_args().full_browser:
        browser(BASE,True)
    else:
        sample()


