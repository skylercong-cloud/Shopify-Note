# Sec 05 · 点击劫持与页面嵌入安全

经过前面几课的系统加固，「青帆用品 · 帆布托特包」的浏览器安全城墙已经相当厚实：`Sec 02` 堵死了恶意脚本注入的 XSS 通道，`Sec 03` 用 CSRF Token 和 `SameSite` Cookie 挡住了伪造跨站请求，`Sec 04` 又拉起了 CSP 内容安全策略这张白名单大网。

可就在大家以为高枕无忧时，客服后台突然收到一位老顾客的投诉：“我明明只是在微信群点进一个抽奖网页，想点按钮领 50 元话费，怎么手机短信立刻提示我刚才在青帆免密支付了一笔 ¥999 的订单？我连青帆页面都没打开过！”

排查日志后，安全团队头皮发麻：**那笔请求没有注入任何脚本，来源完全合法，甚至还带着有效的 CSRF Token——因为它真是用户用自己的鼠标亲手点出来的**。

这就是 Web 安全里极其狡猾的一类视觉魔术攻击——**点击劫持**（Clickjacking，学术界称为 UI Redressing，即界面伪装攻击）。今天我们不仅要拆穿黑客如何给你的页面“套隐形壳”，还要换位思考：当青帆自己需要在商品页里嵌入第三方组件或打开外链时，如何防止被外部页面反噬。

---

## 1. 一场精妙的“透明玻璃魔术”：点击劫持的底层原理

先看一个生活里的魔术骗局：骗子在桌面上放了一张色彩鲜艳的传单，上面印着巨大的按钮“点我免费领 50 元话费”；接着，他在传单正上方盖了一块**几乎完全透明的玻璃签字板**，玻璃板上印着一张“授权免密转出 ¥999 确认书”，而且把“确认扣款”的按手印位置，**像素级精准对齐**在了“领话费”按钮的正上方。

你的眼睛透过透明玻璃，只看见下面诱人的“领话费”；可你的手指按下去时，**手印结结实实按在了上层的扣款确认书上**。

在浏览器里，复刻这场魔术只需要两样前端初学者第一周就学过的普通技术：HTML 的 `<iframe>` 和 CSS 的 `opacity` 与 `z-index`。

### 1.1 还原钓鱼站的完整作案代码

攻击者在自己的钓鱼网站 `https://gift.evil.example` 上写下这样一段平平无奇的页面：

```html
<!-- 钓鱼站：https://gift.evil.example/free-gift -->
<style>
  .trap-stage {
    position: relative;
    width: 360px;
    height: 220px;
  }

  /* 底层：极具诱惑力的假抽奖按钮 */
  .bait-btn {
    position: absolute;
    top: 120px;
    left: 90px;
    width: 180px;
    height: 44px;
    z-index: 1;
  }

  /* 顶层：把真正的青帆免密支付页变成“隐形玻璃”盖在上面 */
  .hijack-frame {
    position: absolute;
    top: -68px;        /* 精细微调偏移，让青帆的“确认支付”按钮刚好重合在 bait-btn 上 */
    left: -40px;
    width: 480px;
    height: 360px;
    opacity: 0.001;    /* 几乎完全透明，肉眼完全察觉不到 */
    z-index: 9999;     /* 层级压在最上面，抢先接管鼠标点击 */
  }
</style>

<div class="trap-stage">
  <button class="bait-btn">🎁 点我免费领 50 元话费</button>
  <iframe class="hijack-frame" src="https://qingfan.shop/pay-confirm?order=9981"></iframe>
</div>
```

细心的同学可能注意到一个细节：为什么黑客常写 `opacity: 0.001` 而不是 `opacity: 0`？因为个别浏览器优化策略或风控脚本会过滤掉透明度严格等于 `0` 的点击层，而 `0.001` 在显示器上肉眼完全不可见，却能稳稳接管用户的每一次点击。

### 1.2 为什么 XSS 防御和 CSRF Token 全都拦不住？

很多有两三年经验的前端在面试时容易在这道题上翻车：“我已经加了 CSRF Token，黑客怎么可能成功？”

冷静梳理一下事件流就会豁然开朗：

