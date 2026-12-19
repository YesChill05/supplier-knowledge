# 途笺 · 旅游供应商知识库

## 直接预览

用浏览器打开根目录的 preview.html，点击「杭州 50 人户外团建」即可看两家虚构供应商的介绍和原文。预览使用浏览器本地存储和相邻字符匹配，支持上传 TXT、Markdown。没有云调用。请勿导入敏感资料。

## 正式 Demo

在 macOS 安装 Node 24、pnpm、uv、PostgreSQL 16 或以上。若已有 PostgreSQL 服务，可直接使用。无需 Docker。安装依赖需要访问 npm、PyPI 和 Python 下载源。

在项目根目录执行以下命令。仅首次初始化时创建专用空库和配置文件。

```bash
createdb -h localhost supplier_knowledge
cp -n .env.example .env
```

编辑 .env。DATABASE_URL 默认使用本机用户。需要账号密码时使用 postgresql+psycopg://user:password@localhost:5432/supplier_knowledge 格式，并对特殊字符做 URL 编码。DASHSCOPE_API_KEY 使用百炼中国内地服务，需开通 text-embedding-v4、qwen-plus，检索测试可选 gte-rerank-v2。PDF 与图片需要 MINERU_TOKEN。云端服务可能产生费用。

```bash
./start.sh
```

脚本安装依赖、应用 Alembic 迁移并启动本机单进程后端和前端。浏览器打开 http://127.0.0.1:3000 ，接口文档在 http://127.0.0.1:8000/docs 。Ctrl+C 停止。单独调试时可在 backend 下运行 uv run uvicorn app.main:app ，在 frontend 下运行 pnpm dev。

## 样例与验收

仅在专用测试库执行。另开终端进入项目根目录，执行以下命令。seed 会创建五家模拟供应商、生成 15 份 DOCX、PPTX、XLSX、MD、TXT 样例，通过 HTTP 上传并等待索引完成。重复导入会跳过同名供应商下的同名文件。

```bash
cd backend
uv run python demo.py seed
uv run python demo.py evaluate
uv run python -m unittest discover -s tests -v
```

evaluate 执行 20 个检索问题，按预期文件是否进入前五名统计，低于 16 个命中时返回非零。它不评估模型生成内容。人工检查推荐时请核对供应商、原句、地区及人数，另用不相关的问题验证空结果。可在文档管理重新解析一份样例，核对无重复结果，重启后再次检索。删除测试文档后验证不再出现。PDF 页码需要另用允许云端处理的真实扫描件验证。

前端验证在 frontend 下执行 pnpm run check、pnpm build、pnpm run preview:build 和 pnpm run preview:test。

## 数据流与限制

- PostgreSQL 保存供应商、任务状态、文档和切片。业务数据置于一个共享知识库中。Qdrant Client 直接访问 storage/qdrant，使用 1024 维余弦向量。仅启动一个后端进程。Worker 按顺序执行，重启后恢复中断任务。向量异常可在文档管理重新解析。
- 文件保存在 storage/originals，解析结果保存在 storage/parsed。单文件上限 30 MB。Office 提取正文与表格，Excel 以首个非空行作为表头，公式依赖已保存的计算结果。多级表头、嵌入图片、图表和复杂跨页表格需人工核查。PDF 解析没有页级数据时提供全文链接，Office 原文由浏览器下载，引用上显示定位信息。
- 解析 PDF 和图片会向 MinerU 上传原件。向量化发送切片和文件名，推荐及重排会向百炼发送问题、部分对话和召回内容。仅使用允许外发的测试数据。本地无登录、权限隔离和病毒扫描，仅供可信单用户本机调试，勿暴露到公网。
- AgentScope 2.0.13 注册 search_knowledge、get_supplier、get_document_context。推荐使用向量检索，检索测试可以启用重排。接口以 NDJSON 发送进度和经校验的完整卡片。服务端检查引用片段 ID 与原句，匹配理由仍需人核对。历史对话仅保留在当前页面，价格与可订状态不做保证。
- 没有接入现有管理系统。供应商预留 external_id 和 JSONB 字段。未使用 Docker、Redis 或外部消息队列。
