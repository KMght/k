/* 上の帯の部品　bar.js 1.4.0　sympos㈱
 * 検索窓（法令名・規則名と条番号）・お気に入り・履歴・法令を選ぶ・規則を選ぶ・音声入力・コピーのメニューを、
 * 法令集（law.js）・規則のページ（rule.js）・サイトのトップと規則集のトップ（top.js）で共通に使う。
 * 画面ごとの違いは、呼ぶ側が渡す：
 *   root     このページから見た、サイトのトップの場所（"" 又は "../"）
 *   lawUrl   法令ID・条・項 → 法令集のアドレス
 *   go       選ばれた法令・規則を開く
 *   me       開いている法令・規則（無ければ null）　{ names, law, art(), hint }
 *   favHere  開いている法令・規則と、今読んでいる条（お気に入りの欄の「☆ …を登録」に使う）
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
    function url(code, art, p) {
      return ROOT + "r/" + code + ".html" + (art ? "#a" + [art.num].concat(art.branches).join("-") + (p ? "-p" + p : "") : "");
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
    JSAFav.laws().slice(0, max || 500).forEach(function (x) {
      var n = JSAFav.arts(x.k, x.i).length;
      favRow(list, x, JSAFav.label(x), [x.k === "r" ? "最高裁判所規則" : "", n ? "登録した条 " + n + "件" : ""].filter(Boolean).join("　／　"));
    });
  }
  var FAV_NOTE = "条は、その法令・規則を開いたときに、目次の上に出ます。登録は、この端末のこのブラウザーにだけ残ります。ブラウザーの閲覧データを消すと、一緒に消えます。";
  var FAV_HOW = "法令名の下の「☆ お気に入りに登録」、又は条の左の「☆登録」を押すと、その法令がここに並びます。規則集の規則も登録できます。";
  function drawFav(host) {
    host.replaceChildren();
    var n = JSAFav.laws().length, h = el(host, "div", "tray-head"), here, mine, list;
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
    if (n) twice(btn(h, "btn", "全部外す"), function () { JSAFav.clear(); });
    btn(h, "btn", "閉じる", closeTray);
    mine = here.length ? JSAFav.arts(here[0].k, here[0].i) : [];
    if (mine.length) {
      el(host, "p", "fav-h", here[0].n + "の条（" + mine.length + "件）");
      list = el(host, "div", "picks fav-arts");
      mine.forEach(function (x) { favRow(list, x, JSAFav.artLabel(x.a), JSAFav.bare(x)); });
      el(host, "p", "fav-h", "登録した法令・規則（" + n + "件）");
    }
    if (n) favLaws(el(host, "div", "picks fav-laws"));
    el(host, "p", "note", (n ? "" : "まだ登録がありません。" + FAV_HOW) + FAV_NOTE);
  }
  function drawRecent(host) {
    host.replaceChildren();
    var recent = getRecent(), h = el(host, "div", "tray-head"), list;
    el(h, "strong", null, "履歴"); el(h, "span", "sp");
    if (recent.length) twice(btn(h, "btn", "履歴を消去"), function () { store.del("recent"); drawRecent(host); changed(); });
    btn(h, "btn", "閉じる", closeTray);
    if (!recent.length) { el(host, "p", "note", "まだ履歴はありません。検索すると、直近の30件がこの端末に残ります。"); return; }
    list = el(host, "div", "picks");
    recent.forEach(function (label) { recentRow(list, label, function () { drawRecent(host); changed(); }); });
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
    if (f) f.focus({ preventScroll: true });
  }
  function choose(law, parsed) {
    closeTray(); say(""); remember(law, parsed);
    o.go(law, parsed);
  }
  function search(raw) {
    closeTray();
    var token = ++serial, me = o.me ? o.me() : null, base, parsed, p;
    dirty = false; raw = String(raw || "").trim().slice(0, 300);
    // 「3条の2 2項」のように空白で区切った項・号は、「第」を補って枝番と読み違えないようにする
    raw = raw.replace(/([0-9０-９〇一二三四五六七八九十百千])[\s　]+(?=[0-9０-９〇一二三四五六七八九十百千]+[項号])/g, "$1第");
    // 法令を開いているときは「2項」だけでも、今の条の項として読む
    base = me && me.art();
    if (base && /^(第)?[一二三四五六七八九十百０-９0-9]+項$/.test(raw)) raw = JSA.artLabelFW(base) + "第" + raw.replace(/^第/, "");
    parsed = JSA.parseInput(raw);
    if (!parsed || (!parsed.lawName && !me)) { say("法令名・規則名と条番号を入力してください。", true); return; }
    say("検索中…");
    if (me && (!parsed.lawName || me.names.indexOf(JSA.resolveAbbrev(parsed.lawName)) >= 0)) {
      p = Promise.resolve([me.law]);
    } else p = resolve(parsed.lawName);
    p.then(function (laws) {
      if (token !== serial) return;
      if (!laws.length) { say("該当する法令・規則がありません。正式名称でもお試しください。" + (me ? me.hint : ""), true); return; }
      if (laws.length === 1 && (laws[0].rule || laws[0].exact)) { choose(laws[0], parsed); return; }
      say("該当する法令を選んでください。");
      showCandidates(laws, parsed);
    }, function () { if (token === serial) say("法令を検索できません。通信状況を確かめてください。", true); });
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
    if (e.key === "Escape") {
      if (!menu.hidden) hideMenu();
      else if (!tray.hidden) { closeTray(); input.focus({ preventScroll: true }); }
      else if (o.escape) o.escape();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && /^[cl]$/i.test(e.key)) {
      // 今読んでいる条の本文（C）・リンク（L）をコピーする。ブラウザーによっては、ブラウザー自身の機能が先に動く
      if (o.key && o.key(/c/i.test(e.key) ? "text" : "link")) e.preventDefault();
    } else if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) {
      e.preventDefault(); input.focus({ preventScroll: true }); input.select();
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
    closeTray: closeTray, trayOpen: function () { return !tray.hidden; }, getUsage: getUsage, getRecent: getRecent, lawRow: lawRow, recentRow: recentRow,
    favFlip: favFlip, favUrl: favUrl, favLaws: favLaws, favNote: FAV_NOTE, favHow: FAV_HOW, fetchJson: fetchJson, shortTitle: shortTitle, search: search, setting: setting, input: input,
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
// 「英訳」のリンクを並べる（日本法令外国語訳データベースのページを、別のウィンドウで開くだけ）。pages：[{ url, part }]
JSABar.enLinks = function (parent, pages) {
  var EN_TIP = "日本法令外国語訳データベース（法務省）の、日本語と英語を並べたページを、別のウィンドウで開きます。翻訳は正文ではなく、最終改正版でないものも含まれます。";
  function openAside(ev) {
    // 新しいタブで開く操作（Ctrl+クリックなど）と、幅の狭い画面は、ブラウザーの普通の動きに任せる
    if (ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey || window.innerWidth < 700) return;
    var w = Math.min(1100, Math.max(480, (screen.availWidth || 1200) - 80)), h = Math.min(900, Math.max(400, (screen.availHeight || 800) - 80));
    try { window.open(this.href, "_blank", "noopener,noreferrer,width=" + w + ",height=" + h); ev.preventDefault(); } catch (e) {}
  }
  pages.forEach(function (p) {
    parent.append("　／　");
    var a = document.createElement("a");
    a.className = "src en"; a.textContent = "英訳" + (p.part ? "（" + p.part + "）" : "");
    a.href = p.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.title = EN_TIP;
    a.addEventListener("click", openAside);
    parent.append(a);
  });
};
