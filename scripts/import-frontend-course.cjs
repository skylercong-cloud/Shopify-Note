const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { TextDecoder } = require('node:util');
const marked = require('../site/ada-full/assets/marked.min.js');

const content = path.resolve(__dirname, '../site/frontend/content');
const catalogPath = path.join(content, 'course.json');
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const segmentPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const allowedAssets = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.css', '.js', '.mjs', '.json', '.txt', '.csv']);
const decoder = new TextDecoder('utf-8', { fatal: true });

function readFileBelow(root, relativePath, maxBytes) {
  let current = root;
  const parts = relativePath.split('/');
  for (const part of parts) {
    if (!segmentPattern.test(part) || part.endsWith('.')) throw new Error('无效的文件路径 ' + relativePath);
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) throw new Error('文件路径包含链接 ' + relativePath);
  }
  const info = fs.statSync(current);
  if (!info.isFile() || info.size > maxBytes) throw new Error('文件无效或过大 ' + relativePath);
  return fs.readFileSync(current);
}

function requiredText(value, name) {
  if (typeof value !== 'string' || !value.trim() || value.length > 180) throw new Error(name + ' 缺失或过长');
  return value.trim();
}

function parsePackage(directory, id) {
  if (!idPattern.test(id) || id.length > 80) throw new Error('课号必须使用小写字母、数字和连字符');
  const manifestBytes = readFileBelow(directory, 'manifest.json', 64 * 1024);
  const manifest = JSON.parse(decoder.decode(manifestBytes));
  if (manifest.id !== id || !idPattern.test(manifest.groupId) || typeof manifest.groupId !== 'string' || manifest.groupId.length > 80) {
    throw new Error('id 必须与目录名相同，groupId 必须是有效的分组标识');
  }
  if (!Number.isSafeInteger(manifest.order) || manifest.order < 1) throw new Error('order 必须是正整数');
  const title = requiredText(manifest.title, 'title');
  const groupTitle = requiredText(manifest.groupTitle, 'groupTitle');
  const lesson = readFileBelow(directory, 'lesson.md', 2 * 1024 * 1024);
  const markdown = decoder.decode(lesson);
  if (!markdown.trim()) throw new Error('lesson.md 为空');

  const files = new Map();
  let totalBytes = lesson.length;
  function collect(paths, prefix, htmlEntry) {
    if (!Array.isArray(paths) || paths.length > 100) throw new Error(prefix + ' 必须是文件列表，最多 100 项');
    for (const file of paths) {
      if (typeof file !== 'string' || !file.startsWith(prefix) || files.has(file)
        || (file !== htmlEntry && !allowedAssets.has(path.extname(file).toLowerCase()))) {
        throw new Error('无效或重复的附件 ' + file);
      }
      const data = readFileBelow(directory, file, 10 * 1024 * 1024);
      totalBytes += data.length;
      if (totalBytes > 30 * 1024 * 1024) throw new Error('单课文件合计超过 30 MiB');
      files.set(file, data);
    }
  }
  collect(manifest.assets, 'assets/');
  if (manifest.demo) {
    if (manifest.demo.entry !== 'demo/index.html') throw new Error('演示入口须为 demo/index.html');
    collect(manifest.demo.files, 'demo/', manifest.demo.entry);
    if (!files.has(manifest.demo.entry)) throw new Error('demo.files 缺少演示入口');
  }

  marked.walkTokens(marked.lexer(markdown), token => {
    if (!['link', 'image'].includes(token.type)) return;
    const href = token.href;
    if (token.type === 'link' && /^(https?:\/\/|mailto:|#)/i.test(href)) return;
    const file = decodeURIComponent(href.replace(/^\.\//, '').split(/[?#]/)[0]);
    if (!file.startsWith('assets/') || !files.has(file)) {
      throw new Error('正文引用未声明的本地资源 ' + href + '。演示请用 manifest 的 demo 字段');
    }
  });

  if (manifest.demo) {
    const html = decoder.decode(files.get(manifest.demo.entry));
    if (!html.trim()) throw new Error('演示入口为空');
    for (const match of html.matchAll(/<(?:script|link|img)\b[^>]*?\s(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
      const reference = match[1];
      if (reference.startsWith('data:') && /^<img\b/i.test(match[0])) continue;
      if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(reference)) throw new Error('演示必须使用本地文件 ' + reference);
      const file = path.posix.normalize('demo/' + decodeURIComponent(reference.split(/[?#]/)[0]));
      if (!files.has(file)) throw new Error('演示引用未声明的本地资源 ' + reference);
    }
    if (files.has('demo/document.json')) throw new Error('demo/document.json 为导入器保留路径');
    // The wrapper runs in an opaque sandbox. Serve the original document as data.
    files.delete(manifest.demo.entry);
    files.set('demo/document.json', Buffer.from(JSON.stringify({ html })));
  }
  if (!readFileBelow(directory, 'manifest.json', 64 * 1024).equals(manifestBytes)) {
    throw new Error('课件正在修改，请稍后重试');
  }

  const hash = createHash('sha256').update(JSON.stringify({ title, groupTitle, groupId: manifest.groupId, order: manifest.order }));
  hash.update(lesson);
  for (const file of [...files.keys()].sort()) {
    hash.update('\0' + file + '\0' + createHash('sha256').update(files.get(file)).digest('hex'));
  }
  const revision = hash.digest('hex').slice(0, 20);
  const assetsBase = 'content/lesson-assets/' + id + '/' + revision + '/';
  return {
    group: { id: manifest.groupId, title: groupTitle },
    entry: {
      id, title, level: manifest.groupId, order: manifest.order, kind: 'lesson',
      file: 'content/lessons/' + id + '-' + revision + '.md',
      assetsBase,
      ...(manifest.demo && { demo: assetsBase + 'demo/document.json' }),
    },
    lesson,
    files,
  };
}

function write(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temporary, bytes, { flag: 'wx' });
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

function removeOldRevision(previous, current) {
  if (!previous || previous.file === current.file) return;
  const oldFile = previous.file;
  const oldAssets = previous.assetsBase;
  const prefix = 'content/lessons/' + current.id + '-';
  if (typeof oldFile === 'string' && oldFile.startsWith(prefix) && /^[a-f0-9]{20}\.md$/.test(oldFile.slice(prefix.length))) {
    fs.rmSync(path.resolve(content, '..', oldFile), { force: true });
  }
  const assetPrefix = 'content/lesson-assets/' + current.id + '/';
  if (typeof oldAssets === 'string' && oldAssets.startsWith(assetPrefix) && /^[a-f0-9]{20}\/$/.test(oldAssets.slice(assetPrefix.length))) {
    const revisions = path.resolve(content, 'lesson-assets', current.id);
    const target = path.resolve(content, '..', oldAssets);
    if (path.dirname(target) === revisions) fs.rmSync(target, { recursive: true, force: true });
  }
}

function main() {
  let inbox = path.resolve(__dirname, '../../frontend-course-inbox');
  let dryRun = false;
  for (let index = 2; index < process.argv.length; index++) {
    const option = process.argv[index];
    if (option === '--dry-run') dryRun = true;
    else if (option === '--inbox' && process.argv[index + 1]) inbox = path.resolve(process.argv[++index]);
    else throw new Error('用法: node scripts/import-frontend-course.cjs [--inbox <目录>] [--dry-run]');
  }

  const report = { dryRun, imported: [], unchanged: [], rejected: [] };
  const catalog = JSON.parse(decoder.decode(fs.readFileSync(catalogPath)));
  const groups = new Map(catalog.groups.map(group => [group.id, group]));
  const lessons = new Map(catalog.lessons.map(lesson => [lesson.id, lesson]));
  const updates = [];
  for (const folder of fs.readdirSync(inbox, { withFileTypes: true })) {
    if (!folder.isDirectory() || folder.name.startsWith('.')) continue;
    const directory = path.join(inbox, folder.name);
    if (!fs.existsSync(path.join(directory, 'manifest.json'))) continue;
    try {
      const bundle = parsePackage(directory, folder.name);
      const { group, entry, lesson, files } = bundle;
      const previous = lessons.get(entry.id);
      if (previous?.file === entry.file) {
        report.unchanged.push(entry.id);
        continue;
      }
      if (!dryRun) {
        write(path.resolve(content, '..', entry.file), lesson);
        for (const [file, data] of files) write(path.resolve(content, '..', entry.assetsBase, file), data);
      }
      groups.set(group.id, group);
      lessons.set(entry.id, entry);
      updates.push({ previous, entry });
      report.imported.push(entry.id);
    } catch (error) {
      report.rejected.push({ id: folder.name, error: error.message });
    }
  }
  if (updates.length && !dryRun) {
    catalog.lessons = [...lessons.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    catalog.groups = [...new Set(catalog.lessons.map(lesson => lesson.level))].map(id => groups.get(id));
    write(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
    for (const { previous, entry } of updates) removeOldRevision(previous, entry);
  }
  console.log(JSON.stringify(report));
  if (report.rejected.length) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
