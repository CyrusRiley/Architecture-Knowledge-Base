"""Reconcile Markdown evidence and materialize the editable catalogue."""
import argparse
from collections import defaultdict
from contextlib import contextmanager
from difflib import SequenceMatcher
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile

BASE = Path(__file__).resolve().parent
FILES = ["理论.md", "技术.md", "形态.md"]
GROUPS = ["nodes", "tree_links", "claims", "relations"]


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()[:20]


def dump(path, obj):
    payload = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False, indent=2)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False, mode="w", encoding="utf8") as f:
        f.write(payload)
    Path(f.name).replace(path)


def parse(path):
    raw = path.read_text(encoding="utf-8-sig")
    version = digest(raw)
    stack, rows, header = [], [], ""
    fenced = False
    for line, original in enumerate(raw.splitlines(), 1):
        s = original.strip()
        if s.startswith(chr(96)*3):
            fenced = not fenced
            continue
        if not s:
            header = ""
            continue
        if re.fullmatch(r"\|[\s:|\-]+\|", s):
            continue
        h = re.match(r"^(#{1,6})\s+(.*)", s)
        level = len(h[1]) if h else 0
        if path.name == "技术.md":
            level = 1 if line == 1 else 2 if re.match("^[一二三四五六七八九十]+、", s) else 3 if re.match(r"^\d+\.\d+ ", s) else 0
        if level and not fenced:
            while stack and stack[-1][0] >= level:
                stack.pop()
            stack.append((level, (h[2] if h else s).strip("* ")))
        table = not fenced and (s.startswith("|") or "\t" in s)
        if not table:
            header = ""
        elif not header:
            header = s
        rows.append(dict(file=path.name, path=[v for _, v in stack], line=line,
                         text=original, columns=header, fingerprint=digest(original),
                         version=version, verification="输入笔记", active=True))
    return rows


def reconcile(root, previous):
    result = {k: dict(v) for k, v in previous.items()}
    changes = dict(added=[], modified=[], removed=[], ambiguous=[])
    for file in FILES:
        fresh = parse(root / file)
        old = {k:v for k,v in previous.items() if v["file"] == file and v["active"]}
        matches, used = {}, set()

        def pair(key):
            left, right = defaultdict(list), defaultdict(list)
            for k,v in old.items():
                if k not in used:
                    left[key(v)].append(k)
            for i,v in enumerate(fresh):
                if i not in matches:
                    right[key(v)].append(i)
            for token, indices in right.items():
                ids = left[token]
                if len(indices) == len(ids) == 1:
                    matches[indices[0]] = ids[0]
                    used.add(ids[0])
                elif ids and len(ids) == len(indices) and len({tuple(old[k]["path"]) for k in ids})==1 and all(fresh[i]["path"]==old[ids[0]]["path"] for i in indices):
                    ordered=sorted(ids,key=lambda k:old[k]["line"])
                    if any(old[k]["line"]!=fresh[i]["line"] for k,i in zip(ordered,indices)):
                        changes["ambiguous"].append([file,"同节相同段落，暂按顺序匹配",ordered])
                    for k,i in zip(ordered,indices):
                        matches[i] = k
                        used.add(k)

        pair(lambda v: (tuple(v["path"]), v["fingerprint"]))
        pair(lambda v: v["fingerprint"])
        def row_anchor(v):
            line=v["text"].strip()
            if line.startswith("|") or "\t" in line:
                first=line.strip("|").split("|" if line.startswith("|") else "\t")[0].strip()
                if first:
                    return ("row",tuple(v["path"]),v["columns"],first)
            m=re.match(r"^[│ ├└─]*([A-Z]\d+(?:\.\d+)?)\s+",line)
            if m:
                return ("code",tuple(v["path"]),m[1])
            return ("unchanged",tuple(v["path"]),v["fingerprint"])
        pair(row_anchor)
        pending = defaultdict(list)
        for k,v in old.items():
            if k not in used:
                pending[tuple(v["path"])].append(k)
        proposals = defaultdict(list)
        for i,v in enumerate(fresh):
            if i in matches:
                continue
            candidates = [(SequenceMatcher(None,old[k]["text"],v["text"]).ratio(),k)
                          for k in pending[tuple(v["path"])]]
            good = sorted([(score,k) for score,k in candidates if score >= .62], reverse=True)
            if good and (len(good)==1 or good[0][0]-good[1][0]>.12):
                proposals[good[0][1]].append(i)
            elif good:
                changes["ambiguous"].append([file,v["line"],[k for _,k in good]])
        for k,indices in proposals.items():
            if len(indices)==1:
                matches[indices[0]]=k
                used.add(k)
            else:
                changes["ambiguous"].append([file,[fresh[i]["line"] for i in indices],k])
        for i,v in enumerate(fresh):
            k = matches.get(i)
            if k is None:
                base = "src-"+digest(file+str(v["path"])+v["fingerprint"])
                k, n = base, 1
                while k in result:
                    n += 1
                    k = f"{base}-{n}"
                changes["added"].append(k)
            history = result.get(k,{}).get("history",[])
            if k in old and (v["fingerprint"],v["path"],v["columns"]) != (old[k]["fingerprint"],old[k]["path"],old[k]["columns"]):
                history = history + [{a:b for a,b in old[k].items() if a!="history"}]
                changes["modified"].append(k)
            result[k] = dict(id=k, history=history, **v)
        for k in old.keys()-used:
            result[k]["active"]=False
            changes["removed"].append(k)
    return result, changes