1. **没有注入恶意脚本**：钓鱼站没有向 `qingfan.shop` 写入一行 JS，也没有破坏同源策略——浏览器规范本来就允许 A 网站用 `<iframe>` 嵌套展示 B 网站；
2. **原生点击合法触发**：当用户点击屏幕中央时，浏览器把点击事件精准投递给了顶层 `<iframe>` 内部的「确认免密支付」按钮；
3. **合法令牌自动奉上**：按钮所在页面本身就是如假包换的 `https://qingfan.shop/pay-confirm`，它点击提交时，会乖乖带上页面里原本就渲染好的合法 **CSRF Token** 发往青帆服务器。对后端而言，这与用户在官网亲手确认支付没有任何区别！

```mermaid
flowchart TD
  U["受害用户：看见底层诱导按钮“点我领 50 元话费”"] --> C["鼠标点击按钮坐标"]
  C --> D{"青帆页面是否配置 frame-ancestors 防护？"}
  D -- "无防护（允许被任意嵌入）" --> T["点击被顶层 opacity 0.001 透明 iframe 截获"]
  T --> Q["真正命中 https://qingfan.shop 确认免密支付按钮"]
  Q --> S["青帆页自动携带合法 CSRF Token 提交扣款请求"]
  S --> R["后端校验通过：用户莫名被扣款 ¥999"]
  D -- "已配置 frame-ancestors none" --> B["浏览器在加载阶段直接拒绝渲染嵌入页面"]
  B --> SAFE["顶层劫持层失效：点击仅落空在钓鱼页，账户安然无恙"]
```

### 1.3 不止于点击：点击劫持的两种高阶变体

在真实安全攻防中，界面伪装远不止“点一下按钮”：

- **拖拽劫持**（Drag-and-Drop Hijacking）：钓鱼站设计一个小游戏“把金币拖进宝箱”，实际上在鼠标按下时悄悄把一段隐藏文本选中，抬起鼠标时让它落进顶层透明 `<iframe>` 的输入框里（甚至反过来把透明 `<iframe>` 里的私密令牌拖进钓鱼站的输入框，绕过同源策略读取内容）；
- **光标伪装**（Cursorjacking）：利用 CSS `cursor: url(...)` 绘制一个**带有偏移量的假鼠标指针**，你以为光标停在“关闭广告”上，实际系统真实的热点坐标却悬停在旁边 100 像素处的“授权允许访问摄像头”按钮上。

---

## 2. 防御被别人套壳：守住自家页面的四层防线

既然点击劫持的命门在于“**允许了陌生网站把自家页面装进 `<iframe>` 里**”，那防御思路就非常干脆：**从服务端响应头直接告诉浏览器，谁有资格嵌套我的页面，谁一律不许嵌**。

### 2.1 第一道防线（现代首选）：CSP `frame-ancestors` 指令

在 `Sec 04` 我们学过 `Content-Security-Policy`（CSP）响应头。其中专门用来治理页面被嵌套问题的王牌指令，就是 `frame-ancestors`。它同时管住 `<iframe>`、`<frame>`、`<object>`、`<embed>` 和 `<applet>` 这五种嵌入载体。

针对青帆商城的不同页面，工程师按业务需求精准配置三种常见策略：

```http
# 场景 1：免密支付确认页、登录页、账号解绑页 —— 彻底禁止任何网站嵌入（包括自己）
Content-Security-Policy: frame-ancestors 'none';

# 场景 2：商品预览页、后台内部页 —— 只允许与青帆完全同源的页面嵌入
Content-Security-Policy: frame-ancestors 'self';

# 场景 3：面向合作渠道或 Shopify 后台的嵌入式应用 —— 精准放行多个合法域名
Content-Security-Policy: frame-ancestors 'self' https://partner.qingfan.shop https://admin.shopify.com;
```

**为什么说 `frame-ancestors` 是无可争议的现代首选？** 除了原生支持多个白名单域名之外，它还有一个极其硬核的特性——**校验整条祖先嵌套链**（Full Ancestor Chain）。

想象一种套娃攻击：钓鱼站 `evil.example` 嵌入了青帆的合法合作方 `partner.qingfan.shop`，而合作方页面里又嵌了青帆的 `qingfan.shop`。如果只检查直接父级，就会漏过顶层的钓鱼站；而 `frame-ancestors` 会一路向上追查每一层祖先窗口，只要链条里混进任何一个不在白名单中的域名，浏览器立刻全盘拦截！

