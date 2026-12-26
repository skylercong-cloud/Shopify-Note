# Browser 11 · Web Worker 与 Service Worker

还记得我们在 `Browser 01` 和 `Browser 07` 里亲眼目睹的那场「惨案」吗？浏览器的**渲染主线程**（Main Thread）简直是个超级大忙人——它既要执行 JavaScript、解析 HTML 与 CSS、计算布局，还要在每 **16.6 毫秒**（60fps）的窗口期内把最新画面绘制出来。只要你在主线程里塞进一段耗时半秒的密集计算，整张「青帆用品 · 帆布托特包」商品详情页立刻就会像被按了暂停键一样——轮播图定格、风车停转、加入购物车按钮怎么点都没反应。

而到了上一课 `Browser 10`，我们在盘点浏览器本地存储家族时，又埋下了一个至关重要的伏笔：**Cache Storage**（离线缓存库）天生不是给普通页面脚本孤立使用的，它的最佳拍档是一位常驻后台的「网络守护神」。

今天，我们就把浏览器里两位名字里都带着 **Worker**（工人）、却身怀截然不同绝技的幕后帮手一次彻底讲透：
- **Web Worker**：帮渲染主线程分担重计算的**后台算力分身**；
- **Service Worker**：驻扎在网页与服务器之间的**可编程网络总代理**。

如果把「青帆旗舰店」比作一家线下繁忙的精品店，那么渲染主线程就是站在前台既要接待顾客、又要收银、还要手绘海报的**值班店长**；**Web Worker** 是你专门雇去后厨算大账、切大菜的**算力帮手**，不碰前台陈设，算完通过传菜口把结果递出来；而 **Service Worker** 则是驻扎在店门口与物流总仓之间的**社区前置仓总代理**，截住每一笔进货与查货请求，有现货直接秒发，哪怕外面暴风雨断网了，店铺照样能体面地开门营业。

---

## 一、为什么浏览器需要两位“幕后工人”？

把前端页面卡顿和加载慢的根因剥到最底层，其实只有两座大山：

1. **CPU 算力阻塞（主线程算不过来）**：单线程的 JavaScript 在处理十万条订单导出、高清图片压缩或大体积数据解析时，死死占着主线程不放手，导致渲染管线彻底断流、用户交互零响应。
2. **网络 I/O 不稳定（数据包在路上跑太久，甚至断网）**：哪怕主线程闲得发慌，如果用户的手机正在进地铁隧道、处于 3G 弱网或短暂离线状态，传统网页一旦刷新，立刻就只剩下一只冷冰冰的「无网络连接」小恐龙。

很多初学者容易把这两个名字长得极像的 API 混为一谈，甚至以为 Service Worker 只是 Web Worker 的升级版。**大错特错！** 它们虽然都运行在独立于渲染主线程的后台线程中，但诞生的使命完全不同：
- **Web Worker** 专攻**计算解耦**——把耗时的 CPU 脏活累活踢出主线程，让页面永远丝滑 60fps；
- **Service Worker** 专攻**网络拦截与离线可用**——接管页面的网络请求，配合 `Cache Storage` 把网页升级成秒开、弱网可用、甚至离线可用的现代应用（PWA 核心基石）。

下面，我们逐一拆开这两位幕后高手的底层引擎盖。

---

## 二、Web Worker：把重计算搬离主线程的后台算力分身

### 1. 什么场景该召唤 Web Worker？

并非所有代码都值得塞进 Web Worker——创建一个新线程本身需要约几十毫秒的启动开销和几 MB 的内存成本。如果你只是给 50 件商品排个序，主线程 0.1 毫秒就搞定了，强行开 Worker 反而得不偿失。

