import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const preferredPort = Number(process.env.PORT || 7765);
const host = process.env.HOST || "127.0.0.1";

const DEFAULT_APP = "alipaymini";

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

const STATUS_TEXT = {
  0: "等待扫码",
  1: "已扫码，请在手机上确认",
  2: "登录成功，正在获取 Cookie",
  "-1": "二维码已失效",
  "-2": "已取消登录"
};

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(body);
}

function sendError(res, status, message, detail) {
  sendJson(res, status, { ok: false, message, detail });
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  const body = Buffer.concat(chunks).toString("utf8");
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("请求体不是有效 JSON");
  }
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "user-agent": "Mozilla/5.0 115-cookie-qr/1.0",
      accept: "application/json, text/plain, */*",
      ...(options.headers || {})
    }
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`115 接口返回 HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`115 接口返回的不是 JSON: ${text.slice(0, 200)}`);
  }
}

function normalizeApp(app) {
  return typeof app === "string" && APPS[app] ? app : DEFAULT_APP;
}

function buildCookieText(cookie = {}) {
  return ["UID", "CID", "SEID", "KID"]
    .filter((key) => cookie[key])
    .map((key) => `${key}=${cookie[key]}`)
    .join("; ");
}

function buildCookieJson(cookie = {}) {
  const now = Math.floor(Date.now() / 1000);
  const domains = ["115.com", ".115.com"];
  const keys = ["UID", "CID", "SEID", "KID"].filter((key) => cookie[key]);

  return domains.flatMap((domain) =>
    keys.map((name) => ({
      domain,
      expirationDate: now + 3600 * 24 * 365,
      hostOnly: !domain.startsWith("."),
      httpOnly: name === "SEID",
      name,
      path: "/",
      sameSite: "unspecified",
      secure: true,
      session: false,
      storeId: "0",
      value: cookie[name]
    }))
  );
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/apps") {
    sendJson(res, 200, { ok: true, apps: APPS, defaultApp: DEFAULT_APP });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/qrcode/start") {
    const body = await readJson(req);
    const app = normalizeApp(body.app);
    const tokenUrl = `https://qrcodeapi.115.com/api/1.0/${encodeURIComponent(app)}/1.0/token/`;
    const data = await fetchJson(tokenUrl);
    const token = data?.data || {};
    if (!token.uid || !token.time || !token.sign) {
      sendError(res, 502, "115 没有返回完整二维码 token", data);
      return;
    }
    sendJson(res, 200, {
      ok: true,
      app,
      appName: APPS[app],
      uid: token.uid,
      time: token.time,
      sign: token.sign,
      qrcodeUrl: `/api/qrcode-image?uid=${encodeURIComponent(token.uid)}`
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/qrcode-image") {
    const uid = url.searchParams.get("uid");
    if (!uid) {
      sendError(res, 400, "缺少 uid");
      return;
    }

    const imageUrl = `https://qrcodeapi.115.com/api/1.0/web/1.0/qrcode?uid=${encodeURIComponent(uid)}`;
    const response = await fetch(imageUrl, {
      headers: { "user-agent": "Mozilla/5.0 115-cookie-qr/1.0" }
    });
    if (!response.ok) {
      sendError(res, 502, `二维码图片获取失败：HTTP ${response.status}`);
      return;
    }

    const image = Buffer.from(await response.arrayBuffer());
    res.writeHead(200, {
      "content-type": response.headers.get("content-type") || "image/png",
      "cache-control": "no-store"
    });
    res.end(image);
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/qrcode/status") {
    const uid = url.searchParams.get("uid");
    const time = url.searchParams.get("time");
    const sign = url.searchParams.get("sign");
    if (!uid || !time || !sign) {
      sendError(res, 400, "缺少 uid/time/sign");
      return;
    }

    const statusUrl = new URL("https://qrcodeapi.115.com/get/status/");
    statusUrl.searchParams.set("uid", uid);
    statusUrl.searchParams.set("time", time);
    statusUrl.searchParams.set("sign", sign);
    const data = await fetchJson(statusUrl);
    const status = Number(data?.data?.status ?? data?.status);
    sendJson(res, 200, {
      ok: true,
      status,
      text: STATUS_TEXT[status] || "未知状态",
      raw: data
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/qrcode/login") {
    const body = await readJson(req);
    const app = normalizeApp(body.app);
    const uid = typeof body.uid === "string" ? body.uid : "";
    if (!uid) {
      sendError(res, 400, "缺少 uid");
      return;
    }

    const form = new FormData();
    form.set("app", app);
    form.set("account", uid);
    const loginUrl = `https://passportapi.115.com/app/1.0/${encodeURIComponent(app)}/1.0/login/qrcode/`;
    const data = await fetchJson(loginUrl, { method: "POST", body: form });
    const cookie = data?.data?.cookie || {};
    const cookieText = buildCookieText(cookie);
    if (!cookieText) {
      sendError(res, 502, "登录接口没有返回 Cookie", data);
      return;
    }

    sendJson(res, 200, {
      ok: true,
      app,
      appName: APPS[app],
      cookieText,
      cookieJson: buildCookieJson(cookie),
      raw: data
    });
    return;
  }

  sendError(res, 404, "接口不存在");
}

async function serveStatic(res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(publicDir, safePath));

  if (!filePath.startsWith(publicDir)) {
    sendError(res, 403, "禁止访问");
    return;
  }

  try {
    const file = await readFile(filePath);
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "content-type": mimeTypes[ext] || "application/octet-stream",
      "cache-control": "no-store"
    });
    res.end(file);
  } catch {
    sendError(res, 404, "页面不存在");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    await serveStatic(res, url.pathname);
  } catch (error) {
    console.error(error);
    sendError(res, 500, error.message || "服务器内部错误");
  }
});

function listen(port, attemptsLeft = 20) {
  server.once("error", (error) => {
    if (error.code === "EADDRINUSE" && attemptsLeft > 0) {
      listen(port + 1, attemptsLeft - 1);
      return;
    }
    console.error(error);
    process.exit(1);
  });

  server.listen(port, host, () => {
    const address = server.address();
    const displayHost = host === "0.0.0.0" ? "127.0.0.1" : host;
    console.log(`115 扫码 Cookie 工具已启动：http://${displayHost}:${address.port}`);
  });
}

listen(preferredPort);
