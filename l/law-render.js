/* 法令集 law-render.js 1.8.1　sympos㈱
 * e-Gov 法令API（Version 2）の法令本文（JSON。{tag,attr,children} の木）を、画面の部品にする。
 * ・受け取ったデータは、文字として置くだけにする（innerHTML は使わない）。
 * ・法令のデータは保存しない。版を選ぶ処理も持たない（日付を指定しないで受け取った版だけを扱う）。
 */
"use strict";
var JLR = (function () {
  var fw = JSA.toFullwidthDigits;
  function el(parent, tag, cls, text) {
    var x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text != null) x.textContent = text;
    if (parent) parent.append(x);
    return x;
  }
  var isStr = function (x) { return typeof x === "string"; };
  var kids = function (n) { return (n && n.children) || []; };
  function child(n, tag) {
    var list = kids(n), i;
    for (i = 0; i < list.length; i++) if (list[i] && list[i].tag === tag) return list[i];
    return null;
  }
  // 文字だけを取り出す（ルビの読みは除く）
  function plain(n) {
    if (isStr(n)) return n;
    if (!n || n.tag === "Rt") return "";
    var s = "", list = kids(n), i;
    for (i = 0; i < list.length; i++) s += plain(list[i]);
    return s;
  }
  var ITEM = /^(Item|Subitem\d+)$/;
  var conv = function (ctx, t) { return ctx.numeral ? JSA.convertCitedNumbers(t) : t; };

  /* ---------- 行の文字：かっこ内省略と参照リンク ---------- */

  // 折りたたみは表示だけ。対応する閉じ括弧がない部分は、そのままにする。
  function markText(parent, text, omit, links) {
    function write(host, from, to) {
      var pos = from, i, d, a;
      for (i = 0; i < links.length; i++) {
        d = links[i];
        if (d.start < pos || d.end > to) continue;
        if (d.start > pos) host.append(text.slice(pos, d.start));
        a = el(host, "a", d.cls, text.slice(d.start, d.end));
        a.href = d.href; a.title = d.title; a.rel = "noopener noreferrer";
        pos = d.end;
      }
      if (pos < to) host.append(text.slice(pos, to));
    }
    if (!omit) { write(parent, 0, text.length); return; }
    var pos = 0;
    pairs(text).forEach(function (p) {
      write(parent, pos, p[0]);
      parent.append(moreButton(function (part) { write(part, p[0], p[1]); }));
      pos = p[1];
    });
    write(parent, pos, text.length);
  }
  // いちばん外側のかっこの位置 [[始め, 終わり], …]。閉じるかっこのない「（」は飛ばして、その後ろから探し直す
  function pairs(text) {
    var out = [], depth = 0, first = 0, i, c;
    for (i = 0; i <= text.length; i++) {
      c = text[i];
      if (c === "（" || c === "(") { if (!depth) first = i; depth++; }
      else if (depth && (c === "）" || c === ")")) { depth--; if (!depth) out.push([first, i + 1]); }
      else if (i === text.length && depth) { depth = 0; i = first; }
    }
    return out;
  }
  // 「（...）」のボタン。押すと、fill が中身を入れた部分に替わる
  function moreButton(fill) {
    var more = el(null, "button", "omitted", "（...）");
    more.type = "button"; more.title = "このかっこ内を表示"; more.setAttribute("aria-label", "このかっこ内を表示");
    more.addEventListener("click", function (e) {
      e.stopPropagation();
      var part = document.createElement("span");
      fill(part); more.replaceWith(part);
    });
    return more;
  }
  // ふりがな・式などを含む行：組み立てた後で、参照リンクとかっこ内省略を付ける
  function dress(host, ctx) {
    function read() {
      var w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT), list = [], s = "", n;
      while ((n = w.nextNode())) { if (n.parentElement.closest("rt, .inblock")) continue; list.push({ n: n, at: s.length }); s += n.data; }
      return { s: s, range: function (from, to) {
        var r = document.createRange(), i, a = null, b = null, len;
        for (i = 0; i < list.length; i++) {
          len = list[i].n.data.length;
          if (!a && from < list[i].at + len) a = [list[i].n, from - list[i].at];
          if (to <= list[i].at + len) { b = [list[i].n, to - list[i].at]; break; }
        }
        if (!a || !b || a[0].parentElement.closest("ruby") || b[0].parentElement.closest("ruby")) return null;
        r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]); return r;
      } };
    }
    var t, i, r, a, list;
    if (ctx.refs) {
      t = read(); list = ctx.refs(t.s, ctx.pn || 0);
      for (i = list.length - 1; i >= 0; i--) {   // 後ろから付ける（前の位置がずれないように）
        r = t.range(list[i].start, list[i].end);
        if (!r) continue;
        a = el(null, "a", list[i].cls); a.href = list[i].href; a.title = list[i].title; a.rel = "noopener noreferrer";
        a.append(r.extractContents()); r.insertNode(a);
      }
    }
    if (ctx.omit) {
      t = read(); list = pairs(t.s);
      for (i = list.length - 1; i >= 0; i--) {
        r = t.range(list[i][0], list[i][1]);
        if (!r || r.cloneContents().querySelector(".inblock")) continue;
        (function (body) { r.insertNode(moreButton(function (part) { part.append(body); })); })(r.extractContents());
      }
    }
  }
  function emit(host, text, ctx) {
    var shown = conv(ctx, text);
    var links = ctx.refs ? ctx.refs(shown, ctx.pn || 0) : [];
    markText(host, shown, !!ctx.omit, links);
  }
  var allStr = function (n) { return kids(n).every(isStr); };
  // 文字だけでできた行なら文字列を、そうでなければ null を返す
  function lineText(sn) {
    var text = "", prevCol = false, list = kids(sn), i, k;
    for (i = 0; i < list.length; i++) {
      k = list[i];
      if (isStr(k)) { text += k; prevCol = false; }
      else if (k.tag === "Sentence" && allStr(k)) { text += k.children.join(""); prevCol = false; }
      else if (k.tag === "Column" && kids(k).every(function (s) { return !isStr(s) && s.tag === "Sentence" && allStr(s); })) {
        text += (prevCol ? "　" : "") + k.children.map(function (s) { return s.children.join(""); }).join("");
        prevCol = true;
      } else return null;
    }
    return text;
  }
  function textOf(sn) {
    if (!sn) return "";
    var t = lineText(sn);
    return t != null ? t : plain(sn);
  }
  // ルビ・式などを含む行
  function inline(host, n, ctx) {
    var list = kids(n), i, k, r, j, c, s;
    for (i = 0; i < list.length; i++) {
      k = list[i];
      if (isStr(k)) { host.append(conv(ctx, k)); continue; }
      switch (k.tag) {
        case "Ruby":
          r = el(host, "ruby");
          for (j = 0; j < kids(k).length; j++) {
            c = k.children[j];
            if (isStr(c)) r.append(c);
            else if (c.tag === "Rt") el(r, "rt", null, kids(c).filter(isStr).join(""));
            else r.append(plain(c));
          }
          break;
        case "Rt": break;
        case "Sup": el(host, "sup", null, plain(k)); break;
        case "Sub": el(host, "sub", null, plain(k)); break;
        case "Column":
          if (host.lastChild) host.append("　");
          inline(host, k, ctx); break;
        case "QuoteStruct": case "ArithFormula": case "TableStruct": case "Table": case "FigStruct":
        case "Fig": case "StyleStruct": case "NoteStruct": case "FormatStruct": case "List":
          s = el(host, "span", "inblock"); block(s, k, ctx); break;
        default: inline(host, k, ctx);
      }
    }
  }
  function sentence(host, sn, ctx) {
    var t = lineText(sn);
    if (t != null) emit(host, t, ctx); else { inline(host, sn, ctx); dress(host, ctx); }
  }

  /* ---------- 項・号 ---------- */

  function paragraph(host, p, ctx, opt) {
    var g = el(host, "div", "pg");
    if (opt.n) g.dataset.p = opt.n;
    var c2 = Object.assign({}, ctx, { pn: opt.n || 0, numbered: false });
    var cap = child(p, "ParagraphCaption");
    if (cap) el(g, "p", "caption", plain(cap));
    var row = el(g, "p", "para");
    if (opt.id) row.id = opt.id;
    var num = plain(child(p, "ParagraphNum") || ""), pno, tip = "";
    // 項番号のない法令（日本国憲法、刑事訴訟法など）。データには番号がなく、OldNum の印だけがある。
    // 第2項以下に、ほかの法令と同じ形の項番号（２、３…）を付ける（原文にはない便宜の番号。e-Gov の画面は丸数字）
    var old = !num && opt.n > 1 && p.attr && p.attr.OldNum === "true";
    // 第2項以下に項番号がある条（附則）では、第1項の頭にも「１」を付けてそろえる（原文では、第1項に番号は書かれない）
    var lead = !num && opt.n === 1 && opt.numbered;
    if (old) { num = fw(opt.n); tip = "原文に項番号のない法令です。便宜の番号を付けています（e-Gov の画面では丸数字です）。"; }
    if (lead) { num = fw(1); tip = "第1項です。第2項以下に項番号があるので、そろえて「１」を付けています（原文では、第1項に番号は書かれません）。"; }
    if (num) {
      pno = el(row, "span", old || lead ? "pno old" : "pno", num);
      pno.title = tip + "押すと、この項の引用・本文・リンクをコピーできます";
      row.append("　");   // 項番号の後ろは全角の空白1つ（「２　」の形にそろえる）
    }
    var ps = child(p, "ParagraphSentence");
    if (ps) sentence(el(row, "span", "body-text"), ps, c2);
    rest(g, p, c2, opt.id || "", ["ParagraphCaption", "ParagraphNum", "ParagraphSentence"], true);
    return g;
  }
  // 文の後ろに続くもの（号・表など）
  function rest(host, parent, ctx, idBase, skip, top) {
    var ol = null, list = kids(parent), i, c;
    prepItems(parent);
    for (i = 0; i < list.length; i++) {
      c = list[i];
      if (isStr(c) || skip.indexOf(c.tag) >= 0) continue;
      if (ITEM.test(c.tag)) { if (!ol) ol = el(host, "ol", "items"); item(ol, c, ctx, idBase, top); }
      else { ol = null; block(host, c, ctx); }
    }
  }
  /* ---------- 号の番号（「123」の表示のとき） ----------
   * 規則集と同じ決まり：行頭の号の番号（一、二、三…）を、丸数字（①、②、③…）にする。
   * ①は20までしか安心して使えないので、21号以上まである並びでは、その並びだけ全部を算用数字にしてそろえる。
   * 号の枝番（二の二）は「②の２」。イ・ロ・ハ、（１）などの細分と、数字として読めない番号（「二から四まで」など）は、
   * 原文のままにする。「123」を押していないときは、何も変えない（原文の表記）。
   * 変えるのは画面とコピーの文字だけ。号の id・URL（…-p2-3）・引用の書き方（２号）は変えない。 */
  var CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
  var KNUM = /^[〇一二三四五六七八九十百千]+$/;
  var itemTops = new WeakMap(), prepped = new WeakSet();
  // 号の番号を読む → { n: 号の数字, tail: 枝番の並び }。数字として読めないときは null
  function itemNo(title) {
    var parts = String(title == null ? "" : title).replace(/[\s\u3000]/g, "").split("の"), n;
    if (!parts[0] || !parts.every(function (p) { return KNUM.test(p); })) return null;
    n = JSA.kanjiToNumber(parts[0]);
    return n >= 1 ? { n: n, tail: parts.slice(1) } : null;
  }
  // 同じ並び（同じ項・同じ条のすぐ下に並ぶ号）の中で、いちばん大きい号の数字を、号ごとに控える
  function prepItems(node) {
    if (!node || isStr(node) || prepped.has(node)) return;
    prepped.add(node);
    var list = kids(node), top = 0, i, t;
    for (i = 0; i < list.length; i++) if (!isStr(list[i]) && list[i].tag === "Item") { t = itemNo(plain(child(list[i], "ItemTitle") || "")); if (t && t.n > top) top = t.n; }
    for (i = 0; i < list.length; i++) if (!isStr(list[i])) { if (list[i].tag === "Item") itemTops.set(list[i], top); prepItems(list[i]); }
  }
  // 号の番号として出す文字。numeral が真のときだけ、丸数字（又は算用数字）にする
  function itemMark(it, numeral) {
    var title = plain(child(it, it.tag + "Title") || ""), t, top;
    if (!numeral || it.tag !== "Item" || !(t = itemNo(title))) return title;
    top = itemTops.has(it) ? itemTops.get(it) : t.n;
    return (top <= CIRCLED.length ? CIRCLED.charAt(t.n - 1) : fw(t.n)) + t.tail.map(function (b) { return "の" + fw(JSA.kanjiToNumber(b)); }).join("");
  }
  function item(ol, it, ctx, idBase, top) {
    var li = el(ol, "li"), raw, mark, mk;
    // 号の枝番（二の二）は「2_2」、号の細分（イ・ロ）は「-」でつなぐ（id が重ならないようにする）
    var num = String((it.attr && it.attr.Num) || "").replace(/:/g, "to").replace(/[^0-9_to]/g, "");   // 「2:4」は「二から四まで　削除」
    var id = idBase && num ? idBase + "-" + num : "";
    if (id) li.id = id;
    if (top && /^\d+(_\d+)*$/.test(num)) li.dataset.item = num;
    raw = plain(child(it, it.tag + "Title") || ""); mark = itemMark(it, ctx.numeral);
    mk = el(li, "span", "mk", mark);
    if (mark !== raw) mk.title = "原文の表記は「" + raw + "」です（「123」の表示では、号の番号を丸数字にしています）。";
    var s = child(it, it.tag + "Sentence"), tx = el(li, "span", "tx");
    if (s) sentence(tx, s, ctx);
    rest(li, it, ctx, id, [it.tag + "Title", it.tag + "Sentence"], false);
  }

  /* ---------- 条 ---------- */

  function artLabel(a, ctx) {
    if (!ctx.numeral) return a.title;
    return a.art ? JSA.artLabelFW(a.art) : JSA.convertCitedNumbers(a.title);
  }
  // a: {node, id, key, art, title, href}
  function article(host, a, ctx) {
    host.replaceChildren();
    var n = a.node, list = kids(n), paras = paragraphsOf(n), numbered = hasNumbers(paras), head, no, cap, i, c, pn;
    ctx = Object.assign({}, ctx, { numbered: false });
    prepItems(n);
    if (ctx.alias && a.key) el(host, "span", "anchor-alias").id = "Mp-At_" + a.key;
    if (ctx.tools) ctx.tools(host, a);
    // 条名の後ろに見出しを並べる（「第一条（趣旨）」）。本文は次の行から
    head = el(host, "p", "art-head");
    no = el(head, "a", "art-no", artLabel(a, ctx));
    no.href = a.href || "#";
    cap = child(n, "ArticleCaption");
    if (cap) inline(el(head, "span", "cap"), cap, { numeral: false });
    for (i = 0; i < list.length; i++) {
      c = list[i];
      if (isStr(c) || c.tag === "ArticleCaption" || c.tag === "ArticleTitle") continue;
      if (c.tag === "Paragraph") {
        pn = parseInt(c.attr && c.attr.Num, 10) || paras.indexOf(c) + 1;
        paragraph(host, c, ctx, { id: a.id ? a.id + "-p" + pn : "", n: pn, numbered: numbered });
      } else if (c.tag === "SupplNote") el(host, "p", "amend-note", plain(c));
      else block(host, c, ctx);
    }
  }

  /* ---------- 表 ---------- */

  function table(host, t, ctx) {
    var wrap = el(host, "div", "tbl-wrap"), tbl = el(wrap, "table", "tbl"), tb = el(tbl, "tbody");
    var bordered = false, rows = kids(t), i, j, r, c, tr, td, at, rs, cs, lt, cells, k;
    var SIDES = ["Top", "Bottom", "Left", "Right"];
    var cx = Object.assign({}, ctx, { refs: null });
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      if (isStr(r)) continue;
      tr = el(tb, "tr"); cells = kids(r);
      for (j = 0; j < cells.length; j++) {
        c = cells[j];
        if (isStr(c)) continue;
        td = el(tr, /Header/.test(c.tag) ? "th" : "td"); at = c.attr || {};
        rs = parseInt(at.rowspan, 10); cs = parseInt(at.colspan, 10);
        if (rs > 1 && rs < 2000) td.rowSpan = rs;
        if (cs > 1 && cs < 2000) td.colSpan = cs;
        for (k = 0; k < 4; k++) {
          if (at["Border" + SIDES[k]] === "none") td.style["border" + SIDES[k] + "Style"] = "none";
          else bordered = true;
        }
        lt = lineText(c);
        if (lt != null) emit(td, lt, cx);
        else kids(c).forEach(function (x) { block(td, x, cx); });
      }
    }
    if (!bordered) tbl.classList.add("nb");
  }

  /* ---------- そのほかの部品 ---------- */

  function block(host, n, ctx) {
    if (isStr(n)) { if (n.trim()) el(host, "p", "para", conv(ctx, n)); return; }
    if (!n || !n.tag) return;
    var d, p, l, last, list = kids(n);
    prepItems(n);
    if (ITEM.test(n.tag)) {
      last = host.lastElementChild;
      item(last && last.matches("ol.items") ? last : el(host, "ol", "items"), n, ctx, "", false);
      return;
    }
    switch (n.tag) {
      case "Paragraph": paragraph(host, n, ctx, { n: parseInt(n.attr && n.attr.Num, 10) || 0, numbered: !!ctx.numbered }); break;
      case "Article":
        d = el(host, "article", "art");
        article(d, { node: n, id: "", key: "", art: null, title: plain(child(n, "ArticleTitle") || "") }, Object.assign({}, ctx, { tools: null, alias: false, refs: null }));
        break;
      case "Sentence": case "Column":
        p = el(host, "p", "para"); sentence(el(p, "span", "body-text"), { children: [n] }, ctx); break;
      case "TableStruct":
        list.forEach(function (c) {
          if (isStr(c)) return;
          if (c.tag === "TableStructTitle") el(host, "p", "blk-title", plain(c)); else block(host, c, ctx);
        });
        break;
      case "Table": table(host, n, ctx); break;
      case "Remarks":
        d = el(host, "div", "remarks"); l = child(n, "RemarksLabel");
        if (l) el(d, "p", "remarks-label", plain(l));
        list.forEach(function (c) { if (!isStr(c) && c.tag !== "RemarksLabel") block(d, c, ctx); });
        break;
      case "QuoteStruct": d = el(host, "div", "quote"); list.forEach(function (c) { block(d, c, ctx); }); break;
      case "ArithFormula": inline(el(host, "p", "formula"), n, ctx); break;
      case "Fig":
        d = el(host, "p", "fig-note", "（図・様式は、この画面では表示できません。");
        if (ctx.egov) { l = el(d, "a", null, "e-Gov で確認"); l.href = ctx.egov; l.target = "_blank"; l.rel = "noopener noreferrer"; }
        d.append("してください。）");
        break;
      case "SupplNote": el(host, "p", "amend-note", plain(n)); break;
      case "TOC": case "Rt": break;
      default:
        if (/(Title|Label|Caption)$/.test(n.tag) || n.tag === "RelatedArticleNum") { el(host, "p", "blk-title", plain(n)); break; }
        if (/Sentence$/.test(n.tag)) { p = el(host, "p", "para"); sentence(el(p, "span", "body-text"), n, ctx); break; }
        list.forEach(function (c) { block(host, c, ctx); });
    }
  }

  /* ---------- コピー用の文字 ---------- */

  function tableLines(t, out, depth, cv) {
    kids(t).forEach(function (r) {
      if (isStr(r)) return;
      if (r.tag === "Table") { tableLines(r, out, depth, cv); return; }
      if (!/Row$/.test(r.tag)) return;
      out.push("　".repeat(depth) + kids(r).filter(function (c) { return !isStr(c); }).map(function (c) { return cv(textOf(c)); }).join("　"));
    });
  }
  // 項の本文（号・表を含む）を、行の配列にする。label は項番号（付けないときは ""）
  // numeral が真のとき（「123」の表示）は、号の番号を画面と同じ丸数字にする
  function paraLines(p, label, cv, numeral) {
    var out = [(label ? label + "　" : "") + cv(textOf(child(p, "ParagraphSentence")))];
    prepItems(p);
    (function walk(parent, depth) {
      kids(parent).forEach(function (c) {
        if (isStr(c)) return;
        if (ITEM.test(c.tag)) {
          out.push("　".repeat(depth) + itemMark(c, numeral) + "　" + cv(textOf(child(c, c.tag + "Sentence"))));
          walk(c, depth + 1);
        } else if (c.tag === "TableStruct" || c.tag === "Table") tableLines(c, out, depth, cv);
      });
    })(p, 1);
    return out;
  }
  function paragraphsOf(node) {
    return kids(node).filter(function (x) { return !isStr(x) && x.tag === "Paragraph"; });
  }
  // 第2項以下に項番号（原文の番号、又は項番号のない法令の便宜の番号）があるか
  function hasNumbers(paras) {
    return paras.some(function (p, k) { return k > 0 && (plain(child(p, "ParagraphNum") || "") || (p.attr && p.attr.OldNum === "true")); });
  }
  // 項番号として出す文字（原文の番号。なければ全角の数字）
  function paraLabel(p, n) { return plain(child(p, "ParagraphNum") || "") || fw(n); }

  /* ---------- 参照リンク（「第３０条」「前項」など） ----------
   * env: {id, art, selfIdx, pn, arts[], byKey(Map), names[{name,id,self}], hash(id,art,p), ruleUrl(code,art,p)}
   * 同じ法令の中は、その条（項）があるときだけリンクにする。誤認や未対応があり得る。 */
  var N = "[0-9０-９〇一二三四五六七八九十百千]+";
  var PAT = new RegExp("(?:第" + N + "条(?:の" + N + ")*|前条|次条|この条|同条)(?:第" + N + "項)?|前項|次項|第" + N + "項", "g");
  var PARA = new RegExp("第(" + N + ")項$");
  var GUARD = /^(部|方|切|定|般|括|環|連|日|月|年|人|種|つ|個|か月|箇月|分|時|円)/;
  function toN(s) {
    s = s.normalize("NFKC");
    return /^[0-9]+$/.test(s) ? parseInt(s, 10) : JSA.kanjiToNumber(s);
  }
  function references(text, env) {
    if (!/[条項]/.test(text)) return [];
    var out = [], last = null, end = 0;
    text.replace(PAT, function (token, start) {
      // 「第九条の一部」の「の一」は枝番ではない
      if (/条(?:の[^第条項]+)+$/.test(token) && GUARD.test(text.slice(start + token.length))) token = token.slice(0, token.lastIndexOf("の"));
      var finish = start + token.length, gap = text.slice(end, start);
      if (/[。；]/.test(gap)) last = null;
      var series = /^(?:、|から|及び|又は|並びに|若しくは|ないし|～|〜|及び同法|又は同法)+$/.test(gap);
      end = finish;
      var prefix = text.slice(0, start).replace(/\s+$/, "").replace(/（[^（）]*(?:法律|政令|規則|勅令)[^（）]*号）$/, "");
      var pm = token.match(PARA), p = pm ? toN(pm[1]) : null;
      var art = null, parsed, named, i, o, key, href, title, cls;
      if (token.charAt(0) === "第" && token.indexOf("条") > 0) {
        parsed = JSA.parseInput(pm ? token.slice(0, pm.index) : token);
        art = parsed && parsed.art;
      }
      var id = env.id, dest = null, paragraph = p;
      if (art) {
        dest = art; named = null;
        for (i = 0; i < env.names.length; i++) if (prefix.endsWith(env.names[i].name)) { named = env.names[i]; break; }
        if (named) id = named.self ? env.id : named.id;
        else if (/(?:この法律|この規則|本法|本規則)$/.test(prefix)) id = env.id;
        else if (/同法$/.test(prefix)) id = last && last.id;
        else if (/(?:法|法律|令|規則|条例|条約|附則|旧法|規程|憲法|別表|法典|法等|法附則|における附則)$/.test(prefix)) id = null;
        else if (series && last) id = last.id;
      } else if (token.indexOf("同条") === 0) { dest = last && last.art; id = last && last.id; }
      else if (/^[前次]条/.test(token)) { o = env.arts[env.selfIdx + (token.charAt(0) === "前" ? -1 : 1)]; dest = o && o.art; }
      else if (token === "前項" || token === "次項") { dest = env.art; paragraph = env.pn + (token === "前項" ? -1 : 1); if (paragraph < 1) return token; }
      else if (token.indexOf("この条") === 0) dest = env.art;
      else if (series && p && last) { id = last.id; dest = last.art; }
      else dest = env.art;
      last = id && dest ? { id: id, art: dest } : null;
      if (!last) return token;
      if (id === env.id) {
        key = JSA.artKey(dest); o = env.byKey.get(key);
        if (!o || !o.art || JSA.artKey(o.art) !== key) return token;
        if (paragraph && paragraph > o.pcount) return token;
        href = env.hash(id, dest, paragraph);
        title = JSA.artLabelFW(dest) + (paragraph ? "第" + fw(paragraph) + "項" : "") + "へ移動";
        cls = "ref";
      } else if (String(id).indexOf("rule:") === 0) {
        href = env.ruleUrl(id.slice(5), dest, paragraph); title = "規則集で開く"; cls = "ref ref-rule";
      } else { href = env.hash(id, dest, paragraph); title = "別の法令を開く"; cls = "ref ref-egov"; }
      out.push({ start: start, end: finish, href: href, title: title, cls: cls });
      return token;
    });
    return out;
  }

  return { el: el, kids: kids, child: child, plain: plain, textOf: textOf, markText: markText,
    article: article, paragraph: paragraph, block: block, artLabel: artLabel,
    paraLines: paraLines, paragraphsOf: paragraphsOf, numbered: hasNumbers, paraLabel: paraLabel, references: references };
})();