> **高频踩坑提醒**：千万不要把 `frame-ancestors` 写在 HTML 的 `<meta http-equiv="Content-Security-Policy">` 标签里！W3C CSP 规范明确规定，浏览器必须忽略 `<meta>` 标签中的 `frame-ancestors` 指令——它**只能通过 HTTP 响应头**由服务器或 CDN / 反向代理（如 Nginx、Cloudflare）下发才生效。

### 2.2 第二道防线（兼容兜底）：`X-Frame-Options` 响应头

在 CSP 普及之前，老一代的防点击劫持响应头是 `X-Frame-Options`（简称 XFO）。它只有两个至今依然有效的取值：

- `X-Frame-Options: DENY`：等价于 `frame-ancestors 'none'`，任何页面都禁止嵌入；
- `X-Frame-Options: SAMEORIGIN`：仅允许同源页面嵌入。

你可能在老文章里见过第三个值 `ALLOW-FROM https://partner.qingfan.shop`。请注意：`ALLOW-FROM` **已被正式废弃**，现代 Chrome、Safari 和新版 Edge 根本不识别它，而且它先天不支持配置多个白名单域名。

**企业级最佳实践**：在服务端响应头里**同时下发 `Content-Security-Policy: frame-ancestors ...` 和 `X-Frame-Options`**。遵循标准的现代浏览器会自动优先执行更强的 `frame-ancestors` 并忽略 `X-Frame-Options`；而老旧浏览器或某些年代久远的 App 内嵌 WebView，则会平稳回退到 `X-Frame-Options` 兜底。

```http
Content-Security-Policy: frame-ancestors 'none';
X-Frame-Options: DENY
```

### 2.3 历史踩坑警醒：为什么早期 JS “防嵌套代码”早已被淘汰？

在十多年前还没有普及响应头防护的时代，前端开发者流行在页面顶部塞一段俗称 **Frame Busting**（破框脚本）的 JavaScript：

```javascript
// ⚠️ 历史遗留反面教材：早已可以被一招绕过，切勿当作安全防线！
if (window.top !== window.self) {
  window.top.location = window.self.location;
}
```

这段代码的本意很美好：一旦发现自己被装进了别人的 `<iframe>`（顶层窗口 `top` 不等于当前窗口 `self`），就强行把整个浏览器地址栏跳回青帆官网，冲破黑客的牢笼。

可它有一个致命软肋——**黑客掌控着外层 `<iframe>` 标签的属性**！攻击者只需给 `<iframe>` 加上一个 `sandbox` 属性，故意**不授予** `allow-top-navigation` 权限：

```html
<!-- 攻击者一招废掉 JS Frame Busting：允许点表单和跑脚本，唯独禁掉改写顶层地址栏 -->
<iframe
  src="https://qingfan.shop/pay-confirm"
  sandbox="allow-forms allow-scripts allow-same-origin"
></iframe>
```

结果令人哭笑不得：青帆页面里的免密支付按钮照样能点、脚本照样能提交，可当你的 `window.top.location = ...` 运行时，浏览器会直接抛出沙盒拦截错误并忽略这次跳转，防御脚本彻底哑火！这也再次印证了 Web 安全的一条铁律：**凡是能由攻击者外壳操控的客户端 JS 校验，永远只能作为体验提示，绝不能当作安全边界**。

### 2.4 纵深兜底：`SameSite` Cookie 与高危操作二次验证

除了直接禁止套壳，高级前端工程师还会从另外两个维度筑起纵深防线：

1. **与 `SameSite` Cookie 联动**：回顾 `Sec 03`，当青帆的登录会话 Cookie 设置了 `SameSite=Lax` 或 `SameSite=Strict` 时，钓鱼站 `evil.example` 嵌进来的 `https://qingfan.shop/pay-confirm` 属于跨站子文档请求，浏览器**根本不会附带登录 Cookie**！黑客千辛万苦盖上的透明 `<iframe>`，加载出来的其实是一张“未登录，请先登录”的空页面，点击劫持自然无从下手。但要注意：若某些支付/单点登录流程被迫使用了 `SameSite=None; Secure`，或目标页面不需要登录即可操作，就必须依赖 `frame-ancestors` 硬拦截；
2. **高危动作升级交互门槛**：针对免密支付确认、账户解绑、注销账号等不可逆高危操作，不要只放一个“点一下就生效”的单按钮，可引入**滑动验证、二次输入支付密码或 WebAuthn 生物认证**，让“单次盲点”彻底无法完成关键状态变更。

