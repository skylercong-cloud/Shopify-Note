# CSS 09 · 打破文档流：position 定位、粘性吸顶与 z-index 入门

前两课 `CSS 07`（Flexbox）和 `CSS 08`（Grid）帮我们把“乖乖留在正常文档流里”的规整排布彻底拿捏：顶部导航条、桌面端双栏商品骨架、自适应推荐商品墙全都整齐又稳固。

但只要你真正打开线上的「青帆用品 · 帆布托特包」商品详情页，立刻就会碰到三类**必须跳出常规排队秩序**的真实需求：

1. 把一枚红底白字的「限时 7 折」促销角标，直接**叠压在商品主图的右上角**——它不能占一行把图片往下挤，而是要浮在图片画面上；
2. 把一颗「在线客服」圆形悬浮按钮，牢牢**钉在浏览器窗口右下角**——不管顾客把详情页往下滑出多少屏，它都稳稳待在手边；
3. 在桌面端左图右文双栏里，左栏是一长串 4 张高清实拍细节图，右栏是「选颜色 + 选尺码 + 加入购物车」购买面板。顾客往下看图时，右栏要能丝滑地**吸在屏幕顶部跟着走**；等左栏长图全部看完、滚到页脚推荐墙时，右栏又懂事地跟着退场，绝不盖住下面的内容。

这些“出列叠加、钉死视口、随滚吸顶”的本领，靠的正是 CSS 的三维定位体系：**`position` 定位属性、偏移坐标与 `z-index` 层叠顺序**。今天这一课，我们一次把它从零打通到资深工程师的排错直觉。

---

## 一、定位体系全景：五大 `position` 值一次看透

在 `CSS 05` 我们把正常文档流比作“食堂排队打饭”——每个盒子按源码顺序老老实实排在队里，互不重叠。给元素换上不同的 `position` 值，相当于给它发了五张不同的“离队通行证”：

- `static`：普通排队员，老实待在原位，任何偏移指令一律不认；
- `relative`：书包留在原位占位，人探出身子挪半步（灵魂出窍、肉身占位）；
- `absolute`：彻底离队，原地不留坑，飞去认准最近的定位长辈当坐标原点；
- `fixed`：彻底离队，直接贴在浏览器窗口玻璃上，页面怎么滚它都不动；
- `sticky`：平时在队里跟着滚，撞到顶部红线就扒住不动，等亲爸爸滚走时再乖乖被拖走。

先用一张全景对照表，把五个取值的核心差异钉进脑海：

| `position` 取值 | 是否脱离文档流（原坑是否塌陷） | 偏移参照物（谁是坐标系原点） | `top`/`right`/`bottom`/`left` 与 `z-index` | 电商实战高频场景 |
| :--- | :--- | :--- | :--- | :--- |
| **`static`**（默认） | 否，老老实实待在正常流 | 无 | **全部无效** | 默认普通排版；响应式里取消已有定位 |
| **`relative`** | 否，**原位空坑死死保留** | **元素原本的正常流位置** | 全部生效 | 给内部 `absolute` 子元素当锚点（90% 用途）；极细微视觉校准 |
| **`absolute`** | 是，**原地不留坑**（兄弟立刻补位） | 祖先链上**最近一个非 `static` 祖先**（找不到则退回初始包含块） | 全部生效 | 商品角标、轮播左右箭头、图片售罄遮罩、下拉弹层 |
| **`fixed`** | 是，原地不留坑 | **浏览器视口**（Viewport，特殊例外见第三节伏笔） | 全部生效 | 悬浮客服/返回顶部、全屏弹窗遮罩、固定全局顶栏 |
| **`sticky`** | 否，**始终保留正常流原坑** | 最近的**滚动祖先**（通常是视口），且**受限于直接父容器范围** | 至少需写一个阈值（如 `top`），`z-index` 生效 | 桌面端右侧吸顶购买栏、长表格吸顶表头、分类字母索引条 |

