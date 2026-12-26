# Browser 09 · 浏览器事件机制与事件委托

上一课 `Browser 08` 中，我们一路优化关键渲染路径，终于让「青帆用品 · 帆布托特包」商品详情页以毫秒级速度稳稳上屏。

页面画出来了，真正的好戏才刚刚开场。当顾客浏览完托特包细节，把手指轻轻点在「**加入购物车**」按钮正中央的文字上时，你有没有想过背后发生的事情：

- 顾客的手指落点其实是按钮里面的一个小标签 `<span>加入购物车</span>`，为什么绑定在按钮 `<button>` 甚至外层卡片 `<div class="product-card">` 上的点击事件，竟然全都被触发了？
- 同样是一次点击，为什么有时先触发父容器、有时先触发子按钮？事件在整棵 DOM 树里到底走了怎样一趟完整旅程？
- 当青帆首页的「猜你喜欢」瀑布流随着下滑无限加载到 1000 张商品卡时，如果新手写一个 `for` 循环给每张卡都绑上 `click` 监听器，不仅内存瞬间飙升，后来通过接口动态插入的新卡片还点不动——高级工程师怎么做到只绑 **1 个** 监听器就稳稳接管 1000 张卡片？

今天，我们彻底拆开浏览器的**事件流模型**（Event Model）与**事件委托**（Event Delegation），让你对每一次点击、滚动与输入都做到心如明镜。

---

## 一、DOM 事件流三阶段：一趟完整的“过山车”之旅

把一棵嵌套的网页 DOM 树，想象成青帆总部的一栋 4 层写字楼：

- 1 楼大门是 `window`（浏览器窗口）；
- 2 楼大厅是 `.product-card`（商品卡片容器）；
- 3 楼办公室是 `button.buy-btn`（加入购物车按钮）；
- 4 楼工位上的具体桌牌是 `span.btn-text`（按钮里的文字）。

现在，有一封名为 `click` 的急件，收件人正是 4 楼工位上的 `span.btn-text`。浏览器可不会瞬间把急件空投到 4 楼，而是严格按照 **W3C DOM Events 规范**，让它坐上一趟「**下行 → 命中 → 原路折返**」的三阶段过山车：

```mermaid
flowchart TD
    W1["阶段 1 捕获下行：window 顶层入口"] --> C1["捕获经过：.product-card 商品卡片"]
    C1 --> B1["捕获经过：button.buy-btn 加购按钮"]
    B1 --> T["阶段 2 目标命中：span.btn-text 手指实际落点"]
    T --> B2["阶段 3 冒泡上行：button.buy-btn 加购按钮"]
    B2 --> C2["冒泡经过：.product-card 商品卡片"]
    C2 --> W2["冒泡终点：window 顶层出口"]
```

### 1. 拆解三个必经阶段

1. **捕获阶段**（Capturing Phase，自上而下探路）
   事件从最顶层的 `window` 出发，依次穿过 `document`、`html`、`body`、`.product-card`、`button.buy-btn`，一路向下奔赴目标。你可以把它理解成「物业带着快递员自外向内逐层安检放行」。
2. **目标阶段**（Target Phase，精准命中落点）
   事件终于抵达手指实际点中的最深层 DOM 节点（本例中的 `span.btn-text`）。此时节点上注册的监听器会被正式触发。
3. **冒泡阶段**（Bubbling Phase，原路向上弹回）
   处理完目标后，事件像水底吐出的一串气泡一样，顺着来时的路线**逐层向上弹回**：`span.btn-text` → `button.buy-btn` → `.product-card` → ... → `window`。这就是为什么点在按钮里的文字上，挂在按钮和商品卡片上的事件也能收到通知！

### 2. 默认听哪一阶段？如何抢先介入捕获？

在日常开发中，我们使用 `addEventListener(type, listener, options)` 绑定监听器时，**默认都是在冒泡阶段响应**。

