// Google AdMob の広告（Android アプリのときだけ動く。Web 版では何もしない）
const Ads = (() => {
  const UNITS = {
    // Google 公式のテスト用広告ユニット
    test: { interstitial: 'ca-app-pub-3940256099942544/1033173712', rewarded: 'ca-app-pub-3940256099942544/5224354917', banner: 'ca-app-pub-3940256099942544/9214589741' },
    // 本番（ストアに出す AAB だけで使う）
    production: { interstitial: 'ca-app-pub-6411535997477460/4507101382', rewarded: 'ca-app-pub-6411535997477460/5416345024', banner: 'ca-app-pub-6411535997477460/8829489778' },
  };
  const RETRY = 20000;                                          // 読み込みに失敗したら少し待って再挑戦する
  const cap = window.Capacitor, native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const AdMob = native && cap.Plugins ? cap.Plugins.AdMob : null, isTesting = window.AD_MODE !== 'production', ids = UNITS[isTesting ? 'test' : 'production'];
  let ready = false, showing = false, privacy = false;          // 広告を頼んでよいか / 全画面広告の表示中か / 「広告の設定」が必要な地域か
  const slots = {
    inter: { id: ids.interstitial, load: () => AdMob.prepareInterstitial({ adId: ids.interstitial, isTesting }), show: () => AdMob.showInterstitial() },
    reward: { id: ids.rewarded, load: () => AdMob.prepareRewardVideoAd({ adId: ids.rewarded, isTesting }), show: () => AdMob.showRewardVideoAd() },
  };

  // 先読みしておき、失敗したら少し後にやり直す
  function prepare(kind) {
    const s = slots[kind]; if (!ready || !s.id || s.loaded || s.busy) return;
    s.busy = true;
    s.load().then(() => { s.loaded = true; }, () => { setTimeout(() => prepare(kind), RETRY); }).finally(() => { s.busy = false; });
  }
  function finish(kind, result) {
    const s = slots[kind], done = s.done; if (!done) return;
    s.done = null; showing = false; prepare(kind); updateBanner(); done(result);
  }
  // 全画面で見せ、閉じたら resolve する。読み込めていなければ待たせず false
  function show(kind) {
    const s = slots[kind]; if (!ready || !s.loaded || showing) return Promise.resolve(false);
    showing = true; s.loaded = false; updateBanner(); Sound.suspend();
    return new Promise(done => { s.done = done; s.show().catch(() => finish(kind, false)); });
  }

  // バナー: 高さぶん、画面の下に余白を取る（CSS の --banner-h）
  let wanted = false, created = false, visible = false, height = 0;
  const space = () => document.documentElement.style.setProperty('--banner-h', (visible ? height : 0) + 'px');
  function updateBanner() {
    const want = wanted && !showing; if (!ready || !ids.banner || want === visible) return;
    visible = want; space();
    if (want && !created) {
      created = true;
      AdMob.showBanner({ adId: ids.banner, adSize: 'ADAPTIVE_BANNER', position: 'BOTTOM_CENTER', margin: 0, isTesting }).catch(() => { created = visible = false; space(); });
    } else (want ? AdMob.resumeBanner() : AdMob.hideBanner()).catch(() => { });
  }

  async function init() {
    try { await AdMob.initialize({ initializeForTesting: isTesting }); } catch { return; }
    // EU・英国などで必要な同意の確認。確認そのものが失敗しても、広告は出せるようにする
    try {
      let c = await AdMob.requestConsentInfo();
      if (c.status === 'REQUIRED' && c.isConsentFormAvailable) c = await AdMob.showConsentForm();
      ready = c.canRequestAds !== false; privacy = c.privacyOptionsRequirementStatus === 'REQUIRED';
    } catch { ready = true; }
    let rewarded = false; const on = (e, f) => AdMob.addListener(e, f);
    on('bannerAdSizeChanged', i => { height = (i && i.height) || 0; space(); }); on('bannerAdFailedToLoad', () => { height = 0; space(); });
    on('interstitialAdDismissed', () => finish('inter', true)); on('interstitialAdFailedToShow', () => finish('inter', false));
    on('onRewardedVideoAdShowed', () => { rewarded = false; }); on('onRewardedVideoAdReward', () => { rewarded = true; });
    on('onRewardedVideoAdDismissed', () => finish('reward', rewarded)); on('onRewardedVideoAdFailedToShow', () => finish('reward', false));
    prepare('inter'); prepare('reward'); updateBanner();
  }
  const initDone = AdMob ? init() : Promise.resolve();

  return {
    initDone, get showing() { return showing; }, get privacy() { return privacy; },
    get rewardReady() { return ready && !!slots.reward.loaded && !showing; },
    interstitial: () => show('inter'),
    reward: () => show('reward'),                               // 最後まで見たときだけ true
    banner(on) { wanted = on; updateBanner(); },
    openPrivacy: () => AdMob ? AdMob.showPrivacyOptionsForm().catch(() => { }) : Promise.resolve(),
  };
})();
