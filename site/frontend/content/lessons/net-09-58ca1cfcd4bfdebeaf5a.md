# Net 09 · Cookie、Session、Token 与 JWT

在 `Net 04` 里我们说过一个让人印象深刻的事实：HTTP 协议天生「**脸盲**」（无状态，Stateless）——服务器处理完你这一秒的请求，下一秒转身就忘了你是谁；而在上一课 `Net 08` 里，我们又打通了跨域请求携带凭证（`credentials: 'include'`）的关卡。

现在把镜头拉回「青帆用品 · 帆布托特包」商品详情页：顾客刚刚输入手机号和验证码登录了青帆商城，接下来她把帆布托特包加入购物车、切换米白色规格、使用满减优惠券、点击提交订单……这一连串操作会发出十几条彼此独立的 HTTP 请求。总不能每点一个按钮，就弹个框让她重新输一次密码吧？

网站究竟是怎么在天生无状态的 HTTP 之上，既稳稳记住「**你是谁**」、又防得住黑客伪造和盗窃的？今天我们就把 Web 身份认证的完整演进路线彻底打通：从经典的 **Cookie + Session**，到现代无状态的 **Token 与 JWT**，再到大厂生产级标配的 **双 Token 无感刷新机制**，最后直面面试与架构选型里的终极灵魂拷问——Token 到底该存 `localStorage` 还是 `HttpOnly Cookie`？

---

## 先分清两个词：认证（AuthN）与鉴权（AuthZ）

在拆解具体技术前，先把新手最容易混为一谈的两个概念用一句话分清：

- **认证**（Authentication，简称 AuthN）：回答「**你是谁**」。比如顾客用手机号加验证码登录，服务器核对无误，确认你是编号 `10086` 的青帆会员「林青帆」。
- **鉴权 / 授权**（Authorization，简称 AuthZ）：回答「**你能干什么**」。确认你是林青帆之后，你的角色是 `customer`（普通顾客），所以你有权提交自己的托特包订单，但 **无权** 调用 `/api/admin/price` 把托特包价格改成 1 元。

无论是 Session 还是 JWT，核心干的都是同一件事：**在首次登录认证通过后，发给客户端一张有时效的临时通行证，让后续每一次 HTTP 请求都能自动证明自己的身份与权限**。只是不同方案里，「这张通行证上写了什么、存在哪儿、怎么验真伪」，设计哲学截然不同。

---

## 经典有状态认证：Cookie + Session（商场储物柜钥匙牌）

理解 Cookie 和 Session 的最佳方式，是想象你去逛一家大型商场，把背包寄存在入口处的智能储物柜：

1. **登录建柜**（创建 Session）：你在登录页提交账号密码，青帆服务器核验通过后，在后端的内存或 **Redis** 里开辟一个小格间（这就是 **Session**），里面存好你的完整身份档案：`{ userId: 10086, name: "林青帆", role: "customer" }`，并给这个格间分配一个超长、毫无规律的随机编号 `sid=qf_9f82a1c4e7b0`。
2. **发放钥匙牌**（下发 Cookie）：服务器并不把你的姓名、角色直接塞给浏览器，而是只在响应头里递出一张小小的「钥匙牌」——`Set-Cookie`：

```http
HTTP/1.1 200 OK
Content-Type: application/json
Set-Cookie: sid=qf_9f82a1c4e7b0; Max-Age=86400; Path=/; HttpOnly; Secure; SameSite=Lax
```

3. **自动亮牌**（携带 Cookie 查 Session）：浏览器拿到 `Set-Cookie` 后，会乖乖把它存进对应域名下的 Cookie 抽屉里。此后只要你访问青帆商城的任何同源接口（如加入购物车、查看订单），**浏览器都会自动在请求头里附上 `Cookie: sid=qf_9f82a1c4e7b0`**。服务器抽出这串编号去 Redis 里一查——哦，8472 号柜里存着林青帆的档案，立刻认出你！

下面这张完整流程图，帮你把 Cookie 与 Session 的端到端协作刻进脑海：

