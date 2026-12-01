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
(async()=>{try{
  check(document.querySelectorAll(".tree").length===3,"tree count");
  click('.wire');check(detail.querySelector(".source[open]"),"source location");
  query("ENVI-met");check(document.querySelector(".tree").innerText.includes("无匹配"),"filter");
  const method=nodes.find(n=>n.name==="ENVI-met").id;findNode(method);
  check(map.innerText.includes("用于模拟"),"simulation");
  click(".wire");check(detail.innerText.includes("地中海")&&detail.querySelector('a[href*="sciencedirect.com"]'),"excerpt and reference");
  if(FULL){
    nearView.click();
    const fire=(el,type)=>{check(el,type+" missing target");el.dispatchEvent(new MouseEvent(type,{bubbles:true}))};
    const change=(id,value,event="change")=>{$(id).value=value;$(id).dispatchEvent(new Event(event))};
    const select=id=>document.querySelector('[data-inspect="'+CSS.escape(id)+'"]');
    const focus=id=>{query(id);click('#nearResults [data-node="'+id+'"]')};
    const drawn=()=>[...world.querySelectorAll("[data-inspect]")];
    const model=()=>computeNeighborhood(current);
    const audit=()=>{
      check(scene.bands.length===3&&scene.bands.every((b,i)=>b.tree===i&&(!i||scene.bands[i-1].bottom<b.top)),"fixed domain order");
      const items=drawn(),ids=new Set(items.map(el=>el.dataset.inspect));
      check(ids.size===items.length,"unique nodes");
      const coords=new Set();
      for(const id of ids){
        const p=scene.points.get(id),b=scene.bands[domain(id)];
        check(p.y-H/2>=b.top&&p.y+H/2<=b.bottom,"inside assigned band");
        const key=[p.x,p.y].join();check(!coords.has(key),"overlap");coords.add(key);
      }
      for(const l of links)if(ids.has(l.parent)&&ids.has(l.child)){
        check(scene.points.get(l.parent).x<scene.points.get(l.child).x,"ordered classification "+l.id);
      }
    };
    check(current===method&&depthInputs.map(k=>$(k).value).join()==="2,2,1","initial scope");
    const evidence=relations.find(r=>r.start===method&&r.end==="S4");
    fire(world.querySelector('[data-near-edge="'+evidence.id+'"]'),"click");
    check(detail.innerText.includes("5.1")&&detail.querySelector('a[href*="sciencedirect"]'),"graph edge provenance");
    focus("S4.4");audit();
    fire(select("publicness").querySelector("text"),"click");
    check(current==="S4.4"&&selectedNear==="publicness"&&detail.innerText.includes("空间公共性"),"inspect without recentering");
    pinNear.click();check(pinned==="publicness","pin inspected neighbor");
    fire(select("publicness"),"dblclick");check(current==="publicness","double click");
    previousFocus.click();check(current==="S4.4"&&pinned==="publicness","back and pin persistence");
    nextFocus.click();check(current==="publicness","forward");
    for(const k of depthInputs)change(k,0);
    check(drawn().length===1,"isolated focus");
    change("up",1);check(select("E2")&&!select("q-shared"),"up only");
    change("up",0);change("down",1);check(!select("E2")&&select("q-shared"),"down only");
    change("down",0);change("hops",1);change("kind","用于观测");change("status","综合待核");
    check(drawn().length===2&&world.querySelectorAll(".knowledge.uncertain").length===1,"filtered knowledge only");
    defaultNear.click();focus("D02");audit();
    check(model().total===157&&drawn().length<=35,"default budget / scope");
    change("budget",10,"input");const before=drawn().length;
    const group=[...world.querySelectorAll("[data-expand]")].find(el=>!scene.groups.get(el.dataset.expand).branch),key=group.dataset.expand;
    fire(group,"click");check(drawn().length>before,"manual expansion exceeds budget");
    fire([...world.querySelectorAll("[data-expand]")].find(g=>g.dataset.expand===key),"click");
    check(drawn().length===before,"collapse restores budget");
    focus("T07");change("budget",35,"input");
    const branch=mode=>world.querySelector('[data-branch="T07"][data-mode="'+mode+'"]');
    const pixel=()=>[scene.points.get(current).x*zoom+panX,scene.points.get(current).y*zoom+panY];
    const anchor=pixel(),partial=drawn().length;
    fire(branch("all"),"click");const fullHeight=scene.bands[1].height;
    check(drawn().length>partial,"full subtree");
    fire(branch("closed"),"click");check(drawn().length<partial&&scene.bands[1].height<fullHeight,"subtree compacted");
    fire(branch("partial"),"click");check(drawn().length===partial&&pixel().every((v,i)=>Math.abs(v-anchor[i])<1),"partial and stable focus");
    check([...world.querySelectorAll(".stroke,.more-path")].every(p=>/ C /.test(p.getAttribute("d"))&&!/[HV]/.test(p.getAttribute("d"))),"cubic-only routing");
    fitGraph.click();const bounds=scene.bounds;
    check(zoom*(bounds.right-bounds.left)<=canvas.clientWidth&&zoom*(bounds.bottom-bounds.top)<=canvas.clientHeight,"fit bounds");
    homeFocus.click();const center=scene.points.get(current);
    check(Math.abs(center.x*zoom+panX)<1&&Math.abs(center.y*zoom+panY)<1,"focus centered");
    click('[data-preset="分类学习"]');check(!world.querySelector(".knowledge"),"classification only");
    focus("H02");audit();click('[data-preset="交叉探索"]');check(depthInputs.map(k=>$(k).value).join()==="1,1,2","cross preset");
    const item=select("H02");fire(item,"pointerover");
    await new Promise(resolve=>setTimeout(resolve,1070));
    check(hoverCard.classList.contains("shown")&&hoverCard.innerText.includes("人工智能与基础模型"),"delayed hover card");
    fire(item,"click");fire(canvas,"click");check(!selectedNear&&!hoverCard.classList.contains("shown"),"blank clears selection and hover");
    treeView.click();$("library").click();check(dialog.open&&libraryList.querySelector(".source"),"source index");$("close").click();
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
}catch(e){document.body.textContent='ATLAS_QA_FAIL '+e.message}})()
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
        proc=subprocess.run([executable,"--headless","--disable-gpu","--no-first-run","--disable-extensions","--disable-background-networking","--user-data-dir="+str(tmp/"profile"),"--virtual-time-budget=2500","--dump-dom",test.as_uri()],capture_output=True,timeout=55)
        output=proc.stdout.decode("utf8",errors="replace")
        if "<output>ATLAS_QA_PASS</output>" not in output:
            raise RuntimeError((output[-600:] or proc.stderr.decode(errors="replace")[-800:]))
        print("Browser PASS:", "full" if full else "sample")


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