如果你希望某个祖先容器在事件抵达目标**之前**就抢先知晓甚至拦截（比如做全站安全风控、焦点捕获或埋点前哨），只需把第三个参数设为 `{ capture: true }`（早期老代码也会直接传布尔值 `true`）：

```js
const card = document.querySelector('.product-card');
const btn = document.querySelector('.buy-btn');

// 1. 捕获阶段抢先介入：下行路过 .product-card 时立刻触发
card.addEventListener('click', () => {
  console.log('1. 捕获阶段：快递刚进 .product-card 大厅');
}, { capture: true });

// 2. 默认冒泡阶段：命中按钮内 span 后，向上弹回按钮时触发
btn.addEventListener('click', () => {
  console.log('2. 冒泡阶段：button.buy-btn 收到加购点击');
});

// 3. 默认冒泡阶段：继续向上弹回 .product-card 时触发
card.addEventListener('click', () => {
  console.log('3. 冒泡阶段：快递办完事离开 .product-card');
});
```

> **高级工程师的边界认知**：如果在**真正被点击的目标节点自身**（目标阶段）同时绑了捕获监听和冒泡监听，谁先执行？按照现代 DOM 规范，在目标节点自身上不再严格区分“先捕获后冒泡”，而是**谁先注册就先执行谁**。

### 3. 警惕：并不是所有事件都会冒泡！

很多初学者把“冒泡”当成了铁律，结果在写表单聚焦或滚动监听时排查半天找不到原因。下面这些高频事件在浏览器里**天生不冒泡**：

| 不冒泡事件 | 为什么浏览器不让它冒泡？ | 想要冒泡时的官方替身 / 破解方案 |
| :--- | :--- | :--- |
| `focus` / `blur` | 输入框获得/失去焦点属于局部状态，冒泡会让大量外层容器误判自己得了焦点 | 改用 **`focusin`** / **`focusout`**（完全等价，但会正常冒泡！） |
| `mouseenter` / `mouseleave` | 鼠标在商品卡片内部各子元素间移动时，不应反复触发卡片的移入移出 | 若需要冒泡，改用 `mouseover` / `mouseout` |
| `scroll` | 页面内部某个滚动弹窗滑动，不应该连带让整页 `window` 以为自己滚动了 | 无法冒泡，但**支持在捕获阶段监听** |
| `load` / `error` | 单张商品图加载失败，不应直接干扰父级模块的生命周期 | 想做全局图片挂图监控？在 `window` 上用 **`{ capture: true }`** 监听 `error`！ |

看到最后一行是不是眼前一亮？“**不冒泡**”不等于“**没有捕获阶段**”！图片加载失败的 `error` 事件虽然不冒泡，但依然会经历捕获下行阶段——线上前端监控 SDK 捕获静态资源加载异常，用的正是 `window.addEventListener('error', handler, true)` 这招绝活。

---

## 二、四组最高频易混核心辨析

学完事件流，日常排错和面试里最容易张冠李戴的，是围绕 `event` 对象的四组核心属性与方法。我们先把它们彻底掰开揉碎。

### 1. `event.target` vs `event.currentTarget`

一句话秒懂两者的天壤之别：

- **`event.target`**（肇事现场 / 原始落点）：手指真正点中的那个**最深层元素**。整趟过山车从头跑到尾，它永远固定不变。
- **`event.currentTarget`**（当前值班站台）：**当前正在执行回调的监听器绑在哪个元素上**，它就指向谁。事件每经过一站，它就跟着换一个值。

举个青帆商品页里的真实案例：你把监听器绑在 `button.buy-btn` 上，顾客点中了按钮里的 `span.btn-text` 文字：

```js
btn.addEventListener('click', (event) => {
  console.log(event.target);        // <span>加入购物车</span> （手指实际落点）
  console.log(event.currentTarget); // <button class="buy-btn"> （绑监听器的按钮）
});
```