当浏览器遇到一个带 `position` 的元素时，它到底按什么路线去寻找“坐标系原点”？顺着下面这张寻根流程图走一遍，以后写定位再也不会迷路：

```mermaid
flowchart TD
  Start["读取元素的 position 计算值"] --> P1{"position 等于 static？"}
  P1 -->|"是"| RStatic["留在正常流：top/right/bottom/left 与 z-index 全部忽略"]
  P1 -->|"否"| P2{"属于哪种非 static 定位？"}
  P2 -->|"relative"| RRel["留在正常流保留原坑：以自身原本位置为偏移原点"]
  P2 -->|"fixed"| RFix["脱离文档流：以浏览器视口为坐标系原点"]
  P2 -->|"sticky"| RStk["保留原坑随流滚动：触及阈值后相对最近滚动祖先吸住，不越过直接父容器"]
  P2 -->|"absolute"| Walk["脱离文档流：沿 DOM 树逐层向上查找祖先元素"]
  Walk --> Found{"找到 position 非 static 的最近祖先？"}
  Found -->|"找到了"| RAnc["以该最近定位祖先的 padding box 为坐标系原点"]
  Found -->|"一直找到根元素 html 都没有"| RICB["彻底脱缰：退回到初始包含块（近似首屏根画布）"]
```

---

## 二、逐个击破：`static`、`relative`、`absolute` 与黄金口诀“父相子绝”

### 1. `static`：默认乖学生，偏移指令全屏蔽

网页里每一个元素出生时默认都是 `position: static`。新手偶尔会纳闷：“我给标题写了 `top: 20px; z-index: 99;`，刷新页面怎么一像素都没动？”——答案就是它还处于默认的 `static` 状态。

`static` 虽然平时不用主动手写，但在第 10 课响应式布局里很有用：比如桌面端某个浮层是 `position: absolute`，到了手机窄屏想让它老老实实回到文档流排在卡片下方，只需覆盖一句 `position: static;` 就能一键复位。

### 2. `relative`：灵魂出窍、肉身占位（真正的头号用途不是挪位置！）

把元素设为 `position: relative; top: 24px; left: 30px;`，你会看到一个极其有趣的现象：

- **肉身占位**：它在原本正常文档流里的那个坑位被死死锁住，排在它后面的标题、段落一毫米都不会往上顶；
- **灵魂出窍**：只有它的视觉画面相对于原位往右挪了 `30px`、往下挪了 `24px`，甚至可能直接盖到下面兄弟元素的文字上！

**小白常见误区 vs 高级前端真相**：
不少初学者学会 `relative` 后，习惯用 `top` 和 `left` 像推积木一样满屏幕挪元素调间距。**千万别这么干！** 因为原坑还占着地盘，视觉画面却跑偏了，页面里会留下一片诡异的“幽灵空洞”，一旦文案换行或屏幕缩放就会撞成一团。调间距请老老实实用 `margin`、`padding` 和 `gap`。

那真实工程里 `position: relative` 90% 的时间到底干嘛用？
答案只有一句话：**一行 `top`/`left` 都不写，纯粹给父容器挂一块“坐标系原点”的招牌，专程留给里面的 `absolute` 子元素当锚点！**

### 3. `absolute`：脱离文档流，以及经典口诀“父相子绝”

把元素设为 `position: absolute` 后，两件事同时发生：
1. 它彻底**脱离正常文档流**，原地不留半点空隙，后面的兄弟元素立刻补位顶上；
2. 它立刻沿着 DOM 树一级一级往上问亲爸、爷爷、太爷爷：“请问谁的 `position` 不是 `static`？”找到的**最近那一位**，就是它的定位参照框；如果一路问到最顶层 `<html>` 都没人举手，它就会直接脱缰，飞到整个页面最外层的初始包含块角落去！

看一个「青帆帆布托特包」商品图卡片贴「限时 7 折」红角标的实战代码：