```mermaid
flowchart TD
    A["1. 顾客提交账号密码 POST /api/login"] --> B["2. 青帆服务器校验密码成功"]
    B --> C["3. 在 Redis 创建 Session 档案：存 userId 与 role，生成随机 sid"]
    C --> D["4. 响应头下发 Set-Cookie：sid=qf_9f82...; HttpOnly; Secure; SameSite=Lax"]
    D --> E["5. 浏览器将 Cookie 存入本地安全区域"]
    E --> F["6. 后续下单 POST /api/orders：浏览器自动附带 Cookie 请求头"]
    F --> G["7. 服务器提取 sid 并向 Redis 查询对应 Session"]
    G --> H{"Redis 中 Session 有效且未过期？"}
    H -- "是：身份核验通过" --> I["8. 读取 userId 与 role，放行下单返回 201"]
    H -- "否：已过期或被踢下线" --> J["8. 拦截请求，返回 401 Unauthorized"]
```

### `Set-Cookie` 响应头的四大安全护盾

千万别以为 Cookie 就是一串简单的 `key=value`！高级前端在审查登录接口响应头时，第一眼盯的就是下面这 4 个安全属性：

| 属性 | 核心作用与底层行为 | 漏配后果（真实安全隐患） |
| :--- | :--- | :--- |
| `HttpOnly` | **禁止前端 JavaScript 通过 `document.cookie` 读取该 Cookie**，仅允许浏览器发网络请求时自动携带 | 一旦页面存在 XSS 脚本注入，黑客一行 JS 就能把用户的 `sid` 完整偷走 |
| `Secure` | 强制该 Cookie **仅在 HTTPS 加密通道** 下传输，HTTP 明文请求绝不发送 | 用户连公共 Wi-Fi 访问明文页面时，凭证可能被中间人直接抓包窃取 |
| `SameSite` | 控制跨站请求时是否自动带上 Cookie：可选 `Strict`（严禁跨站携带）、`Lax`（默认值，允许顶层导航链接，拦截跨站 POST 表单与脚本请求）、`None`（允许跨站，但必须搭配 `Secure`） | 恶意第三方网站可诱导用户浏览器偷偷给青帆发转账或下单请求（CSRF 攻击） |
| `Max-Age` / `Expires` | 控制 Cookie 的持久寿命（秒数或截止时间）。若两者都不设，则成为 **会话级 Cookie**，关闭浏览器即自动清除 | 设得过长会扩大终端借用时的盗号风险；设得过短则频繁掉登录 |

### 老手常考细节：「同站 Same-Site」不等于「同源 Same-Origin」！

顺手把 `Net 08` 的同源策略和今天的 `SameSite` 串联起来——这是很多 3 年经验前端都会混淆的细节：

- **同源**（Same-Origin，管 CORS 和 DOM 访问）：要求 **协议 + 完整域名 + 端口** 三个一字不差。所以 `https://shop.qingfan.cn` 请求 `https://api.qingfan.cn` 属于 **跨源**（跨域），必须配 CORS。
- **同站**（Same-Site，管 `SameSite` Cookie 发送）：只看 **协议**（Schemeful Same-Site）与 **注册主域名**（eTLD+1）！所以 `https://shop.qingfan.cn` 和 `https://api.qingfan.cn` 虽然跨了子域名（跨源），但它们共用主域 `qingfan.cn` 和 HTTPS 协议，在 `SameSite=Lax` 眼里依然是 **同站**，配合 CORS 的 `credentials: 'include'` 就能顺畅携带 Cookie，不需要被迫降级成 `SameSite=None`！

### 工程视角：Cookie + Session 的优势与天花板

不要一听「经典」就觉得它过时了！实际上，很多头部银行、企业后台和传统 SSR 电商至今依然首选 Cookie + Session，因为它的优势无可替代：

- **服务端拥有绝对控制权**（一键秒踢人）：发现账号异常、用户修改密码、或者风控系统说「立刻把违规买家踢下线」，后端只需在 Redis 里执行一条 `DEL session:qf_9f82a1c4e7b0`，**下一毫秒** 该用户的所有请求立刻全部失效，干脆利落。
- **网络开销极小**：每次请求只需要传输几十字节的随机 `sid`，敏感用户资料永远安稳地留在服务端内网。

