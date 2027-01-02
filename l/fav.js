/* お気に入り　fav.js 1.8.0　sympos㈱
   法令集（この l フォルダ）と規則集（../r/番号.html）で共通に使う。
   ・登録できるもの：法令、法令の条、規則、規則の条
   ・一覧に並べるのは法令と規則だけ。条は、その法令（規則）を開いたときに、目次の上に出す
   ・条を登録すると、その法令（規則）も登録される。法令（規則）を外すと、その条も外れる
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
    v = (Array.isArray(v) ? v : []).map(clean).filter(function (x) {
      if (!x || seen[idOf(x)]) return false;
      return (seen[idOf(x)] = true);
    });
    // 条だけが残っているとき（1.0.11 での登録）は、その法令（規則）も登録されているものとして扱う
    return v.reduce(function (out, x) {
      var g = whole(x);
      if (x.a && !seen[idOf(g)]) { seen[idOf(g)] = true; out.push(g); }
      out.push(x);
      return out;
    }, []).slice(0, MAX);
  }
  function whole(x) { return { k: x.k, i: x.i, a: "", n: x.n, c: "" }; }
  function same(x, k, i) { return x.k === k && x.i === i; }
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
    var id = idOf(x), list = read(), off = list.some(function (y) { return idOf(y) === id; }), next;
    if (off) next = list.filter(function (y) { return x.a ? idOf(y) !== id : !same(y, x.k, x.i); });
    else next = list.concat(x.a && !list.some(function (y) { return same(y, x.k, x.i); }) ? [whole(x), x] : [x]);
    if (!off && next.length > MAX) return "full";
    if (!write(next)) return "ng";
    known = null;
    if (has(x) === off) return "ng";
    tell();
    return off ? "off" : "on";
  }
  // 全部外す。k を渡すと、その種類（"l" 法令・"r" 規則）だけを外す
  function clear(k) { var r = write(k ? read().filter(function (x) { return x.k !== k; }) : []); tell(); return r; }
  // 条番号　"133_2" → "133条の2"
  function artLabel(a) { var p = a.split("_"); return p[0] + "条" + p.slice(1).map(function (n) { return "の" + n; }).join(""); }
  function label(x) { return (x.n || (x.k === "r" ? "規則" : "法令") + x.i) + (x.a ? artLabel(x.a) : ""); }
  function byArt(p, q) {
    var s = p.a ? p.a.split("_") : [], t = q.a ? q.a.split("_") : [], i;
    for (i = 0; i < Math.max(s.length, t.length); i++) if ((+s[i] || 0) !== (+t[i] || 0)) return (+s[i] || 0) - (+t[i] || 0);
    return 0;
  }
  // 一覧に並べる法令・規則（登録した順）
  function laws() { return read().filter(function (x) { return !x.a; }); }
  // その法令（規則）の、登録した条（条番号の順）
  function arts(k, i) { return read().filter(function (x) { return x.a && same(x, k, i); }).sort(byArt); }
  function bare(x) { return x.c.replace(/^（|）$/g, ""); }
  // 条が付いている法令（規則）を外すときだけ、2回押して初めて実行する
  function press(b, x, go) {
    var n = x.a || !has(x) ? 0 : arts(x.k, x.i).length, old = b.textContent;
    if (n && !b.favArmed) {
      b.favArmed = true; b.textContent = "もう一度押すと、条" + n + "件も外れます";
      setTimeout(function () { if (b.favArmed) { b.favArmed = false; b.textContent = old; } }, 4000);
      return;
    }
    b.favArmed = false; go();
  }
  // 目次の上の「お気に入りの条」。登録がなければ、何も出さない
  function tocBox(box, k, i, href) {
    var list = arts(k, i), h, ul;
    box.replaceChildren(); box.hidden = !list.length;
    if (!list.length) return;
    h = document.createElement("h2"); h.textContent = "★ お気に入りの条（" + list.length + "件）";
    ul = document.createElement("ul"); box.append(h, ul);
    list.forEach(function (x) {
      var li = document.createElement("li"), a = document.createElement("a");
      a.href = href(x); a.textContent = artLabel(x.a) + (x.c ? "　" + bare(x) : ""); a.title = a.textContent;
      li.append(a); ul.append(li);
    });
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
    b.favArmed = false;
    b.textContent = x.a ? (on ? "★登録" : "☆登録") : (on ? "★ お気に入りに登録済み" : "☆ お気に入りに登録");
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
    b.title = on ? name + "を、お気に入りから外します" : name + "を、お気に入りに登録します（この端末のブラウザーにだけ残ります）";
    b.setAttribute("aria-label", b.title);
  }
  addEventListener("storage", function (e) { if (e.key === KEY || e.key === null) tell(); });   // ほかのタブでの登録
  addEventListener("pageshow", function (e) { if (e.persisted) tell(); });                       // 「戻る」で戻ったとき

  return { laws: laws, arts: arts, artLabel: artLabel, bare: bare, press: press, tocBox: tocBox, has: has, toggle: toggle, clear: clear, label: label, paint: paint, refresh: refresh,
    msg: MSG, max: MAX, onChange: function (f) { subs.push(f); } };
})();
