/* 上の帯の部品　bar.js 1.8.1　sympos㈱
 * 検索窓（法令名・規則名と条番号）・お気に入り・履歴・法令を選ぶ・規則を選ぶ・音声入力・使い方・コピーのメニューを、
 * 法令集（law.js）・規則のページ（rule.js）・サイトのトップと規則集のトップ（top.js）で共通に使う。
 * 画面ごとの違いは、呼ぶ側が渡す：
 *   root     このページから見た、サイトのトップの場所（"" 又は "../"）
 *   lawUrl   法令ID・条・項 → 法令集のアドレス
 *   go       選ばれた法令・規則を開く
 *   me       開いている法令・規則（無ければ null）　{ names, law, art(), hint }
 *   favHere  開いている法令・規則と、今読んでいる条（お気に入りの欄の「☆ …を登録」に使う）
 *   kind     お気に入りと履歴に出す種類　"l" 法令だけ（法令集）・"r" 規則だけ（規則集）・なし 両方（サイトのトップ）
 *   changed  登録・履歴が変わったとき　again 同じ場所を選んだとき　key 条のコピー　escape
 * 履歴・回数・設定・登録は、この端末のブラウザーにだけ残る。e-Gov に聞くのは、手元の一覧にない法令名を検索したときだけ。
 */
