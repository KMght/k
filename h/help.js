/* 使い方（マニュアル）　help.js 1.6.1　sympos㈱
   法令集・規則集の画面の右側に開いたとき（.inside）は、読んでいた所を覚え、Esc と絵の拡大を、開いた側（l/bar.js）に伝える。 */
"use strict";
(function () {
  var inside = window.parent !== window, KEY = "jl.helpPos", page = /full\.html$/.test(location.pathname) ? "full.html" : "index.html", timer = 0, pos = null;
  if (!inside) return;
  document.documentElement.classList.add("inside");
  function keep() { try { sessionStorage.setItem(KEY, JSON.stringify({ p: page, y: Math.round(scrollY) })); } catch (e) {} }
  function tell(m) { window.parent.postMessage(m, location.origin === "null" || location.protocol === "file:" ? "*" : location.origin); }
  function jump(id) { var e = document.getElementById(id); if (e) e.scrollIntoView({ block: "start" }); return !!e; }
  try { pos = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
  if (location.hash) jump(location.hash.slice(1)); else if (pos && pos.p === page && pos.y > 0) scrollTo(0, pos.y);
  keep();
  addEventListener("scroll", function () { clearTimeout(timer); timer = setTimeout(keep, 150); }, { passive: true });
  addEventListener("pagehide", keep);
  addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); tell({ help: "close" }); } });
  document.addEventListener("click", function (e) {
    var a = e.target.closest("a"), h = a && a.getAttribute("href"), i;
    if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (a.classList.contains("shot")) {
      i = a.querySelector("img"); e.preventDefault(); tell({ help: "img", src: h, alt: i.alt });
    } else if (h.charAt(0) === "#") {
      e.preventDefault(); jump(h.slice(1));   // ブラウザーの「戻る」が、条文の側でそのまま使えるように、履歴を増やさない
    } else if (/^(?:index|full)\.html(?:#|$)/.test(h)) { e.preventDefault(); clearTimeout(timer); location.replace(h); }
  });
})();