真正让 Web Worker 大放异彩的，是那些**纯计算密集、单次耗时超过 50ms** 的硬骨头任务：
- **大规模表格运算与导出**：青帆电商后台把 10 万条订单流水做多维分组、排序统计并拼接成 CSV 文件下载；
- **前端图像与音视频处理**：买家在评价区上传 12MB 的托特包实拍大图，直接在前端完成 Canvas 像素滤镜、缩放压缩或二维码识别；
- **加密校验与文件分片哈希**：大文件断点续传前计算 MD5 / SHA-256 指纹，或端到端数据加解密；
- **超大 JSON / Markdown / WASM 解析**：实时解析几十 MB 的配置文件、代码语法高亮或运行 WebAssembly 音视频编解码器。

### 2. 铁律边界：为什么 Web Worker 严禁碰 DOM？

刚上手 Web Worker 的同学，最常踩的第一个坑就是试图在 Worker 脚本里写 `document.getElementById('price')` 或访问 `window.localStorage`——代码一跑立刻报错 `ReferenceError`。

这不是浏览器故意为难开发者，而是为了死守 `Browser 01` 讲过的那条**渲染引擎保命铁律**：**DOM 树只能由渲染主线程独占修改**！试想如果主线程正在删掉「优惠券弹窗」节点，后台 Worker 线程同时在给这个弹窗改文字，瞬间就会引发多线程**数据竞争**（Data Race），导致内存越界甚至整个标签页崩溃。如果要给 DOM 树加上复杂的多线程锁，不仅性能暴跌，还极易产生死锁。

因此，浏览器给 Web Worker 开辟了一个完全隔离的全局上下文（`DedicatedWorkerGlobalScope`，内部用 `self` 代表自身）：
- **绝对禁止访问**：`window`、`document`、DOM 节点、`parent`、`localStorage`（同步阻塞存储）。
- **完全可以使用**：标准 JavaScript 语言特性、`fetch` / `XMLHttpRequest`、`setTimeout` / `setInterval`、`IndexedDB`（异步存储）、`WebSocket`、`WebAssembly`、`Crypto` 加密 API，以及 `OffscreenCanvas`（离屏画布渲染）。

### 3. 主线程与 Worker 的通信机制

既然双方内存隔离、互不碰锅，它们怎么协作呢？答案就靠一对传话窗口：**`postMessage()` 发送消息** + **`onmessage` 接收消息**。

```mermaid
sequenceDiagram
    participant Main as "渲染主线程（UI 绘制与点击响应）"
    participant Worker as "Web Worker 独立线程（后台算力分身）"

    Main->>Worker: "1. new Worker('calc-worker.js') 启动后台线程"
    Main->>Worker: "2. worker.postMessage(10万条商品SKU数据)"
    Note over Main: "主线程立刻空闲，继续 60fps 渲染与响应点击"
    Note over Worker: "独立 CPU 核心全力执行排序与价格聚合计算"
    Worker->>Main: "3. self.postMessage(计算汇总结果)"
    Main->>Main: "4. worker.onmessage 收到结果并更新 DOM"
    Main->>Worker: "5. 任务结束调用 worker.terminate() 释放线程"
```

在「青帆用品」后台导出统计的真实代码里，主线程和 Worker 各司其职，清爽利落：

```js
// main.js（渲染主线程）
const worker = new Worker('./sku-calc.worker.js', { type: 'module' });

// 派发重计算任务，主线程随后立刻返回，绝不卡顿界面
worker.postMessage({ action: 'CALC_STATS', skus: largeSkuList });

// 监听后台算完传回来的最终结果
worker.onmessage = (event) => {
  const { totalRevenue, elapsedMs } = event.data;
  renderDashboard(totalRevenue, elapsedMs); // 只有主线程能更新 DOM
};

worker.onerror = (err) => {
  console.error('Worker 计算异常:', err.message);
};

// 页面销毁或任务不再需要时，务必销毁线程释放内存！
// worker.terminate();
```

```js
// sku-calc.worker.js（独立后台线程）
self.onmessage = (event) => {
  const { action, skus } = event.data;
  if (action !== 'CALC_STATS') return;

  const start = performance.now();
  let totalRevenue = 0;
  for (let i = 0; i < skus.length; i++) {
    totalRevenue += skus[i].price * skus[i].sales;
  }

  // 把精简的统计结果通过传菜口递回主线程
  self.postMessage({
    totalRevenue,
    elapsedMs: Math.round(performance.now() - start),
  });
};
```