```html
<figure class="product-media">
  <img src="tote-hero.jpg" alt="青帆重磅 16oz 帆布托特包">
  <span class="promo-badge">限时 7 折</span>
</figure>
```

```css
/* 父容器：不写任何偏移，原地不动，只负责开启“坐标系原点” */
.product-media {
  position: relative;
  border-radius: 12px;
  overflow: hidden; /* 图片圆角裁切（注意：如果角标故意要探出卡片外，就别加 hidden） */
}

/* 子元素：脱离文档流，精准钉在 .product-media 的右上角内侧 12px 处 */
.promo-badge {
  position: absolute;
  top: 12px;
  right: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  background-color: #dc2626;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
}
```

这就是前端圈流传最广的四字口诀——“**父相子绝**”（父元素 `position: relative`，子元素 `position: absolute`）。为什么推荐给父元素加 `relative` 而不是 `absolute`？因为 `relative` **不脱离文档流**，不会破坏父卡片原本在 Grid 或 Flex 网格里规整的排队位置！

> **资深工程师提醒**：口诀叫“父相子绝”，但别死背成“只有 `relative` 能当参照物”。只要祖先的 `position` 是 **`relative`、`absolute`、`fixed`、`sticky` 任意之一**，都能兜住里面的 `absolute` 后代——比如一个 `fixed` 悬浮客服弹窗内部，完全可以直接放 `absolute` 的右上角关闭按钮，无需再额外套一层 `relative`。

### 4. 现代简写神技：`inset: 0;` 一行铺满全覆盖遮罩

在电商场景里，托特包某个配色卖光了，设计师要在商品图正上方盖一层半透明黑色“已售罄”遮罩，把整张图严严实实铺满。

老派写法要连敲四行坐标：

```css
/* 老写法：啰嗦四行 */
.sold-out-mask {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
}
```

现代 CSS 提供了逻辑直观的简写属性 **`inset`**（遵循和 `margin`、`padding` 一样的上、右、下、左四值顺序），**一行代码直接收工**：

```css
/* 现代标准写法：一行全覆盖 + Grid 一行完美居中 */
.sold-out-mask {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background-color: rgba(15, 23, 42, 0.55);
  color: #ffffff;
  font-weight: 700;
}
```

顺便收下一个底层小规律：当一个 `absolute`（或 `fixed`）元素**同时指定了相对的两个方向**（例如同时写了 `top: 0` 和 `bottom: 0`，或者同时写了 `left: 16px` 和 `right: 16px`），并且没有写死 `height`/`width` 时，浏览器会自动把它拉伸铺满这两条边界之间的全部空间——这正是 `inset: 0;` 不用写 `width: 100%; height: 100%;` 就能严丝合缝盖满父容器的原理！

---

## 三、钉死视口与随滚吸顶：`fixed` 与 `sticky` 实战精解

### 1. `fixed`：牢牢贴在浏览器玻璃窗上的悬浮挂件

`position: fixed` 和 `absolute` 一样会彻底脱离文档流、原地不留坑，唯一的区别在于参照物：**默认情况下，`fixed` 不认任何祖先，直接以浏览器当前可视窗口（Viewport）为坐标系原点**。无论网页向下滚出三千像素还是三万像素，它始终钉在屏幕的同一个角落。

```css
/* 右下角悬浮在线客服按钮 */
.floating-support {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 200;
  padding: 12px 18px;
  border-radius: 999px;
  background-color: #0f766e;
  color: #ffffff;
  box-shadow: 0 10px 24px rgba(15, 118, 110, 0.28);
}

/* 全屏弹窗半透明遮罩：fixed + inset: 0 黄金搭档 */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 300;
  background-color: rgba(15, 23, 42, 0.5);
}
```

