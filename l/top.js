/* サイトのトップ（../index.html）と規則集のトップ（../r/index.html）　top.js 1.8.0　sympos㈱
   ・上の帯の検索窓・お気に入り・履歴・音声入力などは、法令集と共通の部品（bar.js）
   ・サイトのトップは、規則集のトップだったころのリンク（?q=語、#c0 など）を、規則集のトップへ送る
   ・規則集のトップは、並べ方を法令集のトップにそろえる（データは変えず、開いたときに見せ方だけを変える） */
"use strict";
(function () {
  var PRE = (document.currentScript.getAttribute("src") || "").replace(/l\/top\.js.*$/, "");   // サイトのトップから見た位置：""　規則集のトップから："../"
  var RULES = PRE !== "";
  if (!RULES && (/[?&]q=/.test(location.search) || /^#(?:c\d+|ft?)$/.test(location.hash))) {
    location.replace("r/index.html" + location.search + location.hash);
    return;
  }
  var MAX = 8, secs = null;
  function lawUrl(id, art, p) { return PRE + "l/index.html" + JSABar.hash(id, art, p); }
  var bar = JSABar({
    kind: RULES ? "r" : "",
    root: PRE,
    lawUrl: lawUrl,
    go: function (law, parsed) { location.href = law.rule ? bar.Rules.url(law.code, parsed.art, parsed.paragraph, parsed.words) : lawUrl(law.id, parsed.art, parsed.paragraph) + JSABar.words(parsed.words); },
    changed: function () { draw(); }
  });
  var $ = bar.$, el = bar.el, btn = bar.btn, tray = $("tray");
  function recentRows(list, max) { bar.getRecent().slice(0, max).forEach(function (s) { bar.recentRow(list, s, draw); }); }
  var KEEP = "この端末のブラウザーにだけ残ります。";
  var FAV0 = "まだ登録がありません。法令・規則を開き、名前の下の「☆ お気に入りに登録」を押すと、ここに並びます。";
  var REC0 = "まだ履歴はありません。検索すると、ここに残ります。";

  /* ---------- サイトのトップ：お気に入りと履歴の欄 ---------- */
  function drawEntry() {
    var f = bar.getFavs().length, r = bar.getRecent().length;
    $("fav-rows").replaceChildren(); bar.favLaws($("fav-rows"), MAX);
    $("fav-n").textContent = f ? f + "件" : ""; $("fav-note").textContent = f ? KEEP : FAV0; $("fav-all").hidden = f <= MAX;
    $("recent-rows").replaceChildren(); recentRows($("recent-rows"), MAX);
    $("recent-n").textContent = r ? r + "件" : ""; $("recent-note").textContent = r ? KEEP : REC0; $("recent-all").hidden = r <= MAX;
  }

  /* ---------- 規則集のトップ：法令集のトップと同じ並べ方 ---------- */
  function setupRules() {
    var ex = el(null, "div", "ex"), filter = document.querySelector(".filter"), panel = $("ft-panel") || filter;
    el(ex, "span", "hint", "入れ方の例");
    ["民訴規則53条", "民執規則21条", "民保規則13条", "刑訴規則217条の2", "民訴規則 送達"].forEach(function (s) { btn(ex, "btn", s, function () { bar.input.value = s; bar.search(s); }, s + " を検索"); });
    filter.after(ex);
    secs = { fav: el(null, "section", "cat"), recent: el(null, "section", "cat") };
    (panel === filter ? ex : panel).after(secs.fav, secs.recent);
    secs.fav.id = "fav"; secs.recent.id = "recent";
    // 一覧の1行：「100 ／ 平成8年…規則第5号 ／ 令和8年5月21日施行 ／ 366条」のうち、施行日と条数だけを見せる（番号は、名前に触れると出る。しぼり込みには今までどおり使える）
    document.querySelectorAll(".rules>li>.meta").forEach(function (m) {
      var all = m.textContent, p = all.split("　／　"), short = p.slice(1).filter(function (s) { return /施行$|^\d+条$/.test(s); });
      if (p.length < 2) return;
      if (!short.length) short = [p[1]];
      var keep = el(null, "span", "full"), name = m.parentNode.querySelector(".name");
      while (m.firstChild) keep.appendChild(m.firstChild);
      m.append(keep); el(m, "span", null, short.join("　／　"));
      if (name) name.title = all;
    });
    bar.setting("numeral", "numeral"); bar.setting("omit", "omit");
  }
  function drawRules() {
    var nav = document.querySelector(".catnav");
    nav.querySelectorAll(".mine").forEach(function (a) { a.remove(); });
    [["fav", "お気に入り", bar.getFavs().length, bar.favLaws, KEEP], ["recent", "履歴", bar.getRecent().length, recentRows, "直近の検索です（最大30件。" + KEEP.slice(0, -1) + "）。"]].forEach(function (x) {
      var s = secs[x[0]], h, a;
      s.replaceChildren(); s.hidden = !x[2];
      if (!x[2]) return;
      h = el(s, "h2", null, x[1]); el(h, "span", "count", x[2] + "件");
      el(s, "p", "note", x[4]); x[3](el(s, "div", "picks"), 500);
      a = el(null, "a", "mine", x[1]); if (x[0] === "fav") nav.prepend(a); else nav.append(a); a.href = "#" + x[0]; el(a, "span", null, String(x[2]));
    });
  }
  function draw() { if (RULES) drawRules(); else drawEntry(); }
  // 一覧の見出しの位置合わせに使う帯の高さ（開いている欄は含めない）
  function measure() { document.documentElement.style.setProperty("--top", $("top").offsetHeight - (tray.hidden ? 0 : tray.offsetHeight) + "px"); }

  if (RULES) setupRules();
  else [["fav-all", "b-fav"], ["recent-all", "b-recent"]].forEach(function (x) {   // 「全部を見る」は、このトップの上の帯の欄を開く（法令と規則の両方が出る）
    $(x[0]).addEventListener("click", function (e) { e.preventDefault(); scrollTo(0, 0); if (tray.hidden || $(x[1]).getAttribute("aria-expanded") !== "true") $(x[1]).click(); });
  });
  draw(); measure();
  if (window.ResizeObserver) new ResizeObserver(measure).observe($("top")); else addEventListener("resize", measure);
  // 一覧は後から描くので、# の位置に合わせ直す
  if (/^#(?:fav|recent|about|c\d+)$/.test(location.hash) && $(location.hash.slice(1))) $(location.hash.slice(1)).scrollIntoView({ block: "start" });
})();