"use strict";
var JSABar = function (o) {
  var API = "https://laws.e-gov.go.jp/api/2/", ROOT = o.root;
  var $ = function (id) { return document.getElementById(id); };
  function el(parent, tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; if (parent) parent.append(x); return x; }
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
  var input = $("jump-q") || $("q"), dirty = false, serial = 0;
  function changed() { if (o.changed) o.changed(); }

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
    // 読むのは、要るときに1回だけ
    var wait = null;
    function ready() {
      if (wait) return wait;
      if (!/^https?:$/.test(location.protocol)) return (wait = Promise.resolve());
      var get = function (u) {
        return fetch(u, { credentials: "omit" }).then(function (r) { if (!r.ok) throw Error(); return r.json(); });
      };
      return (wait = Promise.all([get(ROOT + "db/rules.json"), get(ROOT + "db/aliases.json")]).then(function (v) {
        var rs = v[0].rules.map(function (x) { return [x.rule_id, x.title]; });
        if (rs.length < 90) return;
        load(rs, v[1].aliases.map(function (x) { return [x.alias, x.rule_id]; }).concat(snap.aliases));
      }).catch(function () {}));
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
    function url(code, art, p, words) {
      return ROOT + "r/" + code + ".html" + (art || words ? "#" : "") + (art ? "a" + [art.num].concat(art.branches).join("-") + (p ? "-p" + p : "") : "") + JSABar.words(words);
    }
    function aliasOf(code) {
      var t = norm(titles[code] || "");
      return (alias[code] || []).filter(function (x) { return x !== t; })[0] || "";
    }
    // 履歴の1行（「民事訴訟規則53条」「民事訴訟規則 送達」）が、規則集の規則のものか
    function owns(label) {
      return order.some(function (n) { var t = titles[n]; return label.indexOf(t) === 0 && /^(?:[0-9 ]|$)/.test(label.slice(t.length)); });
    }
    function all() { return order.map(function (n) { return { name: titles[n], code: n }; }); }
    return { ready: ready, search: search, url: url, aliasOf: aliasOf, owns: owns, all: all };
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

  var msg = $("msg"), toastEl = $("toast") || part("toast"), toastTimer = 0, menu = $("menu") || part("menu");
  function part(cls) { var e = el(document.body, "div", cls); e.id = cls; if (cls === "menu") e.hidden = true; else { e.setAttribute("role", "status"); e.setAttribute("aria-live", "polite"); } return e; }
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

  /* ---------- 帯の下に開く欄：お気に入り・履歴・法令を選ぶ・規則を選ぶ・音声入力 ---------- */

  var tray = $("tray"), trayMode = "", stopVoice = null;
  // iPhone・iPad には、マイクのボタンを出さない。ブラウザーの音声認識が2回目から効かなくなる不具合があり（WebKit 321436）、
  // 検索窓を押せば、キーボードのマイクで話せるため（v1.8.1）
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
    if ($("b-voice")) $("b-voice").remove();
    $("top").classList.add("no-mic"); store.del("voiceKeys");
  }
  var TRAYS = {};
  [["fav", "b-fav"], ["recent", "b-recent"], ["quick", "b-quick"], ["rules", "b-rules"], ["voice", "b-voice"]].forEach(function (x) { if ($(x[1])) TRAYS[x[0]] = x[1]; });
  var hereFav = [];
  function closeTray() {
    if (stopVoice) stopVoice();
    tray.hidden = true; tray.replaceChildren(); trayMode = "";
    Object.keys(TRAYS).forEach(function (k) { $(TRAYS[k]).setAttribute("aria-expanded", "false"); });
  }
  function openTray(mode) {
    var same = trayMode === mode;
    closeTray();
    if (same) return;
    if (mode === "fav") hereFav = o.favHere ? o.favHere() : [];   // 一覧を開いて帯が伸びる前に、読んでいる条を控える
    trayMode = mode; tray.hidden = false;
    $(TRAYS[mode]).setAttribute("aria-expanded", "true");
    ({ fav: drawFav, recent: drawRecent, quick: drawQuick, rules: drawRules, voice: drawVoice })[mode](tray);
  }
  function getUsage() { var u = store.get("usage", {}); return u && typeof u === "object" ? u : {}; }
  // 履歴は1つの控えに、法令と規則を30件ずつ残す。画面に出すのは、その画面の種類だけ
  function allRecent() {
    var r = store.get("recent", []);
    return (Array.isArray(r) ? r : []).filter(function (x) { return typeof x === "string"; }).slice(0, 60);
  }
  function shownHere(label) { return !o.kind || (o.kind === "r") === Rules.owns(label); }
  function getRecent() { return allRecent().filter(shownHere).slice(0, 30); }
  function clearRecent() {   // 見えている種類だけを消す
    var rest = o.kind ? allRecent().filter(function (x) { return !shownHere(x); }) : [];
    if (rest.length) store.set("recent", rest); else store.del("recent");
  }
  function getFavs() { return JSAFav.laws().filter(function (x) { return !o.kind || x.k === o.kind; }); }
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
      store.set("recent", allRecent().filter(function (x) { return x !== label; }));
      redraw();
    }, label + " を履歴から削除");
  }

  /* ---------- お気に入り（登録と保存は fav.js。規則集の規則のページと共通） ---------- */

  function favFlip(x) {
    var r = JSAFav.toggle(x);
    toast(r === "on" || r === "off" ? JSAFav.label(x) + "：" + JSAFav.msg[r] : JSAFav.msg[r]);
  }
  function favUrl(x) {
    var art = x.a ? JSA.artKeyFromNum(x.a) : null;
    return x.k === "r" ? Rules.url(x.i, art) : o.lawUrl(x.i, art);
  }
  function favRow(list, x, name, sub) {
    var row = el(list, "div", "pick"), a = el(row, "a", "open", name), full = JSAFav.label(x), b;
    a.href = favUrl(x); a.title = full + "を開く";
    a.addEventListener("click", function (e) {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.href.split("#")[0] !== location.href.split("#")[0]) return;
      // 同じ画面の中で移るとき：欄を閉じる。今と同じ場所なら、位置を合わせ直す
      closeTray();
      if (a.href === location.href && o.again) { e.preventDefault(); o.again(); }
    });
    if (sub) el(a, "span", "sub", sub);
    b = btn(row, "mini", "外す", function () { JSAFav.press(b, x, function () { favFlip(x); }); }, full + "を、お気に入りから外す");
  }
  // 一覧に並べるのは、法令と規則だけ（条は、件数だけを添える。条そのものは、その法令を開いたときに出す）
  function favLaws(list, max) {
    getFavs().slice(0, max || 500).forEach(function (x) {
      var n = JSAFav.arts(x.k, x.i).length;
      favRow(list, x, JSAFav.label(x), [x.k === "r" && !o.kind ? "最高裁判所規則" : "", n ? "登録した条 " + n + "件" : ""].filter(Boolean).join("　／　"));
    });
  }
  var FAV_NOTE = "条は、その法令・規則を開いたときに、目次の上に出ます。登録は、この端末のこのブラウザーにだけ残ります。ブラウザーの閲覧データを消すと、一緒に消えます。";
  var OTHER = o.kind === "l" ? "規則の分は、規則集とサイトのトップに出ます。" : o.kind === "r" ? "法令の分は、法令集とサイトのトップに出ます。" : "";
  FAV_NOTE += OTHER;
  var FAV_HOW = o.kind ? (o.kind === "r" ? "規則" : "法令") + "名の下の「☆ お気に入りに登録」、又は条の左の「☆登録」を押すと、ここに並びます。" : "法令名の下の「☆ お気に入りに登録」、又は条の左の「☆登録」を押すと、その法令がここに並びます。規則集の規則も登録できます。";
  function drawFav(host) {
    host.replaceChildren();
    var n = getFavs().length, h = el(host, "div", "tray-head"), here, mine, list;
    el(h, "strong", null, "お気に入り");
    here = hereFav;
    if (here.length) {
      here.forEach(function (x) {
        var on = JSAFav.has(x), b;
        b = btn(h, "btn fav-here" + (on ? " on" : ""), (on ? "★ " + JSAFav.label(x) + "（登録済み）" : "☆ " + JSAFav.label(x) + "を登録"),
          function () { JSAFav.press(b, x, function () { favFlip(x); }); },
          JSAFav.label(x) + (on ? "を、お気に入りから外します" : "を、お気に入りに登録します"));
      });
    }
    el(h, "span", "sp");
    if (n) twice(btn(h, "btn", "全部外す"), function () { JSAFav.clear(o.kind); });
    btn(h, "btn", "閉じる", closeTray);
    mine = here.length ? JSAFav.arts(here[0].k, here[0].i) : [];
    if (mine.length) {
      el(host, "p", "fav-h", here[0].n + "の条（" + mine.length + "件）");
      list = el(host, "div", "picks fav-arts");
      mine.forEach(function (x) { favRow(list, x, JSAFav.artLabel(x.a), JSAFav.bare(x)); });
      el(host, "p", "fav-h", "登録した" + (o.kind === "l" ? "法令" : o.kind === "r" ? "規則" : "法令・規則") + "（" + n + "件）");
    }
    if (n) favLaws(el(host, "div", "picks fav-laws"));
    el(host, "p", "note", (n ? "" : "まだ登録がありません。" + FAV_HOW) + FAV_NOTE);
  }
  function drawRecent(host) {
    host.replaceChildren();
    var recent = getRecent(), h = el(host, "div", "tray-head"), list;
    el(h, "strong", null, "履歴"); el(h, "span", "sp");
    if (recent.length) twice(btn(h, "btn", "履歴を消去"), function () { clearRecent(); drawRecent(host); changed(); });
    btn(h, "btn", "閉じる", closeTray);
    if (!recent.length) { el(host, "p", "note", "まだ履歴はありません。検索すると、直近の30件がこの端末に残ります。" + OTHER); return; }
    list = el(host, "div", "picks");
    recent.forEach(function (label) { recentRow(list, label, function () { drawRecent(host); changed(); }); });
    if (OTHER) el(host, "p", "note", OTHER);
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
    twice(btn(h, "btn", "頻度をリセット"), function () { store.del("usage"); draw(); changed(); });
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
    filter.focus({ preventScroll: true });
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
    all.href = ROOT + "r/index.html";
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
    draw(); Rules.ready().then(function () { if (trayMode === "rules") draw(); });
    filter.focus({ preventScroll: true });
  }
  function drawVoice(host) {
    // 検索窓に移ってから聞き取る（指で触る画面では、文字盤が出て隠れるので移らない）
    var box = input.closest(".search-box"), stop;
    if (!(window.matchMedia && matchMedia("(pointer: coarse)").matches)) { input.focus({ preventScroll: true }); input.select(); }
    box.classList.add("listening");
    stop = JSAVoice.draw(host, {
      close: closeTray, local: store.get("voiceLocal", false) === true, setLocal: function (v) { store.set("voiceLocal", v); },
      onText: function (s) { input.value = s; dirty = true; serial++; },
      onDone: function (s) { search(s); }
    });
    stopVoice = function () { stopVoice = null; box.classList.remove("listening"); stop(); };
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
    var wait = Promise.race([Rules.ready(), new Promise(function (r) { setTimeout(r, 2500); })]);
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
    var name = title + (parsed.art ? JSA.artLabelFW(parsed.art).slice(1).normalize("NFKC") + (parsed.paragraph ? "第" + parsed.paragraph + "項" : "") : "") + (parsed.words ? " " + parsed.words : "");
    var count = { true: 0, false: 0 };
    store.set("recent", [name].concat(allRecent().filter(function (x) { return x !== name; })).filter(function (x) { return ++count[Rules.owns(x)] <= 30; }));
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
    if (f) f.focus({ preventScroll: true });
  }
  function choose(law, parsed) {
    closeTray(); say(""); remember(law, parsed);
    o.go(law, parsed);
  }
  // 手元の一覧（規則・主要100法令・一度開いた法令名・今開いている法令）だけで、名前が分かるか
  function known(p, me) {
    if (!p) return false;
    if (!p.lawName) return !!(me && p.art);
    var title = JSA.resolveAbbrev(p.lawName), names = store.get("names", {});
    return !!((me && me.names.indexOf(title) >= 0) || Rules.search(p.lawName).length || Object.prototype.hasOwnProperty.call(Quick.ids, title) ||
      (names && names.t && Object.prototype.hasOwnProperty.call(names.t, title)));
  }
  var Q = "\"\uFF02\u201C\u201D\u301D\u301E\u301F";   // 語を囲む引用符（本則の検索と同じ）
  function read(s, words) { var p = JSA.parseInput(s); if (p && words) p.words = words; return p; }
  // 「憲法　学問」「憲法 21条 表現」のように、名前（と条番号）の後ろに空白で区切った語があれば、分ける。
  // → { parsed（words は語）, whole（語とせずに全部を名前と読んだもの。名前が手元の一覧にないときだけ） }
  function split(raw, me) {
    var parts = raw.match(new RegExp("[" + Q + "][^" + Q + "]*[" + Q + "]?|[^\\s\u3000" + Q + "]+", "g")) || [], k, p, rest;
    if (parts.length < 2) return { parsed: read(raw) };
    for (k = parts.length; k > 0; k--) {
      p = read(parts.slice(0, k).join(""), parts.slice(k).join(" "));
      if (known(p, me)) return { parsed: p };
    }
    p = JSA.parseInput(parts[0]); rest = parts.slice(1).join(" ");
    // 法令を開いていて、先頭が法令名らしくないとき：全部を、開いている法令の中で探す語とみる
    if (me && !(p && /(?:法|法律|憲法|令|規則|規程|条例|条約)$/.test(p.lawName))) return { parsed: { lawName: "", art: null, paragraph: null, words: parts.join(" ") } };
    return { parsed: read(parts[0], rest), whole: JSA.parseInput(raw) };
  }
  // 空白なしで続けたとき（「憲法学問」。音声入力で起きやすい）：手元の一覧にある、いちばん長い名前で区切る
  function cut(raw, me) {
    for (var k = raw.length - 1; k > 1; k--) {
      var p = read(raw.slice(0, k), raw.slice(k));
      if (p && p.lawName && known(p, me)) return p;
    }
    return null;
  }
  function exactly(laws) { return laws.length === 1 && (laws[0].rule || laws[0].exact); }
  function search(raw) {
    closeTray();
    var token = ++serial, me = o.me ? o.me() : null, base, parsed, both, p;
    dirty = false; raw = String(raw || "").trim().slice(0, 300);
    // 「3条の2 2項」のように空白で区切った項・号は、「第」を補って枝番と読み違えないようにする
    raw = raw.replace(/([0-9０-９〇一二三四五六七八九十百千])[\s　]+(?=[0-9０-９〇一二三四五六七八九十百千]+[項号])/g, "$1第");
    // 法令を開いているときは「2項」だけでも、今の条の項として読む
    base = me && me.art();
    if (base && /^(第)?[一二三四五六七八九十百０-９0-9]+項$/.test(raw)) raw = JSA.artLabelFW(base) + "第" + raw.replace(/^第/, "");
    both = split(raw, me); parsed = both.parsed;
    if (!parsed || (!parsed.lawName && !me)) { say("法令名・規則名と条番号を入力してください。", true); return; }
    say("検索中…");
    if (me && (!parsed.lawName || me.names.indexOf(JSA.resolveAbbrev(parsed.lawName)) >= 0)) {
      p = Promise.resolve([me.law]);
    } else p = resolve(parsed.lawName).then(function (laws) {
      if (!both.whole || !both.whole.lawName || exactly(laws)) return laws;
      // 名前の途中に空白を入れただけかもしれないので、つなげた名前でも探す
      return resolve(both.whole.lawName).then(function (w) { if (!w.length) return laws; parsed = both.whole; return w; });
    }).then(function (laws) {
      var c = laws.length ? null : cut(raw.replace(/[\s　]+/g, ""), me);
      if (!c) return laws;
      parsed = c;
      return me && me.names.indexOf(JSA.resolveAbbrev(c.lawName)) >= 0 ? [me.law] : resolve(c.lawName);
    });
    p.then(function (laws) {
      if (token !== serial) return;
      if (!laws.length) { say("該当する法令・規則がありません。正式名称でもお試しください。" + (me ? me.hint : ""), true); return; }
      if (exactly(laws)) { choose(laws[0], parsed); return; }
      say("該当する法令を選んでください。");
      showCandidates(laws, parsed);
    }, function () { if (token === serial) say("法令を検索できません。通信状況を確かめてください。", true); });
  }

  /* ---------- 英訳（日本法令外国語訳データベースのページを、別のウィンドウで開くだけ） ----------
   * 相手のサイトは、TOP を開いてからでないと法令のページを開けない決まりなので、2段階にする。
   *   1回目　TOP を開き、この画面に「…の英訳へ進む」のポップアップを出す。利用者が TOP を見てから押す
   *   しばらくの間（最後に開いてから ENTER 分）は、直接開く。案内に回されたときのために「TOPから開き直す」を出す
   * TOP を自動で通り抜ける作りにはしない。相手のサイトがどう応じたかは、こちらからは分からない */
  var EN_HOME = "https://www.japaneselawtranslation.go.jp/", ENTER = 60 * 60000, enWin = null;
  var EN_TIP = "日本法令外国語訳データベース（法務省）の、日本語と英語を並べたページを、別のウィンドウで開きます。翻訳は正文ではなく、最終改正版でないものも含まれます。";
  function aside(url, below) {
    var aw = screen.availWidth || 1200, ah = screen.availHeight || 800, size = "", top, h, old = enWin;
    enWin = null;
    if (innerWidth >= 700) {
      h = Math.min(900, Math.max(400, ah - 80)); top = null;
      // TOP は、この画面のポップアップ（below）を隠さないように、その下に低く開く
      if (below) { top = Math.round((window.screenY || 0) + Math.max(0, outerHeight - innerHeight) + below.getBoundingClientRect().bottom + 12); h = Math.max(300, Math.min(520, (screen.availTop || 0) + ah - top - 40)); }
      size = ",width=" + Math.min(1100, Math.max(480, aw - 80)) + ",height=" + h + (top == null ? "" : ",top=" + top + ",left=" + Math.round((window.screenX || 0) + 40));
    }
    try { if (old && !old.closed) old.close(); } catch (e) {}
    if (!below) { window.open(url, "_blank", "noopener,noreferrer" + size); return true; }   // noopener を付けると、開けたかどうかは返らない
    if (!document.querySelector('meta[name="referrer"]')) { var m = el(document.head, "meta"); m.name = "referrer"; m.content = "no-referrer"; }   // どのページから来たかを渡さない
    // TOP のウィンドウだけは、次に進むときにこちらから閉じるため、つながりを残して開く（法令のページは、つながりを渡さない）
    try { enWin = window.open(url, "_blank", size.slice(1)); } catch (e) {}
    return !!enWin;
  }
  function enTray(title) {
    closeTray(); trayMode = "en"; tray.hidden = false;
    var h = el(tray, "div", "tray-head"); el(h, "strong", null, title); return h;
  }
  function enDirect(page) {
    store.set("enTop", Date.now());
    var h = enTray("英訳");
    el(h, "span", null, "別のウィンドウで開きました。"); el(h, "span", "sp");
    btn(h, "btn", "TOPから開き直す", function () { enFirst(page); }); btn(h, "btn", "閉じる", closeTray);
    el(tray, "p", "note", "英訳サイトに「TOP画面から操作してください」と出たときは、［TOPから開き直す］を押してください。");
    aside(page.url, null);
  }
  // 1回目：画面の上の方の中央に、小さな画面（ポップアップ）を出して、次に押すボタンをはっきり見せる
  function enFirst(page) {
    closeTray();
    var d = el(document.body, "dialog", "pop"), ol, one, go, a;
    el(d, "h2", null, page.name + "の英訳").id = "pop-h"; d.setAttribute("aria-labelledby", "pop-h");
    ol = el(d, "ol");
    one = el(ol, "li", null, innerWidth < 700 ? "別のタブに、英訳サイト（法務省）の TOP が開きます。表示されたら、このページのタブに戻ります。" : "別のウィンドウに、英訳サイト（法務省）の TOP が開きます。表示されるまで待ちます。");
    el(ol, "li", null, innerWidth < 700 ? "次のボタンを押します。" : "表示されたら、次のボタンを押します。");
    go = btn(d, "btn go", page.name + "の英訳へ進む", function () { d.close(); enDirect(page); });
    el(d, "p", "note", "最初に TOP を開くのは、英訳サイトの決まりです。しばらくの間は、次から直接開きます。");
    btn(d, "btn", "やめる", function () { d.close(); });
    d.addEventListener("close", function () { d.remove(); });
    d.addEventListener("click", function (e) { if (e.target === d) { var r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });   // 外側を押したら閉じる
    d.showModal(); go.focus();
    if (!aside(EN_HOME, d)) {
      one.textContent = "別のウィンドウを開けませんでした。次のリンクから TOP を開きます。　";
      a = el(one, "a", null, "英訳サイトの TOP"); a.href = EN_HOME; a.target = "_blank"; a.rel = "noopener noreferrer";
    }
  }
  // pages：[{ url, part }]　name：法令・規則の名前
  function enLinks(parent, pages, name) {
    pages.forEach(function (p) {
      parent.append("　／　");
      var a = el(parent, "a", "src en", "英訳" + (p.part ? "（" + p.part + "）" : "")), page = { url: p.url, name: name + (p.part ? "（" + p.part + "）" : "") };
      a.href = p.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.title = EN_TIP;
      a.addEventListener("click", function (ev) {
        // 新しいタブで開く操作（Ctrl+クリックなど）は、ブラウザーの普通の動きに任せる
        if (ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        var d = Date.now() - store.get("enTop", 0);
        if (d >= 0 && d < ENTER) enDirect(page); else enFirst(page);
      });
    });
  }

  /* ---------- 使い方（h フォルダのマニュアル）を、画面の右側に開く ----------
   * 開いたままで検索やコピーができ、ほかの法令・規則に移っても開いたままにする（このタブの中だけで覚える）。
   * 広い画面では本文を左に寄せ、狭い画面では全面に出す。読んでいた所は、マニュアルの側（h/help.js）が覚える */
  var Help = (function () {
    var HOME = ROOT + "h/", root = document.documentElement, side = null, frame = null, big = null, tools = document.querySelector("#top .top-tools"), b;
    function mem(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {} return null; }
    function file() { var p = null; try { p = JSON.parse(mem("jl.helpPos")); } catch (e) {} return p && p.p === "full.html" ? "full.html" : "index.html"; }
    function isOpen() { return !!side && !side.hidden; }
    function fit() { if (isOpen()) root.style.setProperty("--help-top", $("top").offsetHeight + "px"); }
    // 本文の幅が変わっても、読んでいる所を動かさない
    function steady(fn) {
      var box = document.querySelector("main"), x = box && box.getBoundingClientRect().left + 60, top = $("top").offsetHeight, e = null, i, y;
      for (i = 14; scrollY > 0 && box && !e && i < 400; i += 16) { e = document.elementFromPoint(x, top + i); e = e && e.closest("main article, main p, main li, main h2"); }
      y = e && e.getBoundingClientRect().top;
      fn();
      // 画面の外の条の高さは、描くまで分からないので、落ち着くまで数回合わせ直す
      (function fix(n) { var d = e ? e.getBoundingClientRect().top - y : 0; if (Math.abs(d) >= 1) scrollBy(0, d); if (e && n) requestAnimationFrame(function () { fix(n - 1); }); })(8);
    }
    function build() {
      side = el(document.body, "aside", "help-side"); side.id = "help"; side.setAttribute("aria-label", "使い方");
      var h = el(side, "div", "help-head"), a;
      el(h, "strong", null, "使い方"); el(h, "span", "sp");
      a = el(h, "a", "btn", "別のタブで開く"); a.target = "_blank"; a.rel = "noopener"; a.href = HOME + file();
      a.addEventListener("click", function () { a.href = HOME + file(); });
      btn(h, "btn", "閉じる", shut);
      frame = el(side, "iframe"); frame.title = "使い方（マニュアル）"; frame.src = HOME + file();
    }
    function open(want) {
      steady(function () { if (!side) build(); side.hidden = false; root.classList.add("helping"); });
      b.setAttribute("aria-expanded", "true"); mem("jl.help", "1"); fit();
      if (want && want !== file()) { mem("jl.helpPos", JSON.stringify({ p: want, y: 0 })); try { frame.contentWindow.location.replace(HOME + want); } catch (e) { frame.src = HOME + want; } }
    }
    function shut() {
      if (big) { big.remove(); big = null; }
      var inside = side.contains(document.activeElement);
      steady(function () { side.hidden = true; root.classList.remove("helping"); });
      b.setAttribute("aria-expanded", "false"); mem("jl.help", null);
      if (inside) b.focus({ preventScroll: true });
    }
    function flip() { if (isOpen()) shut(); else open(); }
    function zoom(src, alt) {
      if (!/^img\/[\w-]+\.png$/.test(src)) return;
      if (big) big.remove();
      big = btn(document.body, "help-big", null, function () { big.remove(); big = null; frame.focus(); }, "大きい絵を閉じる");
      var i = el(big, "img"); i.src = HOME + src; i.alt = alt; big.focus();
    }
    // マニュアルの側からの知らせ（Esc が押された・絵が押された）
    addEventListener("message", function (e) {
      if (!frame || e.source !== frame.contentWindow || !e.data || typeof e.data !== "object") return;
      if (e.data.help === "close") shut();
      else if (e.data.help === "img") zoom(String(e.data.src), String(e.data.alt || ""));
    });
    // ページの中の「かんたん操作ガイド」「操作マニュアル」も、右側に開く（新しいタブで開く操作は、ブラウザーに任せる）
    document.querySelectorAll("a[data-help]").forEach(function (a) {
      a.addEventListener("click", function (e) { if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); open(a.getAttribute("data-help")); });
    });
    b = btn(tools, "btn b-help", "？", flip, "使い方（画面の右側にマニュアルを開きます）");
    b.id = "b-help"; b.setAttribute("aria-expanded", "false");
    if (window.ResizeObserver) new ResizeObserver(fit).observe($("top")); else addEventListener("resize", fit);
    if (mem("jl.help")) open();
    return { flip: flip, escape: function () { if (big) big.click(); else if (isOpen()) shut(); else return false; return true; } };
  })();

  /* ---------- 本文の前の目次（法令集は law.js が作る。規則のページは、前もって作ってある） ---------- */
  // 閉じたら、次に開く法令・規則でも閉じておく。今いる場所と同じリンクを押したときは、位置を合わせ直す
  function mokuji(d) {
    d.open = store.get("mokuji", true) !== false;
    d.addEventListener("toggle", function () { store.set("mokuji", d.open); });
    d.addEventListener("click", function (e) {
      var a = e.target.closest("a");
      if (a && a.hash === location.hash && o.again && !(e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) { e.preventDefault(); o.again(); }
    });
  }

  /* ---------- 操作のつなぎ込み ---------- */

  $("jump").addEventListener("submit", function (e) { e.preventDefault(); search(input.value); });
  // 聞き取りの途中で手で打ち始めたら、音声入力をやめる（打った文字を上書きしない）
  input.addEventListener("input", function () { dirty = true; serial++; if (trayMode === "voice") closeTray(); });
  Object.keys(TRAYS).forEach(function (k) { $(TRAYS[k]).addEventListener("click", function () { openTray(k); }); });
  document.addEventListener("pointerdown", function (e) { if (!menu.hidden && !menu.contains(e.target)) hideMenu(); }, true);
  // 画面を動かしたらメニューを閉じる（動いていないスクロールの知らせでは閉じない）
  addEventListener("scroll", function () { if (!menu.hidden && Math.abs(scrollY - menuY) > 4) hideMenu(); }, { passive: true });
  addEventListener("keydown", function (e) {
    if (document.querySelector("dialog[open]")) return;   // ポップアップが開いている間は、ポップアップに任せる
    if (e.key === "Escape") {
      if (!menu.hidden) hideMenu();
      else if (!tray.hidden) { closeTray(); input.focus({ preventScroll: true }); }
      else if (!Help.escape() && o.escape) o.escape();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && /^[cl]$/i.test(e.key)) {
      // 今読んでいる条の本文（C）・リンク（L）をコピーする。ブラウザーによっては、ブラウザー自身の機能が先に動く
      if (o.key && o.key(/c/i.test(e.key) ? "text" : "link")) e.preventDefault();
    } else if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) {
      e.preventDefault(); input.focus({ preventScroll: true }); input.select();
    } else if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) {
      e.preventDefault(); Help.flip();
    }
  });
  // 帯の中の欄に文字を打つと、ブラウザーが「帯の下に隠れている」と見て画面を動かすことがある。打つ間だけ、移動先の余白を外して防ぐ
  var still = 0;
  ["beforeinput", "keydown"].forEach(function (n) {
    $("top").addEventListener(n, function (e) {
      var on = document.documentElement.classList;
      clearTimeout(still); on.toggle("typing", e.key !== "Enter" && e.inputType !== "insertLineBreak");   // Enter で移るときは、余白が要る
      still = setTimeout(function () { on.remove("typing"); }, 80);
    }, true);
  });
  // 登録・履歴が変わったとき（ほかのタブでの変更を含む）：開いている欄を書き直す
  JSAFav.onChange(function () { changed(); if (trayMode === "fav") drawFav(tray); });
  addEventListener("storage", function (e) { if (e.key === "jl.recent" || e.key === null) { changed(); if (trayMode === "recent") drawRecent(tray); } });
  addEventListener("pageshow", function (e) { if (e.persisted) { closeTray(); say(""); changed(); } });
  // 表示の設定のボタン（123・かっこ内省略）。設定は法令集と規則集で共通
  function setting(id, key, apply) {
    var b = $(id), on = store.get(key, false) === true;
    if (!b) return;
    function paint() { b.setAttribute("aria-pressed", String(on)); if (key === "omit") b.textContent = on ? "かっこ内表示" : "かっこ内省略"; }
    b.addEventListener("click", function () { on = !on; store.set(key, on); paint(); if (apply) apply(on); });
    paint();
  }

  return { $: $, el: el, btn: btn, store: store, norm: norm, Rules: Rules, Quick: Quick, say: say, toast: toast, copy: copy, showMenu: showMenu, hideMenu: hideMenu, twice: twice,
    closeTray: closeTray, trayOpen: function () { return !tray.hidden; }, getUsage: getUsage, getRecent: getRecent, clearRecent: clearRecent, getFavs: getFavs, lawRow: lawRow, recentRow: recentRow,
    favFlip: favFlip, favUrl: favUrl, favLaws: favLaws, favNote: FAV_NOTE, favHow: FAV_HOW, enLinks: enLinks, mokuji: mokuji, fetchJson: fetchJson, shortTitle: shortTitle, search: search, setting: setting, input: input,
    typed: function () { return dirty; } };
};
// 条の目印　例　#408AC0000000109.a133-p2
JSABar.hash = function (id, art, p, item) {
  return "#" + id + (art ? ".a" + [art.num].concat(art.branches).join("-") + (p ? "-p" + p + (item ? "-" + item : "") : "") : "");
};
// 引用の形　例　民法７０９条／借地借家法３８条２項／民法４２３条の２第１項（枝番の後ろは「第」を入れて読み違いを防ぐ）。item は号（枝番は 2_2）
JSABar.cite = function (name, art, p, item) {
  var fw = JSA.toFullwidthDigits, s = name + JSA.artLabelFW(art).slice(1), br = art.branches.length > 0, parts;
  if (p) s += (br ? "第" : "") + fw(p) + "項";
  if (item) { parts = String(item).split("_"); s += (br && !p ? "第" : "") + fw(parts[0]) + "号" + parts.slice(1).map(function (x) { return "の" + fw(x); }).join(""); }
  return s;
};
// 探す語を、アドレスの # の後ろに付ける形にする（# の後ろなので、サイトの置き場には送られない）
JSABar.words = function (w) { return w ? "?q=" + encodeURIComponent(w) : ""; };
