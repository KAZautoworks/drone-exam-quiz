/* ============================================================
   二等無人航空機操縦士 模擬試験アプリ ロジック
   - 全50問・3択
   - 回答した瞬間に正誤＋解説を表示
   - 経過時間を計測
   - 終了後に 正答数 / 正答率 / 所要時間 / 合否（80%以上で合格）を表示
   ============================================================ */
(function () {
  "use strict";

  // ---- 定数 ----
  var TOTAL = 50;                 // 出題数
  var PASS_RATE = 80;             // 合格基準（％）
  var PASS_COUNT = Math.ceil(TOTAL * PASS_RATE / 100); // 合格に必要な正答数（=40）
  var EXAM_TIME_LIMIT_SEC = 30 * 60; // 本番モードの制限時間（30分）
  var TIME_WARN_SEC = 5 * 60;     // 残り5分で警告表示
  var TIME_DANGER_SEC = 60;       // 残り1分で危険表示
  var HISTORY_KEY = "droneExamQuizHistory_v1"; // localStorage 保存キー
  var HISTORY_MAX = 100;          // 保存する履歴の最大件数
  var MISTAKE_KEY = "droneExamQuizMistakes_v1"; // 問題ごとの正誤履歴（苦手問題トラッキング）

  // 苦手問題の重み付け（大きいほど出題されやすくなる）
  var WEIGHT_LAST_WRONG = 8;      // 直近の回答が不正解だった問題
  var WEIGHT_EVER_WRONG = 3;      // 過去に一度でも間違えたことがある問題（直近は正解）
  var WEIGHT_UNSEEN = 2;          // まだ出題したことがない問題
  var WEIGHT_MASTERED = 1;        // 常に正解している問題

  // 本番（二等学科 50問）に合わせた分野別の出題数。
  // ※公式は分野別の正確な問題数を非公表のため、出題範囲・各種対策情報から
  //   「規則（法規）が最多で約半数、他3分野はほぼ均等」という定説に基づく目安。
  //   合計は必ず TOTAL（=50）に一致させること。
  var CATEGORY_QUOTA = [
    { category: "法規", count: 23 },        // 無人航空機に関する規則（航空法等）
    { category: "システム", count: 10 },    // 無人航空機のシステム
    { category: "運航体制", count: 8 },     // 操縦者及び運航体制
    { category: "リスク管理", count: 9 }    // 運航上のリスク管理
  ];

  // ============================================================
  //  テーマ別 集中特訓モード ― 分野をさらに細分化したトピック定義
  //  各問題の「問題文＋選択肢」にキーワードが含まれるかで自動分類する。
  //  分類に一致しなかった問題は「その他の◯◯知識」に入る（取りこぼし防止）。
  // ============================================================
  var TOPIC_CATEGORY_ORDER = ["法規", "システム", "運航体制", "リスク管理"];

  var TOPIC_DEFINITIONS = [
    // ---- 法規 ----
    { id: "law_def_reg", category: "法規", label: "定義・登録・リモートID",
      re: /無人航空機.{0,6}(定義|該当)|登録(?!講習)|登録記号|リモートID|重量|グラム|模型航空機/ },
    { id: "law_airspace", category: "法規", label: "飛行禁止空域（DID・150m等）",
      re: /人口集中地区|DID|150メートル|150m|緊急用務空域|飛行自粛要請空域|空域/ },
    { id: "law_surface", category: "法規", label: "空港・制限表面",
      re: /制限表面|進入表面|水平表面|転移表面|円錐表面|外側水平|内側水平|延長進入表面|管制区|管制圏|空港/ },
    { id: "law_specific_flight", category: "法規", label: "特定飛行の方法・承認",
      re: /特定飛行|承認|夜間|目視|30メートル|30m|催し|投下|危険物|立入管理措置|係留|アルコール|薬物|衝突防止|有人機|他の航空機/ },
    { id: "law_cert", category: "法規", label: "技能証明・機体認証・カテゴリー",
      re: /技能証明|機体認証|カテゴリー|型式認証|限定/ },
    { id: "law_accident", category: "法規", label: "事故・罰則・飛行日誌・申請",
      re: /罰則|懲役|罰金|事故|インシデント|飛行日誌|報告|DIPS|飛行計画|飛行前.{0,4}確認|外部点検|作動点検/ },
    { id: "law_nodoron", category: "法規", label: "小型無人機等飛行禁止法",
      re: /小型無人機等飛行禁止法|レッド・ゾーン|イエロー・ゾーン|警察官|重要施設|対象施設/ },
    { id: "law_radio", category: "法規", label: "電波法・無線設備",
      re: /電波法|無線|周波数|技適|GHz|MHz/ },
    // ---- システム ----
    { id: "sys_control", category: "システム", label: "ドローンの操作（操縦系統）",
      re: /エルロン|エレベーター|ラダー|スロットル|モード1|モード2|送信機|スティック|操縦|離着陸|自動操縦|手動操縦|RTH|ジオフェンス|ウェイポイント|フェールセーフ|ノーフライ/ },
    { id: "sys_principle", category: "システム", label: "飛行原理・機体構造",
      re: /地面効果|ボルテックス|失速|オートローテーション|揚力|ヨー|ピッチ|ロール|プロペラ|ローター|ホバリング|前進|ダウンウォッシュ|フライトコントローラ|ジンバル|ESC|モーター|ペイロード|重心/ },
    { id: "sys_sensor", category: "システム", label: "電波・センサー技術",
      re: /GNSS|マルチパス|フレネルゾーン|地磁気|コンパス|ジャイロ|IMU|GPS|センサー|気圧|電波|衛星測位/ },
    { id: "sys_battery", category: "システム", label: "バッテリー・動力",
      re: /バッテリー|リチウム|電圧|充電|エンジン|燃料/ },
    // ---- 運航体制 ----
    { id: "ops_duty", category: "運航体制", label: "操縦者の義務・CRM",
      re: /CRM|アルコール|薬物|保険|パフォーマンス|義務|責務/ },
    { id: "ops_human", category: "運航体制", label: "ヒューマンエラー・判断",
      re: /ヒューマンエラー|疲労|判断|意思決定|体調|技量|知識|心理|訓練/ },
    { id: "ops_team", category: "運航体制", label: "補助者・運航体制・記録",
      re: /補助者|立入管理|運航体制|マニュアル|飛行計画|DIPS|記録|点検|整備|ブリーフィング|複数の無人航空機|緊急着陸|区分|役割|教育|リスク|プライバシー|近隣|地権者|離着陸/ },
    // ---- リスク管理 ----
    { id: "risk_wind", category: "リスク管理", label: "気象（風・気圧配置）",
      re: /風|気圧|等圧線|海陸風|西高東低|突風|ビル風|ウインドシア/ },
    { id: "risk_weather_other", category: "リスク管理", label: "気象（視程・気温・降水）",
      re: /気温|視程|霧|雷|積乱雲|ダウンバースト|標高|降雨|降雪|気象|結露|逆光|太陽|寒暖差|高温|低温|天候/ },
    { id: "risk_emergency", category: "リスク管理", label: "リスク評価・緊急対応",
      re: /リスクアセスメント|緊急|不時着|フェールセーフ|RTH|GNSSロスト|見失|異常|制御不能|バードストライク|鳥|プロペラ破損|モーター停止|安全確認|ヒューマンファクター|人的要因/ }
  ];

  // ---- 状態 ----
  var state = {
    questions: [],       // 出題する問題（必要に応じてシャッフル）
    index: 0,            // 現在の問題番号（0始まり）
    answers: [],         // 各問の {selected, correct} を記録
    startMs: 0,          // 開始時刻
    timerId: null,       // タイマーのID
    locked: false,       // 回答済みフラグ（多重回答防止）
    mode: "full",        // "full"（本番形式の模擬試験）| "focused"（テーマ別集中特訓）
    topicLabel: "",      // 集中特訓時のテーマ名（結果画面等に表示）
    selectedTopic: null, // トピック選択画面で選ばれているカードの情報
    selectedCount: 0,    // トピック選択画面で選ばれている出題数
    timeLimitSec: 0      // 制限時間（秒）。0=カウントアップ、>0=カウントダウン（本番モード）
  };

  // ---- 要素取得（DOM読込後に束ねる）----
  var el = {};

  // フィッシャー–イェーツ法による配列シャッフル（非破壊）
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  // 重み付きシャッフル（Efraimidis-Spirakis法）:
  // 重みが大きい要素ほど先頭に来やすくなる並び替え。苦手問題を優先的に
  // 選出するために使う（完全なランダムではなく、重みに応じた優先順位）。
  function weightedShuffle(arr, weightFn) {
    return arr
      .map(function (item) {
        var w = Math.max(weightFn(item), 0.0001);
        var r = Math.random() || 0.0001; // 0を避ける
        return { item: item, key: Math.pow(r, 1 / w) };
      })
      .sort(function (a, b) { return b.key - a.key; })
      .map(function (x) { return x.item; });
  }

  // 問題ごとの正誤履歴から、その問題の出題優先度（重み）を算出する
  function mistakeWeight(mistakes, q) {
    var rec = mistakes[q.question];
    if (!rec) return WEIGHT_UNSEEN;
    if (rec.lastResult === "wrong") return WEIGHT_LAST_WRONG;
    if (rec.wrong > 0) return WEIGHT_EVER_WRONG;
    return WEIGHT_MASTERED;
  }

  // 選択肢を（必要に応じて）シャッフルし、正解位置を追跡できる形にする
  function buildChoices(q, doShuffle) {
    var items = q.choices.map(function (text, i) {
      return { text: text, isCorrect: i === q.answer };
    });
    return doShuffle ? shuffle(items) : items;
  }

  // 秒数を mm:ss 形式へ
  function fmtTime(totalSec) {
    var m = Math.floor(totalSec / 60);
    var s = totalSec % 60;
    return (m < 10 ? "0" + m : m) + ":" + (s < 10 ? "0" + s : s);
  }

  // ---- タイマー ----
  function startTimer() {
    state.startMs = Date.now();
    // 警告・危険の色をリセット
    if (el.timer) el.timer.classList.remove("timer-warn", "timer-danger");
    tickTimer();
    state.timerId = setInterval(tickTimer, 1000);
  }
  function tickTimer() {
    var elapsed = Math.floor((Date.now() - state.startMs) / 1000);
    if (state.timeLimitSec > 0) {
      // 本番モード: 残り時間をカウントダウン表示
      var remaining = state.timeLimitSec - elapsed;
      if (remaining <= 0) {
        el.timer.textContent = "00:00";
        el.timer.classList.add("timer-danger");
        finishExam(); // 時間切れで自動終了
        return;
      }
      el.timer.textContent = fmtTime(remaining);
      if (remaining <= TIME_DANGER_SEC) {
        el.timer.classList.add("timer-danger");
      } else if (remaining <= TIME_WARN_SEC) {
        el.timer.classList.add("timer-warn");
      }
    } else {
      // 練習モード: 経過時間をカウントアップ表示
      el.timer.textContent = fmtTime(elapsed);
    }
  }
  function stopTimer() {
    if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
    return Math.floor((Date.now() - state.startMs) / 1000);
  }

  // ---- 画面遷移 ----
  function show(screen) {
    el.start.classList.add("hidden");
    el.quiz.classList.add("hidden");
    el.result.classList.add("hidden");
    if (el.topicScreen) el.topicScreen.classList.add("hidden");
    if (el.mistakesScreen) el.mistakesScreen.classList.add("hidden");
    screen.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // 本番の分野構成に合わせ、分野ごとに規定数を抽出する（層化抽出）
  // hardFirst=true の場合は強化問題（level 2 = 本番形式・実戦レベル）を優先して充当する
  // シャッフルONのときは、過去に間違えた問題ほど選ばれやすい重み付き抽選を行う
  function pickQuestions(doShuffle, hardFirst) {
    var pool = window.QUIZ_QUESTIONS || [];
    var mistakes = loadMistakes();
    function orderByPriority(list) {
      return doShuffle
        ? weightedShuffle(list, function (q) { return mistakeWeight(mistakes, q); })
        : list.slice();
    }
    // 分野ごとに振り分け
    var byCat = {};
    pool.forEach(function (q) {
      (byCat[q.category] = byCat[q.category] || []).push(q);
    });
    // 各分野から規定数を取り出す（プールが不足する分野は全問を採用）
    var picked = [];
    CATEGORY_QUOTA.forEach(function (quota) {
      var arr = byCat[quota.category] || [];
      var chosen;
      if (hardFirst) {
        // 強化問題を先頭に並べ、足りない分を通常問題で補う（各グループ内は苦手優先）
        var hard = arr.filter(function (q) { return q.level === 2; });
        var normal = arr.filter(function (q) { return q.level !== 2; });
        chosen = orderByPriority(hard).concat(orderByPriority(normal));
      } else {
        chosen = orderByPriority(arr);
      }
      picked = picked.concat(chosen.slice(0, quota.count));
    });
    // 出題順: シャッフルONなら全体を混ぜる、OFFなら分野順のまま固定
    return doShuffle ? shuffle(picked) : picked;
  }

  // 出題する問題が決まった後の共通処理（本番モード・集中特訓モード共通）
  function beginSession(picked, doShuffle, mode, topicLabel, timeLimitSec) {
    // 各問の選択肢をシャッフル時はランダム化（正解は isCorrect で追跡）
    state.questions = picked.map(function (q) {
      return {
        category: q.category,
        question: q.question,
        explanation: q.explanation,
        choices: buildChoices(q, doShuffle)
      };
    });

    state.index = 0;
    state.answers = [];
    state.locked = false;
    state.mode = mode;
    state.topicLabel = topicLabel || "";
    state.timeLimitSec = timeLimitSec || 0;

    if (el.quizModeLabel) {
      if (mode === "focused") {
        el.quizModeLabel.textContent = "🎯 集中特訓：" + state.topicLabel;
        el.quizModeLabel.classList.remove("hidden");
      } else if (mode === "retry") {
        el.quizModeLabel.textContent = "🔄 苦手問題の再挑戦";
        el.quizModeLabel.classList.remove("hidden");
      } else {
        el.quizModeLabel.classList.add("hidden");
      }
    }

    show(el.quiz);
    startTimer();
    renderQuestion();
  }

  // ---- 試験開始（通常の本番形式模擬試験）----
  function startExam() {
    var doShuffle = el.shuffleToggle.checked;
    var hardFirst = el.hardToggle ? el.hardToggle.checked : false;
    var timed = el.timedToggle ? el.timedToggle.checked : false;
    var picked = pickQuestions(doShuffle, hardFirst);
    beginSession(picked, doShuffle, "full", "", timed ? EXAM_TIME_LIMIT_SEC : 0);
  }

  // ============================================================
  //  テーマ別 集中特訓モード ― トピックの分類・選択画面・出題
  // ============================================================

  // 問題プールを、細分化した「トピック」ごとに振り分ける
  function buildTopicPools() {
    var pool = window.QUIZ_QUESTIONS || [];
    var byTopic = {};
    pool.forEach(function (q) {
      var text = q.question + " " + q.choices.join(" ");
      var candidates = TOPIC_DEFINITIONS.filter(function (t) { return t.category === q.category; });
      var matched = candidates.filter(function (t) { return t.re.test(text); })[0];
      var key = matched ? matched.id : ("other_" + q.category);
      (byTopic[key] = byTopic[key] || []).push(q);
    });
    return byTopic;
  }

  // 選択されたトピック（または分野全体）に対応する問題配列を返す
  function resolveTopicSelection(byTopic, selId) {
    if (selId.indexOf("cat_") === 0) {
      var cat = selId.slice(4);
      return (window.QUIZ_QUESTIONS || []).filter(function (q) { return q.category === cat; });
    }
    return byTopic[selId] || [];
  }

  // 出題数の選択肢（10問・20問・30問・全部）を候補の総数に応じて生成する
  function computeCountOptions(total) {
    var opts = [10, 20, 30].filter(function (n) { return n < total; });
    opts.push(total); // 「全部」は必ず候補に含める
    return opts;
  }

  // トピックカード1枚分のHTMLを生成する
  function topicCardHtml(id, label, count, isWhole) {
    return '<button type="button" class="topic-card' + (isWhole ? " topic-card-whole" : "") +
      '" data-topic="' + id + '" data-label="' + escapeHtml(label) + '" data-count="' + count + '">' +
      '<span class="tc-label">' + escapeHtml(label) + '</span>' +
      '<span class="tc-count">' + count + '問</span></button>';
  }

  // テーマ選択画面を描画する（分野ごとにグループ化し、各分野の先頭に「分野全体」カードを置く）
  function renderTopicScreen() {
    if (!el.topicList) return;
    var byTopic = buildTopicPools();
    var pool = window.QUIZ_QUESTIONS || [];
    var html = "";

    TOPIC_CATEGORY_ORDER.forEach(function (cat) {
      var catTotal = pool.filter(function (q) { return q.category === cat; }).length;
      if (catTotal === 0) return;

      html += '<div class="topic-group"><div class="topic-group-head">' + escapeHtml(cat) + '</div><div class="topic-grid">';
      html += topicCardHtml("cat_" + cat, cat + "（分野全体）", catTotal, true);

      TOPIC_DEFINITIONS.filter(function (t) { return t.category === cat; }).forEach(function (t) {
        var n = (byTopic[t.id] || []).length;
        if (n > 0) html += topicCardHtml(t.id, t.label, n, false);
      });

      var otherKey = "other_" + cat;
      var otherN = (byTopic[otherKey] || []).length;
      if (otherN > 0) html += topicCardHtml(otherKey, "その他の" + cat + "知識", otherN, false);

      html += "</div></div>";
    });

    el.topicList.innerHTML = html;
    el.topicList.querySelectorAll(".topic-card").forEach(function (btn) {
      btn.addEventListener("click", function () { selectTopicCard(btn); });
    });

    if (el.topicAction) el.topicAction.classList.add("hidden");
    state.selectedTopic = null;
  }

  // トピックカードを選択したときの処理（出題数の選択肢を表示する）
  function selectTopicCard(btn) {
    el.topicList.querySelectorAll(".topic-card").forEach(function (b) { b.classList.remove("is-selected"); });
    btn.classList.add("is-selected");

    var id = btn.dataset.topic;
    var label = btn.dataset.label;
    var count = parseInt(btn.dataset.count, 10);
    state.selectedTopic = { id: id, label: label, count: count };

    if (el.topicActionName) el.topicActionName.textContent = label;
    if (el.topicActionTotal) el.topicActionTotal.textContent = count;

    var opts = computeCountOptions(count);
    state.selectedCount = opts[opts.length - 1];
    if (el.topicCountOptions) {
      el.topicCountOptions.innerHTML = opts.map(function (n, i) {
        var optLabel = (n === count) ? ("全部（" + n + "問）") : (n + "問");
        return '<button type="button" class="count-opt' + (i === opts.length - 1 ? " is-selected" : "") +
          '" data-count="' + n + '">' + optLabel + "</button>";
      }).join("");
      el.topicCountOptions.querySelectorAll(".count-opt").forEach(function (b) {
        b.addEventListener("click", function () {
          el.topicCountOptions.querySelectorAll(".count-opt").forEach(function (x) { x.classList.remove("is-selected"); });
          b.classList.add("is-selected");
          state.selectedCount = parseInt(b.dataset.count, 10);
        });
      });
    }

    if (el.topicAction) el.topicAction.classList.remove("hidden");
  }

  // ---- 集中特訓の開始（苦手問題ほど優先的に出題される）----
  function startFocusedExam(selId, count, label) {
    var byTopic = buildTopicPools();
    var candidates = resolveTopicSelection(byTopic, selId);
    var mistakes = loadMistakes();
    var ordered = weightedShuffle(candidates, function (q) { return mistakeWeight(mistakes, q); });
    var picked = ordered.slice(0, Math.min(count, ordered.length));
    beginSession(picked, true, "focused", label);
  }

  // ---- 苦手問題への再挑戦（間違えた問題だけを出題する）----
  // 正解・不正解にかかわらず、回答した直後に解説を表示する通常のクイズ画面をそのまま利用する
  function startMistakeRetry() {
    var list = getWeakQuestionDetails();
    if (list.length === 0) {
      alert("現在、間違えた問題として記録されている問題はありません。");
      return;
    }
    var picked = shuffle(list);
    beginSession(picked, true, "retry", "");
  }

  // ---- 問題描画 ----
  function renderQuestion() {
    var q = state.questions[state.index];
    state.locked = false;

    el.qnumCur.textContent = state.index + 1;
    el.qnumTot.textContent = state.questions.length;
    el.progressBar.style.width = (state.index / state.questions.length * 100) + "%";

    el.cat.textContent = q.category;
    el.qText.textContent = q.question;

    // 選択肢ボタンを生成
    el.choices.innerHTML = "";
    var labels = ["A", "B", "C", "D", "E"];
    q.choices.forEach(function (c, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice";
      btn.innerHTML =
        '<span class="mark">' + labels[i] + "</span>" +
        '<span class="txt"></span>';
      btn.querySelector(".txt").textContent = c.text;
      btn.addEventListener("click", function () { onAnswer(i, btn); });
      el.choices.appendChild(btn);
    });

    el.feedback.classList.add("hidden");
    el.feedback.className = "feedback hidden";
    el.foot.classList.add("hidden");
  }

  // ---- 回答 ----
  function onAnswer(selectedIdx, btnEl) {
    if (state.locked) return;       // 多重回答防止
    state.locked = true;

    var q = state.questions[state.index];
    var isCorrect = q.choices[selectedIdx].isCorrect;

    state.answers.push({ selected: selectedIdx, correct: isCorrect });

    // 全ボタンを無効化し、正誤を着色
    var btns = el.choices.querySelectorAll(".choice");
    btns.forEach(function (b, i) {
      b.disabled = true;
      if (q.choices[i].isCorrect) b.classList.add("is-correct");
    });
    if (!isCorrect) btnEl.classList.add("is-wrong");

    // 即時フィードバック（解説）
    var correctText = q.choices.filter(function (c) { return c.isCorrect; })[0].text;
    el.feedback.className = "feedback " + (isCorrect ? "ok" : "ng");
    el.feedback.innerHTML =
      '<div class="verdict">' + (isCorrect ? "⭕ 正解" : "❌ 不正解") + "</div>" +
      (isCorrect ? "" : '<div class="exp" style="margin-bottom:6px"><b>正解：</b>' + escapeHtml(correctText) + "</div>") +
      '<div class="exp">' + escapeHtml(q.explanation) + "</div>";
    el.feedback.classList.remove("hidden");

    // 次へボタン（最終問題は「結果を見る」）
    var isLast = state.index === state.questions.length - 1;
    el.btnNext.textContent = isLast ? "結果を見る →" : "次の問題へ →";
    el.foot.classList.remove("hidden");
    el.progressBar.style.width = ((state.index + 1) / state.questions.length * 100) + "%";
  }

  // ---- 次へ ----
  function nextQuestion() {
    if (state.index < state.questions.length - 1) {
      state.index++;
      renderQuestion();
    } else {
      finishExam();
    }
  }

  // ---- 試験終了・採点 ----
  function finishExam() {
    var elapsed = stopTimer();
    var total = state.questions.length;
    var correctCount = state.answers.filter(function (a) { return a.correct; }).length;
    var rate = Math.round(correctCount / total * 100);
    // 合格に必要な問題数は出題数に応じて算出（集中特訓は50問固定ではないため）
    var passCount = Math.ceil(total * PASS_RATE / 100);
    var passed = correctCount >= passCount;
    // 「本番形式の模擬試験（50問）」以外（集中特訓・苦手問題の再挑戦）は練習モードとして扱う
    var isPractice = state.mode !== "full";

    // 集中特訓・苦手問題の再挑戦のときは結果画面にモード名を表示
    if (el.resultModeLabel) {
      if (state.mode === "focused") {
        el.resultModeLabel.textContent = "🎯 集中特訓：" + state.topicLabel + "（" + total + "問）";
        el.resultModeLabel.classList.remove("hidden");
      } else if (state.mode === "retry") {
        el.resultModeLabel.textContent = "🔄 苦手問題の再挑戦（" + total + "問）";
        el.resultModeLabel.classList.remove("hidden");
      } else {
        el.resultModeLabel.classList.add("hidden");
      }
    }

    // 合否バッジ
    el.badge.className = "badge " + (passed ? "pass" : "fail");
    el.badge.textContent = passed ? "合格" : "不合格";

    // スコアリング
    el.ring.style.setProperty("--pct", rate);
    el.ring.style.setProperty("--ring-c", passed ? "var(--c-correct)" : "var(--c-wrong)");
    el.ringPct.innerHTML = rate + '<small>%</small>';
    el.ringSub.textContent = correctCount + " / " + total + " 問正解";

    // 統計
    el.statCorrect.textContent = correctCount + " 問";
    el.statTime.textContent = fmtTime(elapsed);
    el.statLine.textContent = passCount + " 問";

    // 合否メッセージ
    var diff = correctCount - passCount;
    el.resultMsg.textContent = passed
      ? "おめでとうございます！合格ラインを" + diff + "問上回りました。この調子で本番に臨みましょう。"
      : "合格まであと " + (passCount - correctCount) + " 問。間違えた問題の解説を見直して再挑戦しましょう。";

    // 結果の履歴記録は「本番形式の模擬試験（50問）」のときだけ行う
    // （集中特訓・苦手問題の再挑戦は出題数が一定でないため、受験回数の統計には含めない）
    if (!isPractice) {
      var now = new Date();
      var count = recordResult({
        dateLabel: fmtDate(now),
        dateISO: now.toISOString(),
        correct: correctCount,
        total: total,
        rate: rate,
        timeSec: elapsed,
        timeLabel: fmtTime(elapsed),
        passed: passed
      });
      if (el.savedCount) el.savedCount.textContent = count;
      if (el.savedNote) el.savedNote.classList.remove("hidden");
    } else if (el.savedNote) {
      el.savedNote.classList.add("hidden");
    }

    // 問題ごとの正誤履歴を更新（次回以降、間違えた問題が優先的に再出題される）
    // ※集中特訓の結果も反映されるため、苦手克服の演習として機能する
    updateMistakeStats(state.questions, state.answers);

    renderCategoryBreakdown();
    renderReview();
    show(el.result);
  }

  // ---- 分野別成績 ----
  function renderCategoryBreakdown() {
    var stats = {};
    state.questions.forEach(function (q, i) {
      var c = q.category;
      if (!stats[c]) stats[c] = { total: 0, correct: 0 };
      stats[c].total++;
      if (state.answers[i] && state.answers[i].correct) stats[c].correct++;
    });

    el.catBreak.innerHTML = "";
    Object.keys(stats).forEach(function (c) {
      var s = stats[c];
      var pct = Math.round(s.correct / s.total * 100);
      var row = document.createElement("div");
      row.className = "cat-row";
      row.innerHTML =
        "<span>" + escapeHtml(c) + "</span>" +
        '<span class="bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="val">' + s.correct + "/" + s.total + "</span>";
      el.catBreak.appendChild(row);
    });
  }

  // ---- 全問振り返り ----
  function renderReview() {
    el.review.innerHTML = "";
    state.questions.forEach(function (q, i) {
      var ans = state.answers[i];
      var ok = ans && ans.correct;
      var correctText = q.choices.filter(function (c) { return c.isCorrect; })[0].text;
      var yourText = ans ? q.choices[ans.selected].text : "（未回答）";

      var item = document.createElement("div");
      item.className = "review-item " + (ok ? "ok" : "ng");

      var yourHtml = ok
        ? '<span class="correct">' + escapeHtml(yourText) + "</span>"
        : '<span class="you-wrong">' + escapeHtml(yourText) + "</span>";

      item.innerHTML =
        '<div class="rq"><span class="badge-mini">' + (ok ? "正解" : "不正解") + " ＃" + (i + 1) +
          "</span>" + escapeHtml(q.question) + "</div>" +
        '<div class="ra"><span class="lab">あなたの回答：</span>' + yourHtml + "</div>" +
        (ok ? "" : '<div class="ra"><span class="lab">正解：</span><span class="correct">' + escapeHtml(correctText) + "</span></div>") +
        explanationQuoteHtml(q.explanation);
      el.review.appendChild(item);
    });
  }

  // 解説を「引用」の形で分かりやすく表示するためのHTMLを組み立てる
  function explanationQuoteHtml(explanation) {
    return '<div class="rexp-quote"><div class="rexp-quote-label">📖 解説</div>' +
      '<blockquote class="rexp-quote-text">' + escapeHtml(explanation) + "</blockquote></div>";
  }

  // ---- HTMLエスケープ（XSS対策・データは自前だが念のため）----
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  // ============================================================
  //  結果記録（履歴）― localStorage に毎回保存
  // ============================================================

  // 履歴の読み込み（壊れていても落ちないように防御）
  function loadHistory() {
    try {
      var raw = window.localStorage.getItem(HISTORY_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  // 履歴の保存
  function saveHistory(list) {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      return false; // プライベートモード等で保存不可でも処理は続行
    }
  }

  // 1回分の結果を履歴に追加し、件数を返す
  function recordResult(rec) {
    var list = loadHistory();
    list.push(rec);
    if (list.length > HISTORY_MAX) list = list.slice(list.length - HISTORY_MAX);
    saveHistory(list);
    return list.length;
  }

  // 日時を「YYYY/MM/DD HH:MM」形式に
  function fmtDate(d) {
    function z(n) { return n < 10 ? "0" + n : "" + n; }
    return d.getFullYear() + "/" + z(d.getMonth() + 1) + "/" + z(d.getDate()) +
      " " + z(d.getHours()) + ":" + z(d.getMinutes());
  }

  // 履歴をスタート画面に描画
  function renderHistory() {
    if (!el.historySection) return;
    var list = loadHistory();

    if (list.length === 0) {
      el.historySection.classList.add("hidden");
      return;
    }
    el.historySection.classList.remove("hidden");

    // サマリー（受験回数・合格回数・最高正答率）
    var passCount = list.filter(function (r) { return r.passed; }).length;
    var bestRate = list.reduce(function (m, r) { return Math.max(m, r.rate); }, 0);
    el.historySummary.innerHTML =
      '<div class="hs"><div class="k">受験回数</div><div class="v">' + list.length + '<small> 回</small></div></div>' +
      '<div class="hs"><div class="k">合格回数</div><div class="v">' + passCount + '<small> 回</small></div></div>' +
      '<div class="hs"><div class="k">最高正答率</div><div class="v">' + bestRate + '<small> %</small></div></div>';

    // 一覧（新しい順）
    el.historyList.innerHTML = "";
    var reversed = list.slice().reverse();
    reversed.forEach(function (r) {
      var row = document.createElement("div");
      var isBest = r.rate === bestRate;
      row.className = "history-row" + (isBest ? " is-best" : "");
      row.innerHTML =
        '<span class="h-date">' + escapeHtml(r.dateLabel) + (isBest ? ' <span class="h-best">★最高</span>' : "") + "</span>" +
        '<span class="h-score">' + r.correct + "/" + r.total + "（" + r.rate + "%）</span>" +
        '<span class="h-time">⏱ ' + escapeHtml(r.timeLabel) + "</span>" +
        '<span class="h-result ' + (r.passed ? "pass" : "fail") + '">' + (r.passed ? "合格" : "不合格") + "</span>";
      el.historyList.appendChild(row);
    });
  }

  // 履歴をCSVとしてダウンロード
  function exportHistoryCsv() {
    var list = loadHistory();
    if (list.length === 0) { alert("保存された履歴がありません。"); return; }
    var rows = [["受験日時", "正答数", "出題数", "正答率(%)", "所要時間", "合否"]];
    list.forEach(function (r) {
      rows.push([r.dateLabel, r.correct, r.total, r.rate, r.timeLabel, r.passed ? "合格" : "不合格"]);
    });
    var csv = rows.map(function (cols) {
      return cols.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(",");
    }).join("\r\n");

    // Excelで文字化けしないよう BOM 付き UTF-8
    var blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "drone_exam_history_" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // 履歴の消去（確認あり）
  function clearHistory() {
    if (!window.confirm("これまでの受験履歴をすべて消去します。よろしいですか？")) return;
    try { window.localStorage.removeItem(HISTORY_KEY); } catch (e) {}
    renderHistory();
  }

  // ============================================================
  //  苦手問題トラッキング ― 問題ごとの正誤履歴をlocalStorageに保存し、
  //  間違えた問題ほど次回以降の模擬試験で優先的に再出題する
  // ============================================================

  // 問題ごとの正誤履歴を読み込む（壊れていても落ちないように防御）
  function loadMistakes() {
    try {
      var raw = window.localStorage.getItem(MISTAKE_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === "object") ? obj : {};
    } catch (e) {
      return {};
    }
  }

  // 問題ごとの正誤履歴を保存する
  function saveMistakes(obj) {
    try {
      window.localStorage.setItem(MISTAKE_KEY, JSON.stringify(obj));
    } catch (e) {} // プライベートモード等で保存不可でも処理は続行
  }

  // 出題した問題と回答結果から、問題ごとの正誤履歴を更新する
  function updateMistakeStats(questions, answers) {
    var mistakes = loadMistakes();
    questions.forEach(function (q, i) {
      var ans = answers[i];
      if (!ans) return;
      var rec = mistakes[q.question] || { wrong: 0, correct: 0 };
      if (ans.correct) {
        rec.correct++;
        rec.lastResult = "correct";
      } else {
        rec.wrong++;
        rec.lastResult = "wrong";
        rec.lastWrongText = q.choices[ans.selected].text; // 直近に選んだ誤答（一覧表示用）
      }
      mistakes[q.question] = rec;
    });
    saveMistakes(mistakes);
  }

  // 現在「苦手（直近の回答が不正解）」な問題数を数える
  function countWeakQuestions() {
    var mistakes = loadMistakes();
    var n = 0;
    for (var key in mistakes) {
      if (mistakes[key].lastResult === "wrong") n++;
    }
    return n;
  }

  // 苦手問題の状況をスタート画面に表示する
  function renderWeakStatus() {
    if (!el.weakStatus) return;
    var n = countWeakQuestions();
    if (n === 0) {
      el.weakStatus.classList.add("hidden");
      return;
    }
    el.weakStatus.classList.remove("hidden");
    if (el.weakCount) el.weakCount.textContent = n;
  }

  // 苦手問題（直近の回答が不正解）の詳細情報を、問題プールと突き合わせて取得する
  // ※問題文をキーにしているため、問題データが更新・削除されている場合はスキップする
  function getWeakQuestionDetails() {
    var mistakes = loadMistakes();
    var pool = window.QUIZ_QUESTIONS || [];
    var byQuestion = {};
    pool.forEach(function (q) { byQuestion[q.question] = q; });

    var list = [];
    for (var key in mistakes) {
      var rec = mistakes[key];
      if (rec.lastResult !== "wrong") continue;
      var q = byQuestion[key];
      if (!q) continue;
      list.push({
        category: q.category,
        question: q.question,
        choices: q.choices,
        answer: q.answer,
        explanation: q.explanation,
        wrongCount: rec.wrong || 0,
        correctCount: rec.correct || 0,
        lastWrongText: rec.lastWrongText || ""
      });
    }
    // 間違えた回数が多い問題ほど上に表示する
    list.sort(function (a, b) { return b.wrongCount - a.wrongCount; });
    return list;
  }

  // 「間違えた問題一覧」画面を描画する
  function renderMistakeListScreen() {
    if (!el.mistakeList) return;
    var list = getWeakQuestionDetails();

    if (el.mistakeSummary) {
      el.mistakeSummary.textContent = list.length > 0
        ? "現在 " + list.length + " 問が苦手問題として記録されています（間違えた回数が多い順）。"
        : "現在、苦手問題として記録されている問題はありません。";
    }

    // 「この問題に再挑戦する」ボタンの表示・件数を更新
    if (el.mistakeRetryAction) {
      if (list.length > 0) {
        el.mistakeRetryAction.classList.remove("hidden");
        if (el.mistakeRetryCount) el.mistakeRetryCount.textContent = list.length;
      } else {
        el.mistakeRetryAction.classList.add("hidden");
      }
    }

    el.mistakeList.innerHTML = "";
    if (list.length === 0) {
      el.mistakeList.innerHTML = '<div class="mistake-empty">🎉 苦手な問題はありません。この調子で頑張りましょう！</div>';
      return;
    }

    list.forEach(function (item) {
      var correctText = item.choices[item.answer];
      var card = document.createElement("div");
      card.className = "review-item ng mistake-item";
      card.innerHTML =
        '<div class="rq"><span class="badge-mini">' + escapeHtml(item.category) + "</span>" +
          escapeHtml(item.question) + "</div>" +
        (item.lastWrongText
          ? '<div class="ra"><span class="lab">あなたの回答：</span><span class="you-wrong">' + escapeHtml(item.lastWrongText) + "</span></div>"
          : "") +
        '<div class="ra"><span class="lab">正解：</span><span class="correct">' + escapeHtml(correctText) + "</span></div>" +
        '<div class="mistake-meta">❌ 誤答 ' + item.wrongCount + " 回 ／ ⭕ 正答 " + item.correctCount + " 回</div>" +
        explanationQuoteHtml(item.explanation);

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-mini mistake-clear";
      btn.textContent = "理解した（一覧から外す）";
      btn.addEventListener("click", function () { markMistakeUnderstood(item.question); });
      card.appendChild(btn);

      el.mistakeList.appendChild(card);
    });
  }

  // 「理解した」ボタン：その問題を正解扱いにし、苦手一覧・優先出題の対象から外す
  function markMistakeUnderstood(questionText) {
    var mistakes = loadMistakes();
    if (mistakes[questionText]) {
      mistakes[questionText].lastResult = "correct";
      saveMistakes(mistakes);
    }
    renderMistakeListScreen();
    renderWeakStatus();
  }

  // 苦手問題データのリセット（確認あり）
  function resetMistakes() {
    if (!window.confirm("苦手問題として記録されているデータをリセットします。よろしいですか？")) return;
    try { window.localStorage.removeItem(MISTAKE_KEY); } catch (e) {}
    renderWeakStatus();
    renderMistakeListScreen();
  }

  // ---- 初期化 ----
  function init() {
    el = {
      start: document.getElementById("screen-start"),
      quiz: document.getElementById("screen-quiz"),
      result: document.getElementById("screen-result"),
      shuffleToggle: document.getElementById("shuffle-toggle"),
      hardToggle: document.getElementById("hard-toggle"),
      timedToggle: document.getElementById("timed-toggle"),
      btnStart: document.getElementById("btn-start"),
      btnOpenTopic: document.getElementById("btn-open-topic"),
      // quiz
      timer: document.getElementById("timer"),
      qnumCur: document.getElementById("qnum-cur"),
      qnumTot: document.getElementById("qnum-tot"),
      progressBar: document.getElementById("progress-bar"),
      cat: document.getElementById("q-cat"),
      qText: document.getElementById("q-text"),
      choices: document.getElementById("choices"),
      feedback: document.getElementById("feedback"),
      foot: document.getElementById("quiz-foot"),
      btnNext: document.getElementById("btn-next"),
      quizModeLabel: document.getElementById("quiz-mode-label"),
      // result
      badge: document.getElementById("result-badge"),
      ring: document.getElementById("score-ring"),
      ringPct: document.getElementById("ring-pct"),
      ringSub: document.getElementById("ring-sub"),
      statCorrect: document.getElementById("stat-correct"),
      statTime: document.getElementById("stat-time"),
      statLine: document.getElementById("stat-line"),
      resultMsg: document.getElementById("result-msg"),
      resultModeLabel: document.getElementById("result-mode-label"),
      catBreak: document.getElementById("cat-break"),
      review: document.getElementById("review"),
      btnRetry: document.getElementById("btn-retry"),
      savedCount: document.getElementById("saved-count"),
      savedNote: document.getElementById("saved-note"),
      // 履歴
      historySection: document.getElementById("history-section"),
      historySummary: document.getElementById("history-summary"),
      historyList: document.getElementById("history-list"),
      btnExport: document.getElementById("btn-export"),
      btnClear: document.getElementById("btn-clear"),
      // 苦手問題
      weakStatus: document.getElementById("weak-status"),
      weakCount: document.getElementById("weak-count"),
      btnResetWeak: document.getElementById("btn-reset-weak"),
      btnViewWeak: document.getElementById("btn-view-weak"),
      btnRetryMistakes: document.getElementById("btn-retry-mistakes"),
      // 間違えた問題一覧
      mistakesScreen: document.getElementById("screen-mistakes"),
      mistakeSummary: document.getElementById("mistake-summary"),
      mistakeList: document.getElementById("mistake-list"),
      btnMistakesBack: document.getElementById("btn-mistakes-back"),
      mistakeRetryAction: document.getElementById("mistake-retry-action"),
      mistakeRetryCount: document.getElementById("mistake-retry-count"),
      btnRetryAllMistakes: document.getElementById("btn-retry-all-mistakes"),
      // テーマ別集中特訓
      topicScreen: document.getElementById("screen-topic"),
      topicList: document.getElementById("topic-list"),
      btnTopicBack: document.getElementById("btn-topic-back"),
      topicAction: document.getElementById("topic-action"),
      topicActionName: document.getElementById("topic-action-name"),
      topicActionTotal: document.getElementById("topic-action-total"),
      topicCountOptions: document.getElementById("topic-count-options"),
      btnStartTopic: document.getElementById("btn-start-topic")
    };

    // 合格基準をスタート画面に反映
    var passEl = document.getElementById("pass-spec");
    if (passEl) passEl.innerHTML = PASS_RATE + '<small>%（' + PASS_COUNT + '問）</small>';
    var poolSize = (window.QUIZ_QUESTIONS || []).length;
    var totalEl = document.getElementById("total-spec");
    if (totalEl) totalEl.innerHTML = TOTAL + '<small>問 / 全' + poolSize + '問</small>';

    // 本番準拠の分野別出題数を表示
    var compoEl = document.getElementById("compo-list");
    if (compoEl) {
      compoEl.innerHTML = CATEGORY_QUOTA.map(function (q) {
        return '<div class="compo-item"><div class="cl">' + escapeHtml(q.category) +
          '</div><div class="cv">' + q.count + '<small>問</small></div></div>';
      }).join("");
    }
    // 強化問題（実戦レベル）の収録数を表示
    var hardCount = (window.QUIZ_QUESTIONS || []).filter(function (q) { return q.level === 2; }).length;
    var compoHead = document.querySelector(".compo-head");
    if (compoHead && hardCount > 0) {
      compoHead.textContent = "📊 本番の分野構成に準拠した出題数（🔥強化問題 " + hardCount + "問収録）";
    }

    el.btnStart.addEventListener("click", startExam);
    el.btnNext.addEventListener("click", nextQuestion);
    // 結果画面から戻るときは、モードに応じて元の画面へ戻る
    el.btnRetry.addEventListener("click", function () {
      renderHistory();
      renderWeakStatus();
      if (state.mode === "focused") {
        show(el.topicScreen);
      } else if (state.mode === "retry") {
        renderMistakeListScreen();
        show(el.mistakesScreen);
      } else {
        show(el.start);
      }
    });
    if (el.btnExport) el.btnExport.addEventListener("click", exportHistoryCsv);
    if (el.btnClear) el.btnClear.addEventListener("click", clearHistory);
    if (el.btnResetWeak) el.btnResetWeak.addEventListener("click", resetMistakes);

    // 間違えた問題一覧・苦手問題への再挑戦
    if (el.btnViewWeak) el.btnViewWeak.addEventListener("click", function () {
      renderMistakeListScreen();
      show(el.mistakesScreen);
    });
    if (el.btnRetryMistakes) el.btnRetryMistakes.addEventListener("click", startMistakeRetry);
    if (el.btnRetryAllMistakes) el.btnRetryAllMistakes.addEventListener("click", startMistakeRetry);
    if (el.btnMistakesBack) el.btnMistakesBack.addEventListener("click", function () {
      renderWeakStatus();
      show(el.start);
    });

    // テーマ別集中特訓モード
    if (el.btnOpenTopic) el.btnOpenTopic.addEventListener("click", function () { show(el.topicScreen); });
    if (el.btnTopicBack) el.btnTopicBack.addEventListener("click", function () { show(el.start); });
    if (el.btnStartTopic) el.btnStartTopic.addEventListener("click", function () {
      if (!state.selectedTopic) return;
      startFocusedExam(state.selectedTopic.id, state.selectedCount || state.selectedTopic.count, state.selectedTopic.label);
    });
    renderTopicScreen();

    // 起動時に過去の履歴・苦手状況を表示
    renderHistory();
    renderWeakStatus();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
