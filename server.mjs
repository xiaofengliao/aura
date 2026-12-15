import { createServer } from "node:http";
import { readFileSync, createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { sources } from "./sources.mjs";

const demo = process.argv.includes("--demo");
function loadConfig() {
  try {
    return JSON.parse(
      readFileSync("config.json", "utf8").replace(/^\uFEFF/, ""),
    );
  } catch {
    throw Error(
      "请复制 config.example.json 为 config.json，并检查 JSON 格式和读取权限",
    );
  }
}
const cfg = demo ? {} : loadConfig();
const app_id = process.env.FEISHU_APP_ID || cfg.appId;
const app_secret = process.env.FEISHU_APP_SECRET || cfg.appSecret;
if (!demo && (!app_id || !app_secret || app_secret === "xxx"))
  throw Error("请在 config.json 填写 appId 和 appSecret");
const bases = demo ? [] : sources(cfg);
const root = "https://open.feishu.cn/open-apis";
let token,
  expires = 0,
  pending;
async function json(response) {
  const body = await response.json();
  if (!response.ok || body.code !== 0) throw Error("Feishu code " + body.code);
  return body;
}
async function auth() {
  if (Date.now() < expires) return token;
  pending ??= fetch(root + "/auth/v3/tenant_access_token/internal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id, app_secret }),
    signal: AbortSignal.timeout(15000),
  })
    .then(json)
    .then((body) => {
      expires = Date.now() + (body.expire - 120) * 1000;
      return (token = body.tenant_access_token);
    })
    .finally(() => (pending = null));
  return pending;
}
async function request(path, headers = {}) {
  return fetch(root + path, {
    headers: { ...headers, Authorization: "Bearer " + (await auth()) },
    signal: AbortSignal.timeout(300000),
  });
}
async function list(path, params = {}) {
  const items = [];
  const query = new URLSearchParams({ page_size: 100, ...params });
  while (true) {
    const { data } = await json(await request(path + "?" + query));
    items.push(...(data.items || []));
    if (!data.has_more) return items;
    if (!data.page_token || query.get("page_token") === data.page_token)
      throw Error("Invalid page");
    query.set("page_token", data.page_token);
  }
}

const tables = new Map(),
  files = new Map();
async function albums() {
  if (demo)
    return [
      "海风与夏日",
      "沿途风景",
      "暮色时分",
      "花与四季",
      "散步日记",
      "山海之间",
    ].map((name, i) => ({ name, id: String(i) }));
  const result = [];
  const catalog = new Map();
  for (const [index, base] of bases.entries()) {
    let token = base.app_token;
    if (base.wiki) {
      const { data } = await json(
        await request("/wiki/v2/spaces/get_node?token=" + base.wiki),
      );
      if (data.node.obj_type !== "bitable")
        throw Error("知识库链接未指向多维表格");
      token = data.node.obj_token;
    }
    const path = "/bitable/v1/apps/" + encodeURIComponent(token) + "/tables";
    if (!catalog.has(path)) catalog.set(path, await list(path));
    const entries = catalog.get(path);
    if (
      base.view !== undefined &&
      !entries.some((t) => base.tables.includes(t.table_id))
    )
      throw Error(
        "找不到第 " + (index + 1) + " 个链接的数据表，请检查链接和权限",
      );
    for (const t of entries) {
      if (base.tables && !base.tables.includes(t.table_id)) continue;
      const id = index + "-" + t.table_id;
      tables.set(id, {
        path: path + "/" + encodeURIComponent(t.table_id) + "/records",
        view: base.view,
      });
      result.push({ id, name: t.name });
    }
  }
  return result;
}
async function media(id) {
  if (demo)
    return Array.from({ length: 16 }, (_, i) => {
      const n = (i + Number(id) * 3) % 16;
      return {
        name: "夏日 " + (n + 1),
        video: n === 5,
        url: n === 5 ? "demo/clip.mp4" : "demo/" + n + ".jpg",
      };
    });
  const field = cfg.attachmentField || cfg.field || "附件";
  const { path, view } = tables.get(id);
  const rows = await list(path, {
    ...(view ? { view_id: view } : {}),
    field_names: JSON.stringify([field]),
  });
  const result = [];
  for (const row of rows) {
    const f = row.fields?.[field]?.[0];
    if (!f?.file_token) continue;
    const video =
      f.type?.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name);
    if (
      !video &&
      !f.type?.startsWith("image/") &&
      !/\.(jpe?g|png|gif|webp|heic|avif)$/i.test(f.name)
    )
      continue;
    const key = id + "-" + row.record_id;
    const extra = new URL(f.tmp_url || f.url || root, root).searchParams.get(
      "extra",
    );
    files.set(key, { token: f.file_token, type: f.type, extra });
    result.push({ name: f.name, video: !!video, url: "api/file/" + key });
  }
  return result;
}

const assets = {
  "/index.html": "text/html; charset=utf-8",
  "/app.js": "text/javascript",
  "/style.css": "text/css",
};
const server = createServer(async (req, res) => {
  const path = req.url
    .split("?")[0]
    .replace(/^\/aura\//, "/")
    .replace(/^\/$/, "/index.html");
  const id = path.split("/").at(-1);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  try {
    if (Object.hasOwn(assets, path)) {
      res.setHeader("Content-Type", assets[path]);
      return res.end(readFileSync("public" + path));
    }
    if (demo && /^\/demo\/(\d{1,2}\.jpg|clip\.mp4)$/.test(path)) {
      const size = statSync("." + path).size;
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
      const start = Number(range?.[1] || 0),
        end = Math.min(size - 1, Number(range?.[2] || size - 1));
      if (start > end) return res.writeHead(416).end();
      if (range)
        res.setHeader(
          "Content-Range",
          "bytes " + start + "-" + end + "/" + size,
        );
      res.writeHead(range ? 206 : 200, {
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Content-Type": path.endsWith("mp4") ? "video/mp4" : "image/jpeg",
      });
      return await pipeline(createReadStream("." + path, { start, end }), res);
    }
    if (
      path === "/api/albums" ||
      (path === "/api/media/" + id && (tables.has(id) || demo))
    ) {
      const data = path === "/api/albums" ? await albums() : await media(id);
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify(data));
    }
    if (path === "/api/file/" + id && files.has(id)) {
      const upstream = await request(
        "/drive/v1/medias/" +
          encodeURIComponent(files.get(id).token) +
          "/download" +
          (files.get(id).extra
            ? "?extra=" + encodeURIComponent(files.get(id).extra)
            : ""),
        req.headers.range ? { Range: req.headers.range } : {},
      );
      if (![200, 206, 416].includes(upstream.status))
        throw Error("Download " + upstream.status);
      for (const h of [
        "content-length",
        "content-range",
        "accept-ranges",
        "content-type",
      ])
        if (upstream.headers.has(h)) res.setHeader(h, upstream.headers.get(h));
      const mime = files.get(id).type;
      if (/^(image|video)\/[a-z0-9.+-]+$/i.test(mime))
        res.setHeader("Content-Type", mime);
      res.writeHead(upstream.status);
      if (!upstream.body) return res.end();
      return await pipeline(Readable.fromWeb(upstream.body), res);
    }
    res.writeHead(404).end();
  } catch (e) {
    if (res.destroyed) return;
    console.error(e.message);
    if (!res.headersSent) res.writeHead(502);
    res.end();
  }
});
server.listen(Number(process.env.PORT || cfg.port || 3011), "127.0.0.1", () =>
  console.log(server.address().port),
);
