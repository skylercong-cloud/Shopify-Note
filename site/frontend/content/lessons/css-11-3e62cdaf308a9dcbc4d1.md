# CSS 11 · 复用与生命力：CSS 自定义属性、交互状态与过渡动画

经过前十课的打磨，「青帆用品 · 帆布托特包」商品详情页已经能从 375px 手机丝滑伸展到桌面双栏。但如果你翻开现在写的样式表，马上会发现两个现实工程痛点：

1. **满篇硬编码，牵一发动全身**：品牌青色 `#0f766e`、卡片圆角 `12px`、分割线颜色 `#e2e8f0` 在整个 CSS 文件里复制粘贴了三十多遍。某天品牌升级要改主题色，或者产品经理说“咱们加一个暗黑模式吧”，你就得提心吊胆地全局查找替换；
2. **页面像凝固的油画，交互生硬**：鼠标移到按钮上、键盘 `Tab` 切到单选框上、手指按下“加入购物车”时，要么毫无反应，要么生硬地啪一下变色，缺少细腻顺滑的物理手感。

今天这一课，我们用 **CSS 自定义属性（变量）**、**完整的 5 态交互反馈**以及 **高性能 `transition` 过渡动画**，一次性赋予样式表工程可维护性与真实的生命力！

---

## 一、CSS 自定义属性（CSS Variables）：给样式建一座“中央总控室”

CSS 自定义属性（Custom Properties，常叫 CSS 变量）的语法简单得让人爱不释手——只要记住两个符号：**用 `--` 声明，用 `var()` 读取**。

```css
/* 通常把全站通用变量集中写在根元素 :root 上 */
:root {
  --brand: #0f766e;
  --brand-hover: #0d5e58;
  --surface: #ffffff;
  --ink: #0f172a;
  --radius-card: 12px;
  --space-md: 16px;
}

.buy-btn {
  background-color: var(--brand);
  border-radius: var(--radius-card);
  padding: 12px var(--space-md);
}

/* 还可以顺手写一个兜底默认值，万一变量未定义时不会失效 */
.tag {
  color: var(--tag-color, #475569);
}
```

这里的 `:root` 匹配文档的根节点 `<html>`（权重比 `html` 高一点，等于一个伪类 `0-1-0`）。把全站颜色、圆角、间距收拢到 `:root` 里，它就变成了设计系统的“中央总控室”——改一行 `--brand`，全站所有按钮、高亮边框、价格文字瞬间同步换装！（到了线路 11 第 12 课，这套思想会进一步升华为企业级 **Design Token** 体系。）

### 核心深度认知：为什么原生 CSS 变量比 Sass/Less 变量强大一个维度？

很多用过 Sass（`$brand: #0f766e`）的前端会问：“预处理器早就有变量了，干嘛还用 CSS 自定义属性？”

本质区别在于**生命周期完全不同**：

- **Sass/Less 变量是“编译期替换”**：打包上线前就被死死替换成 `#0f766e` 字符串了，浏览器运行网页时根本不知道这个变量曾经存在过；
- **CSS 自定义属性活在浏览器“运行时的 DOM 树”里**：它天生完全遵守 **CSS 的继承与层叠规则**！

这意味着你能玩出 Sass 根本做不到的三大神技：

```mermaid
graph TD
  Root[":root 声明：--brand 为青帆墨青，--surface 为纯白"] --> NormalCard["普通商品卡：直接继承 --brand（青色按钮）"]
  Root --> PromoCard["促销特卖卡 .is-promo：局部覆写 --brand 为警示红"]
  PromoCard --> PromoBtn["促销卡内按钮：自动变红，一行按钮样式都不用重写"]
  Root --> DarkTheme["暗黑主题 [data-theme=dark]：覆写 --surface 为深灰蓝，--ink 为浅白"]
  DarkTheme --> DarkPage["整页卡片与文字瞬间一键切换深色模式"]
```

1. **一行切换全站暗黑模式**：只需在 `[data-theme="dark"]` 或 `@media (prefers-color-scheme: dark)` 里重写那几个底色和文字色变量，整张页面的几十个组件自动完成换肤；
2. **局部区域精准覆写**：全站按钮都用 `background: var(--brand)`，但唯独“限时秒杀”那张促销卡片需要红色？你**完全不用**再写什么 `.promo-card .buy-btn { background: red; }`，只要给促销卡片加一行 `.promo-card { --brand: #dc2626; }`，卡片里面所有依赖 `--brand` 的按钮、价格和徽章都会自动变红！
3. **响应媒体查询与 JS 实时交互**：屏幕变宽时在 `@media` 里只需把 `--space-section` 从 `24px` 改成 `48px`；甚至 JS 一句 `el.style.setProperty('--brand', '#1d4ed8')` 就能让用户实时自定义皮肤！（线路 5 第 09 课还会深入变量与主题系统架构。）