但随着互联网进入微服务和全端时代，它的 **两大工程痛点** 也越来越明显：

1. **有状态带来的集群扩展成本**：如果青帆商城从 1 台服务器扩容到 20 台机器做负载均衡，Session 不能存在单台 Node.js 进程的内存里（否则登录落在 A 机器，下单落在 B 机器，B 机器根本不认识你），必须额外部署高可用的 **Redis 共享集群**，每次请求都多一次内网查库开销。
2. **跨端与跨主域适配别扭**：浏览器有原生的 Cookie 自动管理机制，但 **iOS / Android 原生 App、微信小程序、以及对外开放的第三方 OpenAPI** 并没有浏览器那套 Cookie 罐子；跨主域的微服务架构还要反复折腾 CORS 与浏览器日益收紧的第三方 Cookie 拦截策略。

于是，另一种截然不同的思路登上了历史舞台——**无状态 Token 与 JWT**。

---

## 现代无状态认证：Token 与 JWT（JSON Web Token）深度解剖

还是用生活来打比方：Cookie + Session 像「**商场储物柜钥匙牌**」（钥匙本身没信息，必须回柜台查档案）；而 **JWT** 则像「**盖了防伪钢印的演唱会 VIP 通行证**」——你的姓名、座位区、过期时间直接印在票面上，票尾盖了一枚只有主办方用独家印章（服务器密钥）才能敲出来的防伪钢印。

当你走进任何检票口（任意一台微服务机器），检票员 **不用打电话回总部查花名册**（不查 Redis），只需要现场用密钥核验一下钢印真伪：钢印对得上且没过期，直接放行！这就是所谓的 **无状态认证**（Stateless Authentication）。

### 亲手拆解 JWT 的三段结构：`Header.Payload.Signature`

一个真实的 JWT 长这样——由两个英文句点 `.` 拼接成的三段 Base64URL 字符串（你可以直接在文末的交互实验室里实时拆解它）：

```text
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMDA4NiIsIm5hbWUiOiLmnpfpnZLlhbkiLCJyb2xlIjoiY3VzdG9tZXIiLCJpYXQiOjE3NzE5MDAwMDAsImV4cCI6MTc3MTkwMDkwMH0.8kP2vL9mN4xR7qT1wZ6cB3fH5jD0yS8aE2uG4vK9nM0
```

> **为什么是 Base64URL 而不是普通 Base64？**
> 普通 Base64 编码结果里会出现 `+`、`/` 和末尾补位符 `=`，这几个字符在 URL 查询参数或 HTTP 头部里都有特殊含义。**Base64URL** 只是把 `+` 换成 `-`、把 `/` 换成 `_`、并去掉末尾的 `=`，让整串 Token 可以安安稳稳放进 URL、Cookie 或任何请求头里不出错。

这三段各自扮演什么角色？我们把生成和验签的完整密码学流水线画出来：

```mermaid
flowchart LR
    H["第一段 Header：声明算法 alg 与类型 typ"] --> B1["Base64URL 编码"]
    P["第二段 Payload：存放 uid、role、过期时间 exp"] --> B2["Base64URL 编码"]

    B1 --> Join["用句点拼接：encodedHeader.encodedPayload"]
    B2 --> Join

    Join --> Hash["HMAC-SHA256 哈希签名运算"]
    Secret["服务器绝密密钥 SERVER_SECRET（永不外泄）"] --> Hash

    Hash --> Sig["第三段 Signature：不可伪造的防篡改签名"]
    Join --> Final["最终 JWT：Header.Payload.Signature"]
    Sig --> Final

    Final --> Verify{"服务端收到请求后：用同一 Secret 重算签名并比对"}
    Verify -- "签名完全一致且未过期" --> Pass["放行请求：信任 Payload 中的身份"]
    Verify -- "哪怕改了一个字母" --> Block["签名不匹配：当场拦截返回 401"]
```