> **踩坑警示**（资深前端也常中招）：`event.currentTarget` 只在监听器**同步执行的那一瞬间**有值！一旦本次事件分发结束，浏览器会把它重置为 `null`。如果你在回调里写 `console.log(event)` 再去控制台点开折叠对象，或者在 `setTimeout` 里读 `event.currentTarget`，看到的将是 `null`。正确习惯是在回调顶部先用变量存下来：`const btn = event.currentTarget;`。

### 2. 截断传播 vs 取消默认行为：两套互不干扰的开关

很多开发者写了两年代码，还误以为调用了 `event.stopPropagation()` 就能顺便阻止 `<a>` 标签跳转或表单提交。**大错特错！**

- **传播控制**（`stopPropagation` / `stopImmediatePropagation`）：管的是「事件这趟过山车还要不要继续开往下一站」；
- **默认行为控制**（`preventDefault`）：管的是「浏览器自己内置的出厂动作（如点链接跳网页、点提交刷新表单、按空格滚屏、右键弹菜单）还要不要执行」。

把这四组高频易混 API 放在同一张表里，一眼看穿全部区别：

| API 属性 / 方法 | 作用维度 | 阻断后续节点传播？ | 阻断同元素其他监听器？ | 阻断浏览器默认动作？ | 典型工程场景 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `event.target` | 读取属性 | — | — | — | 在事件委托中找出用户实际点击了哪个子元素 |
| `event.currentTarget` | 读取属性 | — | — | — | 稳定拿到“绑定了当前监听器的那个容器或按钮” |
| `event.stopPropagation()` | 传播控制 | **是**（停在当前节点） | **否**（同节点后续监听器仍跑） | **否** | 卡片内点加购按钮，不想冒泡触发整张卡片的跳转 |
| `event.stopImmediatePropagation()` | 强力传播控制 | **是**（停在当前节点） | **是**（同节点排在后面的直接作废） | **否** | 底层框架或风控拦截器要求彻底掐断同元素一切后续回调 |
| `event.preventDefault()` | 默认行为控制 | **否**（照常继续冒泡） | **否** | **是** | 拦截表单原生提交改走 `fetch`、拦截 `<a>` 跳转改走 SPA 路由 |

### 3. 架构级避坑：为什么资深工程师劝你慎用 `stopPropagation()`？

在真实的电商站点（比如 Shopify 主题或大型商城）里，页面顶层 `document` 上往往挂着许多全局设施：

- 数据埋点 SDK 在 `document` 上监听全站点击热力图；
- 顶部下拉筛选框、购物车抽屉靠在 `document` 上监听点击来判断「用户点了空白处，立刻关闭弹窗」。

如果你为了图省事，在某个小按钮的点击回调里随手写了一句 `event.stopPropagation()`，事件半路就被你掐死了，根本传不到 `document`！后果就是：**该按钮的转化埋点凭空消失，而且用户打开下拉菜单后再点这个按钮，菜单竟然怎么也关不掉。**

更优雅的工程做法是：如果只是想避免「点卡片里的按钮同时触发卡片跳转」，可以让点击事件照常冒泡，在卡片监听器里检查 `if (event.target.closest('button')) return;`，既守住了业务边界，又不破坏全局事件生态！

---

## 三、`addEventListener` 三大现代工程选项

告别古老的 `btn.onclick = fn`（同一事件只能绑一个函数，后来者会无情覆盖前者），现代前端统一使用 `addEventListener`。但很多人只用了它的前两个参数，却错过了第三个配置对象里的**三大工程神器**。

### 1. `{ once: true }`：一次性“阅后即焚”

很多交互一生只触发一次——比如青帆新客首次点击页面弹出欢迎领券提示、首次点击解锁网页音频播放、或等待一次 `transitionend` 动画结束。

以前你需要自己写具名函数，再在回调里手动 `removeEventListener`；现在只要加上 `{ once: true }`，触发完毕后浏览器自动帮你把监听器卸载得干干净净：