**两个实战必避细节**：
- **防遮挡正文**：如果你用 `position: fixed; top: 0; left: 0; right: 0; height: 64px;` 做了固定顶栏，因为它已经脱离文档流不再占位，正文最顶上的 `64px` 内容会被顶栏当场遮住！记得给主容器补上 `padding-top: 64px;`（或者更优雅地直接改用下面讲的 `sticky` 做顶栏，天生不丢占位）。
- **高级伏笔**（留向线路 5 第 06 课）：前面特意加了一句“默认情况下”。线上排查过无数诡异 Bug 的资深前端都知道一个经典例外——**只要某个祖先元素写了 `transform`（哪怕只是无害的 `transform: translateZ(0)`）、`filter` 或 `backdrop-filter`，那个祖先就会强行劫持 `fixed` 的包含块！** 本来想全屏固定的弹窗，瞬间被关进那张小卡片里跟着页面滚走了。这套「包含块（Containing Block）」的深层判定规则，我们在**线路 5 第 06 课**会做彻底拆解。

### 2. `sticky`：既守规矩又能吸顶的“智能双面派”

现在回到「青帆托特包」桌面端详情页：左栏是 4 张高清大图，总高度足足 `1800px`；右栏是 `420px` 高的购买操作面板。我们希望顾客往下翻看细节图时，右栏一直体贴地陪在手边；可等详情图全看完、下面滚出「猜你喜欢」推荐商品墙时，右栏必须识趣地跟着退出画面。

如果用 `fixed`，它滚到页脚还死赖着不走，把推荐商品全挡住了；过去必须写一堆监听 `scroll` 事件的 JavaScript 代码苦算像素，不仅抖动掉帧还极易出 Bug。现在，CSS 原生 **`position: sticky`** 两行搞定！

你可以把 `sticky` 理解成拥有**三段式生命周期**的智能滑块：

1. **未触顶前**（表现像 `relative`）：老老实实留在正常流里占着坑位，跟着页面自然往上滚；
2. **触及阈值瞬间**（表现像 `fixed`）：比如你写了 `top: 20px;`，当元素顶边滚到距离视口顶边只剩 `20px` 时，像吸铁石一样稳稳钉住不动；
3. **父容器滚到底时**（乖乖撤离）：`sticky` **绝对不会越过自己直接父容器的边界**！当左栏 4 张图全滚完、左右双栏共同的父容器底边顶上来碰上右栏底边时，父容器就像一堵挡板，稳稳把右栏一起推着滚出屏幕！

```css
.product-hero {
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 32px;
}

.buy-panel {
  position: sticky;
  top: 20px;          /* 距离视口顶部 20px 时吸住 */
  align-self: start;  /* 关键护命符！原因见下一节元凶 ③ */
}
```

---

## 四、资深前端排错秘籍：为什么 `position: sticky` 经常“神秘失效”？

在真实项目和前端面试里，“我明明写了 `position: sticky;`，为什么滚起来纹丝不动？”绝对排得进 CSS 高频疑难榜前三！其实浏览器从不耍脾气，99% 的 `sticky` 失效都逃不出下面这**四大元凶**。

先把整套秒级排查路径印在脑子里：

```mermaid
flowchart TD
  Bug["position: sticky 吸顶失效！"] --> C1{"1. 是否写了偏移阈值，如 top: 16px？"}
  C1 -->|"没写"| F1["立刻补上 top / bottom / left / right 至少其一"]
  C1 -->|"写了"| C2{"2. 逐层检查所有祖先：谁写了 overflow: hidden / auto / scroll？"}
  C2 -->|"查到了"| F2["删掉该 overflow，或改用现代 overflow: clip 既裁切又不伤吸顶"]
  C2 -->|"全都是 visible 或 clip"| C3{"3. 它是不是 Flex 或 Grid 的直接子项？"}
  C3 -->|"是，且被默认 stretch 拉满高度"| F3["给吸顶元素加 align-self: start，还它自然身高与滑道"]
  C3 -->|"不是，或已经 start"| C4{"4. 直接父容器是否跟吸顶元素一样矮？"}
  C4 -->|"是，无滑动余量"| F4["去掉多余紧贴包裹层，确保直接父容器高度大于吸顶元素"]
```

