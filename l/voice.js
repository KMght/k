/* 音声入力　voice.js 1.2.0　sympos㈱
   サイトのトップ・法令集・規則集のトップの検索窓で共通に使う。聞き取った文字を検索窓に入れるだけで、検索はしない。
   JSAVoice.draw(置き場所, { close: 閉じる, onText: 聞き取った文字を受け取る }) → 止める関数 */
"use strict";
var JSAVoice = (function () {
  function el(p, tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; p.appendChild(e); return e; }
  function btn(p, cls, text, fn) { var b = el(p, "button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; }
  // 聞き取った文字を、検索しやすい形に直す
  function spoken(text) {
    return text.normalize("NFKC").replace(/[\s、,。．.]+/g, "")
      .replace(/^(?:えーと|えっと)/, "").replace(/(?:を検索(?:してください|して)?|を開いて(?:ください)?)$/, "")
      .replace(/^民放(?=第|[0-9一二三四五六七八九十百千])/, "民法")
      .replace(/([0-9一二三四五六七八九十百千〇])(?:場|上|じょう)(?=の|第|[0-9一二三四五六七八九十百千]|$)/g, "$1条")
      .replace(/([0-9一二三四五六七八九十百千〇])(?:こう|校|稿|口)$/, "$1項");
  }
  function draw(host, opt) {
    var closeTray = opt.close;
    var Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
    var h = el(host, "div", "tray-head");
    el(h, "strong", null, "音声入力");
    if (!Engine) {
      el(h, "span", "sp"); btn(h, "btn", "閉じる", closeTray);
      el(host, "p", "note", "このブラウザーは、音声入力に対応していません。手で入力してください。");
      return function () {};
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
        if (t) { opt.onText(t.slice(0, 300)); out.textContent = "聞き取り：" + t; }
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
    return function () { if (rec) { try { rec.abort(); } catch (e) {} rec = null; } };
  }
  return { draw: draw };
})();