### 防被嵌套方案全景对比

| 防护方案 | 生效位置 | 支持多域名白名单 | 校验多层祖先嵌套链 | 能否被 `sandbox` 绕过 | 推荐级别 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| CSP `frame-ancestors` | HTTP 响应头 | 支持 | 支持（完整祖先链） | 不能绕过 | 首选主力 |
| `X-Frame-Options` | HTTP 响应头 | 不支持 | 部分老实现不完整 | 不能绕过 | 兼容兜底 |
| JS Frame Busting | 页面客户端脚本 | 自行判断（不可靠） | 跨域无法读取完整链 | **可被 `sandbox` 直接废除** | 已淘汰，勿依赖 |
| `SameSite=Lax/Strict` | Set-Cookie 响应头 | 不适用 | 自动阻断跨站携带 | 不能绕过（仅限依赖 Cookie 态） | 纵深协同 |

---

## 3. 攻守易形：青帆自己嵌入第三方 `<iframe>` 如何防止反噬？

防住了别人套我们的壳，接下来视角反转：产品经理走过来说，“咱们想在「青帆用品 · 帆布托特包」详情页里嵌入一个外部合作品牌的**帆布织造互动展页**，还要接入第三方的**在线客服挂件**，以后商家后台还要支持预览用户自己写的 HTML 装修卡片！”

很多新手顺手就写下一行裸奔代码：

```html
<!-- 危险示范：毫无隔离地嵌入不受完全信任的第三方页面 -->
<iframe src="https://thirdparty.example/craft-viewer" width="100%" height="420"></iframe>
```

你可能觉得：“对方和我跨域，有同源策略拦着，它读不到青帆的 Cookie，能出什么事？”

**大错特错**！即使隔着同源策略，一个不加限制的第三方 `<iframe>` 依然能搞出大麻烦：

- 一行 `window.top.location = 'https://phish.evil.example'` 直接把正在逛青帆的顾客整页劫持走；
- 疯狂弹出垃圾广告窗口（`window.open`）或死循环弹 `alert()` 卡死页面；
- 静默触发恶意安装包下载；
- 如果嵌入的是**同源的商家自定义 HTML 预览页**，它甚至可以直接越权读取青帆主站的 `localStorage`、操作主站 DOM，等同于送给黑客一个满血存储型 XSS！

### 3.1 `sandbox` 属性：给外来内容套上“最小权限隔离舱”

HTML 为 `<iframe>` 提供了一个极其强大的安全笼子——`sandbox` 属性。只要你写上一个**空值**的 `sandbox`：

```html
<iframe src="https://thirdparty.example/craft-viewer" sandbox></iframe>
```

浏览器就会立刻启动**最严厉的默认全禁策略**，把里面的内容关进一个完全密闭的无菌箱：

1. **禁止运行所有 JavaScript**（连事件属性和 `<script>` 全冻结）；
2. **禁止提交表单**（`<form>` 失效）；
3. **禁止打开弹窗或新标签页**（`window.open`、`target="_blank"` 全失效）；
4. **禁止改写顶层窗口跳转**（防劫持 `top.location`）；
5. **禁止自动下载文件、禁用指针锁定与 `alert`/`confirm` 模态框**；
6. **强制分配独特的不透明源**（opaque origin，即 `window.origin === 'null'`）：哪怕这个 `<iframe>` 指向你自己的同源域名，它也被视为“外来陌生源”，彻底摸不到主站的 Cookie、`localStorage` 与 DOM！

当业务确实需要某项能力时，再像配钥匙一样，遵循**最小权限原则**（Principle of Least Privilege）逐项写进 `sandbox` 属性里：

