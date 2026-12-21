/* Same model as scoring.js on the page, so the server can recompute every score.
   Generated from scoring.js: if you change one, copy it again. */
const window = {};
/* XCheck scoring model.
   Turns an account's stats into 5 area scores (0-100), an overall significance score,
   a tier and a sponsored post price range. Curves are piecewise-linear, mostly on a log scale,
   anchored to typical X numbers (an average post gets ~2,700 impressions and ~1.5% engagement). */
(function(){

/* "12,400" "12 400" "12.4k" "1,2 млн" "3.5M" "2B" -> number, or null when empty / not a number */
function parseNum(raw){
  if (raw == null) return null;
  let s = String(raw).trim().toLowerCase().replace(/\u00a0|\u202f/g, " ");
  if (!s) return null;
  let mult = 1;
  const suf = s.match(/(k|к|тыс\.?|тис\.?|m|м|млн|mln|b|g|млрд|mld|bn)\s*\.?$/);
  if (suf) {
    const u = suf[1];
    mult = /^(k|к|тыс|тис)/.test(u) ? 1e3 : /^(m|м|млн|mln)$/.test(u) ? 1e6 : 1e9;
    s = s.slice(0, suf.index).trim();
  }
  s = s.replace(/\s+/g, "");
  if (mult > 1) s = s.replace(",", ".");                     // 1,2 млн -> 1.2
  else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, ""); // 12,400 / 12.400
  else s = s.replace(",", ".");
  const n = parseFloat(s);
  return isFinite(n) && n >= 0 ? n * mult : null;
}

/* piecewise-linear interpolation through [[x, y], ...] sorted by x */
function curve(x, pts){
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x0, y0] = pts[i-1];
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}
const lg = v => Math.log10(Math.max(v, 1e-9));
const clamp = v => Math.max(0, Math.min(100, v));
const has = v => v != null && isFinite(v);

/* x = log10(value) */
const C = {
  imp28:   [[3,5],[4,18],[5,35],[6,52],[7,67],[8,80],[9,90],[10,97],[10.5,100]],      // impressions in 28 days
  reachR:  [[-2,10],[-1.3,30],[-1,45],[-0.5,65],[0,85],[0.5,95],[1,100]],              // views per post / followers
  erPct:   [[-1.3,10],[-0.7,28],[-0.3,45],[0,58],[0.3,72],[0.6,85],[0.9,95],[1.18,100]],// engagement per view, %
  engAbs:  [[0,5],[1,30],[2,55],[3,75],[4,90],[5,100]],                                // interactions per post
  fol:     [[0,0],[2,12],[3,28],[4,45],[5,62],[6,76],[7,87],[8,96],[8.4,100]],          // followers
  ratio:   [[-1,5],[0,30],[1,60],[2,80],[3,92],[4,100]],                                // followers / following
  grPct:   [[-2,5],[-1,20],[-0.3,40],[0,50],[0.48,65],[0.9,80],[1.3,92],[1.7,100]],     // new followers / followers, %
  grAbs:   [[0,0],[1,10],[2,30],[3,50],[4,65],[5,80],[6,95],[6.5,100]]                  // new followers
};
/* posts per day (linear) */
const PD = [[0,0],[0.1,15],[0.3,35],[0.7,55],[1,65],[2,80],[3,90],[5,100],[30,100],[80,92]];
/* replies per like */
const RQ = [[0,20],[0.05,50],[0.1,70],[0.2,90],[0.3,100]];
/* account age option index 0..8 */
const AGE = [5,12,20,30,45,55,65,80,95];
/* USD per 1,000 views, by niche option index (same order as the niche list) */
const CPM = [[8,16],[10,20],[8,16],[8,16],[12,25],[10,22],[6,12],[4,8],[6,12],[6,12],[4,9],[4,8],[3,7],[4,8],[3,7],[3,7],[6,12],[4,9],[5,10],[2,5],[3,7],[4,9]];
const WEIGHTS = {reach:.30, authority:.30, engagement:.20, consistency:.10, growth:.10};
const TIERS = [22,36,48,60,72,85]; // score thresholds -> tier index 0..6

