/*
 * 起動画面（ローディング）
 * 画像・フォント・背景（main.js）の準備が終わったら、起動画面を消す。
 * すぐ読み込めても、絵が一瞬で消えないよう MIN_MS は表示する。
 * 時間は「ページを開いてから」ではなく「起動画面が実際に見えてから」数える。
 */
(() => {
  const MIN_MS = 1400; // 最低でも表示する時間（ミリ秒）
  const MAX_MS = 6000; // 準備が遅くても、これを過ぎたら消す

  const root = document.documentElement;
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const once = (name) => new Promise((ok) => addEventListener(name, ok, { once: true }));

  const pageLoaded = document.readyState === "complete" ? Promise.resolve() : once("load");
  const fontsLoaded = document.fonts ? document.fonts.ready : Promise.resolve();
  const backgroundReady = once("background-ready");
  // 起動画面が実際に画面に出たとき。requestAnimationFrame は画面に出る前に呼ばれるので使わない
  const painted = new Promise((ok) => {
    if (!window.PerformanceObserver?.supportedEntryTypes?.includes("paint")) return;
    new PerformanceObserver((list) => {
      if (list.getEntriesByName("first-contentful-paint").length) ok();
    }).observe({ type: "paint", buffered: true });
  });
  // 通知が来ない環境でも 2 秒で先へ進む。main.js もこれを待ってから重い準備を始める
  const shown = Promise.race([painted, wait(2000)]);
  window.splashShown = shown;

  shown
    .then(() =>
      Promise.race([Promise.all([pageLoaded, fontsLoaded, backgroundReady, wait(MIN_MS)]), wait(MAX_MS)]),
    )
    .finally(() => root.classList.remove("is-loading"));
})();
