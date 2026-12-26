# Net 08 · 同源策略与 CORS 跨域

上一课 `Net 07` 里，我们刚刚给「青帆用品 · 帆布托特包」商品页配好了强缓存与协商缓存，页面静态资源已经能实现 0ms 秒开。紧接着你兴致勃勃地在本地启动了 Vite 开发服务器（`http://localhost:5173`），准备用 `fetch` 联调青帆后端的购物车接口（`https://api.qingfan.com/cart`）。

你先在 Postman 里测了一遍接口——返回 `200 OK`，购物车 JSON 丝滑返回。结果把一模一样的地址粘进前端代码、切回 Chrome 一运行，控制台瞬间甩出一行让无数前端开发者血压飙升的刺眼红错：

```text
Access to fetch at 'https://api.qingfan.com/cart' from origin 'http://localhost:5173'
has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.
```

每个新手第一次撞上这行红字时，脑子里都会冒出三个大大的问号：**Postman 调得好好的，怎么进浏览器就报错？是后端接口写崩了，还是浏览器在「故意找茬」？网上搜到的「给后端加个通配符 `*`」到底靠不靠谱**？

今天这一课，我们从零基础直觉出发，彻底拆开**同源策略**（SOP）与 **CORS 跨域资源共享**的底层机制、预检通道、Cookie 凭证雷区，以及大厂真实工程里的三大根治方案。

---

## 一、什么是「同源」？协议、域名、端口三要素铁律

在聊跨域之前，先搞清楚浏览器眼里的「**源**（Origin）」到底是什么。

你可以把互联网想象成一座超大城市，每个网站都是城市里的一栋独立办公楼。怎么确认两张门禁卡属于「同一栋楼」？浏览器非常死板，只认 URL 最前面的**三个要素**：

```text
https://shop.qingfan.com:443/product/tote?color=oat#reviews
└─┬─┘   └──────┬───────┘ └┬┘ └─────────────┬──────────────┘
协议(Scheme)  域名(Host) 端口(Port)      路径、查询参数与锚点（不影响同源判定）
└────────── 三要素合起来 = 源 (Origin) ──────────┘
```

**同源（Same-Origin）铁律**：两个 URL 必须满足 **协议完全一致** + **域名/主机名完全一致** + **端口号完全一致**（三缺一不可）。只要有任何一个要素对不上，浏览器就立刻亮牌判定为**跨源**（Cross-Origin，俗称跨域）。

> 小提示：当 URL 里省略端口号时，浏览器会自动按协议补全默认端口——`http://` 默认是 `80`，`https://` 默认是 `443`。

来看下面 6 组真实开发里最高频的对照表，基准页面假设为你正在开发的 `http://localhost:5173/product/tote`：

| 对比目标 URL | 协议 | 域名/主机名 | 端口 | 是否同源 | 核心原因（小白最易踩坑点） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `http://localhost:5173/api/cart` | `http` | `localhost` | `5173` | **同源** | 三要素全一致，路径不同不影响同源 |
| `https://localhost:5173/api/cart` | `https` | `localhost` | `5173` | **跨域** | 协议不同（`http` vs `https`） |
| `http://localhost:8080/api/cart` | `http` | `localhost` | `8080` | **跨域** | 端口不同（前后端本地联调最常见跨域） |
| `http://127.0.0.1:5173/api/cart` | `http` | `127.0.0.1` | `5173` | **跨域** | **极高频踩坑**！哪怕都指向本机，浏览器只做字符串比对，`localhost` 与 `127.0.0.1` 判为异源 |
| `http://api.qingfan.com` vs `http://shop.qingfan.com` | `http` | 子域不同 | `80` | **跨域** | 主域都是 `qingfan.com`，但子域 `api` 与 `shop` 不同，依然算跨域 |
| `http://shop.qingfan.com:80/cart` vs `http://shop.qingfan.com/cart` | `http` | `shop.qingfan.com` | `80` | **同源** | HTTP 协议省略端口时默认即为 `80`，三要素完全一致 |