### 元凶 ①：忘了写偏移阈值（最基础也最常疏忽）

只写一句 `position: sticky;`，却漏了 `top: 16px;`（或 `bottom` / `left` / `right` 至少其一）。没有阈值，浏览器不知道该在离屏幕多远的地方按下“吸住”开关，元素就退化成了普通 `relative`，老实跟着页面滚走。

### 元凶 ②：祖先链上有 `overflow: hidden` / `auto` / `scroll`（全网头号杀手！）

这是无数成熟团队都踩过的惊天大坑！很多项目为了预防手机端莫名其妙顶出横向滚动条，喜欢在 `<body>` 或整页外框 `.page-wrapper` 上随手来一句 `overflow-x: hidden;`。结果里面嵌套了几层的吸顶导航和吸顶购买栏**瞬间全军覆没**！

**底层原理一秒破案**：
CSS 规范规定，`sticky` 会盯紧祖先链上**最近一个滚动容器**（Scroll Container）来计算吸顶位置。而只要任何一个祖先写了 `overflow: hidden`、`auto` 或 `scroll`——哪怕你只写了 `overflow-x: hidden;`，浏览器按规范也会强制把另一轴的 `overflow-y` 计算成 `auto`——这个祖先就会立刻升级成一个局部滚动容器！可它自身高度是撑开自适应的、压根没产生内部滚动（真正滚动的是整个页面窗口），`sticky` 傻傻盯着这个不动如山的祖先，自然永远等不到触顶那一刻！

**神级解法**（呼应 `CSS 05`！）：
1. 打开 Chrome DevTools，从吸顶元素一路往上点选每个父节点，把多余的 `overflow: hidden` 彻底清理掉；
2. 如果确实需要裁掉溢出边界的装饰元素或锁死整页横向溢出，请果断改用我们在 `CSS 05` 重点强调过的现代属性——**`overflow: clip;`**（或 `overflow-x: clip;`）！`clip` 只做纯粹的视觉裁切，**绝不创建滚动容器**，完美实现“既严防溢出，又让 `sticky` 丝滑吸顶”！

### 元凶 ③：Flex / Grid 容器默认 `align-items: stretch` 把右栏拉满高度！（双栏布局第一隐形坑！）

回想我们在 `CSS 08` 给「青帆托特包」搭的 Grid 双栏：左栏 4 张高清长图总高 `1800px`，右栏购买面板实际内容只有 `420px` 高。

可 Grid 和 Flex 容器默认的交叉轴对齐方式是 **`align-items: stretch`**（拉伸齐平）！你不拦着它，浏览器就会悄悄把右侧 `<aside class="buy-panel">` 的外框硬生生也拉长到了 `1800px`！

脑补一下那个画面：**一节 `1800px` 长的火车，停在一条总共只有 `1800px` 长的铁轨上——它前后连 1 像素的余量都没有，怎么可能滑动？**

**一招秒治**：给吸顶元素自身加上 **`align-self: start;`**（Flex 容器里写 `align-self: flex-start;` 或 `align-self: start;` 均可）。右栏立刻卸下多余空白、收缩回 `420px` 的自然身高，下面腾出来的 `1380px` 瞬间化作畅通无阻的吸顶滑道！

### 元凶 ④：直接父容器自身太矮，没有可滑动轨道

记住一条铁律：**`sticky` 只能在它直接父容器（亲爸爸）的身高范围内活动**。如果有人不小心给 `.buy-panel` 单独套了一层紧贴着它的 `<div class="buy-wrapper">`，即便爷爷容器 `.product-hero` 有 `1800px` 高，亲爸爸 `.buy-wrapper` 却只有 `420px` 高，右栏还是会寸步难行、立刻跟着亲爸爸一起滚出视野。排查时在 DevTools 里悬停看它的直接父节点蓝框高度，一秒就能抓现行。

