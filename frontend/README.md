# 系统讲解前端开发

从零基础起步，目标是掌握高级前端工程师所需的原理、调试方法和设计判断。依次学习 HTML、CSS、JavaScript、浏览器、HTML 与 CSS 深入、网络、框架、工程化、网站质量、安全和前端架构。

## 授课约定

- 每课从可观察的现象和所需的前置概念讲起，再沿着例子推导原理、适用条件与常见变化。必要时用图、代码对照或浏览器演示。
- 讲解逐课衔接。首次遇到一个概念时先建立直观理解，后续再回到同一现象补充机制。深度以能解释实际行为、定位问题和理解设计取舍为准。
- 演示提供完整过程和结论，学习者可按需跟做或追问。课程不安排知识测试和验收作业。真实开发或 Shopify 案例按讲解需要使用。

## 当前进度

[课程大纲](../site/frontend/content/lessons/roadmap.md)包含 11 条线路、142 节课程，目前已全部完成并收录（每课均配备交互演示实验室），覆盖 HTML、CSS、JavaScript 核心、浏览器底层、HTML 与 CSS 深入、计算机网络、前端框架、工程化、性能优化、Web 安全与前端架构实战。

在仓库目录运行 `node scripts/serve.cjs`，打开 `http://127.0.0.1:8771/frontend/`。课节从 `?lesson=html-01` 开始，学习路线使用 `?lesson=roadmap`。

## 课件归档

在桌面端 ChatGPT Work 的本地项目中关联仓库旁的 `frontend-course-inbox/`。课程指令和课件格式见该目录的 `WORK-SETUP.md`。恢复之前的课程时，先取得该课原文和资源，再按原课号归档。

从仓库运行 `node scripts/import-frontend-course.cjs --dry-run` 可检查收件目录。省略 `--dry-run` 会导入就绪课件并更新本地的 `site/frontend/content/course.json`。同一课号的修订保留页面地址。导入器保留 Markdown 正文，阅读页加载课内附件和隔离的互动演示。

新增主线课件时，按「线路序号 × 100 + 课时序号」填写 `order`。HTML 第 01 课使用 `101`，CSS 第 01 课使用 `201`。课程指南作为参考条目维护，其顺序值为 `1`。

Windows 自动发布使用 `scripts/publish-frontend-course.ps1`，通过 `-Checkout` 指向专用的发布 checkout，通过 `-Inbox` 指向课件目录。另传 `-CheckOnly` 可检查课件，适合核对路径。有效课件会提交到 `master`，由现有 GitHub Pages 工作流发布。
