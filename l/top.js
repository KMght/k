/* サイトのトップ（../index.html。法令集と規則集の共通の入口） top.js 1.1.0　sympos㈱
   ・検索窓：入れた語を法令集に渡す（法令も規則も、法令集の検索が開く）。語は # の後ろに付けるので、サイトの置き場には送られない
   ・お気に入り・履歴：法令集と共通の控え（この端末のブラウザーの中）を並べるだけ。新しく残すものはない
   ・このアドレスが規則集のトップだったころのリンク（?q=語、#c0 など）は、規則集のトップへ送る */
"use strict";
(function () {
  if (/[?&]q=/.test(location.search) || /^#(?:c\d+|ft?)$/.test(location.hash)) {
    location.replace("r/index.html" + location.search + location.hash);
    return;
  }
  var MAX = 8;
  function $(id) { return document.getElementById(id); }
  function el(p, tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; p.appendChild(e); return e; }
  function searchUrl(s) { return "l/index.html#q=" + encodeURIComponent(s); }
  function row(host, name, href, kind, off, offTitle, press) {
    var d = el(host, "div"), a = el(d, "a", "open", name), b;
    a.href = href;
    if (kind) el(d, "i", null, kind);
    b = el(d, "button", "mini", off); b.type = "button"; b.title = offTitle; b.setAttribute("aria-label", offTitle);
    b.addEventListener("click", function () { press(b); });
  }

  $("jump").addEventListener("submit", function (e) {
    e.preventDefault();
    var s = $("q").value.trim().slice(0, 300);
    if (s) location.href = searchUrl(s); else $("q").focus();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || /^(?:INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault(); $("q").focus();
  });

  function drawFav() {
    var list = JSAFav.laws(), host = $("fav-rows");
    host.replaceChildren();
    $("fav-n").textContent = list.length ? list.length + "件" : "";
    list.slice(0, MAX).forEach(function (x) {
      var name = JSAFav.label(x);
      row(host, name, x.k === "r" ? "r/" + x.i + ".html" : "l/index.html#" + x.i, x.k === "r" ? "規則" : "法令", "外す", name + "を、お気に入りから外す",
        function (b) { JSAFav.press(b, x, function () { JSAFav.toggle(x); }); });
    });
    $("fav-note").textContent = list.length ? "この端末のブラウザーにだけ残ります。" : "まだ登録がありません。法令・規則を開き、名前の下の「☆ お気に入りに登録」を押すと、ここに並びます。";
    $("fav-all").hidden = list.length <= MAX;
  }
  function getRecent() {
    try {
      var v = JSON.parse(localStorage.getItem("jl.recent") || "[]");
      return (Array.isArray(v) ? v : []).filter(function (x) { return typeof x === "string"; }).slice(0, 30);
    } catch (e) { return []; }
  }
  function drawRecent() {
    var list = getRecent(), host = $("recent-rows");
    host.replaceChildren();
    $("recent-n").textContent = list.length ? list.length + "件" : "";
    list.slice(0, MAX).forEach(function (s) {
      row(host, s, searchUrl(s), "", "×", s + " を履歴から削除", function () {
        try { localStorage.setItem("jl.recent", JSON.stringify(getRecent().filter(function (x) { return x !== s; }))); } catch (e) {}
        drawRecent();
      });
    });
    $("recent-note").textContent = list.length ? "この端末のブラウザーにだけ残ります。" : "まだ履歴はありません。検索すると、ここに残ります。";
    $("recent-all").hidden = list.length <= MAX;
  }
  JSAFav.onChange(drawFav);
  addEventListener("storage", function (e) { if (e.key === "jl.recent" || e.key === null) drawRecent(); });
  addEventListener("pageshow", function (e) { if (e.persisted) { drawFav(); drawRecent(); } });
  drawFav(); drawRecent();
  // 一覧は後から描くので、#fav・#recent の位置に合わせ直す
  if (/^#(?:fav|recent)$/.test(location.hash)) $(location.hash.slice(1)).scrollIntoView({ block: "start" });
})();