> 别只听我讲，待会儿立刻拉到正文下方的「**交互演示 · 实验 2**」，亲手点开 4 个真实开关，边滚页面边亲眼见证 `overflow: hidden` 如何秒杀吸顶、`overflow: clip` 如何原地复活，以及去掉 `align-self: start` 后右栏如何瞬间卡死！

---

## 五、进入三维世界：`z-index` 与层叠顺序入门

掌握了定位，盒子就开始在屏幕上互相重叠：红角标压在商品图上、吸顶购买栏掠过促销条、悬浮客服压在页面卡片上、全屏登录弹窗又要压住悬浮客服和全局顶栏……这时网页就从二维平面（X 轴、Y 轴）正式迈入了指向你眼睛的三维 **Z 轴**！

### 1. 默认情况下，谁盖在谁上面？

哪怕一行 `z-index` 都不写，浏览器心里也有一本清晰的基础叠放账本：

1. **普通流元素之间**：按 HTML 源码书写顺序**后来居上**（写在后面的盖住写在前面的）；
2. **定位元素 vs 普通流元素**：只要加了非 `static` 定位（`relative` / `absolute` / `fixed` / `sticky`），哪怕 `z-index` 是默认值 `auto`，天生压在所有普通文档流元素之上；
3. **定位元素之间**：默认依然按 HTML 源码顺序后来居上；一旦显式写了 `z-index` 整数值，**数值越大越靠近屏幕前方**（支持正整数、0 和负整数；负值甚至可以钻到普通流内容后面当背景装饰）。

### 2. 两条必须刻在骨子里的实战规则

**规则一：看清 `z-index` 的生效门槛**
`z-index` **只对已定位元素**（`position` 非 `static`），以及 **Flex 容器与 Grid 容器的直接子项**生效！给正常流里一个普通 `<div>` 写 `z-index: 9999`，浏览器只会当它透明空气。

**规则二：用“百位阶梯规范”终结 `z-index: 999999` 军备竞赛**
新手在多人协作项目里最爱干的事，就是弹窗被挡住了顺手改 `z-index: 999`，明天另一个同事的提示条被挡住了改 `z-index: 9999`，半年后全站充斥着 `999999999`，谁也不敢动。

在 Shopify 主题与大型电商前端架构里，资深工程师会用一张全局层级表（借助 CSS 变量统一管理），按百位划分清晰地盘，留足扩展空间：

```css
:root {
  --z-badge: 10;     /* 商品图内促销角标、轮播箭头 */
  --z-sticky: 100;   /* 吸顶购买栏、吸顶导航 */
  --z-dropdown: 200; /* 下拉菜单、悬浮客服按钮 */
  --z-backdrop: 300; /* 全屏弹窗半透明遮罩 */
  --z-modal: 400;    /* 登录窗、尺码表弹窗主体 */
  --z-toast: 500;    /* 顶部轻提示：已加入购物车 */
}
```

### 3. 高级工程师精彩伏笔：为什么 `z-index: 999999` 有时会输给 `z-index: 10`？

先送你一句足以碾压多数两三年经验开发者的核心直觉，留待**线路 5 第 07 课**彻底爆发：

很多前端线上遇到过百思不得其解的灵异事件——我明明给商品卡片里的下拉提示写上了 `z-index: 999999`，为什么它还是死死钻在旁边一个只有 `z-index: 10` 的顶栏下面？

秘密藏在**层叠上下文**（Stacking Context）里。你可以用一句话秒懂它：**`z-index` 不是全世界统一起跑的排行榜，而是“房间内部排行榜”！**

当某个父级元素触发了新的层叠上下文（最常见的比如同时写了 `position: relative; z-index: 1;`，或者加了 `opacity` 小于 `1`、`transform`、`isolation: isolate` 等），它就等于给自己拉起了一间独立的“小房间”。你在这个 `1` 号房间里给孩子标上 `z-index: 999999`，充其量也只是 `1` 号房里的老大——一旦遇到隔壁 `z-index: 10` 的大房间，整间 `1` 号房连同里面的“999999 老大”会被隔壁干脆利落地一锅端、压在底下！

