/* 条文検索アシスト lib/egov.js
 * 共通ロジック：入力解析・漢数字変換・略称辞書・e-Gov法令APIアクセス・法令名・数量表記
 * ポップアップと content script の双方で読み込む（manifest の content_scripts js 配列と
 * popup.html の <script> の両方に登録すること）。
 */
"use strict";

var JSA = (function () {

  /* ---------- 数字変換 ---------- */

  var KDIGIT = { "〇": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9 };
  var KSRC = "〇一二三四五六七八九十百千";

  // 漢数字 → 整数（「七百九」「九十」「二五」の位取り表記も許容）
  function kanjiToNumber(s) {
    if (!s) return null;
    var total = 0, digit = 0, any = false, i, ch;
    for (i = 0; i < s.length; i++) {
      ch = s.charAt(i);
      if (KDIGIT.hasOwnProperty(ch)) { digit = digit * 10 + KDIGIT[ch]; any = true; }
      else if (ch === "十") { total += (digit || 1) * 10; digit = 0; any = true; }
      else if (ch === "百") { total += (digit || 1) * 100; digit = 0; any = true; }
      else if (ch === "千") { total += (digit || 1) * 1000; digit = 0; any = true; }
      else return null;
    }
    if (!any) return null;
    return total + digit;
  }

  // 整数 → 法令式漢数字（第百九条・第千五十条の形式。頭の「一」は付さない）
  function numToKanji(n) {
    if (n == null || n < 0 || n > 9999) return null;
    if (n === 0) return "〇";
    var D = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
    var out = "", q;
    q = Math.floor(n / 1000); if (q) { out += (q > 1 ? D[q] : "") + "千"; n %= 1000; }
    q = Math.floor(n / 100); if (q) { out += (q > 1 ? D[q] : "") + "百"; n %= 100; }
    q = Math.floor(n / 10); if (q) { out += (q > 1 ? D[q] : "") + "十"; n %= 10; }
    if (n) out += D[n];
    return out;
  }

  // 半角数字列 → 全角
  function toFullwidthDigits(v) {
    return String(v).replace(/[0-9]/g, function (c) {
      return String.fromCharCode(c.charCodeAt(0) + 0xFEE0);
    });
  }


  // 数量の単位がはっきりした場合だけ変換する。語の一部や「第三者」には触れない。
  // 万以上は、「５０万」「１億５０００万」のように、万・億・兆を漢字のまま残す。
  function quantity(s) {
    if (/^[〇一二三四五六七八九]+$/.test(s)) {
      const d=[...s].map(c=>KDIGIT[c]).join("");
      return d.length>4&&d[0]!=="0"&&d.length<16?grouped(Number(d)):toFullwidthDigits(d);
    }
    let total=0, last=1e16;
    for (const part of s.matchAll(/([〇一二三四五六七八九十百千]*)([兆億万]|$)/g)) {
      if (!part[0]) break;
      const unit=({兆:1e12,億:1e8,万:1e4})[part[2]]||1;
      const n=kanjiToNumber(part[1]);
      if (unit>=last || n===null || n>=10000) return s;
      total+=unit*n; last=unit;
    }
    return Number.isSafeInteger(total)?grouped(total):s;
  }
  // 12345 → １万２３４５
  function grouped(n) {
    if (n<1e4) return toFullwidthDigits(n);
    let out="";
    for (const [u,c] of [[1e12,"兆"],[1e8,"億"],[1e4,"万"],[1,""]]) {
      const k=Math.floor(n/u); n-=k*u;
      if (k) out+=toFullwidthDigits(k)+c;
    }
    return out;
  }
  function convertCitedNumbers(text) {
    let s=String(text).replace(/第([〇一二三四五六七八九十百千]+)(条|項|号|編|章|節)((?:の[〇一二三四五六七八九十百千]+)*)/g,
      (all,n,u,tail,offset,src)=>{
        // 「第九条の一部」「第三条の二年間」の末尾は枝番ではない。
        let rest=src.slice(offset+all.length);
        return "第"+quantity(n)+u+tail.replace(/の([〇一二三四五六七八九十百千]+)/g,(m,b,i)=>
          i+m.length===tail.length && /^(部|方|切|定|般|括|環|連|日|月|年|人|種|つ|個|か月|箇月|分|時|円)/.test(rest)?m:"の"+quantity(b));
      });
    s=s.replace(/(前|次)([二三四五六七八九十百千]+)(項|条|号)/g,(_,a,n,u)=>a+quantity(n)+u);
    return quantities(s);
  }
  // 単位の付いた数量だけを、算用数字にする（規則のページは、参照の番号を別に扱うので、これだけを使う）
  function quantities(s) {
    return s.replace(/([〇一二三四五六七八九十百千万億兆]+)(平方キロメートル|平方センチメートル|平方メートル|立方メートル|キロメートル|センチメートル|ミリメートル|メートル|ヘクタール|キログラム|グラム|トン|リットル|パーセント|営業日|時間|週間|箇月|か月|カ月|ヶ月|ケ月|箇年|か年|年|月|日|円|歳|秒|名|人|件|倍|割|回|台|個|日間|週|分間|分の[〇一二三四五六七八九十百千]+)/g,
      (m,n,u,i,t)=>{
        const before=t.slice(0,i), after=t.slice(i+m.length);
        if (/[数幾何]$/.test(before)) return m;   // 「数十万円」は、そのまま
        if (/同$/.test(before)&&n==="一" || /第$/.test(before) && /人|名|個/.test(u)) return m;
        if (u==="人" && /^(称|一|前)/.test(after) || u==="名" && /^義/.test(after)) return m;
        if (u==="個" && /^人/.test(after) || u==="日" && /^本/.test(after)) return m;
        if (u==="月" && /^(を経過|以内|以上|未満|を超|間|前|後|を下ら|を要|を経た|を経て|を加え|を限度)/.test(after) &&
            !/(毎|翌|当該|同|各|(?:明治|大正|昭和|平成|令和)[０-９元]+年)$/.test(before)) u="か月";
        if (u.startsWith("分の")) u="分の"+quantity(u.slice(2));
        return quantity(n)+u;
      });
  }

  /* ---------- 入力解析 ---------- */

  var NUMSRC = "(?:[0-9]+|[" + KSRC + "]+)";
  var SEPSRC = "[のノ\\-\u2010\u2013\u2014\u2015\u30FC\u2212\uFF0D]"; // の・ノ・半角/全角ハイフン・長音類

  function toNum(s) {
    if (/^[0-9]+$/.test(s)) return parseInt(s, 10);
    return kanjiToNumber(s);
  }

  function normalizeInput(raw) {
    var s = String(raw || "");
    s = s.replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    s = s.replace(/[\s\u3000]+/g, ""); // 全角/半角スペースは無視
    return s;
  }

  // 「民法709条2項」「第2条の2」「2-2」「民訴255」等を解析
  // 戻り値: { lawName, art: {num, branches[]}, paragraph } / 解析不能なら null
  function parseInput(raw) {
    var s = normalizeInput(raw);
    if (!s) return null;
    var s0 = s; // 条番号なし（法令名のみ）の判定用
    var paragraph = null, m;

    // 末尾の「〇号」は受け付けたうえで読み飛ばす（表示・移動は条／項単位）
    m = s.match(new RegExp("(?:第)?(" + NUMSRC + ")号$"));
    if (m) s = s.slice(0, m.index);

    // 末尾の「〇項」
    m = s.match(new RegExp("(?:第)?(" + NUMSRC + ")項$"));
    if (m) { paragraph = toNum(m[1]); s = s.slice(0, m.index); }

    // 末尾の条番号（枝番を含む）
    var tailRe = new RegExp("(?:第)?(" + NUMSRC + ")条?((?:" + SEPSRC + NUMSRC + ")*)$");
    m = s.match(tailRe);
    if (!m || (m.index === 0 && !m[0])) {
      // 条番号なし＝法令名のみ（最初の条文を表示し、リンクは法令全体）
      return { lawName: s0, art: null, paragraph: null, lawOnly: true };
    }
    var lawName = s.slice(0, m.index);
    var expr = m[0].replace(/第/g, "").replace(/条/g, "");
    var parts = expr.split(new RegExp(SEPSRC));
    var nums = [], i, v;
    for (i = 0; i < parts.length; i++) {
      if (parts[i] === "") continue;
      v = toNum(parts[i]);
      if (v == null || !Number.isSafeInteger(v) || v <= 0) return null;
      nums.push(v);
    }
    if (!nums.length) return null;
    return {
      lawName: lawName,
      art: { num: nums[0], branches: nums.slice(1) },
      paragraph: paragraph
    };
  }

  /* ---------- 条の各種表記 ---------- */

  function artKey(art) { // "709" / "423_2"
    var k = String(art.num), i;
    for (i = 0; i < art.branches.length; i++) k += "_" + art.branches[i];
    return k;
  }

  function artKeyFromNum(numAttr) { // "423_2" → art
    var parts = String(numAttr).split("_"), nums = [], i, v;
    for (i = 0; i < parts.length; i++) {
      v = parseInt(parts[i], 10);
      if (isNaN(v)) return null;
      nums.push(v);
    }
    if (!nums.length) return null;
    return { num: nums[0], branches: nums.slice(1) };
  }

  function artLabelFW(art) { // "第７０９条" / "第４２３条の２"
    var s = "第" + toFullwidthDigits(art.num) + "条", i;
    for (i = 0; i < art.branches.length; i++) s += "の" + toFullwidthDigits(art.branches[i]);
    return s;
  }

  function artLabelKanji(art) { // "第七百九条" / "第四百二十三条の二"（ページ内テキスト照合用）
    var s = "第" + numToKanji(art.num) + "条", i;
    for (i = 0; i < art.branches.length; i++) s += "の" + numToKanji(art.branches[i]);
    return s;
  }

  function artValue(art) { // 近接判定用の数値キー
    var v = art.num * 1e6;
    if (art.branches.length > 0) v += art.branches[0] * 1e3;
    if (art.branches.length > 1) v += art.branches[1];
    return v;
  }

  function lawLink(lawId) {
    return "https://laws.e-gov.go.jp/law/" + encodeURIComponent(lawId);
  }

  function articleLink(lawId, art) {
    return "https://laws.e-gov.go.jp/law/" + lawId + "#Mp-At_" + artKey(art);
  }

  /* ---------- 法令名の略称辞書 ---------- */

  var ABBREV = {
    "憲法": "日本国憲法",
    "民訴": "民事訴訟法", "民訴法": "民事訴訟法",
    "民訴規則": "民事訴訟規則", "民訴規": "民事訴訟規則",
    "刑訴": "刑事訴訟法", "刑訴法": "刑事訴訟法",
    "刑訴規則": "刑事訴訟規則",
    "民執": "民事執行法", "民執法": "民事執行法",
    "民保": "民事保全法", "民保法": "民事保全法",
    "民再": "民事再生法", "民再法": "民事再生法",
    "会更法": "会社更生法",
    "人訴": "人事訴訟法", "人訴法": "人事訴訟法",
    "非訟法": "非訟事件手続法",
    "家事法": "家事事件手続法",
    "労基": "労働基準法", "労基法": "労働基準法",
    "労契法": "労働契約法",
    "労組法": "労働組合法",
    "労審法": "労働審判法",
    "個情法": "個人情報の保護に関する法律",
    "個人情報保護法": "個人情報の保護に関する法律",
    "独禁法": "私的独占の禁止及び公正取引の確保に関する法律",
    "独占禁止法": "私的独占の禁止及び公正取引の確保に関する法律",
    "区分所有法": "建物の区分所有等に関する法律",
    "借地借家": "借地借家法",
    "宅建業法": "宅地建物取引業法",
    "消契法": "消費者契約法",
    "特商法": "特定商取引に関する法律",
    "割販法": "割賦販売法",
    "金商法": "金融商品取引法",
    "景表法": "不当景品類及び不当表示防止法",

    "犯収法": "犯罪による収益の移転防止に関する法律",
    "組織犯罪処罰法": "組織的な犯罪の処罰及び犯罪収益の規制等に関する法律",
    "暴対法": "暴力団員による不当な行為の防止等に関する法律",
    "国賠法": "国家賠償法",
    "自賠法": "自動車損害賠償保障法",
    "道交法": "道路交通法",
    "行手法": "行政手続法",
    "行訴法": "行政事件訴訟法",
    "行審法": "行政不服審査法",
    "入管法": "出入国管理及び難民認定法",
    "番号法": "行政手続における特定の個人を識別するための番号の利用等に関する法律",
    "マイナンバー法": "行政手続における特定の個人を識別するための番号の利用等に関する法律",
    "出資法": "出資の受入れ、預り金及び金利等の取締りに関する法律",
    "薬機法": "医薬品、医療機器等の品質、有効性及び安全性の確保等に関する法律",
    "風営法": "風俗営業等の規制及び業務の適正化等に関する法律",
    "廃掃法": "廃棄物の処理及び清掃に関する法律",
    "建基法": "建築基準法",
    "都計法": "都市計画法",
    "資金決済法": "資金決済に関する法律",
    "銃刀法": "銃砲刀剣類所持等取締法",
    "電子契約法": "電子消費者契約に関する民法の特例に関する法律",
    "破防法": "破壊活動防止法",
    "均等法": "雇用の分野における男女の均等な機会及び待遇の確保等に関する法律",
    "男女雇用機会均等法": "雇用の分野における男女の均等な機会及び待遇の確保等に関する法律",
    "派遣法": "労働者派遣事業の適正な運営の確保及び派遣労働者の保護等に関する法律",
    "労働者派遣法": "労働者派遣事業の適正な運営の確保及び派遣労働者の保護等に関する法律"
  };

  for (const key of ["下請法","下請代金支払遅延等防止法","中小受託取引適正化法","取適法"])
    ABBREV[key]="製造委託等に係る中小受託事業者に対する代金の支払の遅延等の防止に関する法律";
  for (const key of ["プロバイダ責任制限法","プロ責法","情報流通プラットフォーム対処法","情プラ法","特定電気通信役務提供者の損害賠償責任の制限及び発信者情報の開示に関する法律"])
    ABBREV[key]="特定電気通信による情報の流通によって発生する権利侵害等への対処に関する法律";
  Object.assign(ABBREV,{"借借法":"借地借家法","民訴則":"民事訴訟規則","家事手続法":"家事事件手続法","消契":"消費者契約法"});

  function resolveAbbrev(name) {
    return ABBREV.hasOwnProperty(name) ? ABBREV[name] : name;
  }

  /* ---------- e-Gov 法令API ---------- */

  var API_BASE = "https://laws.e-gov.go.jp";

  // 法令API v2 名称検索
  // 戻り値: [{ id, num, title }]
  function searchLaws(title) {
    var url = API_BASE + "/api/2/laws?law_title=" + encodeURIComponent(title);
    return fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)}).then(function (r) {
      if (!r.ok) throw new Error("法令名検索に失敗しました（HTTP " + r.status + "）");
      return r.json();
    }).then(function (json) {
      var list = (json && json.laws) || [];
      var out = [], seen = {}, i, item, info, rev, id, num, t;
      for (i = 0; i < list.length; i++) {
        item = list[i] || {};
        info = item.law_info || item;
        rev = item.revision_info || item.current_revision_info || {};
        id = info.law_id || item.law_id;
        num = info.law_num || item.law_num || "";
        t = rev.law_title || item.law_title || "";
        if (!id || seen[id]) continue;
        seen[id] = true;
        out.push({ id: id, num: num, title: t });
      }
      return out;
    });
  }

  // 候補の並び順：法律 → 規則 → 命令（政令・省令等）→ その他（法令番号で判定）
  function candidateRank(law) {
    var n = law.num || "";
    if (n.indexOf("法律") >= 0) return 0;
    if (n.indexOf("規則") >= 0) return 1;
    if (/政令|勅令|省令|府令|命令|庁令/.test(n)) return 2;
    return 3;
  }

  function sortCandidates(list) {
    return list.slice().sort(function (a, b) {
      var ra = candidateRank(a), rb = candidateRank(b);
      if (ra !== rb) return ra - rb;
      return 0; // 同順位はAPIの返却順を維持
    });
  }


  function citation(title,art,p) {
    return title+artLabelFW(art).slice(1)+(p?toFullwidthDigits(p)+"項":"");
  }
  // 原ページのリンクの位置と行先だけを保存。元のHTMLやイベントは取り込まない。
  function sourceLinks(el,text){
    if(!el||!text)return [];
    const refs=[];
    const full=el.textContent.trim().replace(/[\r\n\t]+/g,"");
    if(!full.endsWith(text))return refs;
    for(const a of el.querySelectorAll("a[href]")){
      const label=a.textContent.trim().replace(/[\r\n\t]+/g,"");
      if(!label)continue;
      const range=document.createRange();range.selectNodeContents(el);range.setEndBefore(a);
      const before=(range.toString()+a.textContent.match(/^\s*/)[0]).trimStart().replace(/[\r\n\t]+/g,"");
      const i=before.length-(full.length-text.length);
      if(i<0||text.slice(i,i+label.length)!==label)continue;
      const start=convertCitedNumbers(text.slice(0,i)).length;
      const end=convertCitedNumbers(text.slice(0,i+label.length)).length;
      if(convertCitedNumbers(text).slice(start,end)!==convertCitedNumbers(label))continue;
      refs.push({start,end,href:a.getAttribute("href")});
    }
    return refs;
  }
  return {sourceLinks,kanjiToNumber,numToKanji,toFullwidthDigits,convertCitedNumbers,quantities,parseInput,
    lawLink,artKey,artKeyFromNum,artLabelFW,artLabelKanji,artValue,articleLink,
    ABBREV,resolveAbbrev,searchLaws,sortCandidates,citation};
})();