> **工程避坑提醒**：Web Worker 不会因为一次计算结束就自动消亡！如果用户每点一次「导出报表」你就 `new Worker()` 一次却从不调用 `worker.terminate()`，或者没有复用常驻 Worker 池，后台就会堆积几十个闲置线程，把浏览器内存吃成无底洞——这也是下一课 `Browser 12` 内存泄漏排查的重点嫌疑犯之一。

### 4. 高级进阶：结构化克隆 vs 零拷贝移交所有权

做到上面那一步，你已经超过了 60% 的初级开发者；但真正的高级前端工程师还会追问一句：**如果我要把一张 80MB 的高清商品原图二进制数据传给 Worker 压缩，调用 `postMessage(bigData)` 会不会在“传数据”这一步就把主线程卡死？**

答案是：**会！**

默认情况下，`postMessage()` 底层走的是**结构化克隆算法**（Structured Clone Algorithm）——还记得我们在 `JS 06` 里学过的深拷贝吗？浏览器会把你要发送的对象或二进制缓冲区**完整复印一份**再交给 Worker 线程。复印一个几十 KB 的 JSON 只要零点几毫秒，无伤大雅；但复印 80MB 的 `ArrayBuffer`，单单是内存拷贝本身就会卡住主线程上百毫秒，而且内存占用瞬间翻倍变成 160MB！

怎么破局？Web Worker 提供了一个性能核武器——**Transferable Objects**（可转移对象，如 `ArrayBuffer`、`MessagePort`、`ImageBitmap`、`OffscreenCanvas`）。

打个比方：结构化克隆相当于「把一整本 80MB 的厚账本拿去复印机逐页复印一份给后厨」；而 **Transferable** 则是「直接把放着账本的保险柜钥匙移交给后厨」——**零内存拷贝，微秒级完成移交**！代价也很明确且合理：一旦钥匙交出去了，原线程里的那份 `ArrayBuffer` 会立刻被置空锁死（专业术语叫 **detached / neutered**，`byteLength` 瞬间变成 `0`），从而在物理上杜绝两个线程同时读写同一块内存的风险。

```js
// 构造一块 64MB 的图像二进制缓冲区
const imageBuffer = new ArrayBuffer(64 * 1024 * 1024);
console.log('移交前主线程字节数:', imageBuffer.byteLength); // 67108864

// 第二个参数传入移交清单 [imageBuffer]，触发零拷贝移交所有权！
worker.postMessage({ type: 'COMPRESS', buffer: imageBuffer }, [imageBuffer]);

// 移交瞬间完成（< 1ms），主线程不再拥有所有权
console.log('移交后主线程字节数:', imageBuffer.byteLength); // 0
```

顺带提一嘴两个高阶形态：如果需要让同一域名下的多个浏览器标签页共用同一个后台计算/WebSocket 线程，可以用 **SharedWorker**；如果需要多线程真正共享同一块内存做极速并行计算（如在线视频剪辑、Figma 级别的图形引擎），则要配合 **SharedArrayBuffer** 与原子操作 `Atomics`，不过这要求服务器下发严格的跨源隔离响应头（`COOP` 与 `COEP`），属于专项性能深水区，记住它的存在与边界即可。

---

## 三、Service Worker：驻扎在页面与服务器之间的网络总代理

搞定了后台算力，现在来看第二位名字里带 Worker 的重量级选手——**Service Worker**。

很多同学一听 Service Worker 就头大，觉得它和 PWA、离线应用绑在一起太抽象。其实撕开外衣，它的本质只有一句话：**它是浏览器内置的一个、用 JavaScript 编写的本地反向代理服务器**。

