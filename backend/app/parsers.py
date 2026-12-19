import asyncio
import io
import os
import re
import zipfile
import httpx

TYPES = {".txt",".md",".xlsx",".docx",".pptx",".pdf",".png",".jpg",".jpeg"}

def split(body, location, page=None):
    text = body.replace("\x00","").strip()
    while text:
        end = len(text)
        if end > 900:
            end = max(text.rfind(mark,450,900) for mark in ("\n","。","；"," "))
            end = end + 1 if end > 0 else 900
        yield dict(body=text[:end],location=location,page=page)
        if end == len(text):
            break
        text = text[end-80:].strip()

def grid(lines, label):
    output=[]
    for i,line in enumerate(lines,1):
        values=[str(v).strip() if v is not None else "" for v in line]
        if not any(values):
            continue
        if not output:
            output.append(values)
            continue
        header=output[0]
        body=" | ".join(f"{header[j] if j<len(header) and header[j] else '列'+str(j+1)}={v}" for j,v in enumerate(values) if v)
        yield from split(body,f"{label} · 第 {i} 行")
        output.append(None)
    if len(output)==1:
        yield from split(" | ".join(output[0]),label)

def local(path):
    ext=path.suffix
    if ext in {".txt",".md"}:
        text=path.read_text("utf-8-sig")
        for i,part in enumerate(re.split(r"(?m)(?=^#{1,6} )",text),1):
            yield from split(part,part.split("\n")[0][:60] if part.startswith("#") else f"正文 {i}")
        return
    with zipfile.ZipFile(path) as z:
        if sum(f.file_size for f in z.infolist())>150_000_000:
            raise ValueError("文件解压后过大")
    if ext==".xlsx":
        import openpyxl
        wb=openpyxl.load_workbook(path,data_only=True)
        for sheet in wb:
            if sheet.max_row*sheet.max_column>500000:
                raise ValueError("工作表过大，请拆分")
            merged={}
            for region in sheet.merged_cells.ranges:
                v=sheet.cell(region.min_row,region.min_col).value
                for cell in region.cells:
                    merged[cell]=v
            lines=([merged.get((i,j),v) for j,v in enumerate(row,1)] for i,row in enumerate(sheet.values,1))
            yield from grid(lines,sheet.title)
        wb.close()
    elif ext==".docx":
        from docx import Document
        doc=Document(path)
        title="正文"
        for i,p in enumerate(doc.paragraphs,1):
            if p.style and p.style.name.startswith("Heading"):
                title=p.text[:80]
            yield from split(p.text,f"{title} · 段落 {i}")
        for i,t in enumerate(doc.tables,1):
            yield from grid(([c.text for c in r.cells] for r in t.rows),f"表 {i}")
    elif ext==".pptx":
        from pptx import Presentation
        for i,slide in enumerate(Presentation(path).slides,1):
            for shape in slide.shapes:
                if shape.has_text_frame:
                    yield from split(shape.text,f"幻灯片 {i}",i)
                if shape.has_table:
                    yield from grid(([c.text for c in r.cells] for r in shape.table.rows),f"幻灯片 {i}")

async def miner(path):
    token=os.getenv("MINERU_TOKEN")
    if not token:
        raise ValueError("PDF 和图片需要配置 MINERU_TOKEN")
    url="https://mineru.net/api/v4"
    headers={"Authorization":"Bearer "+token}
    async with httpx.AsyncClient(timeout=90) as c:
        response=await c.post(url+"/file-urls/batch",headers=headers,json={
            "files":[{"name":path.name,"is_ocr":True}],"model_version":"vlm","language":"ch"})
        result=response.raise_for_status().json()
        if not result.get("data"):
            raise ValueError("MinerU 拒绝任务，请检查凭证及配额")
        batch=result["data"]
        (await c.put(batch["file_urls"][0],content=path.read_bytes())).raise_for_status()
        for _ in range(120):
            await asyncio.sleep(3)
            r=await c.get(url+"/extract-results/batch/"+batch["batch_id"],headers=headers)
            items=r.raise_for_status().json()["data"]["extract_result"]
            if not items:
                continue
            if items[0]["state"]=="failed":
                raise ValueError("MinerU 解析失败")
            if items[0]["state"]=="done":
                zipdata=await c.get(items[0]["full_zip_url"],follow_redirects=True)
                return cloud_chunks(zipdata.raise_for_status().content)
    raise ValueError("MinerU 等待超时")

def cloud_chunks(data):
    import json
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in z.namelist():
            if name.endswith("_content_list.json"):
                chunks=[]
                for b in json.loads(z.read(name)):
                    page=b.get("page_idx",0)+1
                    body=b.get("text") or b.get("table_body") or b.get("image_caption") or ""
                    if isinstance(body,list):
                        body=" ".join(body)
                    chunks.extend(split(body,f"第 {page} 页",page))
                if chunks:
                    return chunks
        name=next(n for n in z.namelist() if n.endswith(".md"))
        return list(split(z.read(name).decode(),"全文"))

async def parse(path):
    if path.suffix in {".pdf",".png",".jpg",".jpeg"}:
        return await miner(path)
    return await asyncio.to_thread(lambda:list(local(path)))