def stamp(s):
    return digest(str([s["fingerprint"],s["path"],s["columns"]]))


def validate(data, sources):
    lookup = {}
    for group in GROUPS:
        lookup[group] = {r["id"]:r for r in data[group]}
        if len(lookup[group])!=len(data[group]):
            raise ValueError("重复 ID "+group)
    nodes = lookup["nodes"]
    for n in nodes.values():
        if n["type"] not in ("理论概念或传统","技术或方法","空间对象或组织关系","研究问题") or not isinstance(n.get("aliases"),list) or not all(isinstance(a,str) for a in n["aliases"]):
            raise ValueError("节点类型或别名无效 "+n["id"])
    if len({r["id"] for group in GROUPS for r in data[group]}) != sum(len(data[group]) for group in GROUPS):
        raise ValueError("不同记录类型之间存在重复 ID")
    for group in ["nodes","claims","relations"]:
        required = {"nodes":["name","type","definition","summary"],"claims":["text","conditions","evidence","status","nodes"],"relations":["start","end","kind","reason","status"]}[group]
        for r in data[group]:
            if not all(r.get(k) for k in required+["id","basis"]) or not isinstance(r["basis"],dict) or any(k not in sources or not isinstance(v,str) for k,v in r["basis"].items()):
                raise ValueError("字段或来源无效 "+r["id"])
            refs = r.get("nodes",[]) if group!="relations" else [r["start"],r["end"]]
            if any(x not in nodes for x in refs):
                raise ValueError("节点不存在 "+r["id"])
    children = defaultdict(list)
    for l in data["tree_links"]:
        t,p,c = l["tree"],l["parent"],l["child"]
        if t not in ["理论","技术","形态"] or c not in nodes or (p and p not in nodes) or not isinstance(l["order"],int):
            raise ValueError("层级无效 "+l["id"])
        children[t,p].append(c)
    visited = set()
    def walk(t,n,ancestors):
        if n in ancestors:
            raise ValueError("层级循环 "+n)
        if (t,n) not in visited:
            for c in children.get((t,n),[]):
                walk(t,c,ancestors|{n})
            visited.add((t,n))
    for t,n in list(children):
        walk(t,n,set())
    reachable=set()
    def from_root(t,n):
        if (t,n) in reachable:
            return
        reachable.add((t,n))
        for child in children.get((t,n),[]):
            from_root(t,child)
    for t in ("理论","技术","形态"):
        from_root(t,None)
    if set(nodes)!={n for t,n in reachable if n is not None} or any((l["tree"],l["child"]) not in reachable for l in data["tree_links"]):
        raise ValueError("存在没有树入口的节点")