平时你的「青帆商品页」发出一张图片或一个接口请求，数据包是直接穿过网卡飞向远端服务器的；可一旦你为站点注册了 Service Worker，它就会像一位尽职的保安队长，稳稳驻扎在**页面**与**真实网络**之间——页面发出的每一笔请求都必须先经过它的安检口，由你写的代码拍板决定：是直接从本地 `Cache Storage` 秒发缓存？还是放行去服务器拉最新数据？还是断网时递上一张精美的离线兜底页？

### 1. 铁律前提：为什么必须在 HTTPS 下运行？

仔细想想，Service Worker 的权力大得惊人——它不仅能拦截并**改写**你网站发出的每一个 HTTP 响应，而且即使你关掉了网页标签页，它依然保持注册状态，等你下次打开网站时第一时间出来接管一切。

假如允许普通的 HTTP 明文网站注册 Service Worker，黑客只要在咖啡馆的公共 Wi-Fi 里发动一次短短 1 秒的中间人劫持，就能往你的浏览器里种下一颗恶意 Service Worker。哪怕你后来回家连上了安全的家用网络，这颗已经扎根本地的恶意代理依然会长期监听并篡改你的页面！

因此，W3C 规范立下了不可逾越的安全硬红线：**Service Worker 只能运行在 HTTPS 安全上下文中**（为了方便程序员日常写代码，浏览器专门给本地开发留了绿色通道：`localhost` 与 `127.0.0.1` 允许免 HTTPS 调试）。

此外，Service Worker 还有严格的**作用域**（`scope`）限制：如果你把 `sw.js` 放在 `/shop/sw.js` 下注册，它默认只能拦截 `/shop/` 及其子路径下的页面请求，管不着根目录 `/` 或 `/blog/`；因此实际项目里通常都会把 `sw.js` 直接部署在站点根目录 `/sw.js`，以便覆盖全站。

### 2. 四步生命周期彻底讲透（含线上最高频踩坑！）

Service Worker 与普通 JS 脚本最大的区别在于它有一套严谨的**四阶段生命周期**。看懂下面这张流程图，你就彻底掌握了离线应用的命脉：

```mermaid
flowchart TD
    A["1. register 注册：页面 load 后注册 /sw.js"] --> B["2. install 安装：下载新脚本，预缓存核心外壳到 Cache Storage"]
    B --> C{"当前是否有旧版 SW 正在控制已打开的标签页？"}
    C -- "否（首次安装或旧页已全关）" --> E["4. activate 激活：清理过期旧缓存，正式接管控制权"]
    C -- "是（线上发版升级）" --> D["3. waiting 等待：新 SW 在幕后待命，防止新旧资源撕裂"]
    D -- "旧标签页全部关闭，或触发 skipWaiting()" --> E
    E --> F["5. fetch 拦截与休眠：按缓存策略分流 Cache Storage 与 Network，空闲自动休眠"]
```

我们把这 4 个核心节点逐个揉碎讲透：

#### 第 1 步：`register`（注册）
千万不要在首屏 HTML 还没解析完就迫不及待地注册 Service Worker——那会跟青帆商品页的首屏主图、关键 CSS 抢宝贵的 CPU 和网络带宽！工程上的黄金惯例是**等到 `window` 的 `load` 事件触发之后再静默注册**：

```js
// main.js
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      console.log('Service Worker 注册成功，作用域:', reg.scope);
    } catch (err) {
      console.error('Service Worker 注册失败:', err);
    }
  });
}
```

#### 第 2 步：`install`（安装与预缓存）
浏览器发现是首次注册，或对比发现服务器上的 `sw.js` 哪怕只改了一个字节，就会立即在后台下载新版脚本并触发 `install` 事件。

这里最关键的动作是：把网站最核心的「外壳资源」（App Shell，例如离线兜底页、Logo、核心样式）提前塞进 `Cache Storage`。注意必须用 `event.waitUntil(promise)` 把异步缓存操作包起来——这是在告诉浏览器：“别急着结束安装阶段，等我把这几份核心物资搬进前置仓再往下走；如果其中有任何一个文件下载失败，就视为本次安装失败并回滚，绝不让残缺版本上线！”