---

## 二、把交互控件的 5 种状态补齐：让用户每一步操作都有回音

一个看起来“廉价”的网页和一个用起来“高级”的网页，差距往往就藏在交互状态有没有做全。把「青帆托特包」的购买按钮和选项控件，对照下面 5 种状态逐一补齐：

| 状态伪类 | 触发时机 | 优秀的设计反馈 | 高频避坑提醒 |
| :--- | :--- | :--- | :--- |
| **默认态** | 静止展示 | 清晰的边界与高对比度，让人一眼认出可点 | 按钮文字与底色对比度不低于 `4.5:1` |
| **`:hover`** | 鼠标悬停上方 | 颜色微微加深或轻微上浮 `1px` | 包在 `@media (hover: hover)` 里，防止手机触摸后粘滞在悬停态 |
| **`:active`** | 鼠标按下或手指按住的瞬间 | 轻微下压 `transform: translateY(1px)` + 阴影收窄 | 带来清脆的“实体物理按键”触感 |
| **`:focus-visible`** | 键盘 `Tab` 切入焦点 | 醒目的高对比度双层 `outline` 外框 + `outline-offset: 2px` | **绝不写全局 `outline: none`！** 用 `:focus-visible` 既对键盘极友好，又避免鼠标乱点冒丑框 |
| **`:disabled`** | 售罄或校验未过 | 降低对比度、`cursor: not-allowed`、取消位移 | 记得配合 `:not(:disabled)` 防止禁用按钮悬停时还会“乱跳” |

看一段干净利落的生产级主按钮状态写法：

```css
.btn-primary {
  background-color: var(--brand);
  color: #ffffff;
  border: 1px solid transparent;
  border-radius: var(--radius-btn);
  padding: 0.7em 1.4em;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.2s ease, transform 0.15s ease-out, box-shadow 0.2s ease;
}

@media (hover: hover) {
  .btn-primary:hover:not(:disabled) {
    background-color: var(--brand-hover);
    transform: translateY(-1px);
    box-shadow: 0 6px 14px rgb(15 118 110 / 0.22);
  }
}

.btn-primary:active:not(:disabled) {
  transform: translateY(1px);
  box-shadow: none;
}

.btn-primary:focus-visible {
  outline: 3px solid var(--brand);
  outline-offset: 3px;
}

.btn-primary:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
```

还记得 `HTML 10` 里我们留下的承诺吗？“绝不要因为嫌鼠标点按钮出蓝框难看，就一刀切写 `outline: none` 把键盘用户弄瞎。”上面这句 **`:focus-visible`** 就是现代浏览器的完美解法——它能聪明地分辨“你是用鼠标点的，还是用键盘 `Tab` 切过来的”，只在键盘聚焦时亮出清晰的焦点光环！

---

## 三、平滑过渡动画：`transition`、`transform` 与两条性能铁律

没有过渡时，按钮背景色从浅青到深青是一帧“瞬移”过去的；加上 `transition`，浏览器会在两个状态之间自动补齐中间帧，让变化像丝绸一样滑过去。

### 1. 拆解 `transition` 的 4 个零件

```css
/* 过渡属性 | 持续时长 | 缓动曲线 | 延迟时间（可省） */
transition: transform 0.2s ease-out 0s;
```

- **时长（Duration）**：微交互（按钮、边框、链接色）控制在 **`0.15s`–`0.25s`** 最干脆利落；弹窗或面板展开用 `0.25s`–`0.35s`。超过 `0.5s` 的按钮过渡会让用户觉得网页“卡顿迟钝”！
- **缓动曲线（Timing Function）**：
  - `linear`（匀速）：像生硬的机械电梯，只适合旋转加载图标；
  - `ease-out`（快出慢停）：**界面交互最常用的自然曲线**——物体像轻轻推出去再受摩擦力温柔刹住，响应感极快又柔和；
  - `ease-in-out`（慢启慢停）：适合页面内位置切换或循环动画；
  - `cubic-bezier(...)`：自定义贝塞尔曲线，甚至能做出轻微回弹手感（线路 5 第 10 课会深入现代动画技术）。