逐段看懂它们的内部 JSON：

1. **Header**（头部 · 红色段）：说明「我是哪种令牌、用哪种算法盖章」。
   ```json
   {
     "alg": "HS256",
     "typ": "JWT"
   }
   ```
   这里的 `HS256` 代表对称签名算法 `HMAC-SHA256`（签发和验签共用同一把密钥）；大型微服务体系还常用非对称算法 `RS256`（鉴权中心用 **私钥** 签发，各个业务微服务只拿 **公钥** 验签，连公钥泄露也不怕别人伪造令牌）。
2. **Payload**（载荷 · 紫色段）：真正装业务数据的地方，包含标准声明字段（如 `sub` 用户唯一 ID、`iat` 签发时间戳、`exp` 过期时间戳）和自定义业务字段：
   ```json
   {
     "sub": "10086",
     "name": "林青帆",
     "role": "customer",
     "iat": 1771900000,
     "exp": 1771900900
   }
   ```
3. **Signature**（签名 · 青色段）：把前两段编码后的文本拼在一起，加上只有服务端知道的 `SERVER_SECRET`，丢进 `HMAC-SHA256` 算出的一段防伪指纹：
   ```js
   const signingInput = base64Url(header) + '.' + base64Url(payload);
   const signature = HMAC_SHA256(signingInput, SERVER_SECRET);
   ```

后续客户端发请求时，通常把 JWT 放在标准的 `Authorization` 请求头里（格式为 `Bearer` 加空格再加令牌）：

```http
POST /api/orders HTTP/1.1
Host: api.qingfan.shop
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
Content-Type: application/json
```

### 致命安全红线：Base64 是编码，绝不是加密！

这是前端新手乃至不少工作两年的开发者最容易踩穿的红线，必须用加粗大字敲黑板：

> **JWT 的 Header 和 Payload 只是做了 Base64URL 编码，完全没有任何加密！**

任何拿到这串 JWT 的人，只要打开浏览器控制台敲一行 `atob()`，不到 0.1 秒就能把里面的 JSON 明文看得一清二楚。因此：

- **绝对禁止** 在 JWT Payload 里塞用户密码、身份证号、手机号明文、银行卡号或支付密钥！
- **分清防偷看 vs 防篡改**：JWT 靠第三段 `Signature` 保证的是 **数据完整性**（不可篡改），而不是 **机密性**（不可偷看）。

如果一个黑客截获了自己的普通顾客 JWT，把 Payload 里的 `"role": "customer"` 改成 `"role": "admin"`，再重新 Base64URL 编码拼回去，发给青帆的后台改价接口，会发生什么？

因为他 **没有服务器的 `SERVER_SECRET`**，他算不出改完之后对应的合法 `Signature`！服务器收到这个篡改后的令牌，拿新 `Header.ModifiedPayload` 加上自己的密钥重新算一遍签名，发现跟令牌第三段完全对不上，瞬间拉响红警 `Invalid Signature` 并直接拦截返回 `401`！一会你可以在下方实验室 1 亲手扮演一次黑客，体验这种「毫秒级抓包拦截」的爽感。

### 诚实剖析 JWT 的软肋：没有银弹的工程真相

很多教程把 JWT 吹成「全面吊打 Session 的完美方案」，但真正带过线上项目的资深工程师都知道 JWT 有三大硬伤：

1. **过期前极难主动即时吊销**：因为服务端不存状态，一旦一张有效期 7 天的 JWT 签发出去，哪怕用户立刻点了「退出登录」、改了密码，或者风控系统封禁了这个黄牛账号，只要这 7 天还没到，黑客拿着旧 JWT 依然能一路绿灯刷接口！如果为了支持踢人而给每个请求都去查一遍 Redis 黑名单，那 JWT 引以为傲的「无状态零查库」优势就又打回原形了。
2. **请求头体积膨胀**：Cookie 里的 `sid` 通常只有 32 字节，而塞了一堆权限列表的 JWT 动辄 500 字节甚至几 KB，每次发请求都要重复上传，严重时甚至会触发服务器的 `431 Request Header Fields Too Large`。
3. **算法误配漏洞**：早期部分服务端 JWT 库如果未强制锁定验签算法，攻击者可能把 Header 改成 `{"alg": "none"}` 企图绕过验签。生产环境后端必须 **白名单强制指定允许的算法**（如只认 `HS256` 或 `RS256`）。