```js
// sw.js
const CACHE_NAME = 'qingfan-shell-v2';
const PRECACHE_URLS = ['/', '/offline.html', '/assets/logo.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
});
```

#### 第 3 步：`waiting` → `activate`（等待、激活与清理旧缓存）
这里藏着 **90% 的开发者第一次写 Service Worker 都会抓狂的世纪名坑**：“明明我已经改了 `sw.js` 里的逻辑，也在浏览器按了 F5 刷新，怎么看到的还是旧版代码？关掉标签页重开才生效！”

请记住，**这不是 Bug，而是浏览器精心设计的防撕裂保护机制！**

想象一下：用户正开着青帆商品页，页面 HTML 是由旧版 `sw-v1` 加载出来的，此时后台静默装好了新版 `sw-v2`。如果浏览器二话不说立刻踢掉 `sw-v1` 让 `sw-v2` 强行接管当前页面，极有可能导致页面前半段用的是 v1 的旧样式，用户点开规格弹窗时懒加载出来的却是 v2 的新脚本——整个页面瞬间错乱崩溃！所以浏览器宁可让 `sw-v2` 乖乖停在 **waiting**（等待）状态，直到所有受 `sw-v1` 控制的标签页**全部关闭**（单按一次 F5 刷新时，新页面加载的那一瞬间旧页面还没彻底卸载，所以依然不算全部关闭！），才会把接力棒交给 `sw-v2`。

一旦进入 `activate` 阶段，旧版 SW 已经彻底退场，此时我们必须做一件清洁工作：**遍历 `caches.keys()`，删掉上一代旧版本号（如 `qingfan-shell-v1`）的废弃缓存**，避免用户手机磁盘被历代版本越积越满：

```js
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
});
```

> **高级工程取舍：`self.skipWaiting()` 与 `self.clients.claim()` 到底加不加？**
> 很多入门教程会教你直接在 `install` 里无脑加 `self.skipWaiting()`（跳过 waiting 强行上位），在 `activate` 里加 `self.clients.claim()`（立刻接管所有已打开的页面）。
> **在大型电商项目里，请务必慎用无脑 `skipWaiting()`！** 如果旧页面正在按需加载一个旧哈希的 JS 分包（如 `cart.11a2b3.js`），而新 SW 强行上位并把旧缓存清掉了，用户点加购按钮时可能会直接 404 报错。
> 真正优雅的工业级方案是：**不自动强行跳过**，而是在页面里监听新版 SW 进入 `waiting` 状态，在页面顶部轻轻弹出一条青帆提示条——「发现新版本，点击立即刷新体验」；等用户主动点击按钮后，页面向等待中的新 SW 发送 `postMessage({ type: 'SKIP_WAITING' })`，新 SW 收到后再执行 `self.skipWaiting()`，紧接着页面监听 `controllerchange` 事件自动刷新，既干净又安全！

#### 第 4 步：`fetch` 拦截与事件驱动休眠
激活之后，Service Worker 正式上岗，开始监听每一次网络请求的 `fetch` 事件。

这里有一个极易忽略的底层特性：**Service Worker 是彻底事件驱动的**。当页面一段时间内没有新请求、也没有推送消息时，浏览器会在几十秒后**直接终止 Service Worker 线程**以节省内存和电量，等下一次请求到来时再瞬间唤醒它！

因此，**千万不要把任何需要持久保存的状态（比如登录态、计数器、缓存清单）存到 Service Worker 的全局 JS 变量里**——线程一休眠重启，全局变量立刻清零！一切持久数据必须老老实实存入 `Cache Storage` 或 `IndexedDB`。

---

## 四、四大经典缓存策略：按业务特性精准排兵布阵

拿到 `fetch` 拦截大权后，绝不能“一刀切”地把所有请求都死缓存（否则商品涨价、库存卖空了用户还蒙在鼓里），也不能全走网络（否则白白浪费了离线缓存能力）。

在真实电商架构里，高级前端工程师会根据资源的**更新频率**与**一致性要求**，把请求精准分流到以下 **4 大经典缓存策略**：