高级工程师还要额外区分一对容易混淆的概念：**同源**（Same-Origin）与**同站**（Same-Site）。`https://shop.qingfan.com` 和 `https://api.qingfan.com` 属于**跨源**（子域不同，受 CORS 限制），但因为共享同一个主域 `qingfan.com`（精确说是 eTLD+1 相同）且同为 `https`，它们属于**同站**——这个区别会在下一课 `Net 09` 讲解 Cookie 的 `SameSite` 属性时起到关键作用。

---

## 二、同源策略（SOP）的真正使命：不是拦路虎，是你的贴身保镖

很多初学者恨透了同源策略（Same-Origin Policy，简称 SOP），觉得它纯属给开发添堵。但如果浏览器撤掉这堵墙，互联网在一分钟内就会彻底失守。

想象一个惊悚的真实场景：

1. 你刚在浏览器打开青帆商城 `https://shop.qingfan.com` 并登录了账号，浏览器在本地妥善存好了你的登录态 Cookie。
2. 几分钟后，你在聊天群里手滑点开了一个「免费抽帆布包」的钓鱼页面 `https://evil-gift.example`。
3. 如果没有同源策略，这个恶意网页里的几行 JavaScript 就可以悄悄在后台执行 `fetch('https://shop.qingfan.com/api/user/orders', { credentials: 'include' })`——浏览器发请求时会顺带把青帆的 Cookie 附上去，于是你的收货地址、手机号、历史订单甚至账户余额，瞬间就会被钓鱼页面的脚本读走并传回黑客服务器！

为了堵死这种「**借壳偷窥**」，浏览器从诞生早期就筑起了**同源策略**这道防线。它默认把每个「源」隔离进各自独立的沙盒里，具体限制三件事：

1. **禁止跨源读取网络响应**：A 源的脚本向 B 源发 `fetch` / `XMLHttpRequest` 时，除非 B 源明确授权，否则浏览器绝不把响应内容交到 A 源的 JS 手里。
2. **禁止跨源访问本地存储**：A 源无法读取 B 源的 `Cookie`、`localStorage` 和 `IndexedDB`。
3. **禁止跨源操作 DOM**：哪怕你在页面里用 `iframe` 嵌了另一个域名的网页，父页面 JS 也无法读取那个 `iframe` 里的节点内容。

> 那为什么页面里写 `<img>` 加载 CDN 图片、用 `<link>` 加载样式、用 `<script>` 加载外部脚本不会报 CORS？因为 Web 历史规定：静态资源「**跨源嵌入**」默认允许，但跨源「**脚本读取内部数据**」默认禁止。你可以把一张跨源图片画在页面上给人看，但一旦想用 Canvas 的 `getImageData()` 去偷读这张图的像素数组，浏览器立刻就会拦下并报 `Tainted canvas` 错！

### 颠覆认知的底层真相：跨域拦截发生在浏览器，而不是服务器！

搞懂下面这张图，你就彻底明白为什么 Postman 永远不报跨域、以及为什么很多时候后端明明报错日志都没有、数据库却已经被改动了：

```mermaid
flowchart LR
    JS["前端 JS 代码 (http://localhost:5173)"] -->|"1. 发起 fetch 跨域请求"| Browser["浏览器网络层与安检门"]
    Browser -->|"2. 发出 HTTP 请求 (附带 Origin 头)"| Server["青帆后端服务器 (https://api.qingfan.com)"]
    Server -->|"3. 正常执行逻辑并返回 200 OK + JSON"| Browser
    Browser -->|"4. 检查响应头 Access-Control-Allow-Origin"| Gate{"是否放行当前 Origin？"}
    Gate -->|"匹配成功：绿灯放行"| Pass["把 Response 数据交给前端 JS"]
    Gate -->|"缺失或不匹配：红灯截停"| Block["丢弃响应并向控制台抛出 CORS 报错"]
```

请牢记这三条高级工程师级认知：

