/* お気に入り　fav.js 1.0.11　sympos㈱
   法令集（この l フォルダ）と規則集（../r/番号.html）で共通に使う。
   ・登録できるもの：法令、法令の条、規則、規則の条
   ・登録は、この端末のこのブラウザーにだけ残る（localStorage の jl.fav）。どこにも送らない
   ・残すのは、法令（規則）の番号・条番号・名前・条の見出しだけ。条文の本文と日付・版は残さない
   ・名前と見出しは一覧で見分けるための控え。その法令（規則）を開いたときに、いまの表示に合わせて書き直す
     （書き直したことや、条が見つからないことは、知らせない） */
"use strict";
var JSAFav = (function () {
  var KEY = "jl.fav", MAX = 500, subs = [], known = null;   // known：登録の有無を速く見るための控え
  function clean(x) {
    if (!x || typeof x !== "object") return null;
    var k = x.k === "r" ? "r" : x.k === "l" ? "l" : "", i = String(x.i || ""), a = String(x.a || "");
    if (!k || !(k === "r" ? /^\d{3,6}$/ : /^[A-Za-z0-9]{10,40}$/).test(i) || !/^(?:\d{1,5}(?:_\d{1,4})*)?$/.test(a)) return null;
    return { k: k, i: i, a: a, n: String(x.n || "").slice(0, 300), c: a ? String(x.c || "").slice(0, 200) : "" };
  }
  function idOf(x) { return x.k + ":" + x.i + ":" + x.a; }
  function read() {
    var v, seen = {};
    try { v = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { v = []; }
    return (Array.isArray(v) ? v : []).map(clean).filter(function (x) {
      if (!x || seen[idOf(x)]) return false;
      return (seen[idOf(x)] = true);
    }).slice(0, MAX);
  }
  function write(list) {
    try {
      if (list.length) localStorage.setItem(KEY, JSON.stringify(list)); else localStorage.removeItem(KEY);
      return true;
    } catch (e) { return false; }
  }
  function tell() { known = null; subs.forEach(function (f) { f(); }); }
  function has(x) {
    if (!known) { known = Object.create(null); read().forEach(function (y) { known[idOf(y)] = true; }); }
    return known[idOf(x)] === true;
  }
  // 登録していなければ登録し、していれば外す → "on"／"off"／"full"（上限）／"ng"（このブラウザーが保存できない）
  function toggle(x) {
    x = clean(x);
    if (!x) return "ng";
    var id = idOf(x), list = read(), rest = list.filter(function (y) { return idOf(y) !== id; }), off = rest.length < list.length;
    if (!off && list.length >= MAX) return "full";
    if (!write(off ? rest : list.concat([x]))) return "ng";
    known = null;
    if (has(x) === off) return "ng";
    tell();
    return off ? "off" : "on";
  }
  function clear() { var r = write([]); tell(); return r; }
  // 条番号　"133_2" → "133条の2"
  function artLabel(a) { var p = a.split("_"); return p[0] + "条" + p.slice(1).map(function (n) { return "の" + n; }).join(""); }
  function label(x) { return (x.n || (x.k === "r" ? "規則" : "法令") + x.i) + (x.a ? artLabel(x.a) : ""); }
  function byArt(p, q) {
    var s = p.a ? p.a.split("_") : [], t = q.a ? q.a.split("_") : [], i;
    for (i = 0; i < Math.max(s.length, t.length); i++) if ((+s[i] || 0) !== (+t[i] || 0)) return (+s[i] || 0) - (+t[i] || 0);
    return 0;
  }
  // 一覧の並び：同じ法令（規則）をまとめ（先に登録したものから）、その中は、全体 → 条番号の順
  function sorted() {
    var order = [], groups = {};
    read().forEach(function (x) { var g = x.k + x.i; if (!groups[g]) { groups[g] = []; order.push(g); } groups[g].push(x); });
    return order.reduce(function (out, g) { return out.concat(groups[g].sort(byArt)); }, []);
  }
  // 名前と見出しの控えを、いまの表示に合わせる。caps は 条番号 → 見出し（分からない条は変えない）
  function refresh(k, i, name, caps) {
    var list = read(), ch = false;
    list.forEach(function (x) {
      if (x.k !== k || x.i !== i) return;
      if (name && x.n !== name) { x.n = name; ch = true; }
      if (x.a && typeof caps[x.a] === "string" && x.c !== caps[x.a]) { x.c = caps[x.a]; ch = true; }
    });
    if (ch) write(list);
  }
  var MSG = { on: "お気に入りに登録しました", off: "お気に入りから外しました",
    full: "お気に入りは" + MAX + "件までです。一覧で要らないものを外してください", ng: "登録できません。このブラウザーが、サイトのデータの保存を止めています" };
  // 登録のボタンの見た目（条のボタンは短く、法令・規則全体のボタンは文で）
  function paint(b, x) {
    var on = has(x), name = label(x);
    b.textContent = x.a ? (on ? "★登録" : "☆登録") : (on ? "★ お気に入りに登録済み" : "☆ お気に入りに登録");
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
    b.title = on ? name + "を、お気に入りから外します" : name + "を、お気に入りに登録します（この端末のブラウザーにだけ残ります）";
    b.setAttribute("aria-label", b.title);
  }
  addEventListener("storage", function (e) { if (e.key === KEY || e.key === null) tell(); });   // ほかのタブでの登録
  addEventListener("pageshow", function (e) { if (e.persisted) tell(); });                       // 「戻る」で戻ったとき

  /* ---------- 規則集の規則のページ（../r/番号.html。ページの部品から呼ばれる） ---------- */
  function rulePage(listUrl) {
    var m = /(?:^|\/)(\d{3,6})(?:\.html?)?$/.exec(location.pathname), doc = document.getElementById("doc");
    var h1 = document.querySelector(".doc-head h1"), toast = document.getElementById("toast"), t = 0;
    if (!m || !doc || !h1 || document.getElementById("fav-style")) return;
    var name = h1.textContent.trim(), whole = { k: "r", i: m[1], a: "", n: name, c: "" };
    var st = document.createElement("style");
    st.id = "fav-style";
    st.textContent = ".art-tools .fav.on{visibility:visible;color:#9a5b00}"
      + "@media (min-width:901px){.art-tools .fav{align-self:flex-start;padding-left:0;padding-right:0}}"   // 条名にくっつかないように左へ寄せる
      + ".fav-all{font:inherit;cursor:pointer;background:none;border:1px solid var(--rule);border-radius:2px;color:var(--accent);padding:.05rem .5rem;white-space:nowrap}"
      + ".fav-all:hover{border-color:var(--accent)}.fav-all.on{color:#9a5b00;border-color:#e6c36a;background:#fff4d6}"
      + "@media print{.fav-all{display:none}}";
    document.head.appendChild(st);
    function say(s) { if (!toast) return; toast.textContent = s; toast.classList.add("show"); clearTimeout(t); t = setTimeout(function () { toast.classList.remove("show"); }, 2200); }
    function artOf(art) {
      var k = /^a(\d+(?:-\d+)*)$/.exec(art.id || "");   // 本則の条だけ（附則の条・条のない規則の本文は、条番号で言えないので対象にしない）
      if (!k) return null;
      var c = art.querySelector(".art-head .caption, p.caption");
      return { k: "r", i: m[1], a: k[1].replace(/-/g, "_"), n: name, c: c ? c.textContent.trim() : "" };
    }
    // 検索・表記の切り替えで本文が作り直されるたびに、ボタンを付け直す
    function buttons() {
      var arts = doc.querySelectorAll("article.art"), i, x, tools, b;
      for (i = 0; i < arts.length; i++) {
        tools = arts[i].querySelector(".art-tools"); x = tools && artOf(arts[i]);
        if (!x) continue;
        b = tools.querySelector("button.fav");
        if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "fav"; tools.insertBefore(b, tools.firstChild); }
        b.textContent = "";   // 下の paintAll で書く
      }
    }
    function paintAll() {
      var bs = doc.querySelectorAll(".art-tools .fav"), i, x;
      for (i = 0; i < bs.length; i++) {
        x = artOf(bs[i].closest("article.art"));
        if (bs[i].textContent && bs[i].classList.contains("on") === has(x)) continue;
        paint(bs[i], x);
      }
      paint(all, whole);
      var n = read().length;
      link.textContent = "お気に入り" + (n ? "（" + n + "）" : "");
    }
    var meta = document.querySelector(".doc-head .meta"), all = document.createElement("button"), link = document.createElement("a");
    all.type = "button"; all.className = "fav-all";
    if (meta) { meta.appendChild(document.createTextNode("　／　")); meta.appendChild(all); }
    link.className = "home-link l-fav"; link.href = listUrl; link.title = "お気に入りに登録した法令・規則と条の一覧を開きます（法令集のトップ）";
    var homes = document.querySelectorAll(".crumb-row .home-link"), last = homes[homes.length - 1];
    if (last) { last.parentNode.insertBefore(link, last.nextSibling); last.parentNode.insertBefore(document.createTextNode(" "), link); }
    function flip(x) { var r = toggle(x); say(r === "on" || r === "off" ? label(x) + "：" + MSG[r] : MSG[r]); }
    all.addEventListener("click", function () { flip(whole); });
    doc.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".art-tools .fav") : null;
      if (b) flip(artOf(b.closest("article.art")));
    });
    subs.push(paintAll);
    buttons();
    var caps = {}, arts = doc.querySelectorAll("article.art"), i, x;
    for (i = 0; i < arts.length; i++) { x = artOf(arts[i]); if (x) caps[x.a] = x.c; }
    // 見出しは、原本の表記（漢数字）のときだけ控えに写す（「123」の表示のときは、そのままにする）
    var sw = document.getElementById("numeral");
    refresh("r", m[1], name, sw && sw.getAttribute("aria-pressed") === "true" ? {} : caps);
    paintAll();
    new MutationObserver(function () { buttons(); paintAll(); }).observe(doc, { childList: true });
  }

  return { list: sorted, has: has, toggle: toggle, clear: clear, label: label, paint: paint, refresh: refresh, rulePage: rulePage,
    msg: MSG, max: MAX, onChange: function (f) { subs.push(f); } };
})();
