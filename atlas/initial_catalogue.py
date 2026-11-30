"""One-time editorial recipe for the original 2026-11-30 snapshots. Never run on updates."""
from import_kb import BASE, FILES, digest, dump, reconcile, stamp
import re


def catalogue():
    src,_=reconcile(BASE.parent,{})
    byline={(s["file"][:2],s["line"]):s for s in src.values()}
    def at(f,i):
        return byline[f,i]
    def lines(f,a,b):
        return [s for (file,i),s in byline.items() if file==f and a<=i<=b]
    def basis(rows):
        return {s["id"]:stamp(s) for s in rows}
    def cells(s):
        return [x.strip() for x in s["text"].strip("|").split("|")]
    nodes,links,claims,rels={},{},{},{}
    def link(t,p,n):
        key=f"{t}/{p or ''}/{n}"
        links.setdefault(key,dict(id=key,tree=t,parent=p,child=n,order=len(links)))
    def node(n,name,t,p,rows,definition="",aliases=(),typ=None):
        if n not in nodes:
            nodes[n]=dict(id=n,name=name,aliases=list(aliases),type=typ or {"理论":"理论概念或传统","技术":"技术或方法","形态":"空间对象或组织关系"}[t],
                          definition=definition or f"{nodes[p]['name'] if p else t}中的{ name }。",summary=definition or name,basis=basis(rows))
        else:
            nodes[n]["basis"].update(basis(rows))
        link(t,p,n)
        return n
    def claim(key,ids,txt,rows,cond="笔记未另列适用条件",ev="笔记所述文献认识",status="笔记明确"):
        claims[key]=dict(id=key,nodes=ids,text=txt,basis=basis(rows),conditions=cond,evidence=ev,status=status)
    def rel(a,b,kind,why,rows,status="笔记明确"):
        key=f"rel-{a}-{b}-{kind}"
        rels[key]=dict(id=key,start=a,end=b,kind=kind,reason=why,basis=basis(rows),status=status)
    def leaf(t,p,name,rows,definition="",aliases=()):
        k=next((k for k,v in nodes.items() if v["name"]==name and v["type"]=={"技术":"技术或方法","形态":"空间对象或组织关系","理论":"理论概念或传统"}[t]),None)
        return node(k or t+digest(name)[:10],name,t,p,rows,definition,aliases) if k!=p else k
    for s in lines("理论",253,620):
        m=re.fullmatch(r"## \*\*([A-H])\. (.+)\*\*",s["text"])
        if m:
            node(m[1],m[2],"理论",None,[s,at("理论",s["line"]+4)],at("理论",s["line"]+4)["text"])
    for s in lines("理论",1300,1479):
        k=s["text"].strip()
        if re.fullmatch("[A-H][1-5]",k):
            name=at("理论",s["line"]+2)["text"].strip()
            desc=next(v for v in lines("理论",250,620) if v["text"].startswith(k+". "))
            node(k,name,"理论",k[0],[s,desc],desc["text"].split(". ",1)[1].removeprefix(name))
    parents=dict(A=[1,2,3,4,5],B=[1,1,2,3,4,3],C=[1,1,2,3,4,5],D=[1,2,3,4,5],E=[1,2,2,4,4],F=[1,1,2,3,4,5],G=[1,1,2,3,4,5],H=[1,2,3,4,3])
    counters={}
    for s in lines("理论",250,652):
        if s["columns"].startswith("| 研究传统") and s["text"]!=s["columns"]:
            domain=next(v[0] for v in s["path"] if re.match(r"^[A-H]\.",v))
            idx=counters.get(domain,0)
            counters[domain]=idx+1
            p=domain+str(parents[domain][idx])
            name,ref,desc=cells(s)
            k=leaf("理论",p,name,[s],desc)
            claim("trad-"+k,[k],desc,[s],ev=ref)
    for s in lines("技术",97,159):
        k=s["text"].strip()
        if re.fullmatch("T0[1-8]",k):
            i=s["line"]
            name=at("技术",i+2)["text"]
            terms=at("技术",i+4)
            desc=at("技术",i+5)
            node(k,name,"技术",None,[s,terms,desc],desc["text"])
            for term in terms["text"].split("、"):
                if k=="T02":
                    continue  # The detailed family list below resolves this compressed sentence.
                suffix={"微气候":"模拟","声光环境":"模拟","资源消耗":"模拟","生态过程":"模拟","空间网络":"分析","多源时空数据":"采集","眼动":"测量","参数化":"设计"}.get(term,"")
                leaf("技术",k,term+suffix,[terms,desc],"以"+term+"为技术入口，"+desc["text"]+"。")
    for s in lines("技术",174,224):
        if any(v in s["text"] for v in ["、"]) and not s["text"].startswith("T"):
            prev=at("技术",s["line"]-1)
            p="T02" if s["line"]<201 else "T05"
            k=leaf("技术",p,prev["text"],[prev,s],"代表方法包括"+s["text"])
            for name in s["text"].split("、"):
                if name in {"地标","空间记忆","有限感知","活动链","群体互动","涌现","异质人群","探索策略","建筑类型","地块划分","街坊肌理","语义对象"}:
                    continue  # Represented objects and assumptions belong in the family description.
                if name=="ABM":
                    continue  # The family includes cognitive as well as rule-based models.
                leaf("技术",k,name,[s],f"{prev['text']}中使用的技术或表征形式。")
    for s in lines("形态",274,584):
        m=re.search(r"(?:[├└]─ )?(S[1-7](?:\.\d+)?) (.+)$",s["text"])
        if m and not s["text"].startswith("#"):
            k,name=m.groups()
            if "." in k:
                parent=k
            aliases=["建筑群之间"] if k=="S4.4" else []
            node(k,name,"形态",k.split(".")[0] if "." in k else None,[s],aliases=aliases)
        elif re.search("[├└]─ ",s["text"]):
            leaf("形态",parent,re.split("[├└]─ ",s["text"])[1],[s])
    for s in lines("形态",609,616):
        name,home,extra,focus=cells(s)
        k=leaf("形态",re.search("S[1-7]",home)[0],name,[s],focus)
        for p in re.findall("S[1-7]",extra):
            link("形态",p,k)
    org=node("organization","空间组织关系","形态",None,[at("形态",621)],"比较空间之间的几何、通行和使用关系。")
    for s in lines("形态",625,633):
        name,scope,unit,variables,outcome=cells(s)
        cn,en=name.split()
        leaf("形态",org,cn,[s],f"在{unit}内考察{variables}与{outcome}的关系。",[en])
    for s in lines("理论",661,675):
        row=cells(s)
        if len(row)==3 and re.fullmatch("[A-H][1-5]—[A-H][1-5]",row[0]):
            rel(*row[0].split("—"),row[1],row[2],[s])
    for j in range(9):
        k=f"D{j+1:02}"
        rows=[next(s for s in lines(f,a,b) if re.match(r"\|?\s*"+k+r"[\s|]",s["text"])) for f,a,b in [("理论",1148,1162),("技术",974,985),("形态",988,1001)]]
        name=cells(rows[0])[1]
        ids=re.findall("[A-H][1-5]", " ".join(cells(rows[0])[2:]))
        node(k,name,"理论",ids[0],rows,name,aliases=[cells(rows[2])[1]],typ="研究问题")
        for i in ids: rel(i,k,"解释",nodes[i]["name"]+"为这项争论提供理论入口。",[rows[0]])
        for i in re.findall("T0[1-8]",rows[1]["text"]):
            rel(i,k,"用于检验",rows[1]["text"].split("\t")[-1],[rows[1]])
        for i in re.findall("S[1-7]",cells(rows[2])[2]):
            rel(i,k,"限定研究对象","在"+nodes[i]["name"]+"中考察"+cells(rows[2])[3]+"。",[rows[2]])
    for s in lines("技术",844,856):
        k,old,txt,cond=s["text"].split("\t")
        p=["T01","T02","T02","T01","T04","T05","T05","T07","T06","T07","T07","T02","T08"][int(k[1:])-1]
        claim(k,[p],txt,[s],cond)
    for s in lines("理论",712,849):
        if s["text"].startswith("| 本轮修正"):
            i=int(s["path"][-1][:2])
            p=["H1","H3","A","B","E2","E4","D","F","A","H4"][i-1]
            context=[v for v in lines("理论",s["line"]+1,s["line"]+4) if v["text"].startswith("|")]
            claim(f"th-{i}",[p],cells(s)[1],[s,*context],cells(context[-1])[1])
    for s in lines("形态",843,943):
        if s["text"].startswith("| 文献揭示"):
            j=int(s["path"][-1][1:3])
            p=["S1","S2","S3","S4.2","S5","S7","S7","E2","T03"][j-1]
            claim(f"form-R{j:02}",[p],cells(s)[1],[s])
    pub=node("publicness","空间公共性","理论","E2",[at("形态",925),at("理论",763)],"观察所有权、控制规则、开放时间、进入条件和使用机会。",["publicness"])
    claims["th-5"]["nodes"].append(pub)
    claims["form-R08"]["nodes"].append(pub)
    obs=leaf("技术","T01","现场行为观察",[at("技术",795)],"记录实际使用者、活动与停留位置。")
    m=leaf("技术","T04","ENVI-met",[at("形态",647),at("技术",1093)],"比较具体气候情景下的空间微气候。")
    for a in ["S4","F2"]:
        rel(m,a,"用于模拟","笔记记载，研究用 ENVI-met 比较七种居住布局的行人高度气温。",[at("形态",643),at("形态",645),at("形态",647),at("形态",1084)])
    claim("courtyard-temp",["S4","F2",m],"所设定的模拟情景下，周边围合类布局的行人高度空气温度表现较好。",[at("形态",647)],"欧洲地中海气候，七种居住布局","笔记转述模拟研究")
    why="分时记录跨组团共享空间的进入、穿行与停留，再与开放规则对照，可以检验不同时段的使用机会。"
    rows=[at("形态",443),at("形态",925),at("形态",929),at("技术",795)]
    q=node("q-shared","跨组团共享空间的开放规则怎样影响使用机会？","理论",pub,rows,why,typ="研究问题")
    for a in [pub,"S4.4"]:
        rel(obs,a,"用于观测",why,rows,"综合待核")
        rel(a,q,"提出问题",why,rows,"综合待核")
    rel(pub,"S4.4","解释","对跨组团共享空间，可以通过开放时段、控制规则和进入条件比较公共性。",rows,"综合待核")
    claim("shared-access",[pub,"S4.4",obs,q],"跨组团共享空间的使用机会可能随开放规则和时段变化。",rows,"需记录管理规则，并在可比时段观察。","跨文件研究假设","综合待核")
    mappings=[("B2","T02"),("B3","T01"),("A1","T01"),("F2","T04"),("B4","T01"),("A2","T06"),("A3","T02")]
    for j,(a,b) in enumerate(mappings,1):
        s=next(v for v in lines("形态",960,977) if v["text"].startswith("|") and nodes["S"+str(j)]["name"][:4] in cells(v)[0])
        sp="S"+str(j)
        rel(a,sp,"解释",f"笔记把{cells(s)[1]}列为理解{cells(s)[0]}的理论入口。",[s])
        rel(b,sp,"提供研究方法",f"笔记建议以{cells(s)[2]}研究{cells(s)[0]}。",[s])
    for s in lines("技术",164,166):
        label,span,desc=s["text"].split("\t")
        k,name=label.split(" ",1)
        for i in range(int(span[1:3]),9):
            node(k,name,"技术",f"T{i:02}",[s],desc)
    for s in lines("技术",861,961):
        if re.fullmatch("F0[1-9]",s["text"]):
            k=s["text"]
            group=lines("技术",s["line"],s["line"]+10)
            q=next(v for v in group if "？" in v["text"])
            p=["T02","T01","T07","T05","T06","T06","T07","T04","T08"][int(k[-1])-1]
            node(k,q["text"],"技术",p,group,group[2]["text"],[group[1]["text"]],typ="研究问题")
    mobility=next(k for k,v in nodes.items() if v["name"]=="自然移动理论")
    rows=[at("理论",383),at("理论",385),next(s for s in lines("理论",870,884) if "UCL开放原文" in s["text"])]
    claim("natural-movement",[mobility,"A3","D01"],"街网构形参与生成基础人流。",rows,"构形所解释的部分不一定在数量上占优。","笔记转述 Hillier 等（1993），第 32 页")
    rel(mobility,"D01","限制适用范围","笔记指出，原作者限定了构形对移动的相对解释力。",rows)
    for i,parent in enumerate(["T01","T03","T03","T05","T05","T07","T07","T07"],795):
        s=at("技术",i)
        name,ability,limit=s["text"].split("\t")
        canon={"使用后评价":"POE","规则型ABM":"规则型多智能体"}.get(name,name)
        k=leaf("技术",parent,canon,[s],ability)
        if canon!=name:
            nodes[k]["aliases"].append(name)
        claim(f"method-{i}",[k],"可用于研究"+ability+"。",[s],"单靠此方法无法回答："+limit,"笔记的方法对照表")
    for n in nodes.values():
        if n["name"]=="ABM":
            n["aliases"].extend(["基于智能体的建模","多智能体模拟"])
    candidates=[dict(nodes=[next(k for k,v in nodes.items() if v["name"]==name) for name in ["LLM智能体","LLM Agent"]],
                     reason="中英文用法接近，分别出现于方法比较和学习型模型目录；待核对两处指称的模型范围。")]
    return dict(nodes=list(nodes.values()),tree_links=list(links.values()),claims=list(claims.values()),relations=list(rels.values()),
                merge=candidates,catalogued={k:stamp(s) for k,s in src.items()})


if __name__=="__main__":
    if (BASE/"records.json").exists():
        raise SystemExit("已有记录。更新请使用 import_kb.py")
    dump(BASE/"records.json",catalogue())


