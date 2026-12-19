import os
import asyncio
import json
from uuid import uuid4
import httpx
from qdrant_client import QdrantClient, models
from sqlalchemy import text
from .db import rows, engine, STORE
from .parsers import parse

COLLECTION="suppliers_v1"
lock=asyncio.Lock()
client=None

def open_store():
    global client
    client=QdrantClient(path=str(STORE/"qdrant"))
    if not client.collection_exists(COLLECTION):
        client.create_collection(COLLECTION,vectors_config=models.VectorParams(size=1024,distance=models.Distance.COSINE))

def remove_index(doc):
    client.delete(COLLECTION,models.FilterSelector(filter=filter_for(doc_id=doc)),wait=True)

def filter_for(**fields):
    return models.Filter(must=[models.FieldCondition(key=k,match=models.MatchValue(value=v))
                               for k,v in fields.items() if v])

async def call(path,payload):
    key=os.getenv("DASHSCOPE_API_KEY")
    if not key:
        raise ValueError("请配置 DASHSCOPE_API_KEY")
    async with httpx.AsyncClient(timeout=60) as c:
        r=await c.post("https://dashscope.aliyuncs.com/api/v1/services/"+path,
            headers={"Authorization":"Bearer "+key},json=payload)
        if r.status_code!=200:
            raise ValueError(f"百炼请求失败 ({r.status_code})，请核对模型、凭证和额度")
        return r.json()["output"]

async def vectors(texts,kind):
    data=await call("embeddings/text-embedding/text-embedding",{
        "model":"text-embedding-v4","input":{"texts":texts},
        "parameters":{"dimension":1024,"text_type":kind}})
    return [x["embedding"] for x in sorted(data["embeddings"],key=lambda x:x["text_index"])]

async def index(doc):
    async with lock:
        result=rows("""UPDATE documents SET status='indexing',error='' WHERE id=:id AND status='queued'
            RETURNING *""",id=doc)
        if not result:
            return
        d=result[0]
        try:
            path=next((STORE/"originals").glob(doc+".*"))
            chunks=await parse(path)
            if not chunks:
                raise ValueError("未解析出可检索的内容")
            if len(chunks)>5000:
                raise ValueError("超过 5000 个片段，请拆分文件")
            (STORE/"parsed"/(doc+".json")).write_text(json.dumps(chunks,ensure_ascii=False))
            remove_index(doc)
            for i,ch in enumerate(chunks):
                ch.update(id=str(uuid4()),pos=i,doc_id=doc)
            for i in range(0,len(chunks),10):
                batch=chunks[i:i+10]
                embeddings=await vectors([d["filename"]+" "+c["location"]+" "+c["body"] for c in batch],"document")
                client.upsert(COLLECTION,[models.PointStruct(id=c["id"],vector=v,
                    payload={"supplier_id":d["supplier_id"],"doc_id":doc})
                    for c,v in zip(batch,embeddings,strict=True)],wait=True)
            with engine.begin() as conn:
                conn.execute(text("DELETE FROM chunks WHERE doc_id=:d"),{"d":doc})
                conn.execute(text("""INSERT INTO chunks (id,doc_id,pos,body,location,page)
                 VALUES (:id,:doc_id,:pos,:body,:location,:page)"""),chunks)
                conn.execute(text("UPDATE documents SET status='ready' WHERE id=:d"),{"d":doc})
        except Exception as e:
            error=str(e)[:180] if type(e) is ValueError else type(e).__name__+"，请检查文件或服务配置"
            rows("UPDATE documents SET status='failed',error=:e WHERE id=:d",d=doc,e=error)

JOIN="""SELECT c.*,d.filename,d.supplier_id,s.name FROM chunks c JOIN documents d ON d.id=c.doc_id
JOIN suppliers s ON s.id=d.supplier_id WHERE d.status='ready' """

async def search(query,k=5,supplier_id="",doc_id="",rerank=False):
    if not rows("SELECT 1 FROM documents WHERE status='ready' LIMIT 1"):
        return []
    vector=(await vectors([query],"query"))[0]
    points=client.query_points(COLLECTION,query=vector,limit=max(20,k) if rerank else k,
        query_filter=filter_for(supplier_id=supplier_id,doc_id=doc_id)).points
    if not points:
        return []
    matches={c["id"]:c for c in rows(JOIN+" AND c.id=ANY(:ids)",ids=[str(p.id) for p in points])}
    hits=[dict(matches[str(p.id)],score=p.score) for p in points if str(p.id) in matches]
    if rerank and hits:
        data=await call("rerank/text-rerank/text-rerank",{
            "model":os.getenv("RERANK_MODEL","gte-rerank-v2"),
            "input":{"query":query,"documents":[h["name"]+" "+h["body"] for h in hits]},
            "parameters":{"top_n":k}})
        hits=[dict(hits[r["index"]],score=r["relevance_score"]) for r in data["results"]]
    return hits[:k]