- **真相一**：同源策略是**浏览器单方面执行的客户端安全策略**。Postman、`curl`、Python 脚本、Node.js 服务端都不是浏览器，根本没有 SOP 这道安检门，所以它们调任何接口都不会报跨域。
- **真相二**：对于直接发出的跨域请求，**请求其实已经稳稳到达了青帆后端服务器，后端也老老实实查完数据库并返回了 `200 OK`**！只是响应回到浏览器后，安检门一看响应头里没有「允许 `http://localhost:5173` 读取」的通行证，于是在最后一步把数据扣留，对 JS 谎称网络请求失败（你在 JS 的 `catch` 里甚至拿不到状态码和响应体，防止脚本借机探测内网服务）。
- **真相三**：正因为简单请求会先到达服务器，**永远不要把 CORS 当作后端接口的权限防火墙**！防御恶意第三方伪造请求修改数据，必须靠后端鉴权与 CSRF 防护机制（我们将在安全篇深入剖析）。

---

## 三、CORS 跨域资源共享：浏览器的「官方双通道通行证」

现代大型前端工程几乎都是前后端分离的：青帆商品页托管在 `https://shop.qingfan.com`，业务 API 部署在 `https://api.qingfan.com`，商品图片在 `https://cdn.qingfan.com`。如果同源策略一刀切彻底禁止跨源读取，整个现代 Web 生态就瘫痪了。

于是 W3C 制定了 **CORS**（Cross-Origin Resource Sharing，跨源资源共享）规范。它的思路非常优雅：既然你是服务端，只有你自己最清楚哪些前端域名值得信任，那你只要在 HTTP 响应头里写明一份「**白名单通行证**」，浏览器安检门核验通过后就大方放行！

按照请求的风险等级，浏览器会把所有跨源请求自动分流进**两条通道**：**简单请求**与**预检请求**（Preflight）。

```mermaid
flowchart TD
    Start["前端发起跨源 fetch 请求"] --> Check{"同时满足简单请求全部条件？"}
    Check -->|"是 (GET/HEAD/POST + 安全头 + 安全 Content-Type)"| Simple["通道 A：简单请求 · 直接发送主请求 (带 Origin 头)"]
    Simple --> SimpleRes["服务端返回主响应"]
    SimpleRes --> VerifySimple{"响应头 Access-Control-Allow-Origin 是否放行？"}
    VerifySimple -->|"放行"| Done["绿灯：前端 JS 拿到响应数据"]
    VerifySimple -->|"拒绝"| Err1["红灯：浏览器扣留响应并报 CORS 错"]

    Check -->|"否 (如 JSON / Authorization / PUT / DELETE)"| Cache{"命中预检缓存 Access-Control-Max-Age？"}
    Cache -->|"命中缓存：跳过问路包"| MainReq["发送真实业务主请求"]
    Cache -->|"未命中：走通道 B"| Preflight["通道 B：先发 OPTIONS 预检问路包"]
    Preflight --> PreRes["服务端返回 204 + Allow-Origin / Methods / Headers / Max-Age"]
    PreRes --> VerifyPre{"预检响应头全部校验通过？"}
    VerifyPre -->|"不通过"| Err2["红灯拦截：真实主请求根本不会发出！"]
    VerifyPre -->|"全部通过并按 Max-Age 缓存"| MainReq
    MainReq --> MainRes["服务端返回主响应并再次核验 Allow-Origin"]
    MainRes --> Done
```

### 通道 A：简单请求（Simple Request）——为什么日常接口几乎都不算它？

浏览器认为：历史上原生 HTML `<form>` 表单就能直接发出去的请求，风险相对可控，不需要先问路，直接发过去、回来再看响应头就行。但要跨进「简单请求」的门槛，必须**同时满足**以下所有苛刻条件：

1. **请求方法**只能是三者之一：`GET`、`HEAD`、`POST`。
2. **手动设置的请求头**只能局限于极少数安全字段：`Accept`、`Accept-Language`、`Content-Language`、`Content-Type`（以及极少用到的 `Range`）。
3. 如果设置了 `Content-Type`，它的值**只能**是传统表单支持的三种之一：
   - `text/plain`
   - `multipart/form-data`
   - `application/x-www-form-urlencoded`

看到这里，老手往往会心一笑——**你在日常开发里写得最多的现代 API 请求，几乎统统不符合简单请求！**