| 缓存策略 | 执行路径与机制 | 核心优势 | 潜在注意 / 风险 | 青帆商城典型适用资源 |
| :--- | :--- | :--- | :--- | :--- |
| **Cache First**（缓存优先） | 先查 `Cache Storage`；命中立刻秒返，未命中再走网络并顺手写入缓存 | **0ms 级极速响应**、极度省流量、断网照样完整展示 | 若文件名不含哈希指纹，资源更新后旧缓存不会自动刷新 | 带内容哈希指纹的静态资源（`app.8f3a1c.js`、`logo.svg`、字体、商品固定图） |
| **Network First**（网络优先） | 优先发网络请求并顺手更新缓存；若断网或弱网超时，自动回退旧缓存 | **在线永远拿最新数据**，断网有兜底不白屏 | 在线弱网时需等待网络往返，首屏速度不如缓存优先 | 实时库存 `/api/stock`、商品详情页 HTML、订单状态查询 |
| **Stale-While-Revalidate**（旧缓存秒开 + 后台更新） | **双轨并行**：命中缓存时立刻把旧数据秒返给页面；同时后台静默发网络请求，拿到新数据悄悄覆盖缓存 | **兼得极速体验与较新鲜数据**，体感丝滑且下次访问即刻焕新 | 当前这一次展示的是上一版的略旧数据，不适合强实时交易数据 | 商品推荐列表 `/api/recs`、买家秀、用户头像、运营专题 banner |
| **Network Only**（仅走网络） | 完全跳过 `Cache Storage`，直接透传给服务器；断网直接返回失败 | **100% 强一致与安全**，绝不产生脏数据重放 | 离线完全不可用（业务上本来就不允许离线完成） | 下单支付 `/api/checkout`、登录鉴权、领券核销、所有 `POST/PUT/DELETE` 写操作 |

来看看把这几套策略落地到 `sw.js` 里的核心路由代码——没有一点魔法，全靠清晰的 `Promise` 编排和 `event.respondWith()`：

```js
// sw.js —— 按 URL 路径执行差异化缓存策略
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 1. 写操作或支付接口：Network Only（绝不缓存，直接放行）
  if (request.method !== 'GET' || url.pathname.startsWith('/api/checkout')) {
    return;
  }

  // 2. 静态指纹资源：Cache First（缓存优先）
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkRes) => {
          // 注意：Response 流只能读一次，存入缓存前必须 clone()！
          const resClone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, resClone));
          return networkRes;
        });
      })
    );
    return;
  }

  // 3. 商品推荐接口：Stale-While-Revalidate（旧缓存秒开 + 后台静默更新）
  if (url.pathname.startsWith('/api/recs')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);

        // 后台异步发起回源更新（绝不阻塞缓存返回）
        const networkUpdate = fetch(request)
          .then((freshRes) => {
            if (freshRes.ok) cache.put(request, freshRes.clone());
            return freshRes;
          })
          .catch(() => cached); // 断网时静默兜底

        // 有缓存立刻秒返旧缓存；首次无缓存则等待这次网络响应
        return cached || networkUpdate;
      })
    );
  }
});
```

留意上面代码里那个非常经典的新手杀手细节：**`networkRes.clone()`**！在 Fetch 规范中，`Response` 的响应体是一股**一次性消费的字节流**（ReadableStream）——如果直接把原始 `networkRes` 既传给 `cache.put()` 又返回给浏览器页面，第二个读取方立刻会报错 `TypeError: body stream already read`。养成「先克隆、一份入库、一份返给页面」的肌肉记忆，能帮你少踩无数线上暗坑。

---

## 五、一表看透：Web Worker vs Service Worker 全维度对比

学到这里，我们把这两位名字只差一个词的幕后高手并排摆上对比台，从此无论写代码还是技术面试，你都能一秒精准区分、绝不混淆：