| 常用 `sandbox` 权限令牌 | 放开的能力 | 青帆业务使用建议 |
| :--- | :--- | :--- |
| `allow-scripts` | 允许运行 JS（仍不能弹窗或跳转顶层） | 互动展页、客服挂件通常需要 |
| `allow-forms` | 允许提交表单 | 客服留言表单按需开启 |
| `allow-popups` | 允许打开新窗口（但新窗口仍继承沙盒限制） | 尽量不开；需跳外链可评估开启 |
| `allow-popups-to-escape-sandbox` | 允许新开的窗口脱离沙盒限制正常浏览 | 仅在用户主动点开外部支付/文档页时慎用 |
| `allow-top-navigation-by-user-activation` | 仅允许在**用户亲手点击**后导航顶层窗口 | 远比无条件 `allow-top-navigation` 安全 |
| `allow-same-origin` | 保留文档原本的源，不再强制降级为 `null` | **极高危选项，务必看清下方红线** |

### 3.2 绝对红线：千万不要同时开启 `allow-scripts` 和 `allow-same-origin`

这是前端安全面试和代码审计里**最高频的致命雷区**。很多同学一看到第三方客服或同源预览页报错读不到本地数据，就随手加上：

```html
<!-- 🚨 极度危险（尤其针对同源或同域子路径内容）：沙盒形同虚设！ -->
<iframe
  src="https://qingfan.shop/merchant-preview"
  sandbox="allow-scripts allow-same-origin"
></iframe>
```

**为什么这两项叠加等于直接把沙盒锁砸烂了？**

推演一下浏览器里的权限链就明白了：
- 开启 `allow-same-origin` 后，如果嵌入页与父页面同源，里面的环境就重新拥有了访问父页面 DOM 的资格，包括拿到代表自己外壳的 `window.frameElement`；
- 开启 `allow-scripts` 后，里面的恶意脚本可以自由执行；
- 两者合体，脚本只需短短两行代码，就能**亲手删掉自己身上的 `sandbox` 属性**，然后刷新一下自己，瞬间满血逃逸！

```javascript
// 当同源 iframe 同时开了 allow-scripts + allow-same-origin 时的沙盒逃逸脚本
window.frameElement.removeAttribute('sandbox');
location.reload();
```

**高级工程师的标准解法**：凡是要渲染商家自定义 HTML、富文本预览或不受信任组件，**务必把它们部署在完全独立的隔离域名下**（例如主站是 `https://qingfan.shop`，预览内容放在 `https://preview.qingfan-usercontent.com` —— 像 GitHub 用 `githubusercontent.com`、Shopify 用独立预览域一样），再搭配**不加 `allow-same-origin`** 的 `sandbox="allow-scripts"`，用“独立域名 + 沙盒”实现物理级双重隔离！

### 3.3 硬件与敏感 API 管控：`allow` 属性（Permissions Policy）

除了 `sandbox`，现代 `<iframe>` 还支持通过 `allow` 属性精准控制摄像头、麦克风、地理位置、剪贴板、支付接口等敏感能力。默认情况下，跨域 `<iframe>` 无法调用这些硬件 API；哪怕客服系统需要语音通话或复制订单号，也只应按源最小化授权：

```html
<!-- 仅允许指定客服域名使用剪贴板写入和麦克风，拒绝摄像头与定位 -->
<iframe
  src="https://kf.partner.example/chat"
  sandbox="allow-scripts allow-forms"
  allow="clipboard-write https://kf.partner.example; microphone https://kf.partner.example"
></iframe>
```

---

## 4. 跨窗口通信 `postMessage` 的两大生死铁律

隔离做好了，新的工程问题随之而来：青帆的商品详情页 `https://qingfan.shop` 嵌入了自家独立域名的安全收银台 `https://pay.qingfan.shop`。下单时，主页面要把订单号传给收银台；付款完成后，收银台要通知主页面“支付已成功，快把订单卡片切到已付款状态”。

因为两个页面跨域，不能直接互相调用函数，浏览器官方提供的跨窗口安全传话筒就是 `window.postMessage()`。然而在真实漏洞赏金平台上，**用错 `postMessage` 导致的敏感信息泄露与 DOM 型 XSS 几乎天天上演**。想要写得固若金汤，必须死守两条铁律。

### 4.1 铁律一（发送方）：绝不乱写 `targetOrigin: '*'`

