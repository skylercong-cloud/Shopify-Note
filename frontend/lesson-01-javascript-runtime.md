# 第 1 课：JavaScript 运行机制概览

## 学习目标

- 理解 JavaScript 源代码从输入到执行的大致流程。
- 区分 ECMAScript、JavaScript 引擎、运行时环境。

## 核心模型

`源代码 → 词法分析 → 语法分析 → AST → 字节码/机器码 → 执行`

ECMAScript 是规范，V8 等是引擎，浏览器提供 DOM、BOM、Fetch 和定时器等宿主 API。

```js
const price = 100;
const quantity = 2;
console.log(price * quantity);
```

引擎负责语法和运算，`console` 则由宿主环境提供。解释器负责快速开始执行，JIT 会依据运行数据优化热点代码。

## 结论

1. 规范、引擎、运行时环境不是同一个概念。
2. JavaScript 代码会经历解析、编译和执行。
3. 后续的执行上下文、作用域、闭包和事件循环都建立在这个执行模型之上。
