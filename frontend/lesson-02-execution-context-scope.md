# 第 2 课：执行上下文、作用域与作用域链

执行上下文管理一次代码执行的状态，函数每调用一次就会产生新的函数执行上下文，包含参数、局部变量、外部环境引用、`this` 和执行位置。

常见类型：全局、函数、模块和 Eval 执行上下文。

## 调用栈

调用栈遵循后进先出：

```js
function a() { b(); }
function b() { c(); }
function c() { console.log('Hello'); }
a();
```

顺序是全局 → `a` → `b` → `c`，之后反向返回。没有终止条件的递归会产生 `RangeError: Maximum call stack size exceeded`。

## 作用域与词法作用域

作用域决定当前位置可以访问哪些标识符。JavaScript 主要有全局、函数、块级和模块作用域。`let`、`const` 具有块级作用域，`var` 不受普通代码块限制。

JavaScript 根据函数定义位置查找变量，而不是调用位置：

```js
const name = 'Global';
function foo() { console.log(name); }
function bar() { const name = 'Bar'; foo(); }
bar(); // Global
```

词法环境保存当前绑定，并通过 `outer` 引用外部环境。标识符查找从当前环境开始，沿 `outer` 向外查找，这条链就是作用域链。

## 关键区分

- 执行上下文：代码正在怎样运行。
- 作用域：代码在哪里能访问什么。
- 词法环境：保存绑定并连接外部环境。
- 调用栈：管理同步调用的进入和返回。
