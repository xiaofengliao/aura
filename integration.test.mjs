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
      bases: [{ app_token: "A" }, { app_token: "B", tables: ["t2"] }],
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
      const second=q.has('page_token')
      const items=p.endsWith('/tables') ? [{name:'one',table_id:'t1'},{name:'two',table_id:'t2'}] :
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
      env: { PORT: "0", FEISHU_APP_ID: "mock", FEISHU_APP_SECRET: "mock" },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  t.after(() => {
    child.kill();
    rmSync(cwd, { recursive: true });
  });
  const [line] = await once(child.stdout, "data");
  const base = "http://127.0.0.1:" + String(line).trim() + "/";
  const albums = await (await fetch(base + "api/albums")).json();
  assert.deepEqual(
    albums.map((a) => a.name),
    ["one", "two", "two"],
  );
  const media = await (await fetch(base + "api/media/" + albums[2].id)).json();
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
