import io
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from app.parsers import cloud_chunks, local, split
from app.recommend import select_cards


class Tests(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)

    def test_table(self):
        from openpyxl import Workbook
        wb=Workbook()
        sheet=wb.active
        sheet.title="团队报价"
        sheet.append(["地区","人数","报价"])
        sheet.append(["杭州",20,260])
        sheet.append([None,50,180])
        sheet.merge_cells("A2:A3")
        p=self.root/"sample.xlsx"
        wb.save(p)
        item=list(local(p))[1]
        self.assertEqual(item["location"],"团队报价 · 第 3 行")
        self.assertEqual(item["body"],"地区=杭州 | 人数=50 | 报价=180")

    def test_docx(self):
        from docx import Document
        d=Document()
        d.add_heading("行程",level=1)
        d.add_paragraph("包车")
        p=self.root/"a.docx"
        d.save(p)
        self.assertIn("行程",list(local(p))[-1]["location"])

    def test_slide(self):
        from pptx import Presentation
        d=Presentation()
        d.slides.add_slide(d.slide_layouts[0]).shapes.title.text="厦门"
        p=self.root/"a.pptx"
        d.save(p)
        self.assertEqual(list(local(p))[0]["page"],1)

    def test_pdf_fixture(self):
        f=io.BytesIO()
        with zipfile.ZipFile(f,"w") as z:
            z.writestr("a_content_list.json",json.dumps([{"text":"杭州","page_idx":3}]))
        self.assertEqual(cloud_chunks(f.getvalue())[0]["page"],4)

    def test_bound(self):
        parts=list(split("山"*3500,"正文"))
        self.assertEqual(len(parts),5)
        self.assertTrue(all(len(p["body"])<=900 for p in parts))

    def test_citations(self):
        hits={"1":{"body":"杭州接待团队","supplier_id":"a"}}
        result=select_cards([{"id":"2","quote":"杭州"},{"id":"1","quote":"上海"},
            {"id":"1","quote":"杭州"},{"id":"1","quote":"团队"}],hits)
        self.assertEqual([x["quote"] for x in result],["杭州"])

    def test_all_samples(self):
        from demo import fixture,samples
        for i,sample in enumerate(samples):
            for j in range(3):
                name,data=fixture(i,j)
                path=self.root/name
                path.write_bytes(data)
                self.assertIn(sample[j+3],"".join(c["body"] for c in local(path)))