- 只要你发 JSON 数据，写了 `Content-Type: application/json` -> **不是简单请求！**
- 只要你带了登录令牌 `Authorization: Bearer xxx` 或自定义链路追踪头 `X-Request-Id` -> **不是简单请求！**
- 只要你用了 RESTful 的 `PUT`、`PATCH`、`DELETE` 修改或删除购物车商品 -> **不是简单请求！**

它们全部都会自动进入下面更严密的**通道 B：预检请求**。

### 通道 B：预检请求（Preflight `OPTIONS`）——先派侦察兵问路

为什么浏览器对 `DELETE /api/cart/101` 或 `POST` JSON 如此谨慎？你想一下：如果浏览器不管三七二十一直接把 `DELETE` 请求发给青帆服务器，哪怕响应回来被浏览器拦住了，数据库里用户的购物车商品也已经被删掉了！

为了防止「先斩后奏」，浏览器会先自动发一个不带请求体的轻量 HTTP **`OPTIONS`** 问路包，向服务器打探口风：

```http
OPTIONS /cart HTTP/1.1
Host: api.qingfan.com
Origin: http://localhost:5173
Access-Control-Request-Method: PUT
Access-Control-Request-Headers: content-type, authorization
```

这三行请求头全由浏览器自动填写，前端 JS 无权伪造：

- `Origin`：我是谁（前端页面所在的源）。
- `Access-Control-Request-Method`：等会儿真实请求打算用什么方法（这里是 `PUT`）。
- `Access-Control-Request-Headers`：等会儿真实请求打算带哪些非简单请求头（这里是 `content-type` 和 `authorization`）。

青帆后端收到这个 `OPTIONS` 包后，不需要查数据库、也不需要返回业务体，只需要快速核对白名单并返回 `204 No Content`（或 `200 OK`）以及一组 `Access-Control-Allow-*` 响应头：

```http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Allow-Methods: GET, POST, PUT, DELETE
Access-Control-Allow-Headers: Content-Type, Authorization
Access-Control-Max-Age: 86400
```

只要这几项核验全部过关，浏览器就会紧接着发出真正的 `PUT /cart` 业务请求；一旦任何一项没放行，浏览器会直接原地终止——**真实业务请求根本不会被发出**，后端数据安然无恙！

### 两个资深前端必懂的加分响应头

1. **`Access-Control-Max-Age`**（预检结果缓存，省掉一半网络往返）
   如果前端每秒钟都要调一次跨源 `POST` JSON 接口，每次都先来一趟 `OPTIONS` 预检，网络延迟直接翻倍！服务端只要加上 `Access-Control-Max-Age: 86400`（单位：秒），浏览器就会把本次预检的放行结果缓存起来。在有效期内，相同 URL、相同方法与请求头组合的后续请求将**直接跳过 `OPTIONS`，直发主请求**！（注：各大浏览器都有硬性上限，Chrome/Chromium 最高缓存 7200 秒即 2 小时，Firefox 最高 86400 秒即 24 小时。）
2. **`Access-Control-Expose-Headers`**（暴露自定义响应头）
   就算 CORS 放行了响应体，浏览器默认也只允许前端 JS 通过 `response.headers.get(...)` 读取 7 个最基础的安全响应头（如 `Content-Type`、`Cache-Control`、`Last-Modified` 等）。如果青帆后端在响应头里塞了分页总数 `X-Total-Count` 或排障追踪号 `X-Trace-Id`，前端读出来永远是 `null`——除非后端显式下发 `Access-Control-Expose-Headers: X-Total-Count, X-Trace-Id`。

---

## 四、踩坑率 99% 的高危雷区：跨域携带 Cookie 凭证

在真实的青帆商城开发里，最让前后端吵得面红耳赤的，就是**跨域携带登录态 Cookie** 的翻车现场。

默认情况下，跨源 `fetch` 请求出于安全考虑，**不会**附带目标域名的 Cookie（它的默认选项是 `credentials: 'same-origin'`）。为了让青帆前端把用户的购物车登录凭证发给 `https://api.qingfan.com/cart`，前端写下了这行代码：