`postMessage` 的第二个参数 `targetOrigin` 决定了“**只有哪个精确的源才有资格收到这条消息**”。不少开发者图省事，习惯性顺手敲个星号 `'*'`：

```javascript
// ❌ 危险反例：星号等于拿大喇叭全网广播敏感信息
payIframe.contentWindow.postMessage(
  { orderId: 'QF-2026-9981', payToken: 'secret_abc_9921' },
  '*'
);
```

风险在哪里？假如这个 `<iframe>` 因为某些跳转逻辑被重定向到了外部页面，或者反过来在子窗口里写了 `window.parent.postMessage(userSecret, '*')` 而自己又碰巧被恶意网站嵌套了，星号意味着浏览器**不做任何身份核验，直接把机密令牌双手奉上**。

**正确写法**：永远写死精确的协议、域名与端口（即完整 Origin）：

```javascript
// ✅ 安全写法：浏览器核对目标窗口真实源，不匹配直接丢弃消息
payIframe.contentWindow.postMessage(
  { type: 'INIT_PAY', orderId: 'QF-2026-9981' },
  'https://pay.qingfan.shop'
);
```

### 4.2 铁律二（接收方）：监听第一行必须严格全等校验 `event.origin`

相比发送方，接收方监听 `message` 事件时的翻车率更高，而且往往死在看似严谨、实则漏洞百出的“**伪防御写法**”上！

看看下面这三种生产代码里极其常见的**高危写法**：

```javascript
window.addEventListener('message', (event) => {
  // ❌ 致命错误 1：完全不校验 event.origin，谁发消息都信！

  // ❌ 致命错误 2：用 startsWith 校验 —— 黑客注册 https://pay.qingfan.shop.evil.com 一秒绕过！
  if (!event.origin.startsWith('https://pay.qingfan.shop')) return;

  // ❌ 致命错误 3：用 includes 或漏写结尾锚点 `$` 的正则 —— 照样一秒绕过！
  if (!event.origin.includes('qingfan.shop')) return;
  if (!/^https:\/\/pay\.qingfan\.shop/.test(event.origin)) return;

  // 如果还把消息内容直接塞进 innerHTML，立刻升级为高危 DOM 型 XSS！
  noticeEl.innerHTML = event.data.message;
});
```

细品一下错误 2 的精妙陷阱：攻击者根本不需要攻破青帆的服务器，只要花几十块钱注册一个 `evil.com` 域名，再配一个子域 `https://pay.qingfan.shop.evil.com`。对这个恶意字符串调用 `.startsWith('https://pay.qingfan.shop')`，结果竟然是 `true`——**一秒钟就骗过了校验**！

### 4.3 生产级 `postMessage` 安全收发标准模板

一份经得起安全审计的 `postMessage` 接收器，必须同时做好**三道门禁**：严格全等白名单校验 `event.origin` + 校验消息结构与合法类型 + 安全渲染（用 `textContent` 代替 `innerHTML`）：

```javascript
const TRUSTED_ORIGINS = new Set([
  'https://pay.qingfan.shop',
  'https://pay-backup.qingfan.shop',
]);

window.addEventListener('message', (event) => {
  // 门禁 1：严格全等比对源（Set.has 底层按精确字符串匹配，杜绝前缀/子串绕过）
  if (!TRUSTED_ORIGINS.has(event.origin)) {
    return;
  }

  // 门禁 2：核验消息对象形态与白名单事件类型，防止畸形数据导致崩溃或越权
  const data = event.data;
  if (!data || typeof data !== 'object' || data.type !== 'PAY_SUCCESS') {
    return;
  }

  if (typeof data.orderId !== 'string' || !/^QF-\d{4}-\d{4}$/.test(data.orderId)) {
    return;
  }

  // 门禁 3：纯文本安全更新界面，绝不直接写入 innerHTML
  orderStatusEl.textContent = `订单 ${data.orderId} 已确认收款，青帆仓库准备发货`;
});
```

---

## 5. 新标签页暗箭与前沿跨源窗口隔离头