那么问题来了：既想要 JWT 的无状态高性能和跨端友好，又怕令牌寿命太长导致被盗或封号后失控——大厂究竟怎么破局？

---

## 大厂生产级标配：短命 Access Token + 长命 Refresh Token 双令牌无感刷新

答案既优雅又务实——把「干活的票」和「续命的票」拆开，做成 **双令牌协同机制**（Dual Token Pattern）：

| 令牌角色 | 典型有效期 | 存放位置与携带方式 | 核心职责与安全考量 |
| :--- | :--- | :--- | :--- |
| **`Access Token`**（访问令牌 · 短命 JWT） | **15 分钟**（甚至 5 分钟） | 内存变量（或短周期凭证），业务请求放在 `Authorization: Bearer ...` | 冲锋陷阵的日常通行证。即便不幸泄露或账号被封，最坏影响窗口也被死死锁在 15 分钟内 |
| **`Refresh Token`**（刷新令牌 · 长命随机串或受控 JWT） | **7 天 ～ 30 天** | 严格锁进 `HttpOnly; Secure; SameSite=Lax; Path=/api/auth/refresh` 的 Cookie 里 | 深居幕后的「换票母本」，**绝不随普通业务请求发送**！只在 Access Token 过期时发往唯一刷新接口；服务端将其存入 Redis，可随时一键吊销 |

### 401 无感刷新（Silent Refresh）的 5 步丝滑闭环

想象一下：林青帆正在青帆商品页仔细对比帆布托特包的米白和深蓝两款配色，不知不觉看了 16 分钟——此时她手里的 `Access Token` 刚刚过期。她终于决定下单，点击了「立即提交订单」。

如果前端不做处理，页面直接弹出「登录已过期，请重新登录」，她刚填好的收货地址和优惠券全白填，大概率气得直接关掉网页！而在大厂级前端架构里，用户全程 **毫无感知**，底层会悄悄跑完下面这 5 步闭环：

1. **第 1 步 · 业务请求撞上 `401`**：前端携带已过期的 `Access Token` 发出 `POST /api/orders`，业务网关验签发现 `exp` 超时，返回 `401 Unauthorized`。
2. **第 2 步 · 响应拦截器接管并暂存现场**：前端统一的请求响应拦截器抓到 `401` 后，**不把报错抛给页面，也不跳转登录页**，而是把这笔失败的下单请求配置先暂存在内存里。
3. **第 3 步 · 静默请求换票接口**：拦截器在后台悄悄发出 `POST /api/auth/refresh`。由于路径精确匹配 `Path=/api/auth/refresh`，浏览器自动带上藏在 `HttpOnly Cookie` 里的长命 `Refresh Token`。
4. **第 4 步 · 验票并签发新令牌**：鉴权中心去 Redis 核验 `Refresh Token` 合法且未被吊销，立刻签发一张全新的 15 分钟 `Access Token` 返回（高安全场景还会开启 **Refresh Token Rotation 轮转机制**——顺手把旧 `Refresh Token` 作废并下发一张新的，一旦检测到旧票被盗用重放，立刻触发风控吊销整个登录会话！）。
5. **第 5 步 · 自动重放原请求，丝滑成功**：拦截器拿到新 `Access Token` 后，更新内存里的令牌，把第 2 步暂存的 `POST /api/orders` 换上新请求头 **自动重新发一遍**，服务器返回 `201 Created`！屏幕上只闪出「下单成功」，顾客根本不知道背后刚刚完成了一次惊心动魄的「空中加油」。