### 2. 高级工程师的两条动画性能铁律

写动画如果不懂浏览器背后的渲染代价，极易在普通手机上掉帧卡顿。提前记住这两条铁律（到**线路 4 第 05–06 课**学 Layout / Paint / Composite 时，你会彻底明白它们的底层原理）：

```mermaid
flowchart LR
  Bad["动画 width / height / top / left"] --> Reflow["每帧触发重排 Layout 与重绘 Paint（主线程累瘫、易掉帧）"]
  Good["动画 transform（位移/缩放/旋转）与 opacity"] --> GPU["直接交给 GPU 合成层 Composite（跳过重排重绘、丝滑 60fps）"]
```

1. **铁律一：永远不要偷懒写 `transition: all 0.3s`**
   - 写 `all` 等于告诉浏览器“监控这个元素身上几百个 CSS 属性，任何一个变动都做动画”。这不仅浪费计算资源，更经常酿成离奇 bug——比如切换暗黑模式或加载字体时，元素突然莫名其妙缓慢漂移变形！**请显式列出具体属性名**，如 `transition: background-color 0.2s ease, transform 0.15s ease-out;`。
2. **铁律二：移动、放大、旋转一律优先用 `transform` 和 `opacity`**
   - 想让商品卡片悬停微微上浮 4px，请写 **`transform: translateY(-4px)`**，不要写 `margin-top: -4px` 或 `top: -4px`！因为改 `margin` 或 `top` 会牵连周围元素重新算位置（触发重排），而 `transform` 不会推挤任何邻居，直接走 GPU 合成层丝般顺滑！

---

## 四、体贴的专业素养：尊重 `prefers-reduced-motion`

对大多数人来说，卡片上浮、面板滑入看着很酷；但全球有相当比例的用户患有**前庭神经敏感或晕动症**，网页里频繁的位移、缩放和视差滚动会直接让他们头晕恶心。

操作系统（Windows / macOS / iOS / Android）都内置了“减弱动态效果”的辅助开关，CSS 只需几行媒体查询就能自动体贴地响应它：

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

或者更细腻的做法：在 `prefers-reduced-motion: reduce` 下只关闭 `transform` 位移和缩放，保留温和的 `background-color` / `opacity` 淡入淡出——**既不让用户眩晕，也不丢失状态反馈**！能主动写下这段代码的开发者，一眼就能看出受过极高标准的工程训练。

---

## 五、本课核心地图与下一课预告

本课我们为 CSS 装上了工程化中枢和交互灵魂：

1. **CSS 自定义属性**：在 `:root` 声明 `--变量名`，用 `var(--变量名, 兜底值)` 读取；它活在运行时 DOM 树里，天然支持继承、暗黑模式一键换肤与局部卡片覆写。
2. **5 态交互闭环**：默认态、`:hover`（配 `@media (hover: hover)`）、`:active`、`:focus-visible`（守护键盘用户）与 `:disabled`。
3. **高性能过渡动画**：明确列出过渡属性（拒绝 `transition: all`），位移/缩放优先走 `transform` 与 `opacity`，微交互时长克制在 `0.15s`–`0.25s`。
4. **减弱动态偏好**：始终用 `@media (prefers-reduced-motion: reduce)` 照顾对动效敏感的用户。

**环环相扣 · 下一课预告**：
到这里，线路 2 的 11 项核心基本功（引入与 DevTools、选择器、层叠继承、盒模型与单位、正常流与溢出、排版与配色、Flexbox、Grid、定位与吸顶、响应式与移动优先、变量与过渡）已全部点亮！下一课 `CSS 12` 是**线路 2 收官阶段实战**：我们一字不改 `HTML 12` 的「青帆帆布托特包」纯 HTML 骨架，用一套分层清晰的生产级现代 CSS，把它彻底蜕变为高颜值响应式商品详情页！

> **延伸参考**：
> - [MDN · 使用 CSS 自定义属性（变量）](https://developer.mozilla.org/zh-CN/docs/Web/CSS/CSS_cascading_variables/Using_CSS_custom_properties)
> - [MDN · prefers-reduced-motion 媒体特性](https://developer.mozilla.org/zh-CN/docs/Web/CSS/@media/prefers-reduced-motion)