除了在当前页面里嵌套 `<iframe>`，电商商品页还有一种再平常不过的交互：**点外链打开新标签页**。比如在「帆布托特包」详情页底部，放一个链接让用户跳转查看第三方质检机构的检测报告。可别小看这个 `target="_blank"`，它也曾暗藏经典杀招。

### 5.1 Tabnabbing（新标签页反向劫持）与 `noopener noreferrer`

在早期浏览器设计中，当青帆页面通过 `<a href="https://external.example" target="_blank">` 或 `window.open()` 打开一个新标签页时，新标签页里会自动拿到一个指向原青帆页面的句柄——`window.opener`。

尽管同源策略禁止外站读取原青帆页面的 DOM 内容，但历史规范却允许它做一件非常离谱的事：**改写原页面的 `window.opener.location`**！

于是黑客发明了 **Reverse Tabnabbing**（反向标签页劫持）：
1. 你在青帆商品页点击外链，新标签页打开了第三方页面；
2. 当你专注浏览新页面时，对方后台悄悄运行一行代码：`window.opener.location = 'https://phish.evil.example/qingfan-relogin'`；
3. 两分钟后你关掉或切回刚才的青帆标签页，发现屏幕变成了高仿的“登录已过期，请重新输入青帆账号密码”——你毫无防备地把密码交了出去。

**防护方案极其简单，但有一个细节90%的开发者都会漏掉**：

- **HTML 外链**：养成习惯，给所有指向外部站的 `target="_blank"` 加上 `rel="noopener noreferrer"`：

```html
<a
  href="https://lab-report.partner.example/qf-canvas"
  target="_blank"
  rel="noopener noreferrer"
>
  查看第三方帆布耐磨质检报告
</a>
```

其中 `noopener` 负责把新标签页里的 `window.opener` 彻底掐断为 `null`（顺带还能让浏览器把新标签放进独立进程，避免外部重页面拖卡原页面）；`noreferrer` 则在请求外站时隐藏 HTTP `Referer` 头，避免把原页面 URL 里的订单号、邀请码泄露出去，同时在极古老浏览器上兼具 `noopener` 效果。

- **高级避坑提醒**（`<a>` vs `window.open` 的行为差异）：现代主流浏览器（Chrome 88+、Firefox 79+、Safari 12.1+）已经把 `<a target="_blank">` 的默认行为升级成了隐式 `noopener`，但 JavaScript 里的 `window.open(url, '_blank')` 为了兼容历史弹窗通信场景，**至今依然不会默认切断 `window.opener`**！所以只要用 JS 打开不受信任的外链，**必须显式传入第三参数**：

```javascript
// ✅ JS 打开外链的正确姿势：显式声明 noopener,noreferrer
window.open('https://lab-report.partner.example/qf-canvas', '_blank', 'noopener,noreferrer');
```

### 5.2 前沿跨源窗口隔离响应头：COOP 与 CORP

近年来，为了从浏览器进程架构层面彻底终结 Tabnabbing、XS-Leaks（跨站信息探测）以及 Spectre 侧信道攻击，Web 标准推出了一组强大的跨源隔离响应头，高级前端工程师务必建立清晰认知：

- **COOP**（`Cross-Origin-Opener-Policy`，跨源打开者策略）：相当于给顶层窗口砌一道隔离墙。当你给青帆官网下发 `Cross-Origin-Opener-Policy: same-origin` 后，无论别人用 `window.open` 打开青帆，还是青帆打开外部网站，浏览器都会强制把它们分进**彼此完全隔离的浏览上下文组**，从根源上把跨源的 `window.opener` 彻底清零（注意：如果你的页面需要依赖跨源弹窗回传信息，例如第三方 OAuth 弹窗登录，通常需改用 `same-origin-allow-popups`，避免误杀自家弹出的登录窗口）；
- **CORP**（`Cross-Origin-Resource-Policy`，跨源资源策略）：管的是自家静态资源（如用户私有头像、内部发票截图、敏感 JSON/JS 文件）能不能被其他网站用 `<img>`、`<script>` 等标签直接跨域加载。下发 `Cross-Origin-Resource-Policy: same-origin`（或 `same-site`）后，陌生网站即使猜中了你的图片地址，浏览器也会直接拒绝加载。

