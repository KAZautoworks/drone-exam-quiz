/*
 * 二等無人航空機操縦士 学科試験 模擬問題 ― 問題プール初期化
 *
 * 問題本体は分野別の data/*.js に分割している（各ファイルが
 * window.QUIZ_QUESTIONS.push(...) で追加していく）。
 *   data/law.js        … 法規
 *   data/system.js     … システム
 *   data/operations.js … 運航体制
 *   data/risk.js       … リスク管理
 *
 * このプール（約200問）から、毎回ランダムに50問を出題する。
 *
 * 注意: 本問題は「無人航空機の飛行の安全に関する教則（第4版）」／航空法を
 *       もとに学習用に作成した模擬問題であり、実際の試験問題ではない。
 *       法令・教則は改訂されるため、最新の公式情報も必ず確認すること。
 */
window.QUIZ_QUESTIONS = window.QUIZ_QUESTIONS || [];