> **资深工程师追问时间**：
> 1. 这套拦截器与自动重放代码，用原生 `fetch` 应该怎么优雅封装？下一课 **`Net 10 · Fetch、XHR 与企业级请求封装`** 我们手把手写出来！
> 2. 如果页面刚打开时 **同时并发发出 5 个接口**，并且都在同一毫秒返回了 `401`，怎么办？千万不能并发打 5 次 `/api/auth/refresh`（开启轮转机制时第 2 个请求会直接触发盗用警报把用户踢下线！）——必须加一把「正在刷新锁」加「待重放请求队列」，这就是 **`Net 14 · 请求并发控制与重试退避`** 要攻克的进阶硬核课题！

---

## 终极安全权衡：Token 存 `localStorage` 还是 `HttpOnly Cookie`？

几乎每一场中高级前端面试，都会在最后抛出这道经典架构题：「拿到的 Token，你存在 `localStorage` 里还是 `HttpOnly Cookie` 里？为什么？」

这道题没有「哪个绝对更好」，它本质上是前端安全里最经典的一场攻防权衡——**XSS**（跨站脚本攻击）vs **CSRF**（跨站请求伪造）：

- **XSS 是什么？** 坏人设法把一段恶意 JavaScript 代码注入到你的网页里执行（比如商品评论区没过滤脚本标签，或引入了被投毒的第三方脚本）。恶意 JS 拥有和你页面脚本 **一模一样的权限**。
- **CSRF 是什么？** 坏人建了一个钓鱼网站 `evil.com`，趁你在青帆商城还没退出登录时，诱骗你点开钓鱼链接，在页面里偷偷往 `qingfan.shop/api/orders` 发请求——利用浏览器「**只要发给这个域名，就会自动带上该域名 Cookie**」的特性，冒充你干坏事。

把所有主流存储方案放在同一张显微镜下横向对比，结论一目了然：

| 存储方案 | 面对 XSS 攻击（恶意 JS 注入） | 面对 CSRF 攻击（钓鱼站借刀杀人） | 跨端与跨域体验 | 工程评价与推荐度 |
| :--- | :--- | :--- | :--- | :--- |
| **`localStorage` / `sessionStorage`** | **高危！** 恶意 JS 一行 `localStorage.getItem('token')` 就能把凭证偷走并永久离线盗用 | **天然免疫**（第三方站点既读不到你域名下的存储，浏览器也不会自动帮你塞进 `Authorization` 头） | **极佳**，手动拼 Header，天然适配多域名与微服务 | 仅适合低敏感度原型或无长效敏感凭据的场景；**切忌存长命 Refresh Token** |
| **`HttpOnly` + `Secure` + `SameSite` Cookie** | **强防御凭据外泄**（恶意 JS 读不到 Cookie 内容，无法把凭证打包偷走；但仍可在当前页直接借壳发请求） | **需配合防御**（浏览器自动附带，必须依靠 `SameSite=Lax/Strict` + CSRF Token 或 `Origin` 校验共同拦截） | 同主域极佳；跨主域需配 CORS 凭证，App 端需额外适配 | **生产级稳健主力**，非常适合单体 Web、SSR 电商及 BFF 架构 |
| **混合黄金方案：内存存 `Access Token` + `HttpOnly Cookie` 存 `Refresh Token`** | **最均衡**：刷新页面即清空内存、不落盘；`Refresh Token` 对 JS 彻底隐身 | **极佳**：业务接口走 `Authorization` 头免疫 CSRF；刷新接口配 `SameSite=Lax` + 专用 `Path` 严防死守 | **兼顾 SPA 灵活性与企业级安全** | **现代大型前后端分离 SPA 与电商系统的黄金标配** |

关于 XSS 的完整防御（CSP、转义、DOMPurify）与 CSRF Token 校验细节，我们会在 **`线路 10 · 前端安全与纵深防御`**（第 02、03、06 课）专门展开攻防实战，这里你已经把最核心的架构判断力稳稳装进口袋了。

---

## 工程选型速查与线上高频踩坑清单

最后送你一份可以直接拿去技术方案评审会上拍板的选型清单，外加 3 个线上真实踩过的大坑：

### 架构选型一句话决策