```js
welcomeBanner.addEventListener('click', () => {
  showCouponModal();
}, { once: true }); // 点完一次自动销毁，零残留
```

### 2. `{ passive: true }`：直通合成器线程，根治移动端滚动卡顿

回想一下我们在 `Browser 01` 里学过的核心架构：**主线程（Main Thread）负责跑 JS，而合成器线程（Compositor Thread）负责把图层丝滑地滚动画在屏幕上。**

那么问题来了：当顾客在手机上用手指滑动青帆商品详情页（触发 `touchstart` 或鼠标滚轮 `wheel`）时，为什么页面偶尔会卡顿一下才开始滚？

原因极其精妙：如果页面注册了 `touchstart` 监听器，合成器线程就**不敢擅自先滚画面**——它必须停下来，跨线程询问主线程：“嘿，你的 JS 回调函数里有没有调用 `event.preventDefault()` 打算禁止滚动啊？”要是主线程此刻正好在算复杂的商品 SKU 价格，卡了 300 毫秒，用户的手指就会在屏幕上僵住 300 毫秒！

而当你传入 **`{ passive: true }`**（字面意思：“被动的、不主动拦路的”），就相当于向浏览器签下了一份**零拦截承诺书**：

```js
// 告诉浏览器：我只收集滚动位置，绝不调用 preventDefault()，你尽管顺滑滚！
window.addEventListener('touchstart', handleTouchStart, { passive: true });
window.addEventListener('wheel', handleWheel, { passive: true });
```

收到这份承诺，合成器线程彻底放下心来，**零等待直接推动画面丝滑滚动**，主线程稍后有空再去跑 JS 回调即可！（注：现代 Chrome 为了拯救全网移动端体验，已默认将 `window`、`document` 上的 `touchstart`、`touchmove`、`wheel` 设为 `passive: true`；如果你确实要在画板或地图组件里禁止原生滚动，才需显式声明 `{ passive: false }`。）

### 3. `{ signal: abortController.signal }`：批量一键卸载，终结内存泄漏

在单页应用或弹窗组件里，一个模块常常会同时给 `window` 绑上 `resize`、`scroll`、`keydown` 等五六个监听器。如果弹窗关闭时忘了清理，这些监听器会死死拽住闭包里的 DOM 节点不放，导致越用越卡的**内存泄漏**。

传统解法特别啰嗦：每个回调都得存成具名函数，卸载时逐个写 `removeEventListener` 且连 `capture` 参数都必须一模一样才能删掉。

现代浏览器引入了基于 `AbortController` 的 **`signal` 选项**，简直优雅到令人拍案叫绝：

```js
const controller = new AbortController();
const { signal } = controller;

// 一批监听器共享同一个“总闸信号”
window.addEventListener('resize', updateLayout, { signal });
window.addEventListener('scroll', syncStickyBar, { passive: true, signal });
document.addEventListener('keydown', handleEscClose, { signal });

// 当商品预览弹窗关闭或组件销毁时——只需一行，全部集体精准卸载！
function destroyModal() {
  controller.abort();
}
```

哪怕监听器里全是匿名箭头函数、混合了 `capture` 与 `passive` 选项，只要传了同一个 `signal`，一句 `controller.abort()` 就能一键断电、零遗漏释放内存！

---

## 四、事件委托（Event Delegation）与 `closest()` 黄金写法

现在终于可以揭晓开篇的终极架构题了：青帆首页的「猜你喜欢」推荐墙里，随着无限滚动陆续加载出 **1000 张商品卡**，怎么处理点击加购？

### 1. 千万别给 1000 张卡片绑 1000 个监听器

如果新手顺手写下 `document.querySelectorAll('.buy-btn').forEach(btn => btn.addEventListener('click', ...))`，立刻会踩中两大工程死穴：

