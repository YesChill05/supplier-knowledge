import samples from "./samples.json";
import type { State, Hit, RequestData, Doc } from "./data";
type Local = State & { hits: Hit[] };
export function seed() {
  const data: Local = { suppliers: [], docs: [], hits: [] };
  samples.forEach(([name, region, category, ...parts], i) => {
    const id = String(i + 1);
    data.suppliers.push({
      id,
      name,
      region,
      category,
      tags: category,
      description: parts[0],
    });
    parts.forEach((body, j) =>
      add(
        data,
        id,
        name + ["服务介绍", "项目清单", "接待说明"][j] + ".txt",
        body,
      ),
    );
  });
  return data;
}
function add(data: Local, supplier_id: string, filename: string, body: string) {
  const id = crypto.randomUUID(),
    name = data.suppliers.find((s) => s.id === supplier_id)!.name;
  data.docs.unshift({
    id,
    name,
    supplier_id,
    filename,
    status: "ready",
    count: 1,
    error: "",
  });
  data.hits.push({
    id,
    doc_id: id,
    supplier_id,
    filename,
    name,
    body,
    location: "正文",
  });
}
const key = "tujian-preview-1";
let local: Local | undefined;
function load() {
  if (!local) {
    try {
      local = JSON.parse(localStorage.getItem(key) || "null");
    } catch {}
    local ??= seed();
  }
  return local;
}
export function original(h: Hit | Doc) {
  const hit = load().hits.find(
    (x) => x.doc_id === ("doc_id" in h ? h.doc_id : h.id),
  );
  if (hit) {
    const url = URL.createObjectURL(
      new Blob([hit.body], { type: "text/plain;charset=utf-8" }),
    );
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}
export function match(data: Local, q: RequestData) {
  const tokens = Array.from(q.query.replace(/\s/g, ""))
    .map((s, i, a) => s + (a[i + 1] || ""))
    .filter((s) => s.length > 1);
  return data.hits
    .filter(
      (h) =>
        (!q.doc_id || h.doc_id === q.doc_id) &&
        (!q.supplier_id || h.supplier_id === q.supplier_id),
    )
    .map((h) => ({
      ...h,
      score:
        tokens.filter((t) => (h.name + h.body).includes(t)).length /
        Math.max(1, tokens.length),
    }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, q.k);
}
export async function preview(path: string, method: string, body?: unknown) {
  const data = load(),
    [kind, id, op] = path.split("/");
  const obj = body as RequestData;
  if (kind === "state") return structuredClone(data);
  if (kind === "search") return match(data, obj);
  if (kind === "suppliers") {
    if (method === "DELETE" && data.docs.some((d) => d.supplier_id === id))
      throw Error("请先删除关联文档");
    data.suppliers = data.suppliers.filter((s) => s.id !== id);
    if (method !== "DELETE") {
      const value = body as State["suppliers"][number];
      data.suppliers.unshift({ ...value, id: id || crypto.randomUUID() });
      for (const d of [...data.docs, ...data.hits])
        if (d.supplier_id === id) d.name = value.name;
    }
  }
  if (kind === "upload") {
    const file = (body as FormData).get("file") as File;
    if (!/\.(md|txt)$/i.test(file.name))
      throw Error("离线预览仅支持 TXT 和 Markdown，Office 和 OCR 需启动后端");
    add(data, id, file.name, await file.text());
  }
  if (kind === "docs") {
    if (op === "chunks") return data.hits.filter((h) => h.doc_id === id);
    if (method === "DELETE") {
      data.docs = data.docs.filter((d) => d.id !== id);
      data.hits = data.hits.filter((h) => h.doc_id !== id);
    }
  }
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    throw Error("浏览器存储不可用，修改仅在本次预览有效");
  }
  return {};
}
