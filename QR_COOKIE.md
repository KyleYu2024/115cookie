# 115 扫码获取 Cookie 流程

本文整理自 `115不大助手` 用户脚本里“扫码获取 Cookie”的核心逻辑，只保留生成二维码、轮询扫码状态、登录换取 Cookie 这几步。

## 整体流程

1. 选择一个客户端类型 `app`。
2. 请求二维码 token，得到 `uid`、`time`、`sign`。
3. 使用 `uid` 生成二维码图片。
4. 前端或后端定时轮询二维码状态。
5. 当状态为 `2` 时，调用登录接口。
6. 从登录接口返回值里取出 `UID`、`CID`、`SEID`、`KID`，拼成 Cookie 字符串。

## 客户端类型

脚本里支持的 `app` 值如下：

```js
const APPS = {
  web: "网页版",
  android: "115生活(Android端)",
  "115android": "115(Android端)",
  ios: "115生活(iOS端)",
  "115ipad": "115(iPad端)",
  tv: "115网盘(Android电视端)",
  alipaymini: "115生活(支付宝小程序)",
  wechatmini: "115生活(微信小程序)",
  qandroid: "115管理(Android端)",
  "115ios": "115(iOS端)",
  harmony: "115生活(鸿蒙端)",
  ipad: "115生活(iPad端)",
  qios: "115管理(iOS端)",
  qipad: "115管理(iPad端)",
  linux: "115网盘(Linux端)",
  mac: "115网盘(macOS端)",
  windows: "115网盘(Windows端)"
};
```

脚本默认使用：

```js
const defaultApp = "alipaymini";
```

## 1. 获取二维码 Token

请求：

```http
GET https://qrcodeapi.115.com/api/1.0/{app}/1.0/token/
```

示例：

```js
async function getQrcodeToken(app = "alipaymini") {
  const response = await fetch(`https://qrcodeapi.115.com/api/1.0/${app}/1.0/token/`);
  const data = await response.json();
  return data.data;
}
```

需要的返回字段：

```js
{
  uid: "...",
  time: "...",
  sign: "..."
}
```

## 2. 获取二维码图片

请求：

```http
GET https://qrcodeapi.115.com/api/1.0/web/1.0/qrcode?uid={uid}
```

注意：原脚本这里固定使用 `web` 路径生成二维码图片，即使登录客户端 `app` 选择的是其他类型。

示例：

```js
function getQrcodeImageUrl(uid) {
  return `https://qrcodeapi.115.com/api/1.0/web/1.0/qrcode?uid=${encodeURIComponent(uid)}`;
}
```

## 3. 轮询二维码状态

请求：

```http
GET https://qrcodeapi.115.com/get/status/?uid={uid}&time={time}&sign={sign}
```

示例：

```js
async function getQrcodeStatus(token) {
  const url = new URL("https://qrcodeapi.115.com/get/status/");
  url.searchParams.set("uid", token.uid);
  url.searchParams.set("time", token.time);
  url.searchParams.set("sign", token.sign);

  const response = await fetch(url);
  const data = await response.json();
  return data.data.status;
}
```

状态含义：

```js
const STATUS_TEXT = {
  0: "等待扫码",
  1: "已扫码",
  2: "登录成功",
  "-1": "已失效",
  "-2": "已取消"
};
```

建议轮询间隔为 `1500ms` 到 `3000ms`。

## 4. 登录并换取 Cookie

当二维码状态为 `2` 时，调用登录接口。

请求：

```http
POST https://passportapi.115.com/app/1.0/{app}/1.0/login/qrcode/
Content-Type: multipart/form-data
```

表单字段：

```text
app={app}
account={uid}
```

示例：

```js
async function loginByQrcode(uid, app = "alipaymini") {
  const form = new FormData();
  form.set("app", app);
  form.set("account", uid);

  const response = await fetch(
    `https://passportapi.115.com/app/1.0/${app}/1.0/login/qrcode/`,
    {
      method: "POST",
      body: form
    }
  );

  const data = await response.json();
  return data.data.cookie;
}
```

## 5. 拼接 Cookie 字符串

登录接口返回的 Cookie 通常在：

```js
data.data.cookie
```

核心字段：

```js
{
  UID: "...",
  CID: "...",
  SEID: "...",
  KID: "..."
}
```

拼接方式：

```js
function buildCookieText(cookie) {
  return ["UID", "CID", "SEID", "KID"]
    .filter((key) => cookie[key])
    .map((key) => `${key}=${cookie[key]}`)
    .join("; ");
}
```

输出示例：

```text
UID=xxx; CID=xxx; SEID=xxx; KID=xxx
```

其中 `KID` 可能不存在，拼接时可以自动跳过。

## 最小完整逻辑

```js
async function get115CookieByQr(app = "alipaymini", onStatus = console.log) {
  const token = await getQrcodeToken(app);
  const qrcodeUrl = getQrcodeImageUrl(token.uid);

  onStatus({ status: 0, text: "等待扫码", qrcodeUrl, token });

  while (true) {
    await new Promise((resolve) => setTimeout(resolve, 2000));

    const status = await getQrcodeStatus(token);
    onStatus({ status, text: STATUS_TEXT[status] || "未知状态", qrcodeUrl, token });

    if (status === 2) {
      const cookie = await loginByQrcode(token.uid, app);
      return buildCookieText(cookie);
    }

    if (status < 0) {
      throw new Error(STATUS_TEXT[status] || "二维码不可用");
    }
  }
}
```

## 前后端实现建议

浏览器直接请求这些接口可能遇到 CORS 限制，所以更稳的做法是：

1. 后端 Node 服务请求 115 接口。
2. 前端请求本地后端接口。
3. 前端只展示二维码、状态和 Cookie。
4. Cookie 只返回到页面，不写入本地文件。

本项目当前的 `server.js` 和 `public/index.html` 就是按这个思路实现的。