1. **内存与初始化成本爆炸**：1000 个监听器意味着浏览器要维护 1000 份事件绑定记录与闭包函数；
2. **动态新增节点全部失灵**：当用户下滑触底，前端通过 `fetch` 拉回第 2 页的 20 张新商品卡插入列表时，这些新卡片**出生时压根没赶上那次 `forEach`**，顾客点破屏幕也没反应！而如果每次追加都重新遍历重绑，又极易导致老卡片被重复绑定两三次（点一下加购瞬间买三件）。

### 2. 生活比喻：写字楼的「一楼前台统一代收」

怎么破局？利用我们第一节刚学的**事件冒泡机制**！

把整栋商品列表 `ul.product-grid` 想象成青帆办公楼，1000 张商品卡是楼里的 1000 名员工。与其给每位员工工位配一名专属门卫，不如只在一楼大厅设 **1 位总前台**（仅在父容器 `ul.product-grid` 上绑定 **1 个** `click` 监听器）。

无论哪张老卡片，还是刚刚通过 AJAX 动态入职的新卡片，只要它被点击，事件都会稳稳冒泡到一楼前台；前台扫一眼事件来源，就能精准分流处理：

```mermaid
flowchart LR
    Click["用户点击某卡片内图标或文字"] --> Bubble["事件沿 DOM 树向上冒泡"]
    Bubble --> Ul["父容器 ul.product-grid（全场唯一 1 个监听器）"]
    Ul --> Closest["调用 e.target.closest('button[data-action]')"]
    Closest --> Check{"是否命中目标按钮且在容器边界内？"}
    Check -- "否（点到空白处）" --> Ignore["静默忽略，直接 return"]
    Check -- "是（精准命中按钮）" --> Action["读取 dataset.sku 与 action，执行加购！"]
```

这种把子孙元素的事件统一交给祖先节点代理监听的架构模式，就叫做**事件委托**（Event Delegation）。

### 3. 经典翻车现场 vs `closest()` 防坑黄金写法

很多同学兴冲冲写完事件委托，上线一测却傻眼了：“咦？我点按钮边缘能加购，怎么点按钮中间的文字和购物袋图标就失灵了？”

看看青帆加购按钮的真实 HTML 结构，你瞬间就明白了：

```html
<button class="buy-btn" data-action="add" data-sku="QF-TOTE-01">
  <svg class="icon-bag" viewBox="0 0 24 24" aria-hidden="true">
    <path d="..." />
  </svg>
  <span class="btn-label">加入购物车</span>
</button>
```

当顾客手指落在图标或文字上时，`event.target` 根本不是 `<button>`，而是里面的 `<path>`、`<svg>` 或 `<span>`！

于是下面这种**幼稚写法**会瞬间翻车：

```js
// ❌ 幼稚写法：只要点中按钮里的 <span> 或 <svg>，直接失灵！
productGrid.addEventListener('click', (event) => {
  if (event.target.matches('button[data-action="add"]')) {
    addToCart(event.target.dataset.sku);
  }
});
```

如何一招彻底根治？请牢记前端工程师必备的 **`Element.closest(selector)`** 黄金写法！

`closest()` 的本领非常神奇：**从当前元素自身出发，沿着父节点一路向上查找，返回第一个匹配 CSS 选择器的祖先元素（如果自身就匹配则直接返回自身；一直找到根也没找到才返回 `null`）。**

```js
// ✅ 生产级黄金写法：无论点图标、文字还是按钮边缘，100% 精准命中！
productGrid.addEventListener('click', (event) => {
  // 第 1 步：从实际落点向上穿透，精准锁定带 data-action 的按钮
  const actionBtn = event.target.closest('button[data-action]');

  // 第 2 步：防御性校验——没点到按钮，或（极端嵌套下）按钮超出了当前列表容器范围，立即退出
  if (!actionBtn || !productGrid.contains(actionBtn)) return;

  // 第 3 步：直接从目标按钮读取语义数据，分发对应业务
  const { action, sku } = actionBtn.dataset;
  if (action === 'add') {
    addToCart(sku);
  } else if (action === 'fav') {
    toggleFavorite(sku);
  }
});
```

