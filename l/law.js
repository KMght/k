/* 法令集（法令の条文検索。最高裁判所規則集と一体） law.js 1.1.0　sympos㈱
 * 法令の本文は、開くたびに e-Gov 法令API（Version 2）から読んで表示する。このサイトには保存しない。
 * してはいけないこと（設計の決まり）
 *   ・法令の版を日付ごとに持たない。API の時点指定を使わない。文書の日付でリンク先の版を選ばない。
 *   ・「後で改正された」の類の知らせを出さない。生成 AI につなげない。書籍・ガイドラインを置かない。
 * URL の決まり　#<法令ID>.a<条>[-<枝番>…][-p<項>[-<号>]]　例　#408AC0000000109.a133-p2
 *   号の枝番（二の二）は 2_2、号の細分（イ・ロ…）は -1・-2 と続ける。
 */
"use strict";
(function () {
  var API = "https://laws.e-gov.go.jp/api/2/";
  var EGOV = "https://laws.e-gov.go.jp/law/";
  var el = JLR.el, kids = JLR.kids, child = JLR.child, plain = JLR.plain, fw = JSA.toFullwidthDigits;
  var $ = function (id) { return document.getElementById(id); };
  function btn(parent, cls, text, fn, title) {
    var b = el(parent, "button", cls, text);
    b.type = "button";
    if (fn) b.addEventListener("click", fn);
    if (title) { b.title = title; b.setAttribute("aria-label", title); }
    return b;
  }
  // この端末のブラウザーにだけ保存する（履歴・回数・表示の設定・法令名の控え）
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("jl." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("jl." + k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem("jl." + k); } catch (e) {} }
  };
  var norm = function (s) { return String(s).normalize("NFKC").replace(/[\s　]/g, ""); };
  var view = { numeral: store.get("numeral", false) === true, omit: store.get("omit", false) === true };
  var input = $("q"), dirty = false, serial = 0;
  var cur = null, loadSerial = 0, redrawSerial = 0, cache = [], elMap = new WeakMap();

  /* ---------- 規則集（同じサイトの db を読む。読めないときは控えを使う） ---------- */

  var Rules = (function () {
    var titles = {}, alias = {}, order = [];
    function load(rules, aliases) {
      var t = {}, a = {}, o = [];
      rules.forEach(function (r) {
        var n = String(r[0]);
        if (/^\d{3,6}$/.test(n) && r[1] && !t[n]) { t[n] = String(r[1]).slice(0, 300); o.push(n); }
      });
      aliases.forEach(function (x) { var n = String(x[1]); if (t[n]) (a[n] = a[n] || []).push(norm(x[0])); });
      titles = t; alias = a; order = o;
    }
    var snap = window.KSK_RULES || { rules: [], aliases: [] };
    load(snap.rules, snap.aliases);
    var ready = Promise.resolve();
    if (/^https?:$/.test(location.protocol)) {
      var get = function (u) {
        return fetch(u, { credentials: "omit" }).then(function (r) { if (!r.ok) throw Error(); return r.json(); });
      };
      ready = Promise.all([get("../db/rules.json"), get("../db/aliases.json")]).then(function (v) {
        var rs = v[0].rules.map(function (x) { return [x.rule_id, x.title]; });
        if (rs.length < 90) return;
        load(rs, v[1].aliases.map(function (x) { return [x.alias, x.rule_id]; }).concat(snap.aliases));
      }).catch(function () {});
    }
    var IMPORTANT = ["100", "200", "201", "402", "101", "300", "301", "302", "107", "500", "600", "400", "401", "408"];
    function search(q, partial) {
      var k = norm(q), exact = [], parts = [], seen = {};
      IMPORTANT.concat(order).forEach(function (n) {
        if (seen[n] || !titles[n]) return;
        seen[n] = 1;
        var names = [norm(titles[n])].concat(alias[n] || []);
        var law = { title: titles[n], id: "rule:" + n, num: "", rule: true, code: n };
        if (k && (names.indexOf(k) >= 0 || (partial && k === n))) exact.push(law);
        else if (partial && (!k || names.some(function (s) { return s.indexOf(k) >= 0; }))) parts.push(law);
      });
      return exact.length ? exact : parts;
    }
    function url(code, art, p) {
      return "../r/" + code + ".html" + (art ? "#a" + [art.num].concat(art.branches).join("-") + (p ? "-p" + p : "") : "");
    }
    function aliasOf(code) {
      var t = norm(titles[code] || "");
      return (alias[code] || []).filter(function (x) { return x !== t; })[0] || "";
    }
    function all() { return order.map(function (n) { return { name: titles[n], code: n }; }); }
    return { ready: ready, search: search, url: url, aliasOf: aliasOf, all: all };
  })();

  /* ---------- 六法（主要100法令） ---------- */

  var Quick = (function () {
    var data = window.JSAQuickData || { ids: {}, groups: [] }, entries = [], known = {};
    data.groups.forEach(function (g, category) {
      g.forEach(function (short) {
        var label = JSA.resolveAbbrev(short);
        var aliases = Object.keys(JSA.ABBREV).filter(function (a) { return JSA.ABBREV[a] === label; });
        entries.push({ category: category, label: label, aliases: aliases, keys: [label].concat(aliases).map(norm), i: entries.length });
        known[label] = 1;
      });
    });
    function order(counts, category, keyword) {
      var k = norm(keyword || "");
      return entries.filter(function (x) {
        return (category < 0 || category === x.category) && x.keys.some(function (key) { return key.indexOf(k) >= 0; });
      }).sort(function (a, b) { return ((counts[b.label] || 0) - (counts[a.label] || 0)) || (a.i - b.i); });
    }
    return { ids: data.ids, known: known, order: order };
  })();

  /* ---------- 知らせ・コピー・メニュー ---------- */

  var msg = $("msg"), toastEl = $("toast"), toastTimer = 0, menu = $("menu");
  // 知らせは、上の帯の2段目に、今の位置の表示と入れ替えて出す（帯の高さを変えないため）
  function say(s, error) { msg.textContent = s || ""; msg.classList.toggle("error", !!error); $("top").classList.toggle("has-msg", !!s); }
  function toast(s) {
    toastEl.textContent = s; toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 1800);
  }
  function copy(text) {
    hideMenu();
    if (!text) return;
    var done = function () { toast("コピーしました"); };
    var legacy = function () {
      var t = el(document.body, "textarea", "temp"), ok = false;
      t.value = text; t.select();
      try { ok = document.execCommand("copy"); } catch (e) {}
      t.remove();
      if (ok) done(); else toast("コピーできませんでした。");
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, legacy);
    else legacy();
  }
  var menuY = 0;
  function hideMenu() { menu.hidden = true; }
  function showMenu(x, y, choices) {
    menu.replaceChildren(); menu.hidden = false; menuY = scrollY;
    choices.forEach(function (c) { btn(menu, null, c[0], c[1]); });
    menu.style.left = Math.max(5, Math.min(x, innerWidth - menu.offsetWidth - 8)) + "px";
    menu.style.top = Math.max(5, Math.min(y, innerHeight - menu.offsetHeight - 8)) + "px";
    menu.firstElementChild.focus({ preventScroll: true });
  }
  function measure() { document.documentElement.style.setProperty("--top", $("top").offsetHeight + "px"); }
  function setBar(pct) { $("bar").style.width = pct ? Math.min(100, pct) + "%" : "0"; }
  // 2回押して初めて実行する（消去の押し間違いを防ぐ）
  function twice(b, fn) {
    var label = b.textContent, armed = false, t = 0;
    b.addEventListener("click", function () {
      clearTimeout(t);
      if (armed) { armed = false; b.textContent = label; fn(); return; }
      armed = true; b.textContent = "もう一度押すと消去";
      t = setTimeout(function () { armed = false; b.textContent = label; }, 4000);
    });
  }

  /* ---------- 履歴・六法・規則集・音声入力 ---------- */

  var tray = $("tray"), trayMode = "", stopVoice = null;
  var TRAYS = { fav: "b-fav", recent: "b-recent", quick: "b-quick", rules: "b-rules", voice: "b-voice" };
  function closeTray() {
    if (stopVoice) stopVoice();
    tray.hidden = true; tray.replaceChildren(); trayMode = "";
    Object.keys(TRAYS).forEach(function (k) { $(TRAYS[k]).setAttribute("aria-expanded", "false"); });
  }
  function openTray(mode) {
    var same = trayMode === mode;
    closeTray();
    if (same) return;
    if (mode === "fav") favArt = cur && cur.info ? currentArt(cur) : null;   // 一覧を開いて帯が伸びる前に、読んでいる条を控える
    trayMode = mode; tray.hidden = false;
    $(TRAYS[mode]).setAttribute("aria-expanded", "true");
    ({ fav: drawFav, recent: drawRecent, quick: drawQuick, rules: drawRules, voice: drawVoice })[mode](tray);
  }
  function refreshHome() {
    if (!$("home").hidden) drawHome();
  }
  var CATS = [["民事", "民法、民事訴訟、執行・保全、倒産、労働、消費者、登記など、民事の実務でよく使う法律です。"],
    ["刑事", "刑法、刑事訴訟、少年、交通など、刑事の実務でよく使う法律です。"],
    ["その他", "憲法、行政、知的財産、経済、税など、そのほかの主要な法律です。"]];
  function getUsage() { var u = store.get("usage", {}); return u && typeof u === "object" ? u : {}; }
  function getRecent() {
    var r = store.get("recent", []);
    return (Array.isArray(r) ? r : []).filter(function (x) { return typeof x === "string"; }).slice(0, 30);
  }
  // 一覧の1行（法律名を押すと、すぐ開く）
  function lawRow(list, row, usage) {
    var b = btn(el(list, "div", "pick"), "open", row.label, function () { input.value = row.label; search(row.label); }, row.label + "を開く");
    var sub = row.aliases.slice(0, 2).join("・");
    if (usage[row.label] > 0) sub += (sub ? "　／　" : "") + usage[row.label] + "回";
    if (sub) el(b, "span", "sub", sub);
  }
  function recentRow(list, label, redraw) {
    var row = el(list, "div", "pick");
    btn(row, "open", label, function () { input.value = label; search(label); }, label + " を検索");
    btn(row, "mini", "×", function () {
      store.set("recent", getRecent().filter(function (x) { return x !== label; }));
      redraw();
    }, label + " を履歴から削除");
  }
  /* ---------- お気に入り（登録と保存は fav.js。規則集の規則のページと共通） ---------- */

  var favArt = null;
  function favLaw() { return { k: "l", i: cur.id, a: "", n: cur.info.short, c: "" }; }
  function favOf(a) { return { k: "l", i: cur.id, a: a.key, n: cur.info.short, c: a.cap || "" }; }
  function favFlip(x) {
    var r = JSAFav.toggle(x);
    toast(r === "on" || r === "off" ? JSAFav.label(x) + "：" + JSAFav.msg[r] : JSAFav.msg[r]);
  }
  function favUrl(x) {
    var art = x.a ? JSA.artKeyFromNum(x.a) : null;
    return x.k === "r" ? Rules.url(x.i, art) : makeHash(x.i, art);
  }
  function favRow(list, x, name, sub) {
    var row = el(list, "div", "pick"), a = el(row, "a", "open", name), full = JSAFav.label(x), b;
    a.href = favUrl(x); a.title = full + "を開く";
    a.addEventListener("click", function (e) {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || x.k !== "l") return;
      if (location.hash === a.getAttribute("href")) { e.preventDefault(); closeTray(); route(); }
    });
    if (sub) el(a, "span", "sub", sub);
    b = btn(row, "mini", "外す", function () { JSAFav.press(b, x, function () { favFlip(x); }); }, full + "を、お気に入りから外す");
  }
  // 一覧に並べるのは、法令と規則だけ（条は、件数だけを添える。条そのものは、その法令を開いたときに出す）
  function favLaws(list) {
    JSAFav.laws().forEach(function (x) {
      var n = JSAFav.arts(x.k, x.i).length;
      favRow(list, x, JSAFav.label(x), [x.k === "r" ? "最高裁判所規則" : "", n ? "登録した条 " + n + "件" : ""].filter(Boolean).join("　／　"));
    });
  }
  function favToc() {
    if (cur) JSAFav.tocBox($("toc-fav"), "l", cur.id, favUrl); else $("toc-fav").hidden = true;
  }
  var FAV_NOTE = "条は、その法令・規則を開いたときに、目次の上に出ます。登録は、この端末のこのブラウザーにだけ残ります。ブラウザーの閲覧データを消すと、一緒に消えます。";
  var FAV_HOW = "法令名の下の「☆ お気に入りに登録」、又は条の左の「☆登録」を押すと、その法令がここに並びます。規則集の規則も登録できます。";
  function drawFav(host) {
    host.replaceChildren();
    var n = JSAFav.laws().length, h = el(host, "div", "tray-head"), here, mine, list;
    el(h, "strong", null, "お気に入り");
    if (cur && cur.info) {
      here = [favLaw()];
      if (favArt && favArt.art && cur.arts[favArt.idx] === favArt) here.push(favOf(favArt));
      here.forEach(function (x) {
        var on = JSAFav.has(x), b;
        b = btn(h, "btn fav-here" + (on ? " on" : ""), (on ? "★ " + JSAFav.label(x) + "（登録済み）" : "☆ " + JSAFav.label(x) + "を登録"),
          function () { JSAFav.press(b, x, function () { favFlip(x); }); },
          JSAFav.label(x) + (on ? "を、お気に入りから外します" : "を、お気に入りに登録します"));
      });
    }
    el(h, "span", "sp");
    if (n) twice(btn(h, "btn", "全部外す"), function () { JSAFav.clear(); });
    btn(h, "btn", "閉じる", closeTray);
    mine = cur && cur.info ? JSAFav.arts("l", cur.id) : [];
    if (mine.length) {
      el(host, "p", "fav-h", cur.info.short + "の条（" + mine.length + "件）");
      list = el(host, "div", "picks fav-arts");
      mine.forEach(function (x) { favRow(list, x, JSAFav.artLabel(x.a), JSAFav.bare(x)); });
      el(host, "p", "fav-h", "登録した法令・規則（" + n + "件）");
    }
    if (n) favLaws(el(host, "div", "picks fav-laws"));
    el(host, "p", "note", (n ? "" : "まだ登録がありません。" + FAV_HOW) + FAV_NOTE);
  }
  // 登録が変わったとき（ほかのタブ・規則集での登録を含む）：ボタンと一覧を書き直す
  JSAFav.onChange(function () {
    if (cur && cur.info) {
      document.querySelectorAll('#doc [data-act="fav"]').forEach(function (b) { var a = elMap.get(b.closest("article.art")); if (a) JSAFav.paint(b, favOf(a)); });
      if ($("fav-law")) JSAFav.paint($("fav-law"), favLaw());
    }
    favToc();
    if (trayMode === "fav") drawFav(tray);
    refreshHome();
  });

  // トップ（規則集のトップと同じ並べ方：分野のボタン → しぼり込み → 分野ごとの一覧）
  function drawHome() {
    var usage = getUsage(), k = $("hf").value, nav = $("catnav"), host = $("home-quick"), rh = $("home-recent");
    var recent = getRecent(), total = 0, rs, h, note, rl;
    var fh = $("home-fav"), favs = JSAFav.laws().length, fs;
    nav.replaceChildren(); host.replaceChildren(); rh.replaceChildren(); fh.replaceChildren();
    function chip(name, n, sec) {
      var b = btn(nav, null, name, function () { sec.scrollIntoView({ block: "start" }); }, name + "の一覧へ");
      el(b, "span", null, String(n));
    }
    if (favs || location.hash === "#fav") {
      fs = el(fh, "section", "cat"); fs.id = "fav"; h = el(fs, "h2", null, "お気に入り");
      el(h, "span", "count", favs + "件");
      el(fs, "p", "note", (favs ? "" : "まだ登録がありません。" + FAV_HOW) + FAV_NOTE);
      if (favs) { favLaws(el(fs, "div", "picks")); chip("お気に入り", favs, fs); }
    }
    CATS.forEach(function (c, cat) {
      var rows = Quick.order(usage, cat, k), sec = el(host, "section", "cat"), h2 = el(sec, "h2", null, c[0]);
      el(h2, "span", "count", rows.length + "件");
      el(sec, "p", "note", c[1]);
      var list = el(sec, "div", "picks");
      rows.forEach(function (row) { lawRow(list, row, usage); });
      sec.hidden = !rows.length; total += rows.length;
      chip(c[0], rows.length, sec);
    });
    if (!total) el(host, "p", "hint", "条件に合う法律は、主要100法令の中にありません。上の検索窓に法令名を入れてください。");
    if (!recent.length) return;
    rs = el(rh, "section", "cat"); h = el(rs, "h2", null, "履歴");
    el(h, "span", "count", recent.length + "件");
    note = el(rs, "p", "note", "直近の検索です（最大30件。この端末のブラウザーにだけ残ります）。　");
    twice(btn(note, "btn", "履歴を消去"), function () { store.del("recent"); drawHome(); });
    rl = el(rs, "div", "picks");
    recent.forEach(function (label) { recentRow(rl, label, drawHome); });
    chip("履歴", recent.length, rs);
  }
  function drawRecent(host) {
    host.replaceChildren();
    var recent = getRecent(), h = el(host, "div", "tray-head"), list;
    el(h, "strong", null, "履歴"); el(h, "span", "sp");
    if (recent.length) twice(btn(h, "btn", "履歴を消去"), function () { store.del("recent"); drawRecent(host); refreshHome(); });
    btn(h, "btn", "閉じる", closeTray);
    if (!recent.length) { el(host, "p", "note", "まだ履歴はありません。検索すると、直近の30件がこの端末に残ります。"); return; }
    list = el(host, "div", "picks");
    recent.forEach(function (label) { recentRow(list, label, function () { drawRecent(host); refreshHome(); }); });
  }
  function drawQuick(host) {
    host.replaceChildren();
    var cat = -1, tabs = [], h = el(host, "div", "tray-head");
    el(h, "strong", null, "法令を選ぶ");
    var filter = el(h, "input");
    filter.type = "search"; filter.placeholder = "法律名・略称でしぼり込む";
    filter.setAttribute("aria-label", "法律名・略称でしぼり込む");
    var tb = el(h, "div", "tabs");
    ["すべて", "民事", "刑事", "その他"].forEach(function (t, i) { tabs.push(btn(tb, "btn", t, function () { cat = i - 1; draw(); })); });
    el(h, "span", "sp");
    twice(btn(h, "btn", "頻度をリセット"), function () { store.del("usage"); draw(); refreshHome(); });
    btn(h, "btn", "閉じる", closeTray);
    var list = el(host, "div", "picks");
    el(host, "p", "note", "法律名を押すと、その法律を開きます。条を指定するときは、開いた後に、検索窓に「709条」のように入れてください。この端末でよく検索する法律を上に表示します。");
    function draw() {
      list.replaceChildren();
      tabs.forEach(function (b, i) { b.setAttribute("aria-pressed", String(i - 1 === cat)); });
      var usage = getUsage(), rows = Quick.order(usage, cat, filter.value);
      if (!rows.length) el(list, "p", "note", "条件に合う法律はありません。");
      rows.forEach(function (row) { lawRow(list, row, usage); });
    }
    filter.addEventListener("input", draw);
    filter.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); var b = list.querySelector("button.open"); if (b) b.click(); }
    });
    draw();
    filter.focus();
  }
  function drawRules(host) {
    var h = el(host, "div", "tray-head");
    el(h, "strong", null, "規則を選ぶ");
    var filter = el(h, "input");
    filter.type = "search"; filter.placeholder = "規則名・略称でしぼり込む";
    filter.setAttribute("aria-label", "規則名・略称でしぼり込む");
    var sum = el(h, "span", "note");
    el(h, "span", "sp");
    var all = el(h, "a", "home-link", "規則集トップ（本文の検索）");
    all.href = "../r/index.html";
    btn(h, "btn", "閉じる", closeTray);
    var list = el(host, "div", "picks");
    el(host, "p", "note", "sympos㈱の【非公式】最高裁判所規則集に収録した規則です。規則名を押すと、規則集のその規則を開きます。条まで指定するときは、検索窓に「民訴規則53条」のように入れてください。");
    function draw() {
      list.replaceChildren();
      var laws = Rules.search(filter.value, true);
      sum.textContent = laws.length + "件";
      laws.forEach(function (law) {
        var e = el(list, "div", "pick");
        var b = btn(e, "open", law.title, function () { choose(law, { art: null, paragraph: null }); }, law.title + "を規則集で開く");
        var ab = Rules.aliasOf(law.code);
        if (ab) el(b, "span", "sub", ab);
      });
    }
    filter.addEventListener("input", draw);
    filter.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); var b = list.querySelector("button.open"); if (b) b.click(); }
    });
    draw(); Rules.ready.then(function () { if (trayMode === "rules") draw(); });
    filter.focus();
  }
  // 聞き取った文字を、検索しやすい形に直す
  function spoken(text) {
    return text.normalize("NFKC").replace(/[\s、,。．.]+/g, "")
      .replace(/^(?:えーと|えっと)/, "").replace(/(?:を検索(?:してください|して)?|を開いて(?:ください)?)$/, "")
      .replace(/^民放(?=第|[0-9一二三四五六七八九十百千])/, "民法")
      .replace(/([0-9一二三四五六七八九十百千〇])(?:場|上|じょう)(?=の|第|[0-9一二三四五六七八九十百千]|$)/g, "$1条")
      .replace(/([0-9一二三四五六七八九十百千〇])(?:こう|校|稿|口)$/, "$1項");
  }
  function drawVoice(host) {
    var Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
    var h = el(host, "div", "tray-head");
    el(h, "strong", null, "音声入力");
    if (!Engine) {
      el(h, "span", "sp"); btn(h, "btn", "閉じる", closeTray);
      el(host, "p", "note", "このブラウザーは、音声入力に対応していません。手で入力してください。");
      return;
    }
    var opts = { langs: ["ja-JP"], processLocally: true }, rec = null;
    var canLocal = "processLocally" in Engine.prototype;
    if (canLocal) btn(h, "btn", "端末内で開始", function () { start(true); });
    btn(h, "btn", "通常認識で開始", function () { start(false); });
    var bStop = btn(h, "btn", "止める", function () { if (rec) { try { rec.stop(); } catch (e) {} } });
    var bAdd = btn(h, "btn", "日本語パックを追加", install);
    bStop.hidden = true; bAdd.hidden = true;
    el(h, "span", "sp"); btn(h, "btn", "閉じる", closeTray);
    var out = el(host, "div", "heard");
    out.setAttribute("role", "status");
    el(host, "p", "note", "法令名と条番号を話してください（例「民法 709条」）。聞き取った文字が検索窓に入ります。確かめてから「検索」を押してください。");
    el(host, "p", "note", "通常認識では、音声が外部の認識サービスに送られることがあります。機密事項や個人名を話さず、周囲の会話にも注意してください。端末内認識は、ブラウザーと日本語の認識環境が対応しているときだけ使えます。このページは、音声を保存しません。");
    var ERR = { "not-allowed": "ブラウザーのマイクの使用を許可してください。", "service-not-allowed": "この環境では、認識サービスを利用できません。",
      "no-speech": "声を聞き取れませんでした。", "audio-capture": "マイクが見つかりません。", "network": "音声認識の通信に失敗しました。",
      "language-not-supported": "日本語の認識環境がありません。" };
    function install() {
      bAdd.disabled = true; out.textContent = "日本語パックを追加しています…";
      Promise.resolve().then(function () { return Engine.install(opts); }).then(function (ok) {
        out.textContent = ok ? "追加しました。「端末内で開始」を押してください。" : "追加できませんでした。";
        bAdd.hidden = !!ok; bAdd.disabled = false;
      }, function () { out.textContent = "追加できませんでした。"; bAdd.disabled = false; });
    }
    function go(onDevice) {
      var r;
      try {
        r = new Engine();
        if (onDevice) { r.processLocally = true; if (!r.processLocally) throw Error(); }
      } catch (e) { out.textContent = "この環境では、端末内認識を利用できません。"; return; }
      r.lang = "ja-JP"; r.continuous = false; r.interimResults = true; r.maxAlternatives = 1;
      r.onresult = function (e) {
        var s = "", i;
        for (i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
        var t = spoken(s);
        if (t) { input.value = t.slice(0, 300); dirty = true; serial++; out.textContent = "聞き取り：" + t; }
      };
      r.onerror = function (e) { out.textContent = ERR[e.error] || "音声入力に失敗しました。"; };
      r.onend = function () {
        rec = null; bStop.hidden = true;
        if (/^聞き取り：/.test(out.textContent)) out.textContent += "　／　確かめてから「検索」を押してください。";
        else if (out.textContent === "聞き取り中…") out.textContent = "声を聞き取れませんでした。";
      };
      try { r.start(); rec = r; bStop.hidden = false; out.textContent = "聞き取り中…"; }
      catch (e) { out.textContent = "音声入力を始められませんでした。"; }
    }
    function start(onDevice) {
      if (rec) return;
      if (!onDevice || typeof Engine.available !== "function") { go(onDevice); return; }
      out.textContent = "日本語の対応状況を確かめています…";
      Promise.resolve().then(function () { return Engine.available(opts); }).then(function (state) {
        if (state === "available") { go(true); return; }
        if (state === "downloadable") { out.textContent = "端末内認識には、日本語パックの追加が要ります。"; bAdd.hidden = typeof Engine.install !== "function"; }
        else if (state === "downloading") out.textContent = "日本語パックを準備中です。しばらくしてから、もう一度お試しください。";
        else out.textContent = "この環境では、日本語の端末内認識を利用できません。";
      }, function () { go(true); });
    }
    stopVoice = function () { stopVoice = null; if (rec) { try { rec.abort(); } catch (e) {} rec = null; } };
  }

  /* ---------- 法令名から法令IDを探す ---------- */

  // 「明治三十二年法律第四十号（失火ノ責任ニ関スル法律）」→「失火ノ責任ニ関スル法律」
  function shortTitle(t) {
    var m = String(t || "").match(/^(?:明治|大正|昭和|平成|令和)[^（）]+号（(.+)）$/);
    return m ? m[1] : String(t || "");
  }
  function fetchJson(path) {
    return fetch(API + path, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(40000) })
      .then(function (r) {
        if (!r.ok) { var e = Error("HTTP " + r.status); e.status = r.status; throw e; }
        return r.json();
      });
  }
  function searchLaws(title) {
    return fetchJson("laws?law_title=" + encodeURIComponent(title) + "&limit=50").then(function (json) {
      var out = [], seen = {};
      ((json && json.laws) || []).forEach(function (item) {
        var info = (item && item.law_info) || {}, rev = (item && (item.revision_info || item.current_revision_info)) || {};
        var id = String(info.law_id || "");
        if (!/^[A-Za-z0-9]{10,40}$/.test(id) || seen[id] || !rev.law_title) return;
        seen[id] = 1;
        out.push({ id: id, num: String(info.law_num || ""), title: String(rev.law_title),
          abbrev: String(rev.abbrev || "").split(",").filter(Boolean), repeal: rev.repeal_status || "None" });
      });
      return out;
    });
  }
  function resolve(name) {
    var wait = Promise.race([Rules.ready, new Promise(function (r) { setTimeout(r, 2500); })]);
    return wait.then(function () {
      var title = JSA.resolveAbbrev(name);
      var rules = Rules.search(name);
      if (rules.length) return rules;
      if (Object.prototype.hasOwnProperty.call(Quick.ids, title)) return [{ id: Quick.ids[title], title: title, num: "", exact: true }];
      var month = new Date().toISOString().slice(0, 7), names = store.get("names", {});
      if (!names || names.m !== month || !names.t || typeof names.t !== "object") names = { m: month, t: {} };
      var hit = names.t[title];
      if (Array.isArray(hit) && hit.length && hit.every(function (x) { return Array.isArray(x) && /^[A-Za-z0-9]{10,40}$/.test(x[0]); })) {
        return hit.map(function (x) { return { id: x[0], num: String(x[1] || ""), title: String(x[2] || title), exact: true }; });
      }
      return searchLaws(title).then(function (found) {
        var live = found.filter(function (x) { return x.repeal === "None"; });
        var list = live.length ? live : found;
        var exact = list.filter(function (x) { return x.title === title || shortTitle(x.title) === title || x.abbrev.indexOf(title) >= 0; });
        if (exact.length) {
          var keys = Object.keys(names.t);
          if (keys.length > 300) names.t = {};
          names.t[title] = exact.map(function (x) { return [x.id, x.num, x.title]; });
          store.set("names", names);
          exact.forEach(function (x) { x.exact = true; });
          return exact;
        }
        return JSA.sortCandidates(list).slice(0, 12);
      });
    });
  }
  function remember(law, parsed) {
    var title = law.rule ? law.title : shortTitle(law.title);
    if (!title) return;
    var name = title + (parsed.art ? JSA.artLabelFW(parsed.art).slice(1).normalize("NFKC") + (parsed.paragraph ? "第" + parsed.paragraph + "項" : "") : "");
    var recent = store.get("recent", []);
    if (!Array.isArray(recent)) recent = [];
    recent = [name].concat(recent.filter(function (x) { return x !== name; })).slice(0, 30);
    store.set("recent", recent);
    var full = JSA.resolveAbbrev(title);
    if (Quick.known[full]) {
      var usage = store.get("usage", {});
      if (!usage || typeof usage !== "object") usage = {};
      usage[full] = (usage[full] > 0 ? usage[full] : 0) + 1;
      store.set("usage", usage);
    }
  }
  function showCandidates(laws, parsed) {
    closeTray(); trayMode = "cands"; tray.hidden = false;
    var h = el(tray, "div", "tray-head");
    el(h, "strong", null, "該当する法令を選んでください");
    el(h, "span", "sp"); btn(h, "btn", "閉じる", closeTray);
    var list = el(tray, "div", "picks");
    laws.forEach(function (law) {
      var b = btn(el(list, "div", "pick"), "open", law.title, function () { choose(law, parsed); });
      if (law.num) el(b, "span", "sub", law.num);
    });
    var f = list.querySelector("button");
    if (f) f.focus();
  }
  function choose(law, parsed) {
    closeTray(); say(""); remember(law, parsed);
    // サイトのトップの検索窓から来たとき（#q=…）は、この画面を履歴に残さない（「戻る」でトップに戻れるように）
    var h = makeHash(law.id, parsed.art, parsed.paragraph), go = law.rule ? Rules.url(law.code, parsed.art, parsed.paragraph) : h;
    if (/^#q=/.test(location.hash)) { location.replace(go); return; }
    if (law.rule) { location.href = go; return; }
    if (location.hash === h) route(); else location.hash = h;
  }
  function search(raw) {
    closeTray();
    var token = ++serial, me = cur && cur.info ? cur : null, base, parsed, p;
    dirty = false; raw = String(raw || "").trim().slice(0, 300);
    // 「3条の2 2項」のように空白で区切った項・号は、「第」を補って枝番と読み違えないようにする
    raw = raw.replace(/([0-9０-９〇一二三四五六七八九十百千])[\s　]+(?=[0-9０-９〇一二三四五六七八九十百千]+[項号])/g, "$1第");
    // 法令を開いているときは「2項」だけでも、今の条の項として読む
    base = me && (currentArt(me) || (me.hl && me.hl.a));
    if (base && base.art && /^(第)?[一二三四五六七八九十百０-９0-9]+項$/.test(raw)) raw = JSA.artLabelFW(base.art) + "第" + raw.replace(/^第/, "");
    parsed = JSA.parseInput(raw);
    if (!parsed || (!parsed.lawName && !me)) { say("法令名・規則名と条番号を入力してください。", true); return; }
    say("検索中…");
    if (me && (!parsed.lawName || [me.info.title, me.info.short].indexOf(JSA.resolveAbbrev(parsed.lawName)) >= 0)) {
      p = Promise.resolve([{ id: me.id, title: me.info.short, num: me.info.num, exact: true }]);
    } else p = resolve(parsed.lawName);
    p.then(function (laws) {
      if (token !== serial) return;
      if (!laws.length) { say("該当する法令・規則がありません。正式名称でもお試しください。" + (me ? "開いている法令の中の語は、下の段の「この法令の本則を検索」で探せます。" : ""), true); return; }
      if (laws.length === 1 && (laws[0].rule || laws[0].exact)) { choose(laws[0], parsed); return; }
      say("該当する法令を選んでください。");
      showCandidates(laws, parsed);
    }, function () { if (token === serial) say("法令を検索できません。通信状況を確かめてください。", true); });
  }

  /* ---------- URL（# の後ろ）の読み書き ---------- */

  function makeHash(id, art, p, item) {
    return "#" + id + (art ? ".a" + [art.num].concat(art.branches).join("-") + (p ? "-p" + p + (item ? "-" + item : "") : "") : "");
  }
  function parseHash(h) {
    try { h = decodeURIComponent(String(h || "").replace(/^#/, "")); } catch (e) { h = ""; }
    if (!h) return { home: true };
    if (h === "fav") return { home: true, fav: true };   // 規則集の「お気に入り」から
    if (h.indexOf("q=") === 0) return { q: h.slice(2, 302) };
    var m = h.match(/^([A-Za-z0-9]{10,40})(?:\.(.*))?$/);
    if (!m) return { q: h.slice(0, 300) };
    var t = { lawId: m[1], art: null, p: null, item: null, anchor: "" }, a = m[2] || "", x;
    if ((x = a.match(/^a(\d+(?:-\d+)*)(?:-p(\d+)(?:-(\d+(?:[-_]\d+)*))?)?$/))) {
      t.art = JSA.artKeyFromNum(x[1].replace(/-/g, "_")); t.p = +x[2] || null; t.item = x[3] || null;
    } else if ((x = a.match(/^Mp-(?:.*?)At_(\d+(?:_\d+)*)(?:-Pr_(\d+))?/))) {
      t.art = JSA.artKeyFromNum(x[1]); t.p = +x[2] || null;
    } else if (/^[a-z][0-9a-z-]{0,40}$/.test(a)) t.anchor = a;
    return t;
  }
  function siteLink(hash) { return location.href.split("#")[0] + hash; }
  function route() {
    var t = parseHash(location.hash);
    hideMenu();
    $("toc").classList.remove("open");
    if (t.home) { showHome(); if (t.fav && $("fav")) $("fav").scrollIntoView({ block: "start" }); return; }
    if (t.q != null) { showHome(); input.value = t.q; search(t.q); return; }
    if (cur && cur.id === t.lawId && !cur.failed) {
      closeTray(); cur.pending = t;
      if (!t.art && !t.anchor) { cur.pending = null; clearTarget(); cur.hl = null; hidePreview(cur); scrollTo(0, 0); }
      else tryFocus(cur);
    } else loadLaw(t);
  }

  /* ---------- 画面の切替 ---------- */

  function showHome() {
    loadSerial++; redrawSerial++; cur = null;
    closeTray(); resetDoc();
    $("view").hidden = true; $("home").hidden = false; $("toc").hidden = true; $("toc-open").hidden = true; $("findbox").hidden = true;
    $("wrap").classList.add("single"); $("top").classList.remove("law");
    $("law-title").textContent = "【非公式】法令集"; $("law-number").textContent = "e-Gov法令検索の法令を表示";
    document.title = "【非公式】法令集";
    input.placeholder = "例　民法709条、民訴規則53条";
    say(""); setBar(0); refreshHome(); scrollTo(0, 0);
  }
  function showView() {
    $("home").hidden = true; $("view").hidden = false; $("toc").hidden = false; $("toc-open").hidden = false; $("findbox").hidden = false;
    $("wrap").classList.remove("single"); $("top").classList.add("law");
    input.placeholder = "例　709条、2項、民訴規則53条";
  }
  function resetDoc() {
    io.disconnect(); vis.clear();
    $("doc").replaceChildren(); $("toc-list").replaceChildren(); favToc();
    $("preview").hidden = true; $("preview").replaceChildren();
    $("warn").hidden = true; $("warn").replaceChildren(); $("loading").hidden = true;
    $("crumb").textContent = ""; $("find").value = ""; $("find-n").textContent = ""; findHits = [];
    clearFindColors();
  }
  function warn(text, id, anchor) {
    var w = $("warn");
    w.replaceChildren(); w.append(text + "　");
    var a = el(w, "a", null, "e-Gov で開く");
    a.href = EGOV + id + (anchor || ""); a.target = "_blank"; a.rel = "noopener noreferrer";
    w.hidden = false;
  }
  function wareki(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    if (!m) return String(iso || "");
    var y = +m[1], mo = +m[2], d = +m[3], n = y * 10000 + mo * 100 + d, i, ey;
    var eras = [[20190501, "令和", 2018], [19890108, "平成", 1988], [19261225, "昭和", 1925], [19120730, "大正", 1911], [18680125, "明治", 1867]];
    for (i = 0; i < eras.length; i++) if (n >= eras[i][0]) { ey = y - eras[i][2]; return eras[i][1] + (ey === 1 ? "元" : ey) + "年" + mo + "月" + d + "日"; }
    return y + "年" + mo + "月" + d + "日";
  }
  /* ---------- 英訳（相手のサイトの、法令ごとのページを別のウィンドウで開く） ----------
   * 日本法令外国語訳データベース（法務省）の日英併記のページへのリンクを出すだけ。英訳の本文は持たない。
   * 対応表（en-data.js）は、法令番号と相手のページの番号。条の位置までは合わせない（相手の条の目印は、
   * 条番号でなく並び順なので、訳が古いと別の条に当たる）。訳の時点と現行の条文との違いは、調べも表示もしない。 */
  var ERA = { "明治": "M", "大正": "T", "昭和": "S", "平成": "H", "令和": "R" };
  var EN_TIP = "日本法令外国語訳データベース（法務省）の、日本語と英語を並べたページを、別のウィンドウで開きます。翻訳は正文ではなく、最終改正版でないものも含まれます。";
  function numOf(s) { s = norm(s); return s === "元" ? 1 : /^[0-9]+$/.test(s) ? +s : JSA.kanjiToNumber(s); }
  // 「明治二十九年法律第八十九号」→「M29/法律/89」、「昭和二十一年憲法」→「S21/憲法」
  function lawKey(num) {
    var m = /^(明治|大正|昭和|平成|令和)(.+?)年(.+?)(?:第(.+?)号)?$/.exec(String(num || "").replace(/[\s\u3000]/g, ""));
    if (!m) return "";
    var y = numOf(m[2]), n = m[4] ? numOf(m[4]) : 0;
    if (!y || (m[4] && !n)) return "";
    return ERA[m[1]] + y + "/" + m[3] + (n ? "/" + n : "");
  }
  function enPages(num) {
    var d = window.JSAEnData, list = d && d.laws && Object.prototype.hasOwnProperty.call(d.laws, lawKey(num)) ? d.laws[lawKey(num)] : null;
    if (!Array.isArray(list) || !/^https:\/\/www\.japaneselawtranslation\.go\.jp\/ja\/laws\/view\/$/.test(d.view || "")) return [];
    return list.filter(function (p) { return Array.isArray(p) && /^[0-9]{1,6}$/.test(String(p[0])); })
      .map(function (p) { return { url: d.view + p[0], part: String(p[1] || "") }; });
  }
  function openAside(ev) {
    // 新しいタブで開く操作（Ctrl+クリックなど）と、幅の狭い画面は、ブラウザーの普通の動きに任せる
    if (ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey || window.innerWidth < 700) return;
    var w = Math.min(1100, Math.max(480, (screen.availWidth || 1200) - 80)), h = Math.min(900, Math.max(400, (screen.availHeight || 800) - 80));
    try { window.open(this.href, "_blank", "noopener,noreferrer,width=" + w + ",height=" + h); ev.preventDefault(); } catch (e) {}
  }
  function enLinks(parent, num) {
    enPages(num).forEach(function (p) {
      parent.append("　／　");
      var a = el(parent, "a", "src en", "英訳" + (p.part ? "（" + p.part + "）" : ""));
      a.href = p.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.title = EN_TIP;
      a.addEventListener("click", openAside);
    });
  }
  function setHeader(me, j) {
    if (j) {
      var rev = j.revision_info || {}, info = j.law_info || {}, title = String(rev.law_title || "");
      me.info = { title: title, short: shortTitle(title), num: String(info.law_num || ""), enf: String(rev.amendment_enforcement_date || ""),
        status: String(rev.current_revision_status || ""), repeal: String(rev.repeal_status || "None") };
    }
    var i = me.info, name = i ? i.title : "読み込み中…", meta = "";
    if (i) meta = [i.num && i.title.indexOf(i.num) < 0 ? i.num : "", i.enf ? wareki(i.enf) + "施行" + (i.status === "CurrentEnforced" ? "（現行）" : "") : ""].filter(Boolean).join("　／　");
    $("law-title").textContent = name; $("h-title").textContent = name; $("law-number").textContent = meta;
    document.title = "【非公式】" + (i ? i.title : "法令集");
    var hm = $("h-meta");
    hm.replaceChildren();
    if (i) {
      if (meta) hm.append(meta + "　／　");
      var a = el(hm, "a", "src", "e-Gov で開く");
      a.href = EGOV + me.id; a.target = "_blank"; a.rel = "noopener noreferrer"; a.title = "e-Gov法令検索で、この法令を開きます";
      enLinks(hm, i.num);
      hm.append("　／　");
      var fb = btn(hm, "fav-all", "", function () { JSAFav.press(fb, favLaw(), function () { favFlip(favLaw()); }); });
      fb.id = "fav-law"; JSAFav.paint(fb, favLaw());
      if (i.repeal !== "None" || (i.status && i.status !== "CurrentEnforced")) warn("e-Gov の情報では、この法令は現行の版ではないか、廃止・失効の表示があります。e-Gov で確かめてください。", me.id);
    }
  }

  /* ---------- 法令を読み込む ---------- */

  function fullLaw(id) {
    var hit = cache.filter(function (c) { return c.id === id; })[0];
    if (hit) return Promise.resolve(hit.json);
    return fetchJson("law_data/" + id).then(function (json) {
      cache.unshift({ id: id, json: json });
      if (cache.length > 2) cache.length = 2;
      return json;
    });
  }
  function loadLaw(t) {
    var token = ++loadSerial;
    var me = cur = { id: t.lawId, ready: false, failed: false, pending: t, arts: [], byKey: new Map(), blocks: [], info: null, curIdx: -1, hl: null, env: null, swapped: false };
    redrawSerial++;
    showView(); closeTray(); resetDoc(); setHeader(me, null);
    say("読み込み中…"); $("loading").hidden = false; setBar(8); scrollTo(0, 0);
    $("egov-top").href = EGOV + me.id;
    var anchor = t.art ? "#Mp-At_" + JSA.artKey(t.art) : "";
    // 目当ての条だけを先に受け取って表示する
    if (t.art && !cache.some(function (c) { return c.id === me.id; })) {
      fetchJson("law_data/" + me.id + "?elm=MainProvision-Article_" + JSA.artKey(t.art)).then(function (j) {
        if (token !== loadSerial || me.swapped || !j || !j.law_full_text || j.law_full_text.tag !== "Article") return;
        if (!me.info) setHeader(me, j);
        showPreview(me, j.law_full_text, t);
      }, function () {});
    }
    fullLaw(me.id).then(function (j) {
      if (token !== loadSerial) return;
      setHeader(me, j); build(me, j, token);
    }, function (e) {
      if (token !== loadSerial) return;
      me.failed = true; $("loading").hidden = true; setBar(0);
      say(e && e.status === 404 ? "この法令IDの法令は、e-Gov に見つかりません。" : "法令を読み込めません。", true);
      warn(e && e.status === 404 ? "この法令IDの法令は、e-Gov の法令APIに見つかりません。" : "e-Gov から法令を読み込めませんでした。通信状況を確かめるか、e-Gov で開いてください。", me.id, anchor);
    });
  }
  function showPreview(me, node, t) {
    var pv = $("preview");
    pv.replaceChildren();
    el(pv, "p", "note", "この条を先に表示しています。法令の全体を読み込み中です…");
    var a = { node: node, id: "pv", key: "", art: t.art, title: plain(child(node, "ArticleTitle") || ""), main: false, href: makeHash(me.id, t.art) };
    JLR.article(el(pv, "article", "art"), a, { numeral: view.numeral, omit: view.omit, egov: EGOV + me.id });
    pv.hidden = false;
  }
  function hidePreview(me) { me.swapped = true; $("preview").hidden = true; $("preview").replaceChildren(); }
  function newArt(me, node, path) {
    var num = String((node.attr && node.attr.Num) || ""), art = null, key = "", r, i;
    if (/^\d+(_\d+)*$/.test(num)) { art = JSA.artKeyFromNum(num); key = num; }
    var idKey = num.replace(/_/g, "-").replace(/:/g, "to").replace(/[^0-9a-z-]/g, "");
    var a = { idx: me.arts.length, node: node, key: key, art: art, id: "a" + (idKey || "x" + me.arts.length), path: path, main: true,
      title: plain(child(node, "ArticleTitle") || ""), cap: plain(child(node, "ArticleCaption") || ""),
      pcount: JLR.paragraphsOf(node).length, el: null, toc: null, li: null, blk: null, text: null };
    a.href = art ? makeHash(me.id, art) : "#" + me.id + "." + a.id;
    me.arts.push(a);
    if (key && !me.byKey.has(key)) me.byKey.set(key, a);
    r = num.match(/^(\d+):(\d+)$/);   // 「第三十八条から第四十条まで　削除」
    if (r) for (i = +r[1]; i <= +r[2] && i < +r[1] + 500; i++) if (!me.byKey.has(String(i))) me.byKey.set(String(i), a);
    if (!r && num.indexOf(":") > 0) num.split(":").forEach(function (k) { if (/^\d+(_\d+)*$/.test(k) && !me.byKey.has(k)) me.byKey.set(k, a); });   // 枝番のある範囲は両端だけ
    return a;
  }
  var DIVS = { Part: 1, Chapter: 1, Section: 1, Subsection: 1, Division: 1 };
  function build(me, j, token) {
    var body = j.law_full_text && child(j.law_full_text, "LawBody");
    if (!body) {
      me.failed = true; $("loading").hidden = true; setBar(0);
      say("法令の本文を読み取れません。", true);
      warn("e-Gov から受け取った法令の本文を、この画面では読み取れませんでした。", me.id);
      return;
    }
    me.json = j;
    var ops = [], d = 0, sup = 0, apx = 0;
    kids(body).forEach(function (c) {
      if (typeof c === "string") return;
      var o, tt;
      switch (c.tag) {
        case "LawTitle": case "TOC": break;
        case "EnactStatement": ops.push({ type: "block", node: c, cls: "enact" }); break;
        case "Preamble": ops.push({ type: "block", node: c, cls: "preamble" }); break;
        case "MainProvision":
          (function walk(n, level, path) {
            kids(n).forEach(function (x) {
              if (typeof x === "string") return;
              if (DIVS[x.tag]) {
                var tn = child(x, x.tag + "Title"), title = tn ? plain(tn) : "";
                ops.push({ type: "head", level: Math.min(level, 5), title: title, id: "d" + (d++) });
                walk(x, level + 1, path.concat(title));
              } else if (x.tag === "Article") ops.push({ type: "art", a: newArt(me, x, path) });
              else if (!/Title$/.test(x.tag)) ops.push({ type: "block", node: x });
            });
          })(c, 1, []);
          break;
        case "SupplProvision":
          o = { type: "lazy", id: "s" + (sup++), node: c, skip: ["SupplProvisionLabel"],
            title: plain(child(c, "SupplProvisionLabel") || "附則").replace(/[\s　]+/g, ""),
            sub: (c.attr && c.attr.AmendLawNum ? "（" + c.attr.AmendLawNum + "）" : "") + (c.attr && c.attr.Extract === "true" ? "　抄" : "") };
          ops.push(o); break;
        default:
          tt = kids(c).filter(function (x) { return x && x.tag && /Title$/.test(x.tag); })[0];
          ops.push({ type: "lazy", id: "x" + (apx++), node: c, skip: tt ? [tt.tag] : [], title: tt ? plain(tt) : c.tag, sub: "" });
      }
    });
    me.env = baseEnv(me);
    buildToc(me, ops);
    renderOps(me, ops, token);
  }
  // 参照リンクで使う、名前の分かっている法令・規則
  function baseEnv(me) {
    var names = [], seen = {};
    function add(name, id, self) {
      if (!name || name.length < 2 || seen[name]) return;
      seen[name] = 1; names.push({ name: name, id: id, self: !!self });
    }
    add(me.info.title, me.id, true); add(me.info.short, me.id, true);
    Object.keys(Quick.ids).forEach(function (n) { add(n, Quick.ids[n], Quick.ids[n] === me.id); });
    var nm = store.get("names", {});
    if (nm && nm.t && typeof nm.t === "object") Object.keys(nm.t).forEach(function (n) {
      var r = nm.t[n];
      if (Array.isArray(r) && r.length === 1 && Array.isArray(r[0]) && /^[A-Za-z0-9]{10,40}$/.test(r[0][0])) add(n, r[0][0], r[0][0] === me.id);
    });
    Rules.all().forEach(function (r) { add(r.name, "rule:" + r.code); });
    names.sort(function (a, b) { return b.name.length - a.name.length; });
    return { id: me.id, arts: me.arts, byKey: me.byKey, names: names, hash: makeHash, ruleUrl: Rules.url };
  }
  function ctxFor(me, a) {
    var c = { numeral: view.numeral, omit: view.omit, egov: EGOV + me.id, tools: null, alias: false, refs: null };
    if (a && a.main) {
      var env = Object.create(me.env);
      env.art = a.art; env.selfIdx = a.idx;
      c.tools = tools; c.alias = true;
      c.refs = function (text, pn) { env.pn = pn; return JLR.references(text, env); };
    }
    return c;
  }
  function tools(host, a) {
    var t = el(host, "div", "art-tools"), b;
    if (a.art && cur.info) { b = btn(t, "fav", ""); b.dataset.act = "fav"; JSAFav.paint(b, favOf(a)); }
    if (a.art) { b = btn(t, null, "引用", null, "条の引用（法令名＋条番号）をコピー"); b.dataset.act = "cite"; }
    b = btn(t, null, "本文", null, "この条の本文をコピー"); b.dataset.act = "text";
    b = btn(t, null, "リンク", null, "この条へのリンクをコピー"); b.dataset.act = "link";
    var e = el(t, "a", null, "e-Gov");
    e.href = EGOV + cur.id + (a.key ? "#Mp-At_" + a.key : ""); e.target = "_blank"; e.rel = "noopener noreferrer";
    e.title = "e-Gov法令検索で、この条を開きます";
  }
  function headDraw(e, title) {
    return function () {
      var t = view.numeral ? JSA.convertCitedNumbers(title) : title, k = t.search(/[\s　]/);
      e.replaceChildren();
      if (k > 0) { el(e, "span", "lbl", t.slice(0, k)); e.append(t.slice(k)); } else el(e, "span", "lbl", t);
    };
  }
  function lazySection(me, doc, op) {
    var d = el(doc, "details", "lazy"), s = el(d, "summary"), body = el(d, "div"), done = false;
    d.id = op.id;
    function draw() {
      s.replaceChildren(); s.append(view.numeral ? JSA.convertCitedNumbers(op.title) : op.title);
      if (op.sub) el(s, "span", "sub", op.sub);
      if (!done) return;
      body.replaceChildren();
      var ctx = ctxFor(me, null), n = 0;
      ctx.numbered = JLR.numbered(JLR.paragraphsOf(op.node));   // 項だけの附則も、第1項に「１」を付けてそろえる
      kids(op.node).forEach(function (c) {
        if (typeof c === "string" || op.skip.indexOf(c.tag) >= 0) return;
        if (c.tag !== "Article") { JLR.block(body, c, ctx); return; }
        var num = String((c.attr && c.attr.Num) || "").replace(/_/g, "-").replace(/[^0-9-]/g, "");
        var a = { node: c, id: op.id + "-a" + (num || "x" + (n++)), key: "", art: null, main: false,
          title: plain(child(c, "ArticleTitle") || ""), href: "#" + me.id + "." + op.id };
        var e = el(body, "article", "art");
        e.id = a.id; JLR.article(e, a, ctx);
      });
    }
    d.addEventListener("toggle", function () { if (d.open && !done) { done = true; draw(); } });
    return { el: d, draw: draw };
  }
  // 少しずつ描く（大きな法令でも画面を固まらせない）
  function renderOps(me, ops, token) {
    var doc = $("doc"), i = 0;
    (function step() {
      if (token !== loadSerial) return;
      var t0 = performance.now(), op, e, blk;
      while (i < ops.length && performance.now() - t0 < 14) {
        op = ops[i++];
        if (op.type === "head") {
          e = el(doc, "h" + (op.level + 1), "div-head"); e.id = op.id;
          blk = { el: e, draw: headDraw(e, op.title) };
        } else if (op.type === "art") {
          e = el(doc, "article", "art"); e.id = op.a.id; op.a.el = e; elMap.set(e, op.a);
          blk = op.a.blk = { el: e, draw: (function (a) { return function () { JLR.article(a.el, a, ctxFor(me, a)); if (me.hl && me.hl.a === a) applyHl(me); }; })(op.a) };
          io.observe(e);
        } else if (op.type === "lazy") blk = lazySection(me, doc, op);
        else {
          e = el(doc, "div", op.cls || "blk");
          blk = { el: e, draw: (function (host, node) { return function () { host.replaceChildren(); JLR.block(host, node, ctxFor(me, null)); }; })(e, op.node) };
        }
        blk.draw(); me.blocks.push(blk);
      }
      setBar(8 + 92 * i / ops.length);
      tryFocus(me);
      if (i < ops.length) { setTimeout(step, 0); return; }
      me.ready = true; $("loading").hidden = true;
      if (msg.textContent === "読み込み中…") say("");
      var caps = {};
      me.arts.forEach(function (a) { if (a.art && a.key) caps[a.key] = a.cap || ""; });
      if (me.info) { JSAFav.refresh("l", me.id, me.info.short, caps); favToc(); }   // 一覧の名前と見出しの控えを、いまの表示に合わせる
      setTimeout(function () { if (token === loadSerial) setBar(0); }, 300);
      tryFocus(me);
    })();
  }
  function rerender() {
    var me = cur;
    if (!me) return;
    var token = ++redrawSerial, list = me.blocks.slice(), c = 0, order = [], lo, hi, i = 0;
    if (me.arts[me.curIdx] && me.arts[me.curIdx].blk) c = Math.max(0, list.indexOf(me.arts[me.curIdx].blk));
    lo = c - 1; hi = c;   // 今見ている所から先に描き直す
    while (lo >= 0 || hi < list.length) { if (hi < list.length) order.push(list[hi++]); if (lo >= 0) order.push(list[lo--]); }
    if (!$("preview").hidden && me.pending && me.pending.art && $("preview").querySelector("article")) hidePreview(me);
    (function step() {
      if (token !== redrawSerial || me !== cur) return;
      var t0 = performance.now();
      while (i < order.length && performance.now() - t0 < 14) order[i++].draw();
      if (i < order.length) setTimeout(step, 0); else runFind();
    })();
  }

  /* ---------- 目当ての条へ移動する ---------- */

  function clearTarget() {
    document.querySelectorAll(".art.target,.pg.hl,li.hl").forEach(function (x) { x.classList.remove("target", "hl"); });
  }
  function applyHl(me) {
    var h = me.hl, pg = null, li;
    if (!h || !h.a.el) return null;
    h.a.el.classList.add("target");
    if (h.p) {
      pg = h.a.el.querySelector('.pg[data-p="' + h.p + '"]');
      if (pg && h.item) { li = document.getElementById(h.a.id + "-p" + h.p + "-" + h.item); if (li) { li.classList.add("hl"); return li; } }
      if (pg) pg.classList.add("hl");
    }
    return pg;
  }
  function jump(e) {
    e.scrollIntoView({ block: "start" });
    requestAnimationFrame(function () { requestAnimationFrame(function () { e.scrollIntoView({ block: "start" }); }); });
  }
  function tryFocus(me) {
    var t = me.pending, a = null, e = null, to, best = null, v;
    if (!t) return;
    if (t.art) { a = me.byKey.get(JSA.artKey(t.art)); if (a && a.el) e = a.el; }
    else if (t.anchor) { e = document.getElementById(t.anchor); if (e && !$("doc").contains(e)) e = null; }
    else { me.pending = null; return; }
    if (e) {
      me.pending = null; hidePreview(me); clearTarget(); me.hl = null; to = e;
      if (a) {
        me.hl = { a: a, p: t.p, item: t.item };
        to = applyHl(me) || e;
        if (t.p && to === e) say("指定された項が見つかりません。条全体を表示しています。", true);
        else if (me.ready) say("");
        if (!dirty && a.art) input.value = me.info.short + JSA.artLabelFW(a.art).slice(1).normalize("NFKC") + (t.p && to !== e ? "第" + t.p + "項" : "");
      } else if (e.tagName === "DETAILS") e.open = true;
      jump(to);
      return;
    }
    if (!me.ready) return;
    me.pending = null; hidePreview(me); clearTarget(); me.hl = null;
    if (!t.art) return;
    v = JSA.artValue(t.art);
    me.arts.forEach(function (x) { if (x.art && x.el && (!best || Math.abs(JSA.artValue(x.art) - v) < Math.abs(JSA.artValue(best.art) - v))) best = x; });
    if (best) {
      say(JSA.artLabelFW(t.art) + "は、この法令の本則に見つかりません。近い条を表示しています。引用の前に、条番号を確かめてください。", true);
      jump(best.el);
    } else say(JSA.artLabelFW(t.art) + "は、この法令の本則に見つかりません。", true);
  }

  /* ---------- 引用・本文・リンクのコピー ---------- */

  var cv = function (t) { return view.numeral ? JSA.convertCitedNumbers(t) : t; };
  // 例　民法７０９条／借地借家法３８条２項／民法４２３条の２第１項（枝番の後ろは「第」を入れて読み違いを防ぐ）
  function cite(a, p, item) {
    var s = cur.info.short + JSA.artLabelFW(a.art).slice(1), br = a.art.branches.length > 0, parts;
    if (p) s += (br ? "第" : "") + fw(p) + "項";
    if (item) { parts = String(item).split("_"); s += (br && !p ? "第" : "") + fw(parts[0]) + "号" + parts.slice(1).map(function (x) { return "の" + fw(x); }).join(""); }
    return s;
  }
  function paraNum(p, k) { return parseInt(p.attr && p.attr.Num, 10) || k + 1; }
  function artText(a) {
    var ps = JLR.paragraphsOf(a.node), i = cur.info;
    var lines = [i.title + (i.num && i.title.indexOf(i.num) < 0 ? "（" + i.num + "）" : ""), JLR.artLabel(a, view) + (a.cap || "")];
    var numbered = JLR.numbered(ps);
    ps.forEach(function (p, k) { lines.push.apply(lines, JLR.paraLines(p, numbered ? JLR.paraLabel(p, paraNum(p, k)) : "", cv, view.numeral)); });
    return lines.join("\n");
  }
  function act(a, what) {
    if (what === "cite" && a.art) copy(cite(a));
    else if (what === "text") copy(artText(a));
    else if (what === "link") copy(siteLink(a.href));
    else if (what === "fav" && a.art) favFlip(favOf(a));
  }
  function paraMenu(a, target, x, y) {
    var pg = target.closest(".pg"), li = target.closest("li[data-item]");
    if (!pg) return;
    var p = +pg.dataset.p || 0, item = li ? li.dataset.item : null, ps = JLR.paragraphsOf(a.node), choices = [], c1, c2;
    var node = ps.filter(function (q, k) { return paraNum(q, k) === p; })[0];
    if (!node) return;
    if (a.art) {
      c1 = cite(a, ps.length > 1 ? p : null);
      choices.push([c1 + "をコピー", function () { copy(c1); }]);
      if (item) { c2 = cite(a, ps.length > 1 ? p : null, item); choices.push([c2 + "をコピー", function () { copy(c2); }]); }
    }
    // 項番号のある条では、番号も付けてコピーする（「１　…」。第1項かどうかが分かるようにする）
    choices.push(["この項の本文をコピー", function () { copy(JLR.paraLines(node, JLR.numbered(ps) ? JLR.paraLabel(node, p) : "", cv, view.numeral).join("\n")); }]);
    if (a.art) choices.push(["この項へのリンクをコピー", function () { copy(siteLink(makeHash(cur.id, a.art, p, item))); }]);
    showMenu(x, y, choices);
  }

  /* ---------- 目次・今いる場所・法令の中の検索 ---------- */

  function buildToc(me, ops) {
    var root = document.createElement("ul"), stack = [{ level: 0, ul: root }];
    ops.forEach(function (it) {
      var li, a;
      if (it.type === "head") {
        while (stack.length > 1 && stack[stack.length - 1].level >= it.level) stack.pop();
        li = el(stack[stack.length - 1].ul, "li", "lv-div div-" + it.level);
        a = el(li, "a", null, it.title); a.href = "#" + me.id + "." + it.id;
        stack.push({ level: it.level, ul: el(li, "ul") });
      } else if (it.type === "art") {
        li = el(stack[stack.length - 1].ul, "li", "lv-art");
        a = el(li, "a", null, it.a.title + (it.a.cap ? "　" + it.a.cap.replace(/^（|）$/g, "") : ""));
        a.href = it.a.href; it.a.toc = a; it.a.li = li;
      } else if (it.type === "lazy") {
        stack.length = 1;
        li = el(root, "li", "lv-div div-1");
        a = el(li, "a", null, it.title + it.sub); a.href = "#" + me.id + "." + it.id;
      }
    });
    $("toc-list").replaceChildren(root);
  }
  var vis = new Set(), curTimer = 0;
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var a = elMap.get(e.target);
      if (!a) return;
      if (e.isIntersecting) vis.add(a.idx); else vis.delete(a.idx);
    });
    if (!curTimer) curTimer = setTimeout(updateCurrent, 120);
  }, { rootMargin: "-130px 0px -45% 0px" });
  function updateCurrent() {
    curTimer = 0;
    var me = cur, idx, old, a, t, r, tr;
    if (!me || !vis.size) return;
    idx = Math.min.apply(null, Array.from(vis));
    if (idx === me.curIdx) return;
    old = me.arts[me.curIdx];
    if (old && old.toc) old.toc.classList.remove("current");
    me.curIdx = idx; a = me.arts[idx];
    if (!a) return;
    $("crumb").textContent = a.path.concat(a.title + (a.cap || "")).join("　＞　");
    if (!a.toc) return;
    a.toc.classList.add("current");
    t = $("toc"); r = a.toc.getBoundingClientRect(); tr = t.getBoundingClientRect();
    var fh = $("toc-fav").offsetHeight;   // 目次の上に張り付いている「お気に入りの条」の下に出す
    if (tr.height && (r.top < tr.top + fh + 40 || r.bottom > tr.bottom - 10)) t.scrollTop += r.top - tr.top - fh - (tr.height - fh) / 3;
  }
  // 今読んでいる条（位置から求める。キーでのコピーと「2項」だけの検索で使う）
  function currentArt(me) {
    var top = $("top").getBoundingClientRect().bottom + 8, lo = 0, hi = me.arts.length - 1, ans = null, mid, a, r;
    // 移動してきた先の条が画面に見えている間は、その条（法令の末尾の条は、画面のいちばん上まで上がらないため）
    a = me.hl && me.hl.a;
    if (a && a.el) { r = a.el.getBoundingClientRect(); if (r.bottom > top && r.top < innerHeight - 40) return a; }
    while (lo <= hi) {
      mid = (lo + hi) >> 1; a = me.arts[mid];
      if (!a.el) { hi = mid - 1; continue; }
      if (a.el.getBoundingClientRect().bottom > top) { ans = a; hi = mid - 1; } else lo = mid + 1;
    }
    return ans;
  }
  var findHits = [], findTimer = 0;
  // 複数の語で検索したとき、語ごとに少しずつ違う色を付ける（色は law.css の jl-hit-1 ～ 8。9語目からは1色目に戻る）
  var FIND_COLORS = 8;
  function clearFindColors() {
    if (!(window.CSS && CSS.highlights)) return;
    for (var k = 1; k <= FIND_COLORS; k++) CSS.highlights.delete("jl-hit-" + k);
  }
  // 検索の語の分け方：空白（半角・全角）で区切る。"…" で囲んだ部分は区切らず、空白を含む1語として、その並びのまま探す。
  // 日本語入力の引用符（＂ “ ” 〝 〞 〟）でも囲める。閉じていない引用符は、そこから最後までを1語にする。同じ語は1語と数える
  var QUOTES = "\"\uFF02\u201C\u201D\u301D\u301E\u301F";
  function splitWords(raw) {
    var q = "[" + QUOTES + "]", nq = "[^" + QUOTES + "]";
    var re = new RegExp(q + "(" + nq + "+)(?:" + q + "|$)|([^\\s\\u3000" + QUOTES + "]+)", "g"), out = [], m, t;
    while ((m = re.exec(raw || "")) !== null) {
      t = m[1] !== undefined ? m[1].trim() : m[2];
      if (t && out.indexOf(t) < 0) out.push(t);
    }
    return out;
  }
  // 囲んだ語の中の空白は、半角でも全角でも当たるようにする（日本語入力では全角の空白になりやすい）
  function spaceForms(t) {
    if (!/[ \u3000]/.test(t)) return [t];
    var a = t.replace(/\u3000/g, " "), b = t.replace(/ /g, "\u3000"), out = [t];
    if (out.indexOf(a) < 0) out.push(a);
    if (out.indexOf(b) < 0) out.push(b);
    return out;
  }
  // 「この法令の本則を検索」に、数字だけ、又は「281条」「3条の2」「281条2項」と入れたとき：
  // 語としては探さず、その条（項）に移る。本則にその条がなければ、今までどおり語として探す。
  // 数字を語として探すときは、"281" のように囲む。→ 移り先の # の文字列（移らないときは null）
  function findArticle() {
    var me = cur, s = norm($("find").value), t, a;
    if (!me || !me.byKey || !/^第?[0-9]{1,4}条?(?:の[0-9]{1,3})*(?:第?[0-9]{1,3}項)?$/.test(s)) return null;
    t = JSA.parseInput(s);
    a = t && t.art ? me.byKey.get(JSA.artKey(t.art)) : null;
    return a ? makeHash(me.id, t.art, t.paragraph) : null;
  }
  function findGo() {
    var h = findArticle();
    if (!h) return false;
    if (location.hash === h) route(); else location.hash = h;
    return true;
  }
  function runFind() {
    var me = cur, n = $("find-n"), hls = [], count = 0;
    var terms = splitWords($("find").value).map(spaceForms);      // 語ごとに、探す形の並び
    clearFindColors();
    if (!me) return;
    if (findArticle()) terms = [];                                 // 条番号のときは、語としては探さない（移るのは、入力の処理の側）
    if (!terms.length) { me.arts.forEach(function (a) { if (a.li) a.li.hidden = false; }); findHits = []; n.textContent = findArticle() ? "条へ移動" : ""; return; }
    findHits = me.arts.filter(function (a) {
      if (a.text == null) a.text = plain(a.node);
      var ok = terms.every(function (forms) { return forms.some(function (t) { return a.text.indexOf(t) >= 0; }); });
      if (a.li) a.li.hidden = !ok;
      return ok;
    });
    n.textContent = findHits.length + "条";
    if (!(window.CSS && CSS.highlights && window.Highlight)) return;
    findHits.forEach(function (a) {
      if (!a.el || count > 3000) return;
      // 条の左のボタン（「☆登録」「本文」など）の文字には、色を付けない
      var w = document.createTreeWalker(a.el, NodeFilter.SHOW_TEXT, function (x) { return x.parentElement && x.parentElement.closest(".art-tools") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; }), node;
      while ((node = w.nextNode())) terms.forEach(function (forms, ti) {
        var c = ti % FIND_COLORS;
        forms.forEach(function (t) {
          var i = node.data.indexOf(t), r;
          while (i >= 0 && count <= 3000) {
            r = new Range(); r.setStart(node, i); r.setEnd(node, i + t.length);
            (hls[c] || (hls[c] = new Highlight())).add(r); count++; i = node.data.indexOf(t, i + t.length);
          }
        });
      });
    });
    hls.forEach(function (h, c) { CSS.highlights.set("jl-hit-" + (c + 1), h); });
  }
  function findStep(dir) {
    var me = cur, pick = null, i;
    if (!me || !findHits.length) return;
    if (dir > 0) pick = findHits.filter(function (a) { return a.idx > me.curIdx; })[0] || findHits[0];
    else { for (i = findHits.length - 1; i >= 0; i--) if (findHits[i].idx < me.curIdx) { pick = findHits[i]; break; } pick = pick || findHits[findHits.length - 1]; }
    if (location.hash === pick.href) route(); else location.hash = pick.href;
  }

  /* ---------- 操作のつなぎ込み ---------- */

  $("jump").addEventListener("submit", function (e) { e.preventDefault(); search(input.value); });
  input.addEventListener("input", function () { dirty = true; serial++; });
  Object.keys(TRAYS).forEach(function (k) { $(TRAYS[k]).addEventListener("click", function () { openTray(k); }); });
  function toggle(id, key) {
    var b = $(id);
    b.setAttribute("aria-pressed", String(view[key]));
    b.addEventListener("click", function () {
      view[key] = !view[key]; store.set(key, view[key]);
      b.setAttribute("aria-pressed", String(view[key]));
      if (key === "omit") b.textContent = view.omit ? "かっこ内表示" : "かっこ内省略";
      rerender();
    });
  }
  toggle("numeral", "numeral"); toggle("omit", "omit");
  if (view.omit) $("omit").textContent = "かっこ内表示";
  $("doc").addEventListener("click", function (e) {
    var artEl = e.target.closest("article.art"), a = artEl && elMap.get(artEl), b, pno, r;
    if (!a) return;
    b = e.target.closest("[data-act]");
    if (b) { act(a, b.dataset.act); return; }
    pno = e.target.closest(".pno");
    if (pno) { r = pno.getBoundingClientRect(); paraMenu(a, pno, r.left, r.bottom + 2); }
  });
  $("doc").addEventListener("contextmenu", function (e) {
    var artEl = e.target.closest("article.art"), a = artEl && elMap.get(artEl);
    // 文字を選んでいるとき、リンク・ボタンの上では、ブラウザーのメニューをそのまま出す
    if (!a || !e.target.closest(".pg") || e.target.closest("a,button") || String(getSelection()).trim()) return;
    e.preventDefault(); paraMenu(a, e.target, e.clientX, e.clientY);
  });
  document.addEventListener("pointerdown", function (e) { if (!menu.hidden && !menu.contains(e.target)) hideMenu(); }, true);
  // 画面を動かしたらメニューを閉じる（動いていないスクロールの知らせでは閉じない）
  addEventListener("scroll", function () { if (!menu.hidden && Math.abs(scrollY - menuY) > 4) hideMenu(); }, { passive: true });
  $("toc").addEventListener("click", function (e) {
    var a = e.target.closest("a");
    if (!a) return;
    $("toc").classList.remove("open");
    if (a.hash && a.hash === location.hash) { e.preventDefault(); route(); }
  });
  $("toc-open").addEventListener("click", function () { $("toc").classList.toggle("open"); });
  // 条番号のときは、打ち終わるのを少し長く待つ（「2」「28」「281」と打つ途中で動かないように）
  $("find").addEventListener("input", function () { clearTimeout(findTimer); findTimer = setTimeout(function () { runFind(); findGo(); }, findArticle() ? 600 : 200); });
  $("find").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); clearTimeout(findTimer); runFind(); if (!findGo()) findStep(e.shiftKey ? -1 : 1); } });
  $("find-prev").addEventListener("click", function () { findStep(-1); });
  $("find-next").addEventListener("click", function () { findStep(1); });
  function goHome(e) {
    e.preventDefault();
    if (location.hash) { try { history.pushState(null, "", location.href.split("#")[0]); } catch (x) { location.hash = ""; return; } }
    route();
  }
  $("home-link").addEventListener("click", goHome);
  $("home-link2").addEventListener("click", goHome);
  $("hf").addEventListener("input", drawHome);
  $("hf").addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); var b = $("home-quick").querySelector("button.open"); if (b) b.click(); }
  });
  twice($("h-reset"), function () { store.del("usage"); drawHome(); });
  $("badge").addEventListener("click", function (e) {
    e.preventDefault();
    var n = $("view").hidden ? $("lead") : $("unofficial");
    if (n) n.scrollIntoView({ block: "start" });
  });
  addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (!menu.hidden) hideMenu();
      else if (!tray.hidden) { closeTray(); input.focus(); }
      else $("toc").classList.remove("open");
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && /^[cl]$/i.test(e.key)) {
      // 今読んでいる条の本文（C）・リンク（L）をコピーする。ブラウザーによっては、ブラウザー自身の機能が先に動く
      var a = cur && (currentArt(cur) || (cur.hl && cur.hl.a));
      if (!a) return;
      e.preventDefault(); act(a, /c/i.test(e.key) ? "text" : "link");
    } else if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) {
      e.preventDefault(); input.focus(); input.select();
    }
  });
  ["民法709条", "借地借家法38条2項", "民法423条の2", "民訴133", "民訴規則53条"].forEach(function (s) {
    btn($("examples"), "btn", s, function () { input.value = s; search(s); }, s + " を検索");
  });
  addEventListener("hashchange", route);
  if (window.ResizeObserver) new ResizeObserver(measure).observe($("top")); else addEventListener("resize", measure);
  measure();
  route();
})();
