/* CloutScore leaderboard: Cloudflare Pages Function + D1 (binding name: DB).
   GET  /api/leaderboard  -> top 100 rows
   POST /api/leaderboard  -> {input: {...the numbers from the form...}}
   The score is recomputed here from the numbers, so nobody can post a score on its own.
   Stored per row: X handle, score, tier, follower count, time. Nothing about who sent it. */
import { compute } from "../_scoring.js";

const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const WAIT_MS = 10 * 60 * 1000;            // one update per handle every 10 minutes
const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {status, headers: {"content-type": "application/json; charset=utf-8", ...extra}});
const num = (v, max) => (v == null || v === "") ? null : (Number.isFinite(+v) && +v >= 0 && +v <= max ? +v : NaN);

export async function onRequestGet({ env }) {
  const { results } = await env.DB
    .prepare("SELECT handle, score, tier, followers FROM leaderboard ORDER BY score DESC, followers DESC LIMIT 100")
    .all();
  return json({ rows: results }, 200, { "cache-control": "public, max-age=30" });
}

export async function onRequestPost({ request, env }) {
  if (!(request.headers.get("content-type") || "").includes("application/json")) return json({ error: "json only" }, 415);
  const text = await request.text();
  if (text.length > 4000) return json({ error: "too big" }, 413);
  let body; try { body = JSON.parse(text); } catch { return json({ error: "bad json" }, 400); }
  const i = body && body.input || {};

  const handle = String(i.handle || "").replace(/^@+/, "");
  if (!HANDLE.test(handle)) return json({ error: "bad handle" }, 400);
  const input = {
    handle,
    followers: num(i.followers, 1e10), following: num(i.following, 1e8), impressions: num(i.impressions, 1e13),
    erPct: num(i.erPct, 100), engagements: num(i.engagements, 1e12), visits: num(i.visits, 1e11),
    replies: num(i.replies, 1e11), likes: num(i.likes, 1e12), reposts: num(i.reposts, 1e11),
    bookmarks: num(i.bookmarks, 1e11), shares: num(i.shares, 1e11),
    posts: num(i.posts, 1e6), newFollowers: num(i.newFollowers, 1e10),
    age: i.age == null ? null : num(i.age, 8), niche: i.niche == null ? null : num(i.niche, 50),
    verified: i.verified === true ? true : i.verified === false ? false : null,
  };
  if (Object.values(input).some(v => Number.isNaN(v))) return json({ error: "bad numbers" }, 400);
  if (!(input.followers > 0)) return json({ error: "followers needed" }, 400);
  if (!(input.impressions > 0)) return json({ error: "impressions needed" }, 400);

  const r = compute(input);
  if (!r) return json({ error: "cannot score" }, 400);

  const key = handle.toLowerCase(), now = Date.now();
  const prev = await env.DB.prepare("SELECT at FROM leaderboard WHERE key = ?").bind(key).first();
  if (prev && now - prev.at < WAIT_MS) return json({ error: "too soon" }, 429);

  await env.DB.prepare(
    `INSERT INTO leaderboard (key, handle, score, tier, followers, at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET handle = excluded.handle, score = excluded.score, tier = excluded.tier,
       followers = excluded.followers, at = excluded.at`
  ).bind(key, handle, r.score, r.tier, Math.round(input.followers), now).run();

  return json({ ok: true, score: r.score, tier: r.tier });
}