function compute(d){
  const F = d.followers, G = d.following, I = d.impressions, P = d.posts,
        L = d.likes, R = d.replies, RP = d.reposts, N = d.newFollowers;
  const vpp = has(I) && has(P) && P > 0 ? I / P : null;               // views per post
  const inter = has(L) ? L + (R || 0) + (RP || 0) : null;              // interactions per post
  const a = {}, m = {vpp, inter};

  // Reach: mostly absolute 28-day impressions, partly views per post relative to followers
  if (has(I) && I > 0) {
    const abs = curve(lg(I), C.imp28);
    if (vpp != null && F > 0) { m.reachRatio = vpp / F; a.reach = .8 * abs + .2 * curve(lg(m.reachRatio), C.reachR); }
    else a.reach = abs;
  } else a.reach = null;

  // Engagement: rate per view, reply quality, absolute interactions per post
  if (inter != null && vpp != null && vpp > 0) {
    m.er = inter / vpp;
    const rq = L > 0 && has(R) ? curve(R / L, RQ) : 50;
    m.rpl = L > 0 && has(R) ? 100 * R / L : null;
    a.engagement = .5 * curve(lg(100 * m.er), C.erPct) + .15 * rq + .35 * curve(lg(Math.max(inter, 1)), C.engAbs);
  } else if (inter != null && F > 0) {           // no impressions: judge against followers instead
    m.er = null;
    a.engagement = .5 * curve(lg(100 * inter / F * 10), C.erPct) + .5 * curve(lg(Math.max(inter, 1)), C.engAbs);
  } else a.engagement = null;

  // Authority: audience size, follower ratio, age, verification
  if (has(F) && F > 0) {
    let w = .5, s = .5 * curve(lg(F), C.fol);
    if (has(G)) { m.ratio = F / Math.max(G, 1); s += .2 * curve(lg(m.ratio), C.ratio); w += .2; }
    if (d.age != null && d.age >= 0) { s += .15 * AGE[d.age]; w += .15; }
    if (d.verified != null) { s += .15 * (d.verified ? 100 : 0); w += .15; }
    a.authority = s / w;
  } else a.authority = null;

  // Consistency: posts per day over 28 days
  if (has(P)) { m.pd = P / 28; a.consistency = curve(m.pd, PD); } else a.consistency = null;

  // Growth: new followers as a share of the audience, and in absolute terms
  if (has(N) && has(F) && F > 0) {
    m.g = N / F;
    a.growth = .5 * curve(lg(Math.max(100 * m.g, .001)), C.grPct) + .5 * curve(lg(Math.max(N, 1)), C.grAbs);
  } else if (has(N)) a.growth = curve(lg(Math.max(N, 1)), C.grAbs);
  else a.growth = null;

  for (const k in a) if (a[k] != null) a[k] = Math.round(clamp(a[k]));

  // Overall: weighted mean of the areas we could measure, blended with audience scale
  let sw = 0, ss = 0;
  for (const k in WEIGHTS) if (a[k] != null) { sw += WEIGHTS[k]; ss += WEIGHTS[k] * a[k]; }
  if (!sw) return null;
  const weighted = ss / sw;
  const scale = Math.max(has(F) && F > 0 ? curve(lg(F), C.fol) : 0, has(I) && I > 0 ? curve(lg(I), C.imp28) : 0);
  const score = Math.round(clamp(.75 * weighted + .25 * scale));
  let tier = 0; TIERS.forEach((t, i) => { if (score >= t) tier = i + 1; });

  // Sponsored post price: views per post x niche CPM x engagement multiplier
  const views = vpp != null ? vpp : has(F) ? F * .08 : null;
  let price = null;
  if (views != null) {
    const cpm = CPM[d.niche != null && d.niche >= 0 ? d.niche : CPM.length - 1];
    const k = .6 + .8 * ((a.engagement != null ? a.engagement : 50) / 100);
    price = {lo: Math.max(5, views / 1000 * cpm[0] * k), hi: Math.max(10, views / 1000 * cpm[1] * k), views, estimatedViews: vpp == null};
  }

  const measured = Object.keys(WEIGHTS).filter(k => a[k] != null).sort((x, y) => a[y] - a[x]);
  return {score, tier, areas: a, metrics: m, price, best: measured[0], worst: measured[measured.length - 1], measured};
}

window.XC_SCORE = {parseNum, compute};
})();

export const compute = window.XC_SCORE.compute;