```javascript
// 原生 fetch 写法（如果用 Axios，对应配置是 withCredentials: true）
const res = await fetch('https://api.qingfan.com/cart', {
  method: 'POST',
  credentials: 'include', // 显式要求浏览器附带跨源 Cookie
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ sku: 'QF-TOTE-16OZ', qty: 1 }),
});
```

后端同学一看控制台报跨域，顺手把服务端配成了最常见的通配符：

```http
Access-Control-Allow-Origin: *
Access-Control-Allow-Credentials: true
```

结果一刷新页面，Chrome 控制台立刻炸出一条让 99% 开发者栽过跟头的经典红错：

```text
Access to fetch at 'https://api.qingfan.com/cart' from origin 'http://localhost:5173'
has been blocked by CORS policy: The value of the 'Access-Control-Allow-Origin' header
in the response must not be the wildcard '*' when the request's credentials mode is 'include'.
```

### 为什么 `credentials: 'include'` 绝对禁止搭配 `*`？

想一想就懂了：`Access-Control-Allow-Origin: *` 的意思是「**全世界任意一个网站都能来读我的接口数据**」。如果这个接口还允许携带用户的私人 Cookie（`Allow-Credentials: true`），那岂不是等于向全网所有钓鱼网站公开喊话：“快借着访客的登录态来拿走他的私人购物车和余额吧！”

因此，浏览器规范定下了**三条铁律**，缺一不可：

1. **前端显式声明**：`fetch` 必须设 `credentials: 'include'`（Axios 设 `withCredentials: true`）。
2. **后端显式放行凭证**：响应头必须返回 `Access-Control-Allow-Credentials: true`（注意：写 `false` 或不写都会被拒）。
3. **后端必须精确回写具体 Origin，严禁使用 `*`**：响应头必须写成 `Access-Control-Allow-Origin: http://localhost:5173`（且若是预检请求，`Access-Control-Allow-Methods` 和 `Access-Control-Allow-Headers` 同样不能图省事写 `*`）。

### 高级工程师的进阶警觉：动态白名单与 `Vary: Origin`

如果青帆商城同时有生产站 `https://shop.qingfan.com`、预发站 `https://staging.qingfan.com` 和本地开发 `http://localhost:5173` 三个前端源需要带 Cookie，后端既不能写 `*`，又不能在 `Access-Control-Allow-Origin` 里用逗号拼接多个域名（规范只允许填**一个**源），正确做法是什么？

答案是：**白名单精确校验 + 动态回写 + `Vary: Origin`**！

```javascript
// Node.js / Express 后端规范写法示例
const ALLOWED_ORIGINS = new Set([
  'https://shop.qingfan.com',
  'https://staging.qingfan.com',
  'http://localhost:5173',
]);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    // 联动 Net 07 缓存知识：告诉 CDN 按不同 Origin 分别缓存，绝不串号！
    res.setHeader('Vary', 'Origin');
  }
  next();
});
```

这里暗藏两个高级坑点，面试和线上排障都极其常见：

- **高危安全漏洞——无脑反射任意 `Origin`**：千万不要图省事不校验白名单，直接写成 `res.setHeader('Access-Control-Allow-Origin', req.headers.origin)` 再配上 `Allow-Credentials: true`！那相当于把 `*` 换了个马甲，任何钓鱼站发来自己的 `Origin` 你都原样批准，等于亲手拆掉了浏览器的同源保护墙。
- **高危缓存串号——漏配 `Vary: Origin`**：还记得上一课 `Net 07` 的 CDN 缓存吗？如果接口前面挂了 CDN，用户先从 `staging.qingfan.com` 请求了一次，CDN 把带有 `Allow-Origin: https://staging.qingfan.com` 的响应缓存在了边缘节点；紧接着生产站 `shop.qingfan.com` 请求同一个 URL，CDN 把旧响应原样吐出来，生产站用户立刻集体报 CORS 错误！加上 `Vary: Origin` 就能告诉 CDN：请把 `Origin` 也作为缓存键的一部分。

---

