# Aura · iPhone 网页相册

Node.js 22 或 24，无需 npm install。在仓库根目录运行。

```sh
node server.mjs --demo
```

打开本机 http://127.0.0.1:8787/ 。演示模式只使用 demo 中的生成样片，各相册复用同一组样片。运行 `node --test` 验证模拟飞书接口。

<img src="preview.png" width="320" alt="手机相册演示">

上方四列，可切换五列。下方相册列表可独立滚动和展开。点缩略图查看原件，左右滑动切换，下滑关闭。右上角刷新重新读取飞书。

## 接入飞书

1. 创建并发布飞书企业自建应用，开通读取多维表格、下载素材所需权限，将应用添加到各 Base 并授予相关数据表和附件的读取权限。
2. 复制 `config.example.json` 为 `config.json`。每个 Base 对应 bases 的一项。使用 /base/ 后的 app_token，知识库链接要先取得实际 Base 的 obj_token。默认列出所有数据表，指定 tables 时只列出这些 table_id（链接 table 参数），每张表以飞书表名显示。field 默认为「附件」。每行只读取首个附件，跳过空行和不支持的文件类型。请确保每个目标表都有该列。
3. 在服务器进程环境设置 FEISHU_APP_ID 和 FEISHU_APP_SECRET。也可写入权限 600 的 .env 文件，每行 KEY=value。不要放进 public 或提交到 Git。
4. 合并 Caddyfile.example 的两个站点到现有 Caddyfile，保留夜音原配置。示例使用独立子域名，替换域名并用 `caddy hash-password` 生成哈希替换占位符。使用 Caddy 2.8+。如果共用域名，可将第一个站点内部两条指令放入现有站点的 `handle_path /aura/*` 块，另加 `redir /aura /aura/`，保留独立的 8788 回环站点。用 `caddy validate --config /etc/caddy/Caddyfile` 检查后重载。
5. 在项目目录执行 `node --env-file=.env server.mjs`，已注入环境变量时直接用 `node server.mjs`。可用 systemd 托管，WorkingDirectory 指向项目目录。正式运行不要带 --demo。

浏览器 → Caddy HTTPS 与密码验证 → Node (127.0.0.1:8787) → Caddy (127.0.0.1:8788) → open.feishu.cn。示例假设三者共用主机网络，两个本地端口都不要对公网开放。登录者可查看所有配置的表。使用单个 Node 进程，重启后刷新页面重建附件映射。飞书令牌仅在服务端使用。

图片按需加载原图，视频使用浏览器原生播放并透传 Range。未做服务端缩略图、转码或高级权限表额外授权。大文件会消耗较多流量，建议使用 JPEG 和 H.264/AAC MP4。上线前请用真机测试实际素材的播放和拖动，并确认未登录时 Caddy 拒绝访问。
