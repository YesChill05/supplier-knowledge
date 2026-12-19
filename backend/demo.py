"""Generate fixtures locally or load them into an isolated demo database through the API."""
import io
import json
import sys
import time
from pathlib import Path
import httpx
from openpyxl import Workbook
from docx import Document
from pptx import Presentation

samples=json.loads((Path(__file__).resolve().parents[1]/"frontend/app/samples.json").read_text())
questions=[
    ["杭州五十人企业拓展","杭州定向越野","雨天团建改室内课程","余杭团建人数范围"],
    ["大理亲子度假","白族扎染","旺季协议价格","提供儿童早餐的酒店"],
    ["成都熊猫研学","生态观察课程","研学导师配比","小学三年级参观熊猫"],
    ["千岛湖营地承接人数","烧烤和皮划艇","水上活动天气限制","杭州50人水上团建"],
    ["厦门机场接送","集美学村一日用车","夜间接机额外费用","37座客车"]
]

def fixture(i,j):
    name,region,category,*parts=samples[i]
    content=parts[j]
    file=io.BytesIO()
    ext=["docx","xlsx","pptx","md","txt"][(i*3+j)%5]
    if ext=="docx":
        doc=Document()
        doc.add_heading(name,1)
        doc.add_paragraph(content)
        doc.save(file)
    elif ext=="xlsx":
        book=Workbook()
        book.active.title="业务资料"
        book.active.append(["供应商","地区","服务内容"])
        book.active.append([name,region,content])
        book.save(file)
    elif ext=="pptx":
        slides=Presentation()
        slides.slides.add_slide(slides.slide_layouts[0]).shapes.title.text=content
        slides.save(file)
    else:
        file.write((("# "+name+"\n" if ext=="md" else "")+content).encode())
    return f"样例-{name}-{j+1}.{ext}",file.getvalue()

def upload(c):
    state=c.get("/state").raise_for_status().json()
    ids={s["name"]:s["id"] for s in state["suppliers"]}
    existing={(d["supplier_id"],d["filename"]) for d in state["docs"]}
    for i,(name,region,category,*parts) in enumerate(samples):
        if name not in ids:
            ids[name]=c.post("/suppliers",json=dict(name=name,region=region,category=category,
                description=parts[0],tags="模拟资料")).raise_for_status().json()["id"]
        for j in range(3):
            f=fixture(i,j)
            if (ids[name],f[0]) not in existing:
                c.post("/upload/"+ids[name],files={"file":f}).raise_for_status()
    print("已提交样例资料，等待索引")
    for _ in range(300):
        docs=[d for d in c.get("/state").raise_for_status().json()["docs"] if d["filename"].startswith("样例-")]
        if any(d["status"]=="failed" for d in docs):
            raise SystemExit("存在失败任务，请查看文档管理页面并重试")
        if len(docs)>=15 and all(d["status"]=="ready" for d in docs):
            return
        time.sleep(2)
    raise SystemExit("等待索引超时")

def evaluate(c):
    total=0
    for i,group in enumerate(questions):
        for j,q in enumerate(group):
            expected=fixture(i,j%3)[0]
            hits=c.post("/search",json={"query":q,"k":5}).raise_for_status().json()
            ok=any(h["filename"]==expected for h in hits)
            print("✓" if ok else "×",q,expected)
            total+=ok
    print(f"Hit@5 {total}/20")
    if total<16:
        raise SystemExit(1)

if __name__=="__main__":
    with httpx.Client(base_url="http://127.0.0.1:8000/api",timeout=90,trust_env=False) as c:
        if sys.argv[1:]==["seed"]:
            upload(c)
        elif sys.argv[1:]==["evaluate"]:
            evaluate(c)
        else:
            raise SystemExit("demo.py seed | evaluate")
