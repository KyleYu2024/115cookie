# 115 扫码获取 Cookie

一个最简单的本地 115 扫码 Cookie 获取页面，核心接口来自用户脚本里的二维码登录流程。

## 使用

```bash
npm start
```

打开终端输出的本地地址，例如：

```text
http://127.0.0.1:7765
```

选择客户端，生成二维码，用 115 App 扫码并确认后，页面会显示 Cookie 字符串和 Cookie JSON。目前客户端清单和 `QR_COOKIE.md` 保持一致。

## 说明

- Cookie 只返回到浏览器页面，不会写入本地文件。
- 支持 `QR_COOKIE.md` 中列出的全部客户端类型，默认客户端是 `115生活(支付宝小程序)`，和原脚本保持一致。
- Cookie 等同于登录凭据，不要发给不可信的人。

## Docker x86/amd64

构建 x86_64/amd64 镜像：

```bash
docker buildx build --platform linux/amd64 -t 115-cookie-qr:amd64 --load .
```

运行：

```bash
docker run --platform linux/amd64 --rm -p 7765:7765 115-cookie-qr:amd64
```

也可以用 Compose：

```bash
docker compose up --build
```
