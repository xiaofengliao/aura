# Aura · iPhone 网页相册

Node.js 22 或 24，无需 npm install。在仓库根目录运行。

```sh
node server.mjs --demo
```

打开本机 http://127.0.0.1:3011/aura/ 。演示模式只使用 demo 中的生成样片，各相册复用同一组样片。运行 `node --test` 验证模拟飞书接口。

<img src="preview.png" width="320" alt="手机相册演示">

上方四列，可切换五列。下方相册列表可独立滚动和展开。点缩略图查看原件，左右滑动切换，下滑关闭。右上角刷新重新读取飞书。

## 与夜音共用 daer-lxf.cc

夜音继续用 /videos/ 和 3010。Aura 用 /aura/ 和 3011。Caddy 将请求转给本机 Node，Node 直接通过 HTTPS 访问 open.feishu.cn。不需要另配 8788。

### 1. 配置飞书

在服务器项目目录执行，已有 config.json 时请直接编辑并保留已有数据。

```sh
cd /data/code/js/aura
cp -n config.example.json config.json
chmod 600 config.json
nano config.json
```

- appId 和 appSecret 可沿用夜音的企业自建应用凭据。请确保应用有读取多维表格、下载附件的权限，并将它添加到每个相册 Base。知识库链接还需要读取对应节点的权限。
- tableUrls 填入照片数据表的完整链接，每行一个字符串，以英文逗号分隔，最后一项不加逗号。每个链接必须带 table 参数，可以来自同一个或不同的 Base。按链接顺序显示飞书表名。保留 view 参数会按指定视图读取，删除 &view=... 可读取整表。视图筛选不能代替权限控制。
- 只有一张表时也可将 tableUrls 数组换成夜音格式的 tableUrl 字符串。无需 playTableId。attachmentField 默认为「附件」，每条记录取第一个文件。
- 旧版 bases 和 field 仍可用。环境变量 FEISHU_APP_ID、FEISHU_APP_SECRET、PORT 优先于文件。修改配置后重启应用。不要提交 config.json。
- 请使用单个 Node 进程，重启后刷新页面重建附件索引。图片按需加载原图，视频透传 Range，建议 JPEG 和 H.264/AAC MP4。

### 2. 启动与检查

```sh
node server.js
```

另开终端检查。预期返回相册名称列表。若返回 502，请看 Node 日志并检查链接及应用权限。长期运行可沿用夜音的进程管理方式，工作目录设为 /data/code/js/aura。

```sh
curl -i http://127.0.0.1:3011/aura/api/albums
```

### 3. 添加 Caddy 路由

使用 Caddy 2.8+。执行 `caddy hash-password` 输入新相册密码。将 [Caddyfile.example](Caddyfile.example) 片段复制到 /etc/caddy/Caddyfile 中 daer-lxf.cc 的大括号内，放在最终返回 404 的 handle 之前。用生成的完整哈希替换 REPLACE_WITH_HASH。保留其他路由。不要把飞书密钥用作访问密码。

```sh
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

访问 https://daer-lxf.cc/aura/ ，用户名 daer。未登录应返回 401。所有登录者都能看到配置的相册。
