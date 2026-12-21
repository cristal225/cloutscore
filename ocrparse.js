/* Reads numbers from recognized screenshot text.
   Input: one entry per image, {words:[{text, bbox:{x0,y0,x1,y1}}]} from the page's text recognizer.
   Output: the fields of the stats form, null where nothing reliable was found. */
(function(){

const K = {
  newFollows: ["new follows","new followers","новые читатели","новые подписчики","нові читачі","нові підписники","nuevos seguidores","nouveaux abonnés","nouveaux abonnes","novos seguidores","新しいフォロワー","新关注者","新增关注者","새 팔로워","नए फ़ॉलोअर","नए फॉलोअर"],
  following:  ["following","в читаемых","читаемых","читає","читаєте","siguiendo","abonnements","seguindo","フォロー中","正在关注","팔로잉","फ़ॉलो कर रहे","फॉलो कर रहे"],
  followers:  ["followers","читателей","читателя","читатель","читачів","читачі","підписників","подписчиков","seguidores","abonnés","abonnes","フォロワー","关注者","粉丝","팔로워","फ़ॉलोअर","फॉलोअर"],
  joined:     ["joined","регистрация","реєстрація","приєднав","se unió","a rejoint","ingressou","利用しています","加入","가입일","जुड़े","शामिल"],
  impressions:["impressions","показы","покази","impresiones","impressões","impressoes","インプレッション","展示","曝光","노출","इम्प्रेशन"],
  likes:      ["likes","нравится","вподобан","me gusta","j'aime","j’aime","curtidas","いいね","喜欢","마음에","लाइक"],
  replies:    ["replies","ответы","відповіді","respuestas","réponses","reponses","respostas","返信","回复","답글","जवाब"],
  reposts:    ["reposts","retweets","репосты","репости","republicaciones","reposts","リポスト","转帖","转发","재게시","रीपोस्ट"],
  erate:      ["engagement rate","коэффициент вовлечённости","коэффициент вовлеченности","коэф. вовлечённости","уровень вовлечённости","рівень залученості","коефіцієнт залученості","tasa de interacción","tasa de interaccion","tasa de engagement","taux d'engagement","taux d’engagement","taxa de engajamento","エンゲージメント率","互动率","参与率","互動率","참여율","인게이지먼트율","एंगेजमेंट दर"],
  engagements:["engagements","вовлечения","вовлечений","вовлечённость","взаимодействия","залучення","залучень","взаємодії","interacciones","engagements","engajamentos","interações","interacoes","エンゲージメント","互动","参与","互動","참여","인게이지먼트","एंगेजमेंट"],
  visits:     ["profile visits","посещения профиля","просмотры профиля","відвідування профілю","перегляди профілю","visitas al perfil","visites du profil","visites de profil","visitas ao perfil","プロフィールへのアクセス","プロフィールアクセス","プロフィール表示","个人资料访问","主页访问","个人主页访问","個人檔案造訪","프로필 방문","प्रोफ़ाइल विज़िट","प्रोफाइल विज़िट"],
  bookmarks:  ["bookmarks","закладки","закладок","marcadores","guardados","signets","enregistrements","itens salvos","salvos","ブックマーク","书签","收藏","書籤","북마크","बुकमार्क"],
  shares:     ["shares","поделились","отправки","поширення","поділилися","compartidos","veces compartido","partages","compartilhamentos","シェア","共有","分享","공유","शेयर"],
  posts:      ["posts","посты","дописи","публикации","publicaciones","publications","publicações","投稿","帖子","게시물","पोस्ट"]
};
const MONTHS = [
  ["jan","янв","січ","ene","janv","1月","一月"],["feb","фев","лют","févr","fev","fév","2月","二月"],["mar","мар","бер","mars","3月","三月"],
  ["apr","апр","кві","abr","avr","4月","四月"],["may","мая","май","тра","mayo","mai","maio","5月","五月"],["jun","июн","чер","juin","6月","六月"],
  ["jul","июл","лип","juil","7月","七月"],["aug","авг","сер","ago","août","aout","8月","八月"],["sep","сен","вер","set","sept","9月","九月"],
  ["oct","окт","жов","out","10月","十月"],["nov","ноя","лис","11月","十一月"],["dec","дек","гру","dic","déc","dez","12月","十二月"]
];

const norm = s => String(s).toLowerCase().replace(/[«»"]/g, "").replace(/\s+/g, " ").trim();
const NUM = /^[+]?\d[\d.,\u00a0\u202f]*$/;
const SUF = /^(k|m|b|к|м|тыс\.?|тис\.?|млн\.?|млрд\.?|mil|mi|万|億|亿|천|만|억)$/i;

/* group words into lines by vertical overlap */
function lines(words){
  const ws = words.filter(w => w.text && w.text.trim()).map(w => ({t: w.text.trim(), b: w.bbox}))
    .sort((a, b) => a.b.y0 - b.b.y0 || a.b.x0 - b.b.x0);
  const out = [];
  for (const w of ws) {
    const h = w.b.y1 - w.b.y0, cy = (w.b.y0 + w.b.y1) / 2;
    const L = out.find(l => Math.abs(l.cy - cy) < Math.max(h, l.h) * .55);
    if (L) { L.w.push(w); L.cy = (L.cy * (L.w.length - 1) + cy) / L.w.length; L.h = Math.max(L.h, h); }
    else out.push({w: [w], cy, h});
  }
  for (const l of out) l.w.sort((a, b) => a.b.x0 - b.b.x0);
  return out;
}

/* numbers, joining "1 204" and "12,4 тыс." style pieces that sit next to each other */
function numbers(ls, parseNum){
  const res = [];
  for (const l of ls) {
    const w = l.w;
    for (let i = 0; i < w.length; i++) {
      let t = w[i].t.replace(/[,.]$/, m => (i + 1 < w.length && /^\d{3}/.test(w[i + 1].t)) ? m : "");
      if (!/\d/.test(t) || /%/.test(t)) continue;
      const m = t.match(/^[+]?(\d[\d.,]*)([kmbкм]|тыс\.?|млн\.?)?$/i);
      if (!m) continue;
      let txt = m[0], b = {...w[i].b}, j = i;
      while (j + 1 < w.length && /^\d{3}([.,]\d+)?$/.test(w[j + 1].t) && w[j + 1].b.x0 - b.x1 < l.h * .8 && /^\d{1,3}$/.test(txt.replace(/\s/g, "").split(" ").pop())) {
        j++; txt += " " + w[j].t; b.x1 = w[j].b.x1;
      }
      if (j + 1 < w.length && SUF.test(w[j + 1].t) && w[j + 1].b.x0 - b.x1 < l.h) { j++; txt += " " + w[j].t; b.x1 = w[j].b.x1; }
      if (j + 1 < w.length && /^%/.test(w[j + 1].t)) { i = j + 1; continue; }
      const v = parseNum(txt);
      if (v != null) res.push({v, b, txt, line: l});
      i = j;
    }
  }
  return res;
}

/* percentages ("1.5%", "1.5 %"), with their text height: the big value of a card is taller than its small "+58%" change */
function percents(ls){
  const res = [];
  for (const l of ls) {
    const w = l.w;
    for (let i = 0; i < w.length; i++) {
      let t = w[i].t, b = w[i].b, m = t.match(/^(\d{1,3}(?:[.,]\d{1,2})?)\s*%$/);
      if (!m && /^\d{1,3}(?:[.,]\d{1,2})?$/.test(t) && i + 1 < w.length && /^%/.test(w[i + 1].t) && w[i + 1].b.x0 - b.x1 < l.h) { m = [t, t]; b = {...b, x1: w[i + 1].b.x1}; }
      if (!m) continue;
      const v = parseFloat(String(m[1]).replace(",", "."));
      if (isFinite(v)) res.push({v, b, h: b.y1 - b.y0, line: l});
    }
  }
  return res;
}
function nearPct(hit, pcts){
  const k = hit.b, h = Math.max(8, k.y1 - k.y0);
  let best = null;
  for (const p of pcts) {
    const b = p.b;
    if (b.y0 < k.y1 - 2 || b.y0 - k.y1 > h * 3.4 || b.x0 > k.x1 + h * 3 || b.x1 < k.x0 - h * 2) continue;
    if (!best || p.h > best.h * 1.15 || (p.h > best.h * .87 && b.x0 < best.b.x0)) best = p;
  }
  return best;
}

/* boxes of every place a keyword occurs: whole words, in order, inside one line */
const strip = t => norm(t).replace(/^[^\p{L}\p{N}@]+|[^\p{L}\p{N}]+$/gu, "");
const latin = k => /[a-zа-яёіїєґ]/i.test(k);
function find(ls, keys, skip){
  const hits = [];
  for (const l of ls) {
    const all = l.w.map(w => strip(w.t));
    /* stray marks the recognizer puts between words ("Profile a visits") are ignored for multi-word labels */
    const idx = all.map((t, i) => i).filter(i => all[i].length > 1);
    const toks = idx.map(i => all[i]);
    for (const k of keys) {
      const kw = k.split(" ");
      const T = kw.length > 1 && latin(k) ? toks : all, W = kw.length > 1 && latin(k) ? idx : all.map((t, i) => i);
      for (let i = 0; i + kw.length <= T.length; i++) {
        let ok;
        if (!latin(k)) ok = kw.length === 1 && T[i].includes(k);            // CJK and Devanagari: no word breaks
        else ok = kw.every((p, j) => j === kw.length - 1 ? T[i + j].startsWith(p) && T[i + j].length <= p.length + 3 : T[i + j] === p);
        if (!ok) continue;
        const ws = l.w.slice(W[i], W[i + kw.length - 1] + 1);
        const b = {x0: ws[0].b.x0, y0: Math.min(...ws.map(w => w.b.y0)), x1: ws[ws.length - 1].b.x1, y1: Math.max(...ws.map(w => w.b.y1))};
        if (!(skip && skip(b)) && !hits.some(h => h.line === l && h.b.x0 === b.x0)) hits.push({b, line: l, s: k});
      }
    }
  }
  return hits;
}

/* the number that belongs to a label: left or right on the same line, or right under it */
function near(hit, nums, used){
  const k = hit.b, h = Math.max(8, k.y1 - k.y0);
  let best = null, bs = Infinity;
  for (const n of nums) {
    if (used.has(n)) continue;
    const b = n.b, sameLine = n.line === hit.line || Math.abs((b.y0 + b.y1) / 2 - (k.y0 + k.y1) / 2) < h * .7;
    let s = Infinity;
    if (sameLine && b.x1 <= k.x0 + 4) s = (k.x0 - b.x1);
    else if (sameLine && b.x0 >= k.x1 - 4) s = (b.x0 - k.x1) * 1.3;
    else if (b.y0 >= k.y1 - 2 && b.y0 - k.y1 < h * 3.2 && b.x0 < k.x1 + h * 2 && b.x1 > k.x0 - h * 2) s = (b.y0 - k.y1) + Math.abs(b.x0 - k.x0) * .3 + h * .5;
    if (s < bs && s < h * 14) { bs = s; best = n; }
  }
  return best;
}

function joinedMonths(ls, now){
  const hit = find(ls, K.joined)[0];
  if (!hit) return null;
  const txt = norm(hit.line.w.map(w => w.t).join(" "));
  const y = txt.match(/(20[0-3]\d|19[89]\d)/); if (!y) return null;
  let mo = 6;
  const toks = txt.split(/[\s:,.]+/);
  MONTHS.forEach((names, i) => { if (names.some(n => /\d/.test(n) ? txt.includes(n) : toks.some(t => t.startsWith(n)))) mo = i + 1; });
  const jp = txt.match(/(\d{1,2})\s*月/); if (jp) mo = +jp[1];
  return Math.max(0, (now.getFullYear() - +y[1]) * 12 + (now.getMonth() + 1 - mo));
}

function parse(images, parseNum, now){
  now = now || new Date();
  const out = {handle: null, followers: null, following: null, ageMonths: null, impressions: null, erPct: null,
               engagements: null, visits: null, replies: null, likes: null, reposts: null, bookmarks: null, shares: null,
               posts: null, newFollowers: null, period: null, found: 0, analyticsCount: 0, filledFromOther: [], fixed: [],
               totalPosts: null, postsEstimated: false};
  const analytics = [], handles = {};
  for (const img of images) {
    const ls = lines(img.words || []);
    const nums = numbers(ls, parseNum), used = new Set();
    const text = norm(ls.map(l => l.w.map(w => w.t).join(" ")).join("\n"));
    const take = (keys, skip) => { for (const h of find(ls, keys, skip)) { const n = near(h, nums, used); if (n) { used.add(n); return n.v; } } return null; };

    /* the handle shows up on the profile and on every post: take the spelling seen most often */
    for (const w of (img.words || [])) {
      const m = String(w.text || "").match(/@([A-Za-z0-9_]{2,15})\b/);
      /* X draws zero with a slash, which is sometimes read as "0O" or "Ø" */
      if (m) m[1] = m[1].replace(/0O|O0|Ø/g, "0");
      if (m) { const k = m[1].toLowerCase(); (handles[k] = handles[k] || {n: 0, s: m[1]}).n++; }
    }
    if (out.ageMonths == null) out.ageMonths = joinedMonths(ls, now);

    const isAnalytics = find(ls, K.impressions).length > 0;
    if (isAnalytics) {
      const nf = find(ls, K.newFollows);
      const nfBoxes = nf.map(h => h.b);
      const notInNewFollows = b => nfBoxes.some(n => Math.abs(n.y0 - b.y0) < 4 && b.x0 >= n.x0 - 2 && b.x1 <= n.x1 + 2);
      const pcts = percents(ls);
      const eHits = find(ls, K.erate);
      const eBoxes = eHits.map(h => h.b);
      const inRate = b => eBoxes.some(n => Math.abs(n.y0 - b.y0) < 4 && b.x0 >= n.x0 - 2 && b.x1 <= n.x1 + 2);
      let erPct = null;
      for (const h of eHits) { const p = nearPct(h, pcts); if (p && p.v > 0 && p.v <= 60) { erPct = p.v; break; } }
      const a = {
        impressions: take(K.impressions),
        erPct,
        engagements: take(K.engagements, inRate),
        visits: take(K.visits),
        newFollowers: take(K.newFollows),
        likes: take(K.likes), replies: take(K.replies), reposts: take(K.reposts),
        bookmarks: take(K.bookmarks), shares: take(K.shares),
        posts: take(K.posts, notInNewFollows)
      };
      analytics.push(a);
    } else {
      const nf = find(ls, K.following).map(h => h.b);
      const notFollowing = b => nf.some(n => Math.abs(n.y0 - b.y0) < 4 && b.x0 >= n.x0 - 2 && b.x1 <= n.x1 + 2);
      if (out.following == null) out.following = take(K.following);
      if (out.followers == null) {
        out.followers = take(K.followers, notFollowing);
        /* the profile header also shows the lifetime number of posts ("13.7K posts") */
        if (out.followers != null && out.totalPosts == null) out.totalPosts = take(K.posts);
      }
    }
  }
  /* several analytics screenshots (1 week and 4 weeks): the one with the most impressions is the 28-day one */
  if (analytics.length) {
    analytics.sort((a, b) => (b.impressions || 0) - (a.impressions || 0));
    const a = {...analytics[0]}, o = analytics.length > 1 ? analytics[1] : null;
    out.analyticsCount = analytics.length;
    out.period = 28;
    /* a number the 4-week screenshot missed can come from the 1-week one, times 4 (never the rate: it doesn't scale) */
    if (o) for (const k of ["impressions","engagements","visits","replies","likes","reposts","bookmarks","shares","newFollowers"])
      if (a[k] == null && o[k] != null) { a[k] = o[k] * 4; out.filledFromOther.push(k); }
    if (a.erPct == null && o && o.erPct != null) { a.erPct = o.erPct; out.filledFromOther.push("erPct"); }
    for (const k of ["impressions","erPct","engagements","visits","replies","likes","reposts","bookmarks","shares","newFollowers","posts"]) out[k] = a[k];
    /* the cards must agree with each other: engagements can't be less than likes + replies + reposts + bookmarks + shares,
       and the rate is engagements over impressions */
    const sum = ["likes","replies","reposts","bookmarks","shares"].reduce((t, k) => t + (out[k] || 0), 0);
    if (out.engagements != null && sum > 0 && out.engagements < sum * .85) { out.engagements = Math.round(sum); out.fixed.push("engagements"); }
    if (out.engagements != null && out.impressions > 0 && out.erPct != null) {
      const calc = 100 * out.engagements / out.impressions;
      if (out.erPct / calc < .55 || out.erPct / calc > 1.8) { out.erPct = Math.round(calc * 10) / 10; out.fixed.push("erPct"); }
    }
  }
  const hs = Object.values(handles).sort((a, b) => b.n - a.n);
  if (hs.length) out.handle = hs[0].s;
  /* analytics never shows how many posts were made; estimate it from lifetime posts and account age */
  if (out.posts == null && out.totalPosts > 0 && out.ageMonths > 0 && out.impressions != null) {
    out.posts = Math.max(1, Math.round(out.totalPosts / out.ageMonths * 28 / 30.44));
    out.postsEstimated = true;
  }
  out.found = ["followers","following","ageMonths","impressions","erPct","engagements","visits","replies","likes","reposts","bookmarks","shares","posts","newFollowers"].filter(k => out[k] != null).length;
  return out;
}

window.XC_OCR = {parse, lines, numbers, find, percents};
})();
