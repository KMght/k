/* 音声入力　voice.js 1.6.2　sympos㈱
   サイトのトップ・法令集・規則集の検索窓で共通に使う。マイクのボタンを押すと、すぐに聞き取りを始める。
   聞き取った文字は話している間も検索窓に入れ、声が止まって少しすると、そのまま検索する。
   聞き取れないときは、どこで止まったか（マイク・声・認識サービス）を言う。
   JSAVoice.draw(置き場所, { close: 閉じる, onText: 聞き取った文字を受け取る, onDone: 話し終わった, local: 端末内だけにするか, setLocal: その設定を残す }) → 止める関数 */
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
  // 声が止まってから検索するまでの時間。条・項まで言い終わっていれば短く、法令名だけのときは、続きを言うかもしれないので長く待つ
  function pause(t) { return /[0-9一二三四五六七八九十百千〇](?:条|項|号)(?:の[0-9一二三四五六七八九十]+)?$/.test(t) ? 1300 : 2500; }
  var MIC = "Windows の「設定 ＞ システム ＞ サウンド ＞ 入力」で、使うマイクが選ばれているか、消音になっていないかを確かめてください。";
  var ERR = {
    "not-allowed": "マイクを使えません。アドレス欄の左のアイコンで「マイク」を許可してください。許可してあるときは、Windows の「設定 ＞ プライバシーとセキュリティ ＞ マイク」で、ブラウザーに許可してください。",
    "service-not-allowed": "このブラウザーでは、音声認識を使えません。Chrome か Edge で開いてください。",
    "no-speech": "声を聞き取れませんでした。" + MIC,
    "audio-capture": "マイクが見つかりません。" + MIC,
    "network": "音声認識のサービスにつながりません。通信と、セキュリティソフトの設定を確かめてください。",
    "language-not-supported": "このブラウザーは、日本語の音声認識に対応していません。Chrome で開いてください。"
  };

  // iPhone・iPad（どのブラウザーも中身は同じ）では、聞き取りを途中で打ち切ると、次から音が届かなくなることが報告されている（WebKit 321436。2026年8月～）。
  // そのため、こちらからは打ち切らず、ブラウザーが自分で終わるのを待つ
  var IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var IOS_NOTE = "iPhone・iPad では、2回目から聞き取れなくなる、ブラウザー側の不具合が報告されています。ブラウザーのアプリをいったん終了し、開き直してください。";
  var live = null, used = false;   // live：まだ終わっていない聞き取り（同時には1つしか動かせない）　used：このタブで1度は始まった（ページを移っても続く）
  try { used = sessionStorage.getItem("jl.voiceUsed") === "1"; } catch (e) {}

  function draw(host, opt) {
    var Engine = window.SpeechRecognition || window.webkitSpeechRecognition, h = el(host, "div", "tray-head");
    el(h, "strong", null, "音声入力");
    if (!Engine) {
      el(h, "span", "sp"); btn(h, "btn", "閉じる", opt.close);
      el(host, "p", "note", "このブラウザーは、音声入力に対応していません。手で入力してください。");
      return function () {};
    }
    var langs = { langs: ["ja-JP"], processLocally: true }, canLocal = "processLocally" in Engine.prototype, local = canLocal && !!opt.local;
    var rec = null, said = "", timer = 0, watch = 0, closing = false, dead = false, turn = 0, tries = 0, wait = 0;
    var out = el(h, "span", "heard");
    out.setAttribute("role", "status");
    el(h, "span", "sp");
    var bStop = btn(h, "btn", "止める", function () { quit(); out.textContent = "止めました。"; idle(); });
    var bAgain = btn(h, "btn go", "もう一度話す", function () { start(); }), bAdd = btn(h, "btn", "日本語パックを追加", install);
    btn(h, "btn", "閉じる", opt.close);
    bAdd.hidden = true;
    if (canLocal) {
      var lb = el(host, "label", "note voice-local"), ck = el(lb, "input");
      ck.type = "checkbox"; ck.checked = local;
      lb.append("音声を外部に送らず、この端末の中だけで認識する（日本語パックが要ります）");
      ck.addEventListener("change", function () { local = ck.checked; if (opt.setLocal) opt.setLocal(local); quit(); start(); });
    }
    el(host, "p", "note", "法令名・規則名と条番号を話してください（例「民法709条」）。話し終わって少しすると、自動で検索します。音声は、ブラウザーの会社の認識サービスに送られることがあります。機密事項や個人名を話さず、周囲の会話にも注意してください。このサイトは、音声を保存しません。");

    function idle() { bStop.hidden = true; bAgain.hidden = false; }
    function quit() {   // 聞き取りをやめる（検索もしない）
      var r = rec;
      turn++; rec = null; closing = false; clearTimeout(timer); clearTimeout(watch); clearTimeout(wait);
      if (r) { try { r.abort(); } catch (e) {} }
    }
    function fail(text, code) { quit(); out.textContent = text + (code ? "（" + code + "）" : ""); idle(); }
    function finish() { var t = said; quit(); idle(); if (t && !dead) opt.onDone(t); }
    // 声が止まったときの区切り：認識を締めくくらせ、最後の文字を受け取ってから検索する
    function wrapUp() {
      if (!rec || closing) { finish(); return; }
      closing = true;
      if (!IOS) { try { rec.stop(); } catch (e) {} }
      timer = setTimeout(finish, IOS ? 4000 : 1000);
    }
    function install() {
      var my = turn;
      bAdd.disabled = true; out.textContent = "日本語パックを追加しています…";
      Promise.resolve().then(function () { return Engine.install(langs); }).then(function (ok) { return !!ok; }, function () { return false; }).then(function (ok) {
        bAdd.disabled = false;
        if (dead || my !== turn) return;
        bAdd.hidden = ok;
        if (ok) start(); else out.textContent = "日本語パックを追加できませんでした。";
      });
    }
    // すぐに切れたとき（ブラウザーの側の都合で起きる）は、少し置いて自動でやり直す（2回まで）
    function retry(onDevice, retried) {
      if (tries >= 2) return false;
      tries++; quit(); out.textContent = "聞き取りをやり直しています…";
      wait = setTimeout(function () { listen(onDevice, retried); }, tries * 400);
      return true;
    }
    function listen(onDevice, retried, since) {
      // 前の聞き取りが終わりきる前に始めると、次が始まらないことがあるので、終わるのを待つ（1.5秒まで）
      if (live && Date.now() - (since = since || Date.now()) < 1500) {
        out.textContent = "聞き取りの準備をしています…"; bStop.hidden = false; bAgain.hidden = true;
        wait = setTimeout(function () { listen(onDevice, retried, since); }, 50);
        return;
      }
      var r, my = ++turn, second = used, over = false, t0 = Date.now(), stage = 0;   // stage　0：応答なし　1：始まった　2：音が届いた　3：声と分かった
      function mine() { return !dead && my === turn; }
      function up(n) { return function () { if (mine()) stage = Math.max(stage, n); }; }
      try {
        r = new Engine();
        if (onDevice) { r.processLocally = true; if (!r.processLocally) throw Error(); }
      } catch (e) { fail("この環境では、端末の中だけの認識を使えません。下のチェックを外してください。"); return; }
      r.lang = "ja-JP"; r.interimResults = true; r.maxAlternatives = 1;
      r.continuous = !IOS && !/Android/.test(navigator.userAgent);   // 途中の短い間（「民法…709条」）で切らない。Android では同じ文字が重なるので使わない
      r.onstart = function () { used = true; try { sessionStorage.setItem("jl.voiceUsed", "1"); } catch (e) {} if (mine()) stage = Math.max(stage, 1); }; r.onaudiostart = up(1); r.onsoundstart = up(2); r.onspeechstart = up(3);
      r.onresult = function (e) {
        var s = "", i, t;
        if (!mine()) return;
        for (i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
        t = spoken(s).slice(0, 300);
        if (!t) return;
        clearTimeout(watch);
        if (t !== said) { said = t; opt.onText(t); }
        out.textContent = "聞き取り：" + t;
        if (!closing) { clearTimeout(timer); timer = setTimeout(wrapUp, pause(t)); }
      };
      r.onerror = function (e) {
        if (!mine() || said || over) return;      // 文字が取れた後の知らせは、気にしない（onend で検索する）
        var c = String(e.error || "");
        if (c === "aborted" && retry(onDevice, retried)) { over = true; return; }
        // 外の認識サービスが使えないときは、端末の中の認識に切り替えてみる
        if (!onDevice && !retried && canLocal && /^(?:network|service-not-allowed|language-not-supported)$/.test(c) && typeof Engine.available === "function") {
          out.textContent = "別の方法で試しています…";
          Promise.resolve().then(function () { return Engine.available(langs); }).then(function (s) { return s === "available"; }, function () { return false; }).then(function (ok) {
            if (!mine()) return;
            if (ok) { listen(true, true); return; }
            fail(ERR[c], c);
          });
          rec = null; over = true; clearTimeout(watch);
          return;
        }
        over = true;
        fail(ERR[c] || "音声入力に失敗しました。もう一度お試しください。", c || "理由の知らせなし");
      };
      r.onend = function () {
        if (live === r) live = null;
        if (!mine() || over) return;
        rec = null;
        if (!said && stage < 2 && Date.now() - t0 < 1500 && retry(onDevice, retried)) return;
        if (!said && stage < 2 && IOS && second) { fail(IOS_NOTE); return; }
        if (!said) { fail(stage < 2 ? "マイクの音が届きませんでした。" + MIC : "音は届きましたが、言葉として聞き取れませんでした。もう一度、はっきり話してください。"); return; }
        if (closing) { finish(); return; }
        // 認識が先に終わったとき：待ち時間の残りを待たずに、少しだけ置いて検索する
        clearTimeout(timer); timer = setTimeout(finish, 600);
      };
      try { r.start(); } catch (e) { fail("音声入力を始められませんでした。", e && e.name); return; }
      rec = live = r; bStop.hidden = false; bAgain.hidden = true;
      out.textContent = "聞き取り中…　話してください";
      // いつまでも何も起きないとき
      function silent() {
        if (!mine() || said) return;
        if (IOS && second && stage < 2) { fail(IOS_NOTE, "応答なし" + stage); return; }
        fail(stage === 0 ? "ブラウザーの音声認識が応答しません。ブラウザーの画面を全部閉じ、開き直してから、もう一度お試しください。" : stage === 1 ? "マイクの音が届きません。" + MIC : "音は届いていますが、文字になりません。通信の状態を確かめて、もう一度お試しください。", "応答なし" + stage);
      }
      // 2回目からで、5秒たっても音が届かないときは、1度だけ作り直す（1回目は、マイクの許可を待っていることがあるので、しない）
      watch = setTimeout(function () {
        if (second && !IOS && !tries && stage < 2 && mine() && !said) { tries = 1; retry(onDevice, retried); return; }
        watch = setTimeout(silent, 7000);
      }, 5000);
    }
    function start() {
      quit(); said = ""; tries = 0; bAdd.hidden = true;
      if (!local || typeof Engine.available !== "function") { listen(local); return; }
      var my = turn;
      bStop.hidden = true; bAgain.hidden = true; out.textContent = "日本語の対応状況を確かめています…";
      Promise.resolve().then(function () { return Engine.available(langs); }).then(function (s) { return s; }, function () { return "available"; }).then(function (s) {
        if (dead || my !== turn) return;
        if (s === "available") { listen(true); return; }
        if (s === "downloadable") { fail("端末の中だけで認識するには、日本語パックの追加が要ります。"); bAdd.hidden = typeof Engine.install !== "function"; }
        else if (s === "downloading") fail("日本語パックを準備中です。しばらくしてから、もう一度お試しください。");
        else fail("この環境では、日本語の端末内の認識を使えません。下のチェックを外してください。");
      });
    }
    start();
    addEventListener("pagehide", quit);   // ほかのページに移るときは、聞き取りを残さない
    return function () { dead = true; quit(); removeEventListener("pagehide", quit); };
  }
  return { draw: draw };
})();
