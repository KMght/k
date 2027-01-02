/* 規則集の規則のページ（../r/番号.html）を、法令集の法令の画面と同じ使い方にする　rule.js 1.8.0　sympos㈱
   ・上の帯を、法令集と同じ並びに組み直す。1段目：検索窓・お気に入り・履歴・法令を選ぶ・規則を選ぶ・音声入力・123・かっこ内省略
     2段目：切替・非公式・「この規則の本文を検索」・今の位置（動きは bar.js。法令集と共通）
   ・条の左：☆登録・引用・本文・リンク・原本　　項の右クリック、項番号のクリック：その項の引用・本文・リンクのコピー
   ・規則名の下：英訳・☆ お気に入りに登録　　目次の上：お気に入りの条
   ページ用スクリプト（本文の検索・123 の表示・位置合わせ）より先に動く。本文を作り直すのはページ用スクリプトで、
   そこから fold（かっこ内省略）を呼ぶ。この部品を読めないときは、規則のページは元のままの形で使える。 */
"use strict";
var JSARule = (function () {
  var page = { on: false, fold: fold, view: null, place: null, find: null, words: "" };   // words：開いたときに、本文の検索に入れる語
  var $ = function (id) { return document.getElementById(id); };
  var m = /(?:^|\/)(\d{3,6})(?:\.html?)?$/.exec(location.pathname), doc = $("doc"), q = $("q"), head = document.querySelector(".top");
  var h1 = document.querySelector(".doc-head h1"), meta = document.querySelector(".doc-head .meta"), row = head && head.querySelector(".crumb-row");
  if (!m || !doc || !q || !h1 || !meta || !row || !$("numeral") || typeof JSABar !== "function" || !window.JSAFav || !window.JSAVoice) return page;

  var ID = m[1], NAME = h1.textContent.trim(), NUM = meta.textContent.split("　／　")[0].trim(), SELF = { k: "r", i: ID, a: "", n: NAME, c: "" };
  function el(parent, tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; if (parent) parent.append(x); return x; }

  /* ---------- 上の帯 ---------- */

  (function () {
    var tools = head.querySelector(".top-tools"), numeral = $("numeral"), hits = $("hits"), prev = $("prev"), next = $("next"), crumb = $("crumb");
    function tool(id, text, title) {
      var b = el(null, "button", "btn", text);
      b.type = "button"; b.id = id; b.title = title; b.setAttribute("aria-expanded", "false");
      return b;
    }
    head.id = "top"; head.classList.add("law"); head.querySelector(".law-title").title = NAME;
    // 1段目
    var form = el(null, "form", "search-box"), jq = el(form, "input"), go = el(form, "button", "btn go", "検索"), mic = tool("b-voice", "", "音声入力（押すとすぐに聞き取り、話し終わると検索します）"), omit = tool("omit", "かっこ内省略", "本文のかっこ書きを（...）にする");
    form.id = "jump"; form.setAttribute("role", "search"); go.type = "submit";
    jq.type = "search"; jq.id = "jump-q"; jq.maxLength = 300; jq.autocomplete = "off"; jq.placeholder = "例　53条、2項、民法709条"; jq.setAttribute("aria-label", "法令名・規則名と条番号");
    mic.classList.add("mic"); mic.setAttribute("aria-label", "音声入力");
    mic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v4 M9 22h6"/></svg>';
    omit.removeAttribute("aria-expanded");
    numeral.title = "条番号や数量の漢数字を算用数字に、号の番号（一、二…）を丸数字（①、②…）に置き換えて表示する";
    tools.replaceChildren(form, mic, tool("b-fav", "お気に入り", "お気に入りに登録した規則。開いている規則の、登録した条も出ます"), tool("b-recent", "履歴", "規則の、直近の検索（最大30件）"),
      tool("b-quick", "法令を選ぶ", "主要100法令から選ぶ"), tool("b-rules", "規則を選ぶ", "最高裁判所規則集から選ぶ"), numeral, omit);
    // 2段目
    var links = el(null, "span", "crumb-links"), find = el(null, "div", "find"), label = el(find, "label", null, "この規則の本文を検索"), msg = el(null, "span", "msg");
    links.append.apply(links, row.querySelectorAll(".sw, .unofficial-badge"));
    find.id = "findbox"; find.setAttribute("role", "search"); find.setAttribute("aria-label", "この規則の本文を検索");
    label.htmlFor = "q"; label.title = "いま開いている規則の本文の中から、語を探します。規則名や条番号で条を開くときは、上の検索窓を使います。";
    q.maxLength = 200; q.autocomplete = "off"; q.placeholder = "探す語（例　期日）"; q.removeAttribute("aria-label"); hits.className = "n";
    find.append(q, hits, prev, next);
    msg.id = "msg"; msg.setAttribute("role", "status"); msg.setAttribute("aria-live", "polite");
    row.replaceChildren(links, crumb, msg, find);
    el(head, "div", "tray").id = "tray"; $("tray").hidden = true;
  })();

  /* ---------- 条 ---------- */

  // 本則の条だけ（附則の条・条のない規則の本文は、条番号で言えないので対象にしない）→ "133_2"
  function keyOf(art) { var k = /^a(\d+(?:-\d+)*)$/.exec(art.id || ""); return k ? k[1].replace(/-/g, "_") : ""; }
  function favOf(art) {
    var a = keyOf(art), c = a && art.querySelector(".art-head .caption, p.caption");
    return a ? { k: "r", i: ID, a: a, n: NAME, c: c ? c.textContent.trim() : "" } : null;
  }
  function arts() { return Array.prototype.slice.call(doc.querySelectorAll("article.art")); }
  function hashEl() { var e = location.hash.length > 1 ? $(decode(location.hash.slice(1))) : null; return e && doc.contains(e) ? e : null; }
  function decode(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
  // 今読んでいる条（移動してきた先の条が画面に見えている間は、その条）
  function currentArt() {
    var top = head.getBoundingClientRect().bottom + 8, e = hashEl(), a = e && e.closest("article.art"), r, list, i;
    if (a) { r = a.getBoundingClientRect(); if (r.bottom > top && r.top < innerHeight - 40) return a; }
    for (list = arts(), i = 0; i < list.length; i++) if (list[i].getBoundingClientRect().bottom > top) return list[i];
    return null;
  }

  /* ---------- 帯の部品（法令集と共通） ---------- */

  function lawUrl(id, art, p) { return "../l/index.html" + JSABar.hash(id, art, p); }
  var bar = JSABar({
    kind: "r",
    root: "../",
    lawUrl: lawUrl,
    me: function () {
      return { names: [NAME], law: { id: "rule:" + ID, title: NAME, num: "", rule: true, code: ID, exact: true },
        art: function () { var a = currentArt(), k = a && keyOf(a); return k ? JSA.artKeyFromNum(k) : null; }, hint: "開いている規則の中の語は、下の段の「この規則の本文を検索」で探せます。" };
    },
    go: function (law, parsed) {
      if (!law.rule) location.href = lawUrl(law.id, parsed.art, parsed.paragraph) + JSABar.words(parsed.words);
      else if (law.code !== ID) location.href = bar.Rules.url(law.code, parsed.art, parsed.paragraph, parsed.words);
      else if (parsed.words && page.find) { page.find(parsed.words, !parsed.art); if (parsed.art) move("a" + [parsed.art.num].concat(parsed.art.branches).join("-") + (parsed.paragraph ? "-p" + parsed.paragraph : "")); }
      else if (!parsed.art) { if (location.hash) history.pushState(null, "", location.pathname + location.search); scrollTo(0, 0); }
      else move("a" + [parsed.art.num].concat(parsed.art.branches).join("-") + (parsed.paragraph ? "-p" + parsed.paragraph : ""));
    },
    favHere: function () { var a = currentArt(), x = a && favOf(a); return x ? [SELF, x] : [SELF]; },
    changed: function () { paintAll(); },
    again: function () { arrive(); var e = hashEl(); if (e) place(e); },
    escape: function () { $("toc").classList.remove("open"); },
    key: function (what) { var a = currentArt(); if (a) act(a, what); return !!a; }
  });
  var say = bar.say, copy = bar.copy;
  function place(e) { if (page.place) page.place(e); else e.scrollIntoView({ block: "start" }); }
  function move(id) {
    if (location.hash === "#" + id) { arrive(); if (hashEl()) place(hashEl()); } else location.hash = id;   // 位置合わせは、ページ用スクリプトがする
  }
  // # の条を開いたとき：検索窓に条名を入れる。条や項がなければ知らせる
  function arrive() {
    var h = /^#a(\d+(?:-\d+)*?)(?:-p(\d+)(?:-.*)?)?$/.exec(decode(location.hash)), art, e, p, best = null, v;
    say("");
    if (!h || !(art = JSA.artKeyFromNum(h[1].replace(/-/g, "_")))) return;
    e = $("a" + h[1]); p = h[2] && $("a" + h[1] + "-p" + h[2]);
    if (e && doc.contains(e)) {
      if (h[2] && !p) { say("指定された項が見つかりません。条全体を表示しています。", true); place(e); }
      if (!bar.typed()) bar.input.value = NAME + JSA.artLabelFW(art).slice(1).normalize("NFKC") + (p ? "第" + h[2] + "項" : "");
      return;
    }
    v = JSA.artValue(art);
    arts().forEach(function (x) {
      var k = keyOf(x), d = k ? Math.abs(JSA.artValue(JSA.artKeyFromNum(k)) - v) : Infinity;
      if (d < Infinity && (!best || d < best.d)) best = { el: x, d: d };
    });
    say(JSA.artLabelFW(art) + "は、この規則の本則に見つかりません。" + (best ? "近い条を表示しています。引用の前に、条番号を確かめてください。" : ""), true);
    if (best) place(best.el);
  }

  /* ---------- かっこ内省略 ---------- */

  // 折りたたみは表示だけ。中の文字は残すので、検索でもコピーでも原文のまま扱える。対応する閉じ括弧がない部分は、そのままにする
  var TEXTS = ".body-text, .tx, td, .td";
  function fold(root) {
    root.querySelectorAll(TEXTS).forEach(function (host) {
      var w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT), nodes = [], text = "", n, depth = 0, first = 0, cuts = [], i, c;
      if (host.textContent.search(/[（(]/) < 0) return;
      while ((n = w.nextNode())) if (n.parentElement.closest(TEXTS) === host) { nodes.push({ n: n, at: text.length }); text += n.data; }
      for (i = 0; i <= text.length; i++) {
        c = text[i];
        if (c === "（" || c === "(") { if (!depth) first = i; depth++; }
        else if (depth && (c === "）" || c === ")")) { depth--; if (!depth) cuts.push([first, i + 1]); }
        else if (i === text.length && depth) { depth = 0; i = first; }   // 閉じるかっこのない「（」は飛ばして、その後ろから探し直す
      }
      function spot(pos, end) {
        for (var k = nodes.length - 1; k >= 0; k--) if (end ? nodes[k].at < pos : nodes[k].at <= pos) return [nodes[k].n, pos - nodes[k].at];
      }
      cuts.reverse().forEach(function (cut) {   // 後ろから折りたたむ（前の位置がずれないように）
        var r = document.createRange(), a = spot(cut[0], false), b = spot(cut[1], true), inner = document.createElement("span"), more;
        r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]);
        if (r.cloneContents().querySelector(".tbl, .tr, .td")) return;
        inner.className = "folded"; inner.hidden = true; inner.append(r.extractContents());
        more = el(null, "button", "omitted", "（...）");
        more.type = "button"; more.title = "このかっこ内を表示"; more.setAttribute("aria-label", "このかっこ内を表示");
        r.insertNode(inner); inner.before(more);
      });
      // 端で分かれて空になったリンクを片付ける
      host.querySelectorAll("a.ref").forEach(function (a) { if (!a.textContent) a.remove(); });
    });
  }
  function unfold(inner) { var b = inner.previousElementSibling; inner.hidden = false; if (b && b.classList.contains("omitted")) b.remove(); }
  page.unfold = function (e) { var f = e.closest(".folded[hidden]"); if (f) unfold(f); };

  /* ---------- 引用・本文・リンクのコピー ---------- */

  function text(e) {
    var c = e.cloneNode(true);
    c.querySelectorAll(".omitted, .art-tools, .anchor-alias, a.src, .tbl, .tbl-note").forEach(function (x) { x.remove(); });
    return c.textContent.replace(/\s*\n\s*/g, "").trim();
  }
  function rows(e, depth, out) {
    e.querySelectorAll("tr, .tr").forEach(function (r) { out.push("　".repeat(depth) + Array.prototype.map.call(r.children, text).join("　")); });
  }
  // 項とその後ろに続く号・表を、行の並びにする
  function paraLines(p) {
    var out = [text(p)], n = p.nextElementSibling;
    rows(p, 1, out);
    (function list(e, depth) {
      if (!e || e.classList.contains("para")) return;
      if (e.matches("ol.items")) items(e, depth); else if (e.matches("table")) rows(e, depth, out);
      list(e.nextElementSibling, depth);
    })(n, 1);
    function items(ol, depth) {
      Array.prototype.forEach.call(ol.children, function (li) {
        var mk = li.querySelector(":scope > .mk"), tx = li.querySelector(":scope > .tx");
        out.push("　".repeat(depth) + (mk ? mk.textContent.trim() + "　" : "") + (tx ? text(tx) : ""));
        if (tx) rows(tx, depth + 1, out);
        li.querySelectorAll(":scope > ol.items").forEach(function (x) { items(x, depth + 1); });
      });
    }
    return out;
  }
  function paras(art) { return Array.prototype.slice.call(art.querySelectorAll(":scope > p.para")); }
  function artText(art) {
    var h = art.querySelector(".art-head"), lines = [NAME + (NUM && NAME.indexOf(NUM) < 0 ? "（" + NUM + "）" : "")];
    if (h) lines.push(text(h));
    paras(art).forEach(function (p) { lines.push.apply(lines, paraLines(p)); });
    return lines.join("\n");
  }
  function link(id) { return location.href.split("#")[0].split("?")[0] + "#" + id; }
  function act(art, what) {
    var k = keyOf(art);
    if (what === "cite" && k) copy(JSABar.cite(NAME, JSA.artKeyFromNum(k)));
    else if (what === "text") copy(artText(art));
    else if (what === "link") copy(link(art.id));
    else if (what === "fav" && k) bar.favFlip(favOf(art));
  }
  // 号の番号　「三」「二の二」「③」「3」→ "3"、"2_2"、"3"、"3"（イ・ロ・(1) などは ""）
  function itemNo(li) {
    var mk = li.querySelector(":scope > .mk"), s = mk ? mk.textContent.normalize("NFKC").trim() : "", out;
    if (!/^[0-9一二三四五六七八九十百]+(?:の[0-9一二三四五六七八九十百]+)*$/.test(s)) return "";
    out = s.split("の").map(function (x) { return /^\d+$/.test(x) ? x : JSA.kanjiToNumber(x); });
    return out.every(Boolean) ? out.join("_") : "";
  }
  function paraMenu(art, target, x, y) {
    var li = target.closest("ol.items > li"), p = target.closest("p.para"), e = target, top = li, k = keyOf(art), all = paras(art), item, n, c1, c2, choices = [], to;
    if (!p) { while (e.parentElement !== art) e = e.parentElement; while (e && !e.classList.contains("para")) e = e.previousElementSibling; p = e; }
    if (!p) return;
    while (top && !itemNo(top)) top = top.parentElement.closest("ol.items > li");
    item = top && itemNo(top); n = +(/-p(\d+)$/.exec(p.id) || [])[1] || 0;
    if (k && n) {
      k = JSA.artKeyFromNum(k); n = all.length > 1 ? n : null;
      c1 = JSABar.cite(NAME, k, n); choices.push([c1 + "をコピー", function () { copy(c1); }]);
      if (item) { c2 = JSABar.cite(NAME, k, n, item); choices.push([c2 + "をコピー", function () { copy(c2); }]); }
    }
    choices.push(["この項の本文をコピー", function () { copy(paraLines(p).join("\n")); }]);
    to = (li && li.id) || p.id;
    if (to) choices.push(["この項へのリンクをコピー", function () { copy(link(to)); }]);
    bar.showMenu(x, y, choices);
  }
  doc.addEventListener("click", function (e) {
    var art = e.target.closest("article.art"), b = e.target.closest("[data-act]"), no = e.target.closest(".pno"), more = e.target.closest(".omitted"), r;
    if (more) { e.preventDefault(); unfold(more.nextElementSibling); }   // リンクの文字の中のかっこでも、リンク先へは行かない
    else if (art && b) act(art, b.dataset.act);
    else if (art && no) { r = no.getBoundingClientRect(); paraMenu(art, no, r.left, r.bottom + 2); }
  });
  doc.addEventListener("contextmenu", function (e) {
    var art = e.target.closest("article.art");
    // 語を選んでいるときは、ページ用スクリプトの「全規則を検索・このページ内を検索・コピー」。リンク・ボタンの上では、ブラウザーのメニューをそのまま出す
    if (!art || !e.target.closest("p.para, ol.items, table") || e.target.closest("a,button") || String(getSelection()).trim()) return;
    e.preventDefault(); paraMenu(art, e.target, e.clientX, e.clientY);
  });

  /* ---------- 条の左のボタン・お気に入り・英訳 ---------- */

  // ページ用スクリプトが本文を控える前に入れるので、検索や 123 の切替で本文が作り直されても残る
  arts().forEach(function (art) {
    var t = art.querySelector(".art-tools"), k = keyOf(art);
    if (!t) return;
    function add(what, label, title) { var b = el(null, "button", what === "fav" ? "fav" : "", label); b.type = "button"; b.dataset.act = what; if (title) { b.title = title; b.setAttribute("aria-label", title); } return b; }
    t.prepend.apply(t, (k ? [add("fav", "☆登録"), add("cite", "引用", "条の引用（規則名＋条番号）をコピー")] : []).concat(add("text", "本文", "この条の本文をコピー")));
  });
  var en = window.JSAEnData, pages = en && /^https:\/\/www\.japaneselawtranslation\.go\.jp\/ja\/laws\/view\/$/.test(en.view || "") && en.rules && Object.prototype.hasOwnProperty.call(en.rules, ID) ? en.rules[ID] : [];
  bar.enLinks(meta, pages.filter(function (p) { return /^[0-9]{1,6}$/.test(String(p[0])); }).map(function (p) { return { url: en.view + p[0], part: String(p[1] || "") }; }), NAME);
  meta.append("　／　");
  var all = bar.btn(meta, "fav-all", "", function () { JSAFav.press(all, SELF, function () { bar.favFlip(SELF); }); }), toc = $("toc"), box = el(null, "div", "toc-fav");
  function paintAll() {
    doc.querySelectorAll(".art-tools .fav").forEach(function (b) {
      var x = favOf(b.closest("article.art"));
      if (!b.hasAttribute("aria-pressed") || b.classList.contains("on") !== JSAFav.has(x)) JSAFav.paint(b, x);
    });
    JSAFav.paint(all, SELF); drawToc();
  }
  function drawToc() {
    if (!toc) return;
    toc.querySelectorAll(".toc-fav").forEach(function (x) { if (x !== box) x.remove(); });   // 目次が作り直されたときの写し
    if (toc.firstChild !== box) toc.prepend(box);
    JSAFav.tocBox(box, "r", ID, function (x) { return "#a" + x.a.replace(/_/g, "-"); });
  }
  (function () {   // 一覧の名前と見出しの控えを、いまの表示に合わせる（この時点の本文は、原本の表記のまま）
    var caps = {};
    arts().forEach(function (a) { var x = favOf(a); if (x) caps[x.a] = x.c; });
    JSAFav.refresh("r", ID, NAME, caps);
  })();
  paintAll();
  new MutationObserver(paintAll).observe(doc, { childList: true });
  if (toc) new MutationObserver(function () { if (toc.firstChild !== box) drawToc(); }).observe(toc, { childList: true });

  /* ---------- 表示の設定（法令集と共通） ---------- */

  try { if (localStorage.getItem("jl.numeral") == null && localStorage.getItem("rule-numeral") === "1") bar.store.set("numeral", true); } catch (e) {}   // これまでの規則集の設定を引き継ぐ
  function pressed(id) { return $(id).getAttribute("aria-pressed") === "true"; }
  // 本文の前の目次：「123」のときは、条番号などを算用数字にする
  var mk = $("mokuji"), mkText = [];
  if (mk) {
    bar.mokuji(mk);
    for (var mw = document.createTreeWalker(mk, NodeFilter.SHOW_TEXT), mn; (mn = mw.nextNode());) if (/第/.test(mn.data)) mkText.push([mn, mn.data]);
  }
  function drawMokuji() { var on = pressed("numeral"); mkText.forEach(function (x) { x[0].data = on ? JSA.convertCitedNumbers(x[1]).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }) : x[1]; }); }
  function redraw() { drawMokuji(); if (page.view) page.view(pressed("numeral"), pressed("omit")); }
  bar.setting("numeral", "numeral", redraw);
  bar.setting("omit", "omit", redraw);
  drawMokuji();

  function measure() { document.documentElement.style.setProperty("--top", head.offsetHeight + "px"); }
  if (window.ResizeObserver) new ResizeObserver(measure).observe(head); else addEventListener("resize", measure);
  measure();
  // 「民訴規則　送達」のように、規則名と語で来たとき（#a53?q=語、#?q=語）：語をアドレスから外して控え、ページ用スクリプトに渡す
  function takeWords() {
    var w = /^#([^?]*)\?q=(.*)$/.exec(location.hash);
    if (!w) return "";
    history.replaceState(null, "", location.pathname + location.search + (w[1] ? "#" + w[1] : ""));
    return decode(w[2]).slice(0, 200);
  }
  page.words = takeWords();
  addEventListener("hashchange", function (e) {
    var w = takeWords();
    bar.closeTray(); arrive();
    if (w && page.find) { page.find(w, !location.hash); if (hashEl()) place(hashEl()); }
  });
  setTimeout(arrive, 0);
  page.on = true;
  return page;
})();