仔细品味第 2 步里的 `productGrid.contains(actionBtn)`：万一某个外层更高一级的容器也恰好有一个 `button[data-action]`，而 `productGrid` 恰好被嵌套在它里面，这行边界判断能防止 `closest()` 越界误伤——这就是普通切图仔与高级前端工程师在代码健壮性上的分水岭。

> **框架底层视角**（举一反三）：后面学到线路 6 的 React 时你会发现，React 17+ 之所以在几千个组件里写满 `onClick` 依然性能卓越，核心秘密正是**事件委托**——React 并不会真的给每个 DOM 按钮单独调用 `addEventListener`，而是统一在应用根节点（如 `#root`）挂上顶层代理监听器，再结合组件树派发合成事件！把原生事件委托吃透，你已经提前拿到了框架底层的半张门票。

---

## 五、本课核心地图与下一课预告

最后，把今天的核心武器整理成一张「事件机制工程决策表」，以后写交互拿不准时随时对照：

| 工程场景 | 推荐方案 | 核心底层原因 |
| :--- | :--- | :--- |
| 需在事件抵达子元素前拦截，或监控不冒泡的 `error` | `{ capture: true }` | 利用事件流第 1 阶段（捕获下行）抢先介入 |
| 按钮内部嵌套图标与文字，点击判断失灵 | `event.target.closest('button')` | 避免把 `target` 当成 `currentTarget`，向上穿透锁定目标 |
| 拦截表单刷新或链接跳转，但保留埋点上报 | 只调 `event.preventDefault()` | 传播控制与默认行为解耦，不滥用 `stopPropagation()` |
| 监听移动端触摸或滚轮，避免掉帧卡顿 | `{ passive: true }` | 承诺不拦路，放行合成器线程零等待直接滚动 |
| 组件/弹窗销毁时清理多个事件防内存泄漏 | `{ signal: controller.signal }` | `controller.abort()` 一键批量卸载全部绑定监听器 |
| 长列表、无限瀑布流或动态插入的商品卡片 | 父容器绑定 1 个事件委托 | 极低内存开销 + 对未来动态新增节点天然自动生效 |

别急着合上笔记，马上滑动到下方交互实验室亲自过把瘾：
- 在**实验 1** 里，给青帆商品卡装上捕获/冒泡路障，亲眼看蓝色捕获下行、绿色目标命中、橙色冒泡上行的过山车轨迹，实时对照 `target` 与 `currentTarget` 的变化；
- 在**实验 2** 里，对着嵌套了 SVG 图标与文字的青帆商品墙，亲手切换「幼稚写法 vs `closest()` 黄金写法」，再猛点「动态追加 6 张新商品卡」，感受仅用 **1 个监听器** 丝滑统领全场卡片的威力！

### 下一课预告：`Browser 10 · 浏览器存储机制`

现在，顾客在青帆商店点击「加入购物车」已经丝滑又精准。但一个新的危机马上浮现：**如果顾客手滑按了一下 `F5` 刷新页面，存在 JavaScript 内存变量里的购物车数据立刻清空归零！**

怎样把购物车商品、登录状态、用户偏好乃至离线接口数据安全持久地留在浏览器里？`Cookie`、`localStorage`、`sessionStorage`、`IndexedDB` 和 `Cache Storage` 这五大家族各管哪一摊？下一课我们逐一拆解浏览器存储全家桶！

### 延伸参考

- [MDN Web Docs · EventTarget.addEventListener()](https://developer.mozilla.org/zh-CN/docs/Web/API/EventTarget/addEventListener)
- [WHATWG DOM Living Standard · Events（事件分发与传播规范）](https://dom.spec.whatwg.org/#events)
