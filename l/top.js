/* サイトのトップ（../index.html）と規則集のトップ（../r/index.html）で共通に使う部品　top.js 1.2.0　sympos㈱
   ・検索窓：入れた語を法令集に渡す（法令も規則も、法令集の検索が開く）。語は # の後ろに付けるので、サイトの置き場には送られない
   ・お気に入り・履歴：法令集と共通の控え（この端末のブラウザーの中）を並べるだけ。新しく残すものはない
   ・音声入力：法令集と同じ部品（voice.js）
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
  var MAX = 8;
  function $(id) { return document.getElementById(id); }
  function el(p, tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (p) p.appendChild(e); return e; }
  function btn(p, cls, text, fn, title) { var b = el(p, "button", cls, text); b.type = "button"; if (title) { b.title = title; b.setAttribute("aria-label", title); } b.addEventListener("click", function () { fn(b); }); return b; }
  function searchUrl(s) { return PRE + "l/index.html#q=" + encodeURIComponent(s); }
  function favUrl(x) { return x.k === "r" ? PRE + "r/" + x.i + ".html" : PRE + "l/index.html#" + x.i; }
  var input = $("jump-q"), tray = $("tray"), mode = "", stop = null;

  /* ---------- 検索窓 ---------- */
  $("jump").addEventListener("submit", function (e) {
    e.preventDefault();
    var s = input.value.trim().slice(0, 300);
    if (s) location.href = searchUrl(s); else input.focus();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && mode) { closeTray(); return; }
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || /^(?:INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault(); input.focus();
  });

  /* ---------- 履歴の控え（書くのは法令集。ここでは並べる・消すだけ） ---------- */
  function getRecent() {
    try {
      var v = JSON.parse(localStorage.getItem("jl.recent") || "[]");
      return (Array.isArray(v) ? v : []).filter(function (x) { return typeof x === "string"; }).slice(0, 30);
    } catch (e) { return []; }
  }
  function setRecent(list) { try { if (list.length) localStorage.setItem("jl.recent", JSON.stringify(list)); else localStorage.removeItem("jl.recent"); } catch (e) {} draw(); }
  // 2回押して初めて実行する（消去の押し間違いを防ぐ）
  function twice(p, text, fn) {
    var t = 0, armed = false;
    return btn(p, "btn", text, function (b) {
      clearTimeout(t);
      if (armed) { fn(); return; }
      armed = true; b.textContent = "もう一度押すと消去"; t = setTimeout(function () { armed = false; b.textContent = text; }, 4000);
    });
  }

  /* ---------- 一覧（法令集の一覧と同じ見た目） ---------- */
  function row(list, name, href, sub, off, offTitle, press) {
    var d = el(list, "div", "pick"), a = el(d, "a", "open", name);
    a.href = href;
    if (sub) el(a, "span", "sub", sub);
    btn(d, "mini", off, press, offTitle);
  }
  function favRows(list, max) {
    JSAFav.laws().slice(0, max).forEach(function (x) {
      var name = JSAFav.label(x), n = JSAFav.arts(x.k, x.i).length;
      row(list, name, favUrl(x), [x.k === "r" ? "規則" : "法令", n ? "登録した条 " + n + "件" : ""].filter(Boolean).join("　／　"), "外す", name + "を、お気に入りから外す",
        function (b) { JSAFav.press(b, x, function () { JSAFav.toggle(x); }); });
    });
  }
  function recentRows(list, max) {
    getRecent().slice(0, max).forEach(function (s) {
      row(list, s, searchUrl(s), "", "×", s + " を履歴から削除", function () { setRecent(getRecent().filter(function (x) { return x !== s; })); });
    });
  }
  var KEEP = "この端末のブラウザーにだけ残ります。";
  var FAV0 = "まだ登録がありません。法令・規則を開き、名前の下の「☆ お気に入りに登録」を押すと、ここに並びます。";
  var REC0 = "まだ履歴はありません。検索すると、ここに残ります。";

  /* ---------- 帯の下に開く欄（お気に入り・履歴・音声入力） ---------- */
  var BTN = { fav: "b-fav", recent: "b-recent", voice: "b-voice" };
  function closeTray() {
    if (stop) { stop(); stop = null; }
    mode = ""; tray.hidden = true; tray.replaceChildren(); mark();
  }
  function mark() { Object.keys(BTN).forEach(function (k) { $(BTN[k]).setAttribute("aria-expanded", String(k === mode)); }); measure(); }
  function drawTray() {
    if (mode !== "fav" && mode !== "recent") return;
    tray.replaceChildren();
    var fav = mode === "fav", n = (fav ? JSAFav.laws() : getRecent()).length, h = el(tray, "div", "tray-head");
    el(h, "strong", null, fav ? "お気に入り" : "履歴"); el(h, "span", "sp");
    if (n) twice(h, fav ? "全部外す" : "履歴を消去", function () { if (fav) JSAFav.clear(); else setRecent([]); });
    btn(h, "btn", "閉じる", closeTray);
    if (n) (fav ? favRows : recentRows)(el(tray, "div", "picks"), 500);
    el(tray, "p", "note", n ? KEEP : fav ? FAV0 : REC0);
  }
  Object.keys(BTN).forEach(function (k) {
    $(BTN[k]).addEventListener("click", function () {
      var same = mode === k;
      closeTray();
      if (same) return;
      mode = k; tray.hidden = false;
      if (k === "voice") stop = JSAVoice.draw(tray, { close: closeTray, onText: function (s) { input.value = s; } }); else drawTray();
      mark();
    });
  });
  function measure() { document.documentElement.style.setProperty("--top", document.querySelector(".top").offsetHeight - (tray.hidden ? 0 : tray.offsetHeight) + "px"); }

  /* ---------- サイトのトップ：お気に入りと履歴の欄 ---------- */
  function drawEntry() {
    var f = JSAFav.laws().length, r = getRecent().length;
    $("fav-rows").replaceChildren(); favRows($("fav-rows"), MAX);
    $("fav-n").textContent = f ? f + "件" : ""; $("fav-note").textContent = f ? KEEP : FAV0; $("fav-all").hidden = f <= MAX;
    $("recent-rows").replaceChildren(); recentRows($("recent-rows"), MAX);
    $("recent-n").textContent = r ? r + "件" : ""; $("recent-note").textContent = r ? KEEP : REC0; $("recent-all").hidden = r <= MAX;
  }

  /* ---------- 規則集のトップ：法令集のトップと同じ並べ方 ---------- */
  var secs = null;
  function setupRules() {
    var ex = el(null, "div", "ex"), filter = document.querySelector(".filter"), panel = $("ft-panel") || filter;
    el(ex, "span", "hint", "入れ方の例");
    ["民訴規則53条", "民執規則21条", "民保規則13条", "刑訴規則217条の2", "破産規則"].forEach(function (s) { btn(ex, "btn", s, function () { location.href = searchUrl(s); }, s + " を検索"); });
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
  }
  function drawRules() {
    var nav = document.querySelector(".catnav");
    nav.querySelectorAll(".mine").forEach(function (a) { a.remove(); });
    [["fav", "お気に入り", JSAFav.laws().length, favRows, KEEP], ["recent", "履歴", getRecent().length, recentRows, "直近の検索です（最大30件。" + KEEP.slice(0, -1) + "）。"]].forEach(function (x) {
      var s = secs[x[0]], h, a;
      s.replaceChildren(); s.hidden = !x[2];
      if (!x[2]) return;
      h = el(s, "h2", null, x[1]); el(h, "span", "count", x[2] + "件");
      el(s, "p", "note", x[4]); x[3](el(s, "div", "picks"), 500);
      a = el(null, "a", "mine", x[1]); if (x[0] === "fav") nav.prepend(a); else nav.append(a); a.href = "#" + x[0]; el(a, "span", null, String(x[2]));
    });
  }

  function draw() { if (RULES) drawRules(); else drawEntry(); drawTray(); }
  if (RULES) setupRules();
  JSAFav.onChange(draw);
  addEventListener("storage", function (e) { if (e.key === "jl.recent" || e.key === null) draw(); });
  addEventListener("pageshow", function (e) { if (e.persisted) draw(); });
  addEventListener("resize", measure);
  draw(); measure();
  // 一覧は後から描くので、# の位置に合わせ直す
  if (/^#(?:fav|recent|about|c\d+)$/.test(location.hash) && $(location.hash.slice(1))) $(location.hash.slice(1)).scrollIntoView({ block: "start" });
})();