此外，当服务器同时下发 `Cross-Origin-Opener-Policy: same-origin` 与 `Cross-Origin-Embedder-Policy: require-corp`（COEP）时，页面就会进入**完全跨源隔离态**（`window.crossOriginIsolated === true`），从而安全解锁 `SharedArrayBuffer` 与高精度计时器，这也是在线视频剪辑、WebAssembly 多线程等高性能 Web 应用的必备前置条件。

### 双向页面嵌入安全全景图

```mermaid
flowchart LR
  subgraph IN["入站防护：防别人把青帆页面套壳嵌入"]
    direction TB
    A1["CSP frame-ancestors：现代主力，校验整条祖先链"]
    A2["X-Frame-Options：DENY 或 SAMEORIGIN 兼容兜底"]
    A3["SameSite Cookie：跨站 iframe 自动不带登录态"]
    A4["高危二次确认：滑动校验或生物验证防盲点"]
  end

  CORE["青帆用品主站页面 https://qingfan.shop"]

  subgraph OUT["出站防护：安全嵌入第三方与打开外链"]
    direction TB
    B1["iframe sandbox：最小权限隔离，禁同开 scripts 与 same-origin"]
    B2["postMessage 铁律：发时不写星号，收时精确全等校验 origin"]
    B3["外链防护：rel noopener noreferrer 与 window.open 显式参数"]
    B4["前沿响应头：COOP 隔离窗口组 与 CORP 锁死私有资源"]
  end

  IN --> CORE
  CORE --> OUT
```

---

## 6. 本课核心地图与下一课预告

学完这一课，以后只要涉及「页面被嵌」「嵌入别人」「跨窗口发消息」「开新标签页」，脑海里立刻调出这五条架构师级检查清单：

1. **看穿点击劫持本质**：它不注入恶意脚本，也不伪造请求，而是利用透明 `<iframe>` 叠层骗取用户亲手点击——因此单靠 XSS 防护和 CSRF Token 无法免疫；
2. **防被套壳靠响应头**：现代项目首选 HTTP 响应头 `Content-Security-Policy: frame-ancestors`（绝不能只写在 `<meta>` 里），配合 `X-Frame-Options` 兼容旧端；彻底告别可被 `sandbox` 一招废掉的 JS Frame Busting；
3. **嵌入第三方坚持最小权限**：一律给外部或预览类 `<iframe>` 加上 `sandbox` 按需放权，死守红线——**绝不给同源 `<iframe>` 同时开启 `allow-scripts` 与 `allow-same-origin`**，UGC 预览内容应独立域名托管；
4. **跨窗口通信 `postMessage` 两条铁律**：发送方明确写死 `targetOrigin` 不乱用 `'*'`；接收方第一行必须精确全等校验 `event.origin === '...'`（或 `Set.has`），严禁 `.startsWith()` 与 `.includes()`，并杜绝直接写 `innerHTML`；
5. **外链与窗口隔离**：HTML 外链补齐 `rel="noopener noreferrer"`，JS 的 `window.open` 务必显式传 `'noopener,noreferrer'`，高安全场景进一步结合 `COOP` 与 `CORP` 筑牢进程级窗口边界。

建议你立刻打开下方的交互实验室，亲自拖动「X 光透视滑块」把隐形扣款层照出原形，再试试用 `https://pay.qingfan.shop.evil.com` 一秒击穿脆弱的 `.startsWith()` 校验——亲手演练一次，比死记硬背十遍都牢靠！

**下一课预告**：到目前为止，我们已经在浏览器里把同源策略、XSS、CSRF、CSP 与页面嵌入隔离五大防线全部打通。可网站最核心的命题才刚刚登场：**系统究竟怎么确认“屏幕前面这个人真的是青帆会员本人”，又怎么确保普通买家改几个参数就绝不可能闯进商家后台**？下一课《Sec 06 · 身份认证与权限管理》，我们一起拆解 Session、JWT、OAuth 2.0 与前后端协同鉴权的底层设计。

---

### 延伸参考

- [MDN · Clickjacking（点击劫持）原理与防御指南](https://developer.mozilla.org/en-US/docs/Web/Security/Attacks/Clickjacking)
- [MDN · CSP `frame-ancestors` 指令规范](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)
- [MDN · `Window.postMessage()` 安全注意事项](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage#security_concerns)