## 五、真实工程解决跨域的三大正道（以及为什么淘汰了 JSONP）

在实际项目里，前端工程师遇到跨域绝不是只会跑去喊后端「快给我配一下 CORS」。按照**开发期**与**生产期**的不同架构诉求，工程上主要有三条正道。

### 正道一：服务端 / API 网关规范配置 CORS

最直接、语义最标准的解法，适合**独立域名对外提供 API** 的场景——比如前后端完全拆成两个独立团队维护、小程序/多端共用一个网关域名，或者你在做 Shopify Headless 独立站时，自建前端从浏览器直接调用 Shopify Storefront API。

只要后端或网关按白名单规范配置好 `Allow-Origin`、`Allow-Methods`、`Allow-Headers`、`Allow-Credentials` 以及 `Max-Age`，客户端零改造成本即可通行。

### 正道二：本地开发期代理（Vite `server.proxy` / Webpack DevServer）

本地写代码时，青帆后端测试环境往往不会特意为了你本机的 `localhost:5173` 去改线上网关白名单。这时前端自己就能用 8 行配置优雅搞定——在 `vite.config.js` 里配置开发代理：

```javascript
// vite.config.js
export default {
  server: {
    proxy: {
      // 前端代码里直接请求同源路径：fetch('/api/cart')
      '/api': {
        target: 'https://api.qingfan.com',
        changeOrigin: true, // 把请求头里的 Host 改成目标域名，避免后端虚拟主机拒收
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
};
```

它为什么不报跨域？秘密就藏在第二节的底层真相里：**浏览器请求的是同源的 `http://localhost:5173/api/cart`**，浏览器安检门一看「同协议、同域名、同端口」，直接绿灯放行；随后 Vite 背后的 Node.js 开发服务器再以「**服务端转服务端**」的方式把请求发给 `https://api.qingfan.com`——Node.js 里没有浏览器同源策略，拿回数据再原样交给浏览器！

> 切记：Vite 的 `server.proxy` **只在本地开发阶段生效**！一旦执行 `vite build` 打包上线成静态文件，Vite 开发服务器就不存在了，生产环境必须切到正道一或正道三。

### 正道三：生产期 Nginx / CDN 统一域名反向代理（大厂最爱的终极架构）

在大型电商与高并发站点里，架构师往往会做出一个更狠的决策：**既然跨域麻烦，那干脆让生产环境根本不存在跨域！**

做法是在最外层入口挂一台 Nginx 或 CDN 网关，让静态网页和业务接口**全部挂载在同一个源 `https://shop.qingfan.com` 下**，仅靠路径前缀分流：

```nginx
server {
  listen 443 ssl;
  server_name shop.qingfan.com;

  # 1. 页面与静态资源走前端构建产物
  location / {
    root /var/www/qingfan-web/dist;
    try_files $uri $uri/ /index.html;
  }

  # 2. /api/ 开头的所有请求，由 Nginx 在内网转发给后端 API 集群
  location /api/ {
    proxy_pass https://api-internal.qingfan.com/;
    proxy_set_header Host api-internal.qingfan.com;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
```

统一域名反代带来**三重碾压级收益**：

1. **零 `OPTIONS` 预检延迟**：彻底变为同源请求，浏览器连预检包都省了，首屏接口直接省下一个完整 RTT 往返！
2. **彻底告别第三方 Cookie 限制**：现代浏览器（Safari ITP、Chrome 隐私策略）对跨站第三方 Cookie 限制越来越严苛，同源架构下登录态 Cookie 天然是一方 Cookie，稳如磐石。
3. **隐藏真实后端拓扑**：外网只能看到统一入口域名，内网微服务拆分、扩缩容对浏览器完全透明。

### 顺带考古：面试偶尔会问的 JSONP（现代已彻底淘汰）

在早年 IE6/7/8 还不认识 CORS 的洪荒时代，前辈们发明了一种极其聪明的「钻空子」土办法——**JSONP**（JSON with Padding）。它利用 `<script src="...">` 标签不受同源策略限制的特性，前端先在全局定义一个回调函数 `window.handleCart = (data) => { ... }`，再动态插入 `<script src="https://api.qingfan.com/cart?callback=handleCart">`，后端拼出一段可执行 JS 代码 `handleCart({"total": 258})` 返回给浏览器立刻执行。

