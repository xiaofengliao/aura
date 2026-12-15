const $ = (s) => document.querySelector(s);
const grid = $("main"),
  nav = $("nav"),
  viewer = $("dialog"),
  stage = $("article");
let selected,
  items = [],
  index = 0,
  revision = 0;

async function get(path) {
  const r = await fetch("api/" + path);
  if (!r.ok) throw Error("加载失败");
  return r.json();
}
function message(parent, text) {
  const p = document.createElement("p");
  p.textContent = text;
  parent.replaceChildren(p);
}
const lazyVideo = new IntersectionObserver((entries) => {
  for (const { target: v, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    v.src = v.dataset.url + "#t=0.1";
    lazyVideo.unobserve(v);
  }
});
function tile(item, i) {
  const button = document.createElement("button");
  button.setAttribute("aria-label", item.name || "附件 " + (i + 1));
  const media = document.createElement(item.video ? "video" : "img");
  button.append(media);
  media.onerror = () => {
    button.textContent = item.video ? "▶ 视频" : "加载失败";
  };
  if (item.video) {
    const badge = document.createElement("b");
    badge.textContent = "▶";
    button.append(badge);
    media.muted = true;
    media.playsInline = true;
    media.preload = "metadata";
    media.onloadedmetadata = () => {
      const t = Math.floor(media.duration);
      if (Number.isFinite(t))
        badge.textContent =
          "▶ " + Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
    };
    media.dataset.url = item.url;
    lazyVideo.observe(media);
  } else {
    media.loading = "lazy";
    media.alt = "";
    media.src = item.url;
  }
  button.onclick = () => show(i);
  return button;
}
async function select(album) {
  const rev = ++revision;
  selected = album.id;
  $("footer").classList.remove("expanded");
  $("h1").textContent = album.name;
  $("#count").textContent = "";
  for (const b of nav.children)
    b.setAttribute("aria-current", b.dataset.id === selected);
  lazyVideo.disconnect();
  message(grid, "正在加载…");
  grid.scrollTop = 0;
  try {
    const data = await get("media/" + selected);
    if (rev !== revision) return;
    items = data;
    const videos = items.filter((x) => x.video).length;
    $("#count").textContent =
      items.length - videos + " 张照片 · " + videos + " 个视频";
    if (!items.length) return message(grid, "暂无照片或视频");
    grid.replaceChildren(...items.map(tile));
  } catch {
    if (rev === revision) message(grid, "读取失败，请点击右上角刷新");
  }
}
async function refresh() {
  const rev = ++revision;
  nav.replaceChildren();
  $("#total").textContent = $("#count").textContent = $("h1").textContent = "";
  message(grid, "正在加载…");
  try {
    const albums = await get("albums");
    if (rev !== revision) return;
    $("#total").textContent = albums.length;
    if (!albums.length) return message(grid, "未找到数据表，请检查配置");
    for (const a of albums) {
      const b = document.createElement("button");
      b.dataset.id = a.id;
      b.innerHTML =
        '<svg viewBox="0 0 24 24"><path d="M2 7V5q0-2 2-2h5l3 3h8q2 0 2 2H2Z" opacity=".6"/><rect x="2" y="9" width="20" height="12" rx="2"/></svg><span></span>';
      b.lastChild.textContent = a.name;
      b.onclick = () => select(a);
      nav.append(b);
    }
    select(albums.find((a) => a.id === selected) || albums[0]);
    $("[aria-current=true]").scrollIntoView({ block: "nearest" });
  } catch {
    if (rev === revision) message(grid, "相册读取失败，请点击右上角刷新");
  }
}
function show(i) {
  if (!items[i]) return;
  index = i;
  const item = items[i];
  const el = document.createElement(item.video ? "video" : "img");
  if (item.video) {
    el.controls = true;
    el.playsInline = true;
  } else el.alt = item.name;
  el.onerror = () => {
    if (stage.contains(el)) message(stage, "无法加载，请检查文件格式或权限");
  };
  el.src = item.url;
  stage.replaceChildren(el);
  $("dialog span").textContent = i + 1 + " / " + items.length;
  $("aside small").textContent = item.name;
  $("#prev").disabled = i === 0;
  $("#next").disabled = i === items.length - 1;
  if (!viewer.open) viewer.showModal();
  if (item.video) el.play().catch(() => {});
}
let start;
stage.ontouchstart = (e) => {
  start = e.touches.length === 1 ? e.touches[0] : null;
};
stage.ontouchend = (e) => {
  if (!start || window.visualViewport?.scale > 1) return;
  const dx = e.changedTouches[0].clientX - start.clientX,
    dy = e.changedTouches[0].clientY - start.clientY;
  if (Math.abs(dx) > Math.max(55, Math.abs(dy) * 1.5))
    show(index - Math.sign(dx));
  else if (dy > 100 && Math.abs(dx) < 50) viewer.close();
};
$("#close").onclick = () => viewer.close();
viewer.onclose = () => stage.replaceChildren();
$("#prev").onclick = () => show(index - 1);
$("#next").onclick = () => show(index + 1);
$("#density").onclick = () => grid.classList.toggle("dense");
$("#toggle").onclick = () => $("footer").classList.toggle("expanded");
$("#refresh").onclick = refresh;
refresh();
