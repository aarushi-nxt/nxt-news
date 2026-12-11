// NXT News Desk: shared weekly picks and comments, stored in Netlify Blobs.
// No sign-in: each browser gets a random voter id and the person types a display name.
import { getStore } from "@netlify/blobs";

const ID = /^[A-Za-z0-9_-]{1,80}$/;
const WEEK = /^\d{4}-\d{2}-\d{2}$/;
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

// Monday of the current week in New York time, as YYYY-MM-DD.
function currentWeek(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now).map((x) => [x.type, x.value]));
  const d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

async function readAll(store, prefix) {
  const { blobs } = await store.list({ prefix });
  const out = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" }).then((v) => v && { ...v, _key: b.key }).catch(() => null)));
  return out.filter(Boolean);
}

// Optional: set NEWSDESK_ADMIN_KEY in Netlify's environment variables to let the editor delete any comment.
function isAdmin(req) {
  const key = process.env.NEWSDESK_ADMIN_KEY || "";
  return key.length >= 12 && req.headers.get("x-admin-key") === key;
}

export default async (req) => {
  const store = getStore({ name: "newsdesk", consistency: "strong" });
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/?/, "");
  const week = currentWeek();

  try {
    if (req.method === "GET" && route === "state") {
      const voter = url.searchParams.get("voter") || "";
      const votes = await readAll(store, `votes/${week}/`);
      const comments = await readAll(store, "comments/");
      const scores = {};
      for (const v of votes) (v.picks || []).slice(0, 3).forEach((id, i) => { scores[id] = (scores[id] || 0) + (3 - i); });
      const mine = votes.find((v) => v.voter === voter);
      // Engagement: 5 for voting this week, 2 per comment this week.
      const pts = {};
      for (const v of votes) if ((v.picks || []).length) pts[v.name] = (pts[v.name] || 0) + 5;
      for (const c of comments) if (c.week === week) pts[c.name] = (pts[c.name] || 0) + 2;
      const leaderboard = Object.entries(pts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, p]) => ({ name, pts: p }));
      const byStory = {};
      for (const c of comments.sort((a, b) => a.at - b.at)) (byStory[c.story] ||= []).push({ id: c._key.slice("comments/".length), name: c.name, text: c.text, at: c.at, mine: c.voter === voter });
      return json({ week, admin: isAdmin(req), scores, voters: votes.filter((v) => (v.picks || []).length).length, mine: mine ? mine.picks : [], leaderboard, comments: byStory });
    }

    if (req.method === "POST" && route === "delete-comment") {
      const body = await req.json().catch(() => ({}));
      const id = String(body.id || "");
      if (!/^[A-Za-z0-9_-]{1,80}\/[0-9]{1,16}-[A-Za-z0-9_-]{1,8}$/.test(id)) return json({ error: "bad comment" }, 400);
      const key = `comments/${id}`;
      const c = await store.get(key, { type: "json" });
      if (!c) return json({ ok: true });
      if (!(isAdmin(req) || (ID.test(String(body.voter || "")) && c.voter === body.voter))) return json({ error: "You can only delete your own comments." }, 403);
      await store.delete(key);
      return json({ ok: true });
    }

    if (req.method === "POST" && (route === "vote" || route === "comment")) {
      const body = await req.json().catch(() => ({}));
      const voter = String(body.voter || "");
      const name = clean(body.name, 40);
      if (!ID.test(voter)) return json({ error: "bad voter" }, 400);
      if (!name) return json({ error: "Add your name first." }, 400);

      if (route === "vote") {
        const picks = Array.isArray(body.picks) ? [...new Set(body.picks.map(String))].filter((p) => ID.test(p)).slice(0, 3) : [];
        if (body.week && WEEK.test(body.week) && body.week !== week) return json({ error: "That week has closed." }, 409);
        await store.setJSON(`votes/${week}/${voter}`, { voter, name, picks, at: Date.now() });
        return json({ ok: true, week, picks });
      }

      const story = String(body.story || "");
      const text = clean(body.text, 500);
      if (!ID.test(story) || !text) return json({ error: "Write a comment first." }, 400);
      // Light rate limit: 30 comments per browser per day.
      const day = new Date().toISOString().slice(0, 10);
      const rlKey = `rl/${day}/${voter}`;
      const n = (await store.get(rlKey, { type: "json" }).catch(() => null))?.n || 0;
      if (n >= 30) return json({ error: "That's a lot of comments for one day. Try again tomorrow." }, 429);
      await store.setJSON(rlKey, { n: n + 1 });
      const at = Date.now();
      await store.setJSON(`comments/${story}/${at}-${voter.slice(0, 8)}`, { story, voter, name, text, at, week });
      return json({ ok: true });
    }

    return json({ error: "not found" }, 404);
  } catch (e) {
    return json({ error: "The desk couldn't save that. Try again in a moment." }, 500);
  }
};

export const config = { path: "/api/*" };
