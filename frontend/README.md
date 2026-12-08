# 系统讲解前端开发

面向已有 2–3 年经验的前端开发者，按 JavaScript 核心、浏览器、工程化、框架与性能渐进学习。

## 当前进度

- 第 1 课：JavaScript 运行机制概览
- 第 2 课：执行上下文、作用域与作用域链
- 第 3 课：闭包、内存与垃圾回收（待整理）

每课包含核心概念、代码示例、常见误区、练习和演示建议。

## 课件归档

在桌面端 ChatGPT Work 的本地项目中关联仓库旁的 `frontend-course-inbox/`。课程指令和课件格式见该目录的 `WORK-SETUP.md`。恢复之前的课程时，先取得该课原文和资源，再按原课号归档。

从仓库运行 `node scripts/import-frontend-course.cjs --dry-run` 可检查收件目录。省略 `--dry-run` 会导入就绪课件并更新本地的 `site/frontend/content/course.json`。同一课号的修订保留页面地址。导入器保留 Markdown 正文，阅读页加载课内附件和隔离的互动演示。

Windows 自动发布使用 `scripts/publish-frontend-course.ps1`，通过 `-Checkout` 指向专用的发布 checkout，通过 `-Inbox` 指向课件目录。另传 `-CheckOnly` 可检查课件，适合核对路径。有效课件会提交到 `master`，由现有 GitHub Pages 工作流发布。