- **传统 SSR 站点 / 后台管理系统 / 强风控即时踢人业务**：放心选 **Cookie + Session**（Redis 持久化）！结构简单、一键吊销、安全省心，千万别为了「听起来洋气」硬上无状态 JWT。
- **前后端分离 SPA + 移动端 App + 多微服务集群**：选 **双令牌方案**（短命 JWT Access Token + HttpOnly Refresh Token）；如果是高安全金融或大型跨端电商，还可以引入 **BFF 层**（Backend For Frontend）——浏览器和 BFF 之间只认 `HttpOnly Cookie`，BFF 内部再去换 JWT 调下游微服务，把安全与解耦两头全占！

### 线上真实高频踩坑 Top 3

1. **给 JWT 设 30 天有效期还扔进 `localStorage`，出了安全事故束手无策**：没有短命 Access Token + Refresh 机制，用户密码改了、手机丢了，旧 JWT 照样畅行无阻整整一个月。
2. **退出登录只做了前端清本地缓存**：点击「退出」后前端把内存里的 `Access Token` 删掉了，却没调后端 `/api/auth/logout` 去清除和拉黑 `Refresh Token`，导致别人拿着截获的旧 Cookie 一刷新又拿到新令牌。
3. **跨域携带 `HttpOnly Cookie` 踩中 `Net 08` 连环雷**：前端 `fetch` 忘了写 `credentials: 'include'`，或者后端在响应头里顺手写了 `Access-Control-Allow-Origin: *` 与 `Access-Control-Allow-Credentials: true` 冲突，结果登录接口返回 `200` 却死活种不上 Cookie，刷新一下又掉回未登录！

---

## 本课核心地图与下一课预告

学完本课，HTTP 身份认证与鉴权的完整版图已经在你脑中拼合完毕：

- **Cookie + Session**（有状态）：服务端 Redis 存档案，浏览器拿 `HttpOnly; Secure; SameSite` 钥匙牌，**优势是随时一键踢人、数据不外露**，痛点是集群共享存储与跨端适配。
- **Token 与 JWT**（无状态）：`Header.Payload.Signature` 三段结构，服务端用密钥验签即可自证身份；牢记 **Base64 只是编码不是加密**，JWT 保障的是 **防篡改** 而非防偷看，软肋是过期前难以主动吊销。
- **双 Token 无感刷新**：15 分钟短命 `Access Token` 冲锋在前，7 天长命 `HttpOnly Refresh Token` 坐镇幕后，遇 `401` 拦截静默换票并重放请求，兼得安全与丝滑体验。
- **存储安全权衡**：`localStorage` 怕 XSS、`HttpOnly Cookie` 需防 CSRF，现代 SPA 首选「**内存短命 Access Token + HttpOnly Cookie 长命 Refresh Token**」。

别光看文字，立刻去下方的「**JWT 验签解剖台 & 双 Token 无感刷新实验室**」亲手体验两次硬核实验：
- 在 **实验 1** 里，把青帆会员 JWT 的 Payload 亲手从 `"role": "customer"` 篡改成 `"role": "admin"`，点击发起管理接口请求，亲眼见证服务器签名比对瞬间弹出红警拦截！
- 在 **实验 2** 里，点击携带已过期令牌提交青帆帆布托特包订单，单步或自动播放完整的 5 步 `401` 空中加油闭环！

鉴权原理彻底通透之后，下一课我们落回前端每天写得最多、也最容易藏暗坑的业务通信核心——**`Net 10 · Fetch、XHR 与企业级请求封装`**！我们会揭秘让无数人踩坑的头号冷知识：**为什么 `fetch()` 收到 `404` 甚至 `500` 服务器报错时，居然完全不进 `.catch()`**？还会亲手用 `AbortController` 打造超时中止能力，并把今天讲的拦截器与无感刷新真正落成一套企业级请求架构！

### 权威延伸参考

- [MDN Web Docs · 使用 HTTP Cookie](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Guides/Cookies)
- [RFC 7519 · JSON Web Token（JWT）官方标准规范](https://datatracker.ietf.org/doc/html/rfc7519)
