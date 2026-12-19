"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  Building2,
  Check,
  ChevronRight,
  Compass,
  Database,
  ExternalLink,
  FileText,
  Files,
  FlaskConical,
  MapPin,
  MessageSquarePlus,
  Mountain,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "../components/ui/button";
import {
  examples,
  type Supplier,
  type Doc,
  type State,
  type Hit,
} from "./data";
import { preview, original } from "./offline";
const nav = ["智能推荐", "供应商管理", "文档管理", "检索测试"];
const icons = [Sparkles, Building2, Files, FlaskConical];
const empty = {
  id: "",
  name: "",
  category: "",
  region: "",
  tags: "",
  description: "",
};
const offline =
  typeof window !== "undefined" && window.location.protocol === "file:";
const status: Record<string, string> = {
  ready: "已入库",
  failed: "失败",
  queued: "等待中",
  indexing: "解析中",
};
async function api(path: string, method = "GET", body?: unknown) {
  if (offline) return preview(path, method, body);
  const form = body instanceof FormData;
  const r = await fetch("/api/" + path, {
    method,
    headers: form ? {} : { "Content-Type": "application/json" },
    body: form ? body : JSON.stringify(body),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw Error(
      typeof err.detail === "string"
        ? err.detail
        : "服务未连接或请求失败，请检查 FastAPI",
    );
  }
  return r.json();
}
function source(h: Doc | Hit) {
  if (offline) return original(h);
  const id = "doc_id" in h ? h.doc_id : h.id;
  window.open(
    "/api/docs/" +
      id +
      "/source" +
      ("page" in h && h.page ? "#page=" + h.page : ""),
    "_blank",
    "noopener",
  );
}
function Scene() {
  return (
    <svg className="scene" viewBox="0 0 640 220" aria-hidden="true">
      <defs>
        <linearGradient id="mist" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#90bdb3" />
          <stop offset="1" stopColor="#edf5ee" />
        </linearGradient>
      </defs>
      <circle cx="430" cy="94" r="44" fill="#f3b974" />
      <path
        fill="#d5e7db"
        d="M0 211Q95 178 165 150L243 110 267 114 313 78 339 94 360 89 411 127 464 111 516 77 592 99 640 90V220H0"
      />
      <path
        fill="url(#mist)"
        d="M20 220L144 185 214 139 242 145 323 108 360 130 391 126 470 166 640 111V220"
      />
      <path
        fill="#74a99b"
        d="M165 220L264 174 320 162 382 181 486 122 529 119 600 60 640 82V220"
      />
      <path fill="#397f75" d="M290 220Q360 201 437 196T550 162L640 115V220" />
      <path fill="#1e615a" d="M430 220Q520 200 578 176L640 148V220" />
      {Array.from({ length: 28 }, (_, i) => (
        <path
          key={i}
          fill="#1e615a"
          transform={
            "translate(" +
            (455 + i * 7) +
            " " +
            (216 - i * 2.35) +
            ") scale(" +
            (0.4 + ((i * 17) % 11) / 10) +
            ")"
          }
          d="M0 -34l-6 15h3l-6 11h4L-11 3h22L5-8h4L3-19h3Z"
        />
      ))}
      <path
        d="M286 57q7-2 12 3 2-7 11-8m18-12q5-2 9 2 2-6 8-6m26 25q4-1 7 2 1-4 6-5"
        fill="none"
        stroke="#32685e"
        strokeWidth="2"
      />
    </svg>
  );
}
function Card({ h }: { h: Hit }) {
  return (
    <article>
      <div className="line">
        <strong>{h.name}</strong>
        {h.score != null && (
          <small>
            {offline ? "字词匹配" : "相关度"} {h.score.toFixed(3)}
          </small>
        )}
      </div>
      {h.reason && <p>{h.reason}</p>}
      <blockquote>{h.quote || h.body}</blockquote>
      <button className="link" onClick={() => source(h)}>
        <FileText />
        {h.filename} · {h.location}
        <ExternalLink />
      </button>
    </article>
  );
}
type Turn = { query: string; hits: Hit[]; step: string };
export default function Page() {
  const [tab, T] = useState(0),
    [data, D] = useState<State>({ suppliers: [], docs: [] }),
    [error, E] = useState(""),
    [busy, B] = useState(false);
  const [edit, S] = useState<Supplier | null>(null),
    [filter, F] = useState(""),
    [sid, I] = useState(""),
    [doc, J] = useState("");
  const [chunks, C] = useState<Hit[] | null>(null),
    [query, Q] = useState(""),
    [turns, A] = useState<Turn[]>([]),
    [hits, H] = useState<Hit[] | null>(null);
  const [k, K] = useState(5),
    [rerank, R] = useState(false),
    [search, U] = useState(""),
    file = useRef<HTMLInputElement>(null);
  const { docs, suppliers } = data;
  const filtered = docs.filter((d) => !sid || d.supplier_id === sid);
  const reset = (i: number) => {
    T(i);
    E("");
    F("");
    I("");
    J("");
    H(null);
  };
  async function refresh() {
    D(await api("state"));
  }
  useEffect(() => {
    refresh().catch((e) => E(e.message));
  }, []);
  useEffect(() => {
    if (docs.some((d) => ["indexing", "queued"].includes(d.status))) {
      const t = setTimeout(() => refresh().catch((e) => E(e.message)), 1800);
      return () => clearTimeout(t);
    }
  }, [docs]);
  async function run(task: () => Promise<unknown>) {
    B(true);
    E("");
    try {
      await task();
      await refresh();
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  async function ask(input: string) {
    const q = input.trim();
    if (!q || busy) return;
    Q("");
    B(true);
    E("");
    const next = { query: q, hits: [] as Hit[], step: "正在查找相关资料…" };
    const update = () => A([...turns, { ...next, hits: [...next.hits] }]);
    update();
    try {
      if (offline) {
        const cards: Hit[] = await api("search", "POST", { query: q, k: 10 });
        next.hits = cards
          .filter(
            (h, i) =>
              cards.findIndex((x) => x.supplier_id === h.supplier_id) === i,
          )
          .slice(0, 5);
      } else {
        const r = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: q,
            history: turns
              .slice(-4)
              .map((t) => t.query + " " + t.hits.map((h) => h.name).join("、")),
          }),
        });
        if (!r.ok || !r.body) throw Error("无法连接推荐服务");
        const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "",
          finished = false;
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          const lines = buffer.split("\n");
          buffer = lines.pop()!;
          for (const line of lines) {
            const event = JSON.parse(line);
            if (event.error) throw Error(event.error);
            if (event.step) next.step = event.step;
            if (event.card) next.hits.push(event.card);
            if (event.done) finished = true;
            update();
          }
        }
        if (!finished) throw Error("连接中断，请重试");
      }
      next.step = next.hits.length
        ? ""
        : "未找到足够的原文依据，请调整条件或上传资料。";
    } catch (e) {
      next.step = (e as Error).message;
    } finally {
      update();
      B(false);
    }
  }
  const choose = (
    <select
      aria-label="供应商"
      value={sid}
      onChange={(e) => {
        I(e.target.value);
        J("");
        H(null);
      }}
    >
      <option value="">全部供应商</option>
      {suppliers.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <span>
            <Mountain />
          </span>
          途笺
        </div>
        <small>工作空间</small>
        <nav>
          {nav.map((label, i) => {
            const Icon = icons[i];
            return (
              <button
                key={i}
                className={tab === i ? "active" : ""}
                onClick={() => reset(i)}
              >
                <Icon />
                {label}
              </button>
            );
          })}
        </nav>
        <div className="sidefoot">
          <Database />
          <div>
            供应商知识库
            <small>
              {suppliers.length} 家供应商 · {docs.length} 份资料
            </small>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <span>
            工作台 <ChevronRight /> <b>{nav[tab]}</b>
          </span>
          <small>
            {offline ? "离线预览 · 模拟资料 · 字词检索" : "内部工作空间"}
          </small>
        </header>
        <section>
          {error && (
            <div role="alert">
              {error}
              <button aria-label="关闭" onClick={() => E("")}>
                <X />
              </button>
            </div>
          )}
          {tab === 0 ? (
            <>
              {!turns.length ? (
                <div className="hero">
                  <Scene />
                  <div className="copy">
                    <span>
                      <Compass /> 资源推荐助手
                    </span>
                    <h1>这次，想找什么资源？</h1>
                    <p>
                      说说目的地、团队人数和活动需求，查找有原文依据的供应商。
                    </p>
                  </div>
                </div>
              ) : (
                <div className="line">
                  <h2>推荐记录</h2>
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => A([])}
                  >
                    <MessageSquarePlus />
                    新对话
                  </Button>
                </div>
              )}
              {turns.map((t, i) => (
                <div key={i} className="turn">
                  <strong>{t.query}</strong>
                  {t.hits.map((h) => (
                    <Card key={h.id} h={h} />
                  ))}
                  {t.step && <p>{t.step}</p>}
                </div>
              ))}
              <div className="compose">
                <textarea
                  aria-label="资源需求"
                  value={query}
                  maxLength={1000}
                  placeholder="例如，杭州周边适合 50 人的户外团建，有哪些供应商？"
                  onChange={(e) => Q(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      ask(query);
                    }
                  }}
                />
                <div className="line">
                  <small>
                    <Database /> 供应商知识库 ·{" "}
                    {docs.filter((d) => d.status === "ready").length}{" "}
                    份可检索资料
                  </small>
                  <Button
                    disabled={busy || !query.trim()}
                    onClick={() => ask(query)}
                  >
                    <ArrowUp />
                    发送
                  </Button>
                </div>
              </div>
              {!turns.length && (
                <>
                  <div className="chips">
                    {examples.map((x) => (
                      <button key={x} onClick={() => ask(x)}>
                        {x}
                        <ArrowUpRight />
                      </button>
                    ))}
                  </div>
                  <div className="line">
                    <h2>最近入库</h2>
                    <button className="link" onClick={() => reset(2)}>
                      全部文档
                      <ChevronRight />
                    </button>
                  </div>
                  <div className="recent">
                    {docs
                      .filter((d) => d.status === "ready")
                      .slice(0, 3)
                      .map((d) => (
                        <button key={d.id} onClick={() => source(d)}>
                          <FileText />
                          <strong>{d.filename}</strong>
                          <small>
                            {d.name} <ExternalLink />
                          </small>
                        </button>
                      ))}
                  </div>
                  {!docs.length && (
                    <Button
                      variant="outline"
                      onClick={() => reset(suppliers.length ? 2 : 1)}
                    >
                      {suppliers.length ? "上传资料" : "添加第一家供应商"}
                    </Button>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <div className="line">
                <h1>{nav[tab]}</h1>
                {tab === 1 && (
                  <Button onClick={() => S(empty)}>
                    <Plus />
                    新建供应商
                  </Button>
                )}
              </div>
              {tab === 1 && (
                <>
                  <input
                    value={filter}
                    placeholder="搜索名称、地区、标签"
                    onChange={(e) => F(e.target.value)}
                  />
                  {suppliers
                    .filter((s) =>
                      [s.name, s.region, s.tags, s.category]
                        .join("")
                        .includes(filter),
                    )
                    .map((s) => (
                      <article key={s.id}>
                        <div className="line">
                          <strong>{s.name}</strong>
                          <div>
                            <Button variant="ghost" onClick={() => S(s)}>
                              <Pencil />
                              编辑
                            </Button>
                            <Button
                              disabled={busy}
                              variant="ghost"
                              onClick={() =>
                                confirm("删除 " + s.name + "？") &&
                                run(() => api("suppliers/" + s.id, "DELETE"))
                              }
                            >
                              <Trash2 />
                              删除
                            </Button>
                          </div>
                        </div>
                        <small>
                          <MapPin />
                          {s.region} · {s.category} {s.tags}
                        </small>
                        <p>{s.description}</p>
                        <button
                          className="link"
                          onClick={() => {
                            reset(2);
                            I(s.id);
                          }}
                        >
                          关联文档{" "}
                          {docs.filter((d) => d.supplier_id === s.id).length}{" "}
                          <ChevronRight />
                        </button>
                      </article>
                    ))}
                  {!suppliers.length && (
                    <p>请先创建供应商，随后可以上传多份资料。</p>
                  )}
                </>
              )}
              {tab === 2 && (
                <>
                  <div className="controls">
                    {choose}
                    <input
                      hidden
                      type="file"
                      ref={file}
                      multiple
                      accept={
                        offline
                          ? ".md,.txt"
                          : ".md,.txt,.docx,.pptx,.xlsx,.pdf,.png,.jpg,.jpeg"
                      }
                      onChange={(e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = "";
                        run(async () => {
                          for (const f of files) {
                            const fd = new FormData();
                            fd.append("file", f);
                            await api("upload/" + sid, "POST", fd);
                          }
                        });
                      }}
                    />
                    <Button
                      disabled={!sid || busy}
                      onClick={() => file.current?.click()}
                    >
                      <Upload />
                      上传资料
                    </Button>
                  </div>
                  <p>
                    {!sid ? "选择一家供应商后可批量上传。 " : ""}
                    {offline
                      ? "预览支持 TXT、MD"
                      : "单份 ≤ 30 MB。PDF 和图片发送至 MinerU，切片发送至百炼。"}
                  </p>
                  {filtered.map((d) => (
                    <article key={d.id}>
                      <div className="line">
                        <strong>{d.filename}</strong>
                        <small>{status[d.status]}</small>
                      </div>
                      <p>
                        {d.name} · {d.count} 个片段 {d.error}
                      </p>
                      <div className="controls">
                        <button className="link" onClick={() => source(d)}>
                          原文
                          <ExternalLink />
                        </button>
                        {d.status === "ready" && (
                          <button
                            className="link"
                            onClick={() =>
                              run(async () =>
                                C(await api("docs/" + d.id + "/chunks")),
                              )
                            }
                          >
                            切片预览
                          </button>
                        )}
                        {!offline && ["failed", "ready"].includes(d.status) && (
                          <Button
                            disabled={busy}
                            variant="ghost"
                            onClick={() =>
                              run(() => api("docs/" + d.id + "/retry", "POST"))
                            }
                          >
                            <RefreshCw />
                            重新解析
                          </Button>
                        )}
                        <Button
                          disabled={busy || d.status === "indexing"}
                          variant="ghost"
                          onClick={() =>
                            confirm("删除原文及索引？") &&
                            run(() => api("docs/" + d.id, "DELETE"))
                          }
                        >
                          <Trash2 />
                          删除
                        </Button>
                      </div>
                    </article>
                  ))}
                </>
              )}
              {tab === 3 && (
                <>
                  <div className="controls">
                    {choose}
                    <select
                      aria-label="文档"
                      value={doc}
                      onChange={(e) => J(e.target.value)}
                    >
                      <option value="">全部文档</option>
                      {filtered.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.filename}
                        </option>
                      ))}
                    </select>
                    <label>
                      Top K{" "}
                      <select value={k} onChange={(e) => K(+e.target.value)}>
                        {[1, 3, 5, 10, 20].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    {!offline && (
                      <label>
                        <input
                          type="checkbox"
                          checked={rerank}
                          onChange={(e) => R(e.target.checked)}
                        />{" "}
                        重排序
                      </label>
                    )}
                  </div>
                  <form
                    className="controls"
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(async () =>
                        H(
                          await api("search", "POST", {
                            query: search,
                            k,
                            supplier_id: sid,
                            doc_id: doc,
                            rerank,
                          }),
                        ),
                      );
                    }}
                  >
                    <input
                      placeholder="输入检索条件"
                      value={search}
                      onChange={(e) => U(e.target.value)}
                      required
                    />
                    <Button disabled={busy}>
                      <Search />
                      检索
                    </Button>
                  </form>
                  {hits && <p>命中 {hits.length} 个片段</p>}
                  {hits?.map((h) => (
                    <Card key={h.id} h={h} />
                  ))}
                </>
              )}
            </>
          )}
          {(edit || chunks) && (
            <div className="veil">
              <div className="dialog" role="dialog" aria-modal>
                <div className="line">
                  <h2>{edit ? "供应商信息" : "文档切片"}</h2>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="关闭"
                    onClick={() => {
                      S(null);
                      C(null);
                    }}
                  >
                    <X />
                  </Button>
                </div>
                {edit && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(async () => {
                        await api(
                          "suppliers" + (edit.id ? "/" + edit.id : ""),
                          edit.id ? "PUT" : "POST",
                          edit,
                        );
                        S(null);
                      });
                    }}
                  >
                    {(
                      [
                        "name",
                        "category",
                        "region",
                        "tags",
                        "description",
                      ] as const
                    ).map((field, i) => (
                      <label key={field}>
                        {["供应商名称", "类型", "地区", "标签", "介绍"][i]}
                        <input
                          required={i === 0}
                          value={edit[field]}
                          onChange={(e) =>
                            S({ ...edit, [field]: e.target.value })
                          }
                        />
                      </label>
                    ))}
                    {error && <p>{error}</p>}
                    <Button disabled={busy || !edit.name.trim()}>
                      <Check />
                      保存
                    </Button>
                  </form>
                )}
                {chunks?.map((h) => (
                  <Card key={h.id} h={h} />
                ))}
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
