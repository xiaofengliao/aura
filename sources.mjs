// One URL selects one table (and optionally one view).
export function sources(cfg) {
  const links = cfg.tableUrls ?? (cfg.tableUrl ? [cfg.tableUrl] : null);
  if (links === null && Array.isArray(cfg.bases) && cfg.bases.length)
    return cfg.bases;
  if (!Array.isArray(links) || !links.length)
    throw Error("请在 config.json 中填写 tableUrls 链接列表");
  return links.map((link, index) => {
    let url;
    try {
      url = new URL(link);
    } catch {
      url = null;
    }
    const match =
      url && url.pathname.match(/^\/(base|wiki)\/([a-zA-Z0-9]+)\/?$/);
    const table = url && url.searchParams.get("table");
    const view = url && url.searchParams.get("view");
    if (
      !match ||
      url.protocol !== "https:" ||
      !/^tbl[a-zA-Z0-9]+$/.test(table || "") ||
      (view && !/^vew[a-zA-Z0-9]+$/.test(view))
    )
      throw Error(
        "第 " +
          (index + 1) +
          " 个链接无效，请复制带 table 参数的飞书数据表链接",
      );
    return {
      ...(match[1] === "wiki" ? { wiki: match[2] } : { app_token: match[2] }),
      tables: [table],
      view,
    };
  });
}
