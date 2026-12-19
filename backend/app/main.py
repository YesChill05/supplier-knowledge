import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4
from fastapi import FastAPI, UploadFile, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse, JSONResponse
from pydantic import BaseModel, Field
from .db import rows, STORE
from . import knowledge as kb
from .parsers import TYPES
from .recommend import recommend

async def worker():
    while True:
        job=rows("SELECT id FROM documents WHERE status='queued' ORDER BY created LIMIT 1")
        if job:
            await kb.index(job[0]["id"])
        else:
            await asyncio.sleep(1)

@asynccontextmanager
async def lifespan(app):
    for sub in ("originals","parsed"):
        (STORE/sub).mkdir(parents=True,exist_ok=True)
    rows("UPDATE documents SET status='queued' WHERE status='indexing'")
    kb.open_store()
    task=asyncio.create_task(worker())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task,return_exceptions=True)
        kb.client.close()

app=FastAPI(lifespan=lifespan)

@app.exception_handler(ValueError)
async def value_error(request: Request, exc: ValueError):
    return JSONResponse({"detail":str(exc)[:180]},status_code=422)

class Supplier(BaseModel):
    name: str=Field(min_length=1,max_length=150)
    category:str=""
    region:str=""
    tags:str=""
    description:str=""

class Query(BaseModel):
    query:str=Field(min_length=1,max_length=1000)
    k:int=Field(5,ge=1,le=20)
    supplier_id:str=""
    doc_id:str=""
    rerank:bool=False
    history:list[str]=Field(default_factory=list,max_length=4)

@app.get("/api/state")
def state():
    return {"suppliers":rows("SELECT * FROM suppliers ORDER BY created DESC"),
        "docs":rows("""SELECT d.*,s.name,(SELECT count(*) FROM chunks WHERE doc_id=d.id) AS count
        FROM documents d JOIN suppliers s ON d.supplier_id=s.id ORDER BY d.created DESC""")}

@app.post("/api/suppliers")
@app.put("/api/suppliers/{sid}")
async def save(data:Supplier,sid:str=""):
    fields=data.model_dump()
    fields["name"]=data.name.strip()
    if not fields["name"] or rows("SELECT 1 FROM suppliers WHERE name=:name AND id<>:i",name=fields["name"],i=sid):
        raise HTTPException(409,"名称为空或已存在")
    sql="""UPDATE suppliers SET name=:name,region=:region,category=:category,tags=:tags,description=:description
           WHERE id=:id""" if sid else """INSERT INTO suppliers(id,name,region,category,tags,description)
           VALUES (:id,:name,:region,:category,:tags,:description)"""
    result=rows(sql+" RETURNING *",id=sid or str(uuid4()),**fields)
    if not result:
        raise HTTPException(404,"未找到供应商")
    return result[0]

@app.delete("/api/suppliers/{sid}")
async def delete_supplier(sid:str):
    if rows("SELECT 1 FROM documents WHERE supplier_id=:s",s=sid):
        raise HTTPException(409,"请先删除关联文档")
    rows("DELETE FROM suppliers WHERE id=:s",s=sid)
    return {"ok":True}

@app.post("/api/upload/{sid}")
async def upload(sid:str,file:UploadFile):
    if not rows("SELECT id FROM suppliers WHERE id=:s",s=sid):
        raise HTTPException(404,"请先选择供应商")
    name=Path(file.filename or "").name
    ext=Path(name).suffix.lower()
    if ext not in TYPES:
        raise HTTPException(400,"不支持的文件类型")
    raw=await file.read(30*1024*1024+1)
    if not raw or len(raw)>30*1024*1024:
        raise HTTPException(400,"文件为空或超过 30 MB")
    doc=str(uuid4())
    path=STORE/"originals"/(doc+ext)
    path.write_bytes(raw)
    try:
        rows("INSERT INTO documents(id,supplier_id,filename,status) VALUES (:d,:s,:n,'queued')",d=doc,s=sid,n=name)
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return {"id":doc}

@app.get("/api/docs/{doc}/source")
def source(doc:str):
    items=rows("SELECT filename FROM documents WHERE id=:d",d=doc)
    if not items:
        raise HTTPException(404,"文档不存在")
    name=items[0]["filename"]
    ext=Path(name).suffix.lower()
    return FileResponse(STORE/"originals"/(doc+ext),filename=name,
        content_disposition_type="inline" if ext in {".pdf",".png",".jpg",".jpeg",".txt",".md"} else "attachment",
        headers={"X-Content-Type-Options":"nosniff","Cache-Control":"no-store"})

@app.get("/api/docs/{doc}/chunks")
def chunks(doc:str):
    return rows(kb.JOIN+" AND c.doc_id=:d ORDER BY c.pos",d=doc)

@app.post("/api/docs/{doc}/retry")
async def retry(doc:str):
    if not rows("UPDATE documents SET status='queued',error='' WHERE id=:d AND status IN ('failed','ready') RETURNING id",d=doc):
        raise HTTPException(409,"文档不存在或任务执行中")
    return {"ok":True}

@app.delete("/api/docs/{doc}")
async def remove(doc:str):
    result=rows("SELECT * FROM documents WHERE id=:d",d=doc)
    if not result or result[0]["status"]=="indexing":
        raise HTTPException(409,"文件不存在或正在解析")
    kb.remove_index(doc)
    rows("DELETE FROM documents WHERE id=:d",d=doc)
    (STORE/"originals"/(doc+Path(result[0]["filename"]).suffix.lower())).unlink(missing_ok=True)
    (STORE/"parsed"/(doc+".json")).unlink(missing_ok=True)
    return {"ok":True}

@app.post("/api/search")
async def search(q:Query):
    return await kb.search(q.query,q.k,q.supplier_id,q.doc_id,q.rerank)

@app.post("/api/chat")
async def chat(q:Query):
    async def stream():
        try:
            async with asyncio.timeout(150):
                async for event in recommend(q.query,q.history):
                    yield json.dumps(event,ensure_ascii=False)+"\n"
        except Exception as e:
            yield json.dumps({"error":"推荐未完成，请检查模型配置或重试 · "+type(e).__name__})+"\n"
    return StreamingResponse(stream(),media_type="application/x-ndjson",headers={"X-Accel-Buffering":"no"})