@contextmanager
def import_lock(out):
    with (out/".import.lock").open("a+b") as f:
        f.seek(0)
        if os.name=="nt":
            import msvcrt
            msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
        else:
            import fcntl
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        yield


def build(root, out):
    with import_lock(out):
        return materialize(root,out)


def materialize(root, out):
    records=json.loads((out/"records.json").read_text(encoding="utf8"))
    state=out/"sources.json"
    old=json.loads(state.read_text(encoding="utf8")) if state.exists() else {}
    sources,report=reconcile(root,old)
    for source in sources.values():
        source["signature"]=stamp(source)
    validate(records,sources)
    db=sqlite3.connect(out/"atlas.sqlite")
    db.execute("PRAGMA foreign_keys=ON")
    before={}
    try:
        db.execute("BEGIN IMMEDIATE")
        for group in ["sources",*GROUPS]:
            db.execute(f"CREATE TABLE IF NOT EXISTS {group}(id TEXT PRIMARY KEY, data TEXT NOT NULL)")
            before[group]=dict(db.execute(f"SELECT id,data FROM {group}"))
        db.execute("CREATE TABLE IF NOT EXISTS evidence(entity TEXT, source TEXT REFERENCES sources(id), PRIMARY KEY(entity,source))")
        db.execute("DELETE FROM evidence")
        report.update(new_records=[],updated_records=[],review=[],unsupported=[],merge=records.get("merge",[]))
        for group,rows in [("sources",sources.values())]+[(g,records[g]) for g in GROUPS]:
            db.execute(f"DELETE FROM {group}")
            for row in rows:
                r=dict(row)
                if "basis" in r:
                    live=[sources[k] for k in r["basis"] if sources[k]["active"]]
                    r["state"]="失去来源" if not live else "待复核" if any(not sources[k]["active"] or stamp(sources[k])!=v for k,v in r["basis"].items()) else r.get("status","笔记明确")
                    if r["state"] in ["失去来源","待复核"]:
                        report["unsupported" if not live else "review"].append(r["id"])
                    db.executemany("INSERT INTO evidence VALUES(?,?)",[(r["id"],k) for k in r["basis"]])
                encoded=json.dumps(r,ensure_ascii=False)
                if group!="sources" and before[group].get(r["id"])!=encoded:
                    report["updated_records" if r["id"] in before[group] else "new_records"].append(r["id"])
                db.execute(f"INSERT INTO {group} VALUES(?,?)",(r["id"],encoded))
        data={g:[json.loads(v) for v, in db.execute(f"SELECT data FROM {g}")] for g in ["sources",*GROUPS]}
        db.commit()
    finally:
        db.close()
    referenced={k for g in ("nodes","claims","relations") for r in records[g] for k in r["basis"]}
    report["unprocessed"]=[k for k,v in sources.items() if v["active"] and k not in referenced and records.get("catalogued",{}).get(k)!=stamp(v)]
    dump(state,sources)
    last_report=out/"changes.json"
    if last_report.exists():
        last=json.loads(last_report.read_text(encoding="utf8"))
        if any(last.get(k) for k in ("added","modified","removed","new_records","updated_records","ambiguous")):
            archive=out/"import-history"
            archive.mkdir(exist_ok=True)
            dump(archive/(digest(json.dumps(last))+".json"),last)
    dump(out/"changes.json",report)
    dump(out/"data.js","window.ATLAS="+json.dumps(data,ensure_ascii=False)+";")
    return report


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--source-dir",type=Path,default=BASE.parent)
    p.add_argument("--out",type=Path,default=BASE)
    a=p.parse_args()
    print({k:len(v) for k,v in build(a.source_dir,a.out).items()})

