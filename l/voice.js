/* 音声入力　voice.js 1.8.0　sympos㈱
   サイトのトップ・法令集・規則集の検索窓で共通に使う。マイクのボタンを押すと、すぐに聞き取りを始める。
   聞き取った文字は話している間も検索窓に入れ、声が止まって少しすると、そのまま検索する。
   聞き取れないときは、どこで止まったか（マイク・声・認識サービス）を言う。
   JSAVoice.draw(置き場所, { close: 閉じる, onText: 聞き取った文字を受け取る, onDone: 話し終わった, local: 端末内だけにするか, setLocal: その設定を残す,
   keys・setKeys: iPhone・iPad でキーボードのマイクを使うか, focus・blur: 検索窓に移る・離れる }) → 止める関数（.typed は、検索窓に文字が入ったときに呼ぶ） */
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
  // 1度なると、ページを読み直しても直らない。そこで、初めから、キーボードのマイク（iPhone の音声入力）で話してもらう。
  // マイクのボタンを押すとキーボードを出し、話し終わって少しすると検索する。キーボードのマイクそのものは、ページからは押せない（v1.8.0）。
  // ブラウザーの聞き取りも選べる。そのときは、次の手当てをする
  //   1 聞き取りの前に、毎回「お話しください」と短く読み上げる（音の通り道を開き直す。報告の中で、効いたとされている方法）
  //   2 こちらからは打ち切らず、ブラウザーが自分で終わるのを待つ
  //   3 それでも声が届かないときは、キーボードのマイクを勧める
  var IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var IOS_NOTE = "iPhone・iPad のブラウザーの不具合で、声が届いていません。［キーボードのマイクを使う］を押してください。";
  var live = null, used = false;   // live：まだ終わっていない聞き取り（同時には1つしか動かせない）　used：このタブで1度は始まった（ページを移っても続く）
  try { used = sessionStorage.getItem("jl.voiceUsed") === "1"; } catch (e) {}

  function draw(host, opt) {
    var Engine = window.SpeechRecognition || window.webkitSpeechRecognition, h = el(host, "div", "tray-head");
    el(h, "strong", null, "音声入力");
    if (!Engine && !IOS) {
      el(h, "span", "sp"); btn(h, "btn", "閉じる", opt.close);
      el(host, "p", "note", "このブラウザーは、音声入力に対応していません。手で入力してください。");
      var none = function () {}; none.typed = function () { return false; };
      return none;
    }
    var langs = { langs: ["ja-JP"], processLocally: true }, canLocal = !!Engine && "processLocally" in Engine.prototype, local = canLocal && !!opt.local;
    var rec = null, said = "", timer = 0, watch = 0, closing = false, dead = false, turn = 0, tries = 0, wait = 0, keys = IOS && (!Engine || opt.keys !== false), cue = null;
    var out = el(h, "span", "heard");
    out.setAttribute("role", "status");
    el(h, "span", "sp");
    var bStop = btn(h, "btn", "止める", function () { quit(); out.textContent = "止めました。"; idle(); });
    var bAgain = btn(h, "btn go", "もう一度話す", function () { start(); }), bAdd = btn(h, "btn", "日本語パックを追加", install);
    var bKeys = btn(h, "btn", "キーボードのマイクを使う", function () { useKeys(true); }), bBack = btn(h, "btn", "ブラウザーの聞き取りを使う", function () { useKeys(false); });
    btn(h, "btn", "閉じる", opt.close);
    bAdd.hidden = true; bKeys.hidden = !IOS || keys; bBack.hidden = true;
    if (canLocal) {
      var lb = el(host, "label", "note voice-local"), ck = el(lb, "input");
      ck.type = "checkbox"; ck.checked = local;
      lb.append("音声を外部に送らず、この端末の中だけで認識する（日本語パックが要ります）");
      ck.addEventListener("change", function () { local = ck.checked; if (opt.setLocal) opt.setLocal(local); quit(); start(); });
    }
    el(host, "p", "note", "法令名・規則名と条番号を話してください（例「民法709条」）。話し終わって少しすると、自動で検索します。音声は、ブラウザーの会社の認識サービスに送られることがあります。機密事項や個人名を話さず、周囲の会話にも注意してください。このサイトは、音声を保存しません。");

    var how = el(host, "p", "note", "キーボードにマイクがないときは、iPhone・iPad の「設定 ＞ 一般 ＞ キーボード」で「音声入力」を入にしてください。");
    how.hidden = !keys;
    function idle() { bStop.hidden = true; bAgain.hidden = false; }
    function quit() {   // 聞き取りをやめる（検索もしない）
      var r = rec;
      turn++; rec = null; closing = false; clearTimeout(timer); clearTimeout(watch); clearTimeout(wait);
      if (cue) { cue.onend = cue.onerror = null; cue = null; try { speechSynthesis.cancel(); } catch (e) {} }
      if (r) { try { r.abort(); } catch (e) {} }
    }
    // キーボードのマイク：検索窓に移ってキーボードを出す。ボタンを押した操作の中で呼ばないと、キーボードは出ない
    function useKeys(on) {
      keys = on; if (opt.setKeys) opt.setKeys(on);
      bKeys.hidden = on; bBack.hidden = !on || !Engine; how.hidden = !on;
      if (on) byKeys(); else start();
    }
    function byKeys() {
      quit(); said = ""; bStop.hidden = bAgain.hidden = bAdd.hidden = true; bKeys.hidden = true; bBack.hidden = !Engine;
      out.textContent = "キーボードの右下のマイクを押して、話してください。";
      opt.onText(""); opt.focus();
    }
    // キーボードから文字が入ったとき（true なら、音声入力として受け取った）。手で打ったとき（変換中の文字）は受け取らない
    function typed(value, e) {
      if (!keys || (e && (e.isComposing || /Composition/.test(e.inputType || "")))) return false;
      clearTimeout(timer); said = spoken(value).slice(0, 300);
      out.textContent = said ? "聞き取り：" + said : "キーボードの右下のマイクを押して、話してください。";
      if (said) timer = setTimeout(function () { var t = said; if (dead) return; opt.onText(t); opt.blur(); opt.onDone(t); }, pause(said) + 500);
      return true;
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
      wait = setTimeout(function () { begin(onDevice, retried); }, tries * 400);
      return true;
    }
    // iPhone・iPad：短く読み上げてから始める。読み上げは、ボタンを押した操作の中で始めないと鳴らない
    function begin(onDevice, retried) {
      if (!IOS || !window.speechSynthesis || !window.SpeechSynthesisUtterance) { listen(onDevice, retried); return; }
      var my = ++turn, u, go = function (ms) {
        if (dead || my !== turn || !cue) return;
        cue.onend = cue.onerror = null; cue = null; clearTimeout(wait);
        wait = setTimeout(function () { listen(onDevice, retried); }, ms);
      };
      out.textContent = "「お話しください」と聞こえたら、話してください。"; bStop.hidden = false; bAgain.hidden = true;
      try {
        u = cue = new SpeechSynthesisUtterance("お話しください"); u.lang = "ja-JP"; u.volume = 0.5;
        u.onend = u.onerror = function () { go(400); };
        if (speechSynthesis.paused) speechSynthesis.resume();
        speechSynthesis.speak(u);
        wait = setTimeout(function () { go(0); }, 4000);   // 終わりの知らせが来ないとき
      } catch (e) { cue = null; listen(onDevice, retried); }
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
        if (!said && stage < 2 && IOS) { deaf(); return; }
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
        if (IOS && stage === 1) { deaf("応答なし1"); return; }
        fail(stage === 0 ? "ブラウザーの音声認識が応答しません。ブラウザーの画面を全部閉じ、開き直してから、もう一度お試しください。" : stage === 1 ? "マイクの音が届きません。" + MIC : "音は届いていますが、文字になりません。通信の状態を確かめて、もう一度お試しください。", "応答なし" + stage);
      }
      function deaf(code) { fail(IOS_NOTE, code); bKeys.classList.add("go"); bAgain.classList.remove("go"); }
      // 2回目からで、5秒たっても音が届かないときは、1度だけ作り直す（1回目は、マイクの許可を待っていることがあるので、しない）
      watch = setTimeout(function () {
        if (second && !IOS && !tries && stage < 2 && mine() && !said) { tries = 1; retry(onDevice, retried); return; }
        watch = setTimeout(silent, IOS && stage === 1 ? 2000 : 7000);
      }, 5000);
    }
    function start() {
      if (keys) { byKeys(); return; }
      quit(); said = ""; tries = 0; bAdd.hidden = true;
      if (!local || typeof Engine.available !== "function") { begin(local); return; }
      var my = turn;
      bStop.hidden = true; bAgain.hidden = true; out.textContent = "日本語の対応状況を確かめています…";
      Promise.resolve().then(function () { return Engine.available(langs); }).then(function (s) { return s; }, function () { return "available"; }).then(function (s) {
        if (dead || my !== turn) return;
        if (s === "available") { begin(true); return; }
        if (s === "downloadable") { fail("端末の中だけで認識するには、日本語パックの追加が要ります。"); bAdd.hidden = typeof Engine.install !== "function"; }
        else if (s === "downloading") fail("日本語パックを準備中です。しばらくしてから、もう一度お試しください。");
        else fail("この環境では、日本語の端末内の認識を使えません。下のチェックを外してください。");
      });
    }
    start();
    addEventListener("pagehide", quit);   // ほかのページに移るときは、聞き取りを残さない
    var end = function () { dead = true; quit(); removeEventListener("pagehide", quit); };
    end.typed = typed;
    return end;
  }
  return { draw: draw };
})();