| 对比维度 | Web Worker（后台算力分身） | Service Worker（网络总代理） |
| :--- | :--- | :--- |
| **核心使命** | 解放主线程 CPU，执行耗时重计算，防止掉帧卡死 | 拦截网络请求、精细编排离线缓存、支撑消息推送与后台同步 |
| **归属关系** | **1 对 1**：隶属于创建它的单个页面（标签页） | **1 对 多**：按作用域归属整个同源站点，可同时控制多个标签页 |
| **生命周期** | 随页面生、随页面灭（页面关闭或调用 `terminate()` 立即销毁） | **独立于页面存活**：注册后持久驻留，事件触发唤醒、空闲自动休眠 |
| **能否拦截网络** | **不能**（但内部可以主动调用 `fetch` 发普通请求） | **核心绝活**（通过 `fetch` 事件拦截并自定义作用域内一切请求） |
| **能否操作 DOM** | **严禁**（无 `window` / `document`） | **严禁**（无 `window` / `document`，需靠 `postMessage` 通知页面） |
| **安全上下文要求** | 同源脚本即可（HTTP 与 HTTPS 均可用） | **强制 HTTPS**（仅 `localhost` / `127.0.0.1` 作为开发豁免） |
| **核心通信与 API** | `postMessage`、`onmessage`、Transferable 零拷贝移交 | `install` / `activate` / `fetch` 生命周期、`Cache Storage`、`clients` |
| **青帆商城典型战场** | 十万条订单报表聚合、晒单大图前端压缩、大文件分片哈希 | 静态资源 0ms 秒开、断网查看已浏览商品、推荐列表 SWR 静默焕新 |

---

## 六、本课核心地图与下一课预告

回望这一课，我们亲手为浏览器补齐了「**算力分流**」与「**网络代理**」两张顶级底牌：
1. **重计算绝不堵主线程**：超过 50ms 的纯计算任务大胆移交 **Web Worker**，切记它不能碰 DOM，用完及时 `terminate()`；传递大体积 `ArrayBuffer` 时用 **Transferable Objects** 实现微秒级零拷贝移交。
2. **网络体验由自己编排**：把 **Service Worker** 当作浏览器里的本地可编程代理，牢记 HTTPS 铁律与 `register → install → waiting / activate → fetch` 四步生命周期；线上升级时慎用无脑 `skipWaiting()`，优先用「弹窗提示用户刷新」避免新旧分包撕裂。
3. **四大策略精准分层**：静态指纹走 **Cache First**、实时库存走 **Network First**、推荐列表走 **Stale-While-Revalidate**、支付写操作死守 **Network Only**。

现在，请立刻动手体验下方的**双标签页交互实验室**：
- 在「实验 1」里，亲眼看一看主线程同步重计算如何瞬间把 60fps 青帆风车冻成雕塑，再一键切到 Web Worker 后台分身，感受什么叫“算力拉满、界面依然丝滑如飞”；
- 在「实验 2」里，自由切换「在线 4G」与「断网离线」，亲手发射 4 类青帆商城请求，用动画慢镜头追踪每一个数据包如何在 `Page`、`Service Worker`、`Cache Storage` 与服务器之间精准分流！

> **下一课预告（Browser 12 · 浏览器内存泄漏与调试）**：
> 到这里，我们已经把浏览器的多进程架构、渲染流水线、资源加载、事件机制、本地存储和两大后台线程全部打通！线路 4 的收官压轴大戏，我们将拿起 Chrome DevTools 的 **Memory 内存手术刀**，潜入 V8 垃圾回收器的微观世界，揪出线上大项目里最隐蔽的五大慢性杀手（游离 DOM、忘记解绑的监听器、意外全局变量、闭包引用与未释放的定时器/Worker），练就一眼定位内存泄漏的硬核调试功底！

### 延伸参考
- [MDN · Web Workers API 完整指南](https://developer.mozilla.org/zh-CN/docs/Web/API/Web_Workers_API)
- [MDN · Service Worker API 与生命周期详解](https://developer.mozilla.org/zh-CN/docs/Web/API/Service_Worker_API)
- [web.dev · Caching Strategies（离线缓存策略实战手册）](https://web.dev/learn/pwa/serving)
