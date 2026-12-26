/*
 * 起動画面（ローディング）
 * 画像とフォントの読み込みが終わったら、起動画面を消す。
 * すぐ読み込めても、絵が一瞬で消えないよう MIN_MS は表示する。
 */
(() => {
  const MIN_MS = 1400; // 最低でも表示する時間（ミリ秒）
  const MAX_MS = 6000; // 読み込みが遅くても、これを過ぎたら消す

  const root = document.documentElement;
  let done = false;

  const finish = () => {
    if (done) return;
    done = true;
    // performance.now() はページを開いてからの時間
    const wait = Math.max(0, MIN_MS - performance.now());
    setTimeout(() => root.classList.remove("is-loading"), wait);
  };

  const pageLoaded =
    document.readyState === "complete"
      ? Promise.resolve()
      : new Promise((ok) => addEventListener("load", ok, { once: true }));
  const fontsLoaded = document.fonts ? document.fonts.ready : Promise.resolve();

  Promise.all([pageLoaded, fontsLoaded]).then(finish, finish);
  setTimeout(finish, MAX_MS);
})();
