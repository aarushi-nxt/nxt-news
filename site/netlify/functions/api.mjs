// NXT News Desk: shared weekly picks, comments and daily mini sudoku times, stored in Netlify Blobs.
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

// Today's date in New York time, as YYYY-MM-DD. The mini sudoku changes at midnight there.
function today(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function dayBefore(d) {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() - 1);
  return x.toISOString().slice(0, 10);
}

// Daily mini sudoku generator. The page uses the same code, so both sides build the same puzzle for a date.
function pzRng(str){for(var i=0,h=1779033703^str.length;i<str.length;i++){h=Math.imul(h^str.charCodeAt(i),3432918353);h=h<<13|h>>>19;}h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);var a=(h^h>>>16)>>>0;return function(){a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
function pzOk(g,k,v){var r=Math.floor(k/6),c=k%6,br=r-r%2,bc=c-c%3,i,a,b;for(i=0;i<6;i++){if(i!==c&&g[r*6+i]===v)return false;if(i!==r&&g[i*6+c]===v)return false;}for(a=br;a<br+2;a++)for(b=bc;b<bc+3;b++)if(a*6+b!==k&&g[a*6+b]===v)return false;return true;}
function pzCount(g,lim){var k=g.indexOf(0);if(k<0)return 1;var n=0;for(var v=1;v<=6&&n<lim;v++){if(pzOk(g,k,v)){g[k]=v;n+=pzCount(g,lim-n);g[k]=0;}}return n;}
// Daily 6x6 puzzle (boxes are 2 rows by 3 columns) with exactly one solution, the same for everyone on a given day.
function pzMake(day){var r=pzRng('nxt-sudoku-'+day),i,j,k;
  function sh(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(r()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}return a;}
  var dig=sh([1,2,3,4,5,6]),rows=[],cols=[];
  sh([0,1,2]).forEach(function(b){sh([0,1]).forEach(function(x){rows.push(b*2+x);});});
  sh([0,1]).forEach(function(s){sh([0,1,2]).forEach(function(x){cols.push(s*3+x);});});
  var sol=[];for(i=0;i<6;i++)for(j=0;j<6;j++){var R=rows[i],C=cols[j];sol.push(dig[((R%2)*3+Math.floor(R/2)+C)%6]);}
  var g=sol.slice(),ord=[],blanks=0;for(k=0;k<36;k++)ord.push(k);sh(ord);
  for(k=0;k<36&&blanks<22;k++){var c=ord[k],v=g[c];g[c]=0;if(pzCount(g.slice(),2)===1)blanks++;else g[c]=v;}
  return {givens:g.join(''),solution:sol.join('')};}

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
      // Mini sudoku: today's 10 fastest solves, measured by the server from start to finish.
      const day = today();
      const solves = (await readAll(store, `puzzle/${day}/done/`)).sort((a, b) => a.ms - b.ms || a.at - b.at);
      const myPz = solves.find((s) => s.voter === voter);
      const puzzle = { day, best: solves.slice(0, 10).map((s) => ({ name: s.name, ms: s.ms, mine: s.voter === voter })), mine: myPz ? myPz.ms : null };
      return json({ week, admin: isAdmin(req), scores, voters: votes.filter((v) => (v.picks || []).length).length, mine: mine ? mine.picks : [], leaderboard, comments: byStory, puzzle });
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

    if (req.method === "POST" && (route === "puzzle-start" || route === "puzzle")) {
      const body = await req.json().catch(() => ({}));
      const voter = String(body.voter || "");
      const day = String(body.day || "");
      const now = today();
      if (!ID.test(voter)) return json({ error: "bad voter" }, 400);
      const startKey = `puzzle/${day}/start/${voter}`;
      const doneKey = `puzzle/${day}/done/${voter}`;

      if (route === "puzzle-start") {
        if (day !== now) return json({ error: "That puzzle has closed. Reload for today's puzzle." }, 409);
        // The first start counts, so reloading the page doesn't reset the clock.
        if (!(await store.get(startKey, { type: "json" }))) await store.setJSON(startKey, { voter, at: Date.now() });
        return json({ ok: true, day });
      }

      const name = clean(body.name, 40);
      if (!name) return json({ error: "Add your name first." }, 400);
      // Accept today's puzzle, or yesterday's if it was started before midnight.
      if (!WEEK.test(day) || (day !== now && day !== dayBefore(now))) return json({ error: "That puzzle has closed." }, 409);
      const done = await store.get(doneKey, { type: "json" });
      if (done) return json({ ok: true, ms: done.ms, already: true });
      const start = await store.get(startKey, { type: "json" });
      if (!start) return json({ error: "Your time couldn't be checked. Reload and start the puzzle again." }, 409);
      if (String(body.grid || "") !== pzMake(day).solution) return json({ error: "That grid isn't solved yet." }, 400);
      const ms = Date.now() - start.at;
      if (ms < 5000) return json({ error: "That was too fast to count." }, 400);
      await store.setJSON(doneKey, { voter, name, ms, at: Date.now() });
      return json({ ok: true, ms });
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
