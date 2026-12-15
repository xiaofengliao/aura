import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { once } from "node:events";

test("multiple bases, pagination, attachments and video ranges", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "aura-"));
  writeFileSync(
    join(cwd, "config.json"),
    JSON.stringify({
      appId: "mock",
      appSecret: "mock",
      attachmentField: "附件",
      port: 0,
      tableUrls: [
        "https://example.feishu.cn/base/A?table=tbl1",
        "https://example.feishu.cn/base/B?table=tbl2&view=vew1",
      ],
    }),
  );
  writeFileSync(
    join(cwd, "mock.mjs"),
    `
    global.fetch=async (url,opts)=>{
      const {pathname:p,searchParams:q}=new URL(url)
      if(p.includes('/auth/')) return Response.json({code:0,tenant_access_token:'test',expire:7200})
      if(opts.headers.Authorization!=='Bearer test') throw Error('bad token')
      if(p.endsWith('/medias/movie/download') && opts.headers.Range==='bytes=0-1')
        return new Response('ab',{status:206,headers:{'Content-Range':'bytes 0-1/20'}})
      if(!url.startsWith("https://open.feishu.cn/open-apis/")) throw Error("wrong host")
      if(p.endsWith("/records") && q.get("view_id")!=="vew1") throw Error("wrong view")
      const second=q.has('page_token')
      const items=p.endsWith('/tables') ? [{name:'one',table_id:'tbl1'},{name:'two',table_id:'tbl2'}] :
        second ? [{record_id:'b',fields:{附件:[{file_token:'movie',type:'video/mp4',name:'b.mp4'}]}}] :
        [{fields:{}},{record_id:'a',fields:{附件:[{file_token:'pic',type:'image/jpeg',name:'a.jpg'}]}}]
      return Response.json({code:0,data:{items,has_more:p.endsWith('/records')&&!second,page_token:'next'}})
    }
  `,
  );
  const child = spawn(
    process.execPath,
    [
      "--import",
      "./mock.mjs",
      fileURLToPath(new URL("./server.mjs", import.meta.url)),
    ],
    {
      cwd,
      env: { PORT: "0" },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(() => {
    child.kill();
    rmSync(cwd, { recursive: true });
  });
  const [line] = await once(child.stdout, "data");
  const base = "http://127.0.0.1:" + String(line).trim() + "/aura/";
  assert.equal((await fetch(base + "config.json")).status, 404);
  const albums = await (await fetch(base + "api/albums")).json();
  assert.deepEqual(
    albums.map((a) => a.name),
    ["one", "two"],
  );
  const media = await (await fetch(base + "api/media/" + albums[1].id)).json();
  assert.deepEqual(
    media.map((m) => m.video),
    [false, true],
  );
  const r = await fetch(base + media[1].url, {
    headers: { Range: "bytes=0-1" },
  });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 0-1/20");
  assert.equal(r.headers.get("content-type"), "video/mp4");
  assert.equal(await r.text(), "ab");
});

import { sources } from "./sources.mjs";

test("single Nocturne URL, wiki links and legacy bases", () => {
  assert.deepEqual(
    sources({ tableUrl: "https://example.feishu.cn/wiki/Doc1?table=tblABC" }),
    [{ wiki: "Doc1", tables: ["tblABC"], view: null }],
  );
  const bases = [{ app_token: "A" }];
  assert.deepEqual(sources({ bases }), bases);
  assert.throws(
    () => sources({ tableUrls: ["https://example.feishu.cn/base/A"] }),
    /table 参数/,
  );
});