到了**线路 5 第 07 课**，我们会画出完整的 7 层层叠顺序表并彻底驯服它。今天把“小房间定律”记在心里，以后遇到 `z-index` 不生效就不会再靠盲目加 `9` 来祈祷了！

---

## 六、青帆托特包实战：把定位、吸顶与层级装进详情页

最后，我们把今天学到的“父相子绝”角标、`inset: 0` 遮罩、`overflow-x: clip` 护盾、Grid 双栏 `sticky` 吸顶购买栏、`fixed` 悬浮客服和规范化 `z-index` 阶梯，完整装配进「青帆用品 · 帆布托特包」详情页骨架：

```css
/* 1. 层级总控表 */
:root {
  --z-badge: 10;
  --z-sticky: 100;
  --z-floating: 200;
}

/* 2. 整页防横向溢出护盾：坚持用 clip，绝不误伤内部 sticky！ */
.product-page {
  overflow-x: clip;
}

/* 3. 桌面端双栏 Grid 骨架（衔接 CSS 08） */
.product-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 32px;
  max-width: 1120px;
  margin: 0 auto;
}

/* 4. 商品主图卡片：父相子绝挂角标 */
.product-media {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
}

.promo-badge {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: var(--z-badge);
  padding: 4px 12px;
  border-radius: 999px;
  background-color: #dc2626;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
}

/* 5. 右侧购买栏：丝滑吸顶双保险（top 阈值 + align-self: start） */
.buy-panel {
  position: sticky;
  top: 20px;
  align-self: start;
  z-index: var(--z-sticky);
  padding: 24px;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  background-color: #ffffff;
}

/* 6. 右下角悬浮在线客服 */
.floating-support {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: var(--z-floating);
}
```

这一小段不超过 50 行的 CSS，每一句都在真实电商生产环境里站得住脚：干净、零冗余、不靠魔术数字，更埋好了避免所有常见线上故障的防护网。

---

## 七、本课核心地图与下一课预告

回顾本课，你已经亲手打通了 CSS 打破文档流的三维定位体系：

1. **五大 `position` 取值一眼分清**：`static` 默认忽略偏移；`relative` 灵魂出窍肉身占位，90% 用来给子元素当坐标锚点；`absolute` 脱流寻根最近非 `static` 祖先；`fixed` 钉死视口；`sticky` 保留原坑随滚吸顶且不越过直接父容器。
2. **高频招式肌肉记忆**：角标浮层用“父相子绝”，全覆盖遮罩用 `inset: 0;` 一行搞定。
3. **`sticky` 吸顶失效四步排查**：查阈值（`top`）→ 查祖先 `overflow: hidden`（改用 `overflow: clip`）→ 查 Flex/Grid 拉伸（加 `align-self: start`）→ 查直接父容器有没有足够滑行身高。
4. **`z-index` 三维层叠直觉**：仅对非 `static` 定位元素及 Flex/Grid 子项生效；全局按百位建层级规范；记住“小房间定律”，为线路 5 彻底吃透层叠上下文打下根基。

**环环相扣 · 下一课预告**：
到今天为止，我们的「青帆帆布托特包」详情页在 1200px 宽的电脑大屏上已经惊艳动人——双栏舒展、角标利落、购买栏丝滑吸顶。可一旦你把同一份页面缩进 **375px 宽的手机屏幕**，灾难瞬间爆发：左右双栏挤成两条窄纸片，大号标题直接折成五六行，固定边距吃掉大半个屏幕！下一课 `CSS 10`，我们正式攻克全设备适配核心技能：**响应式布局、媒体查询、`clamp()` 流动尺寸与移动优先策略**！

> **延伸参考**：
> - [MDN · CSS position 定位详解](https://developer.mozilla.org/zh-CN/docs/Web/CSS/position)
> - [web.dev · Learn CSS: Z-index and stacking contexts](https://web.dev/learn/css/z-index)