为什么现代工程已经彻底淘汰 JSONP？因为它有三大硬伤：**只能发 `GET` 请求**（发不了 JSON `POST`/`PUT`/`DELETE`）、**无法获取 HTTP 状态码与精准错误处理**，而且直接执行外部脚本极易引爆 **XSS 注入攻击**。如今了解原理即可，生产项目请一律使用 CORS 或反向代理。

### 工程跨域方案选型速查表

| 方案 | 生效阶段 | 是否需要改后端 | 是否产生 `OPTIONS` 预检 | 最推荐适用场景 |
| :--- | :--- | :--- | :--- | :--- |
| **服务端规范配 CORS** | 开发 + 生产 | 需要 | 非简单请求有（可用 `Max-Age` 缓存） | 开放平台 API、多端独立域、Headless 架构调第三方 API |
| **Vite / Webpack 代理** | 仅本地开发 | 不需要 | 无（浏览器视角同源） | 前端本地联调测试/线上接口，零成本提效 |
| **Nginx / CDN 同域反代** | 生产环境 | 运维/网关层配 | **无**（彻底变同源） | 绝大多数自有业务站点、追求极致首屏延迟的大型电商 |
| **JSONP**（历史方案） | 已淘汰 | 需要特制接口 | 无 | 仅限维护古董级老系统，现代项目严禁新写 |

---

## 六、本课核心地图与下一课预告

学完这一课，以后再在控制台看到 `blocked by CORS policy`，你再也不会慌乱瞎猜，脑子里会瞬间弹出这张精准排障地图：

- **同源三要素**：协议 + 域名 + 端口完全一致（切记 `localhost` 与 `127.0.0.1` 也是跨域）。
- **SOP 底层真相**：同源策略是**浏览器的贴身保镖**，不是服务器限制；Postman 不报跨域，且简单请求常已抵达后端，只是响应被浏览器安检门截停。
- **CORS 双通道**：日常用的 `application/json`、`Authorization` 与 `PUT`/`DELETE` 全是非简单请求，必然触发 `OPTIONS` 预检；用好 `Access-Control-Max-Age` 缓存预检结果能直接减半网络延迟。
- **凭证铁律**：前端开启 `credentials: 'include'` 时，后端必须 `Allow-Credentials: true` 且 `Allow-Origin` **绝不能写 `*`**（必须白名单精确回写 + `Vary: Origin`）。
- **三大工程正道**：开发期用 Vite 代理提效，独立 API 配规范 CORS，自有生产站优先 Nginx/CDN 统一域名反代彻底消灭跨域。

现在立刻去下方的「**CORS 跨源安检门模拟器**」亲手做三次实验：
1. 对比 `text/plain` 与 `application/json`，亲眼看清浏览器何时直发、何时先派 `OPTIONS` 侦察兵；
2. 勾选 `credentials: 'include'` 并把后端设为 `*`，亲手复现一次经典的 Chrome 控制台红字翻车；
3. 点一下「一键自动配置正确后端 CORS 头」，观察绿灯放行，再连续发起两次请求体验 `Access-Control-Max-Age` 预检缓存直接省掉 `OPTIONS` 的爽快感！

这一课我们反复提到了「跨域携带 Cookie 凭证」——可别忘了我们在 `Net 04` 说过，HTTP 协议天生是**无状态、脸盲的**。那青帆商城究竟是靠什么机制把成千上万个访客区分开、记住你已经登录了账号？下一课 `Net 09 · HTTP 状态管理与身份认证：Cookie、Session、Token 与 JWT`，我们彻底打通 Web 登录体系的任督二脉！

### 权威延伸参考

- [MDN Web Docs · 跨源资源共享（CORS）权威指南](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Guides/CORS)
- [WHATWG Fetch Standard · CORS Protocol 官方规范](https://fetch.spec.whatwg.org/#http-cors-protocol)
