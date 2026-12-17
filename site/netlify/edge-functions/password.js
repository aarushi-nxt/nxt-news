// Login page for NXT News Desk. Runs before every page and API call.
// The password is set in site-password.js at the top of the site folder.
import { SITE_PASSWORD } from "../../site-password.js";

const COOKIE = "nxt_desk";
const PUBLIC = new Set(["/nxt-logo-white.png", "/favicon.ico"]);

async function token(pw) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(pw),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("nxt-news-desk-v1"));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function cookieOf(req) {
  const m = (req.headers.get("cookie") || "").match(/(?:^|;\s*)nxt_desk=([a-f0-9]+)/);
  return m ? m[1] : "";
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function page(msg, next, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Sign in · NXT News Desk</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@700;800&family=Roboto:wght@400;500&display=swap" rel="stylesheet">
<style>
:root{--bg:#F0F0F0;--card:#fff;--ink:#211030;--sub:#4d4258;--rule:#e2dcea;--btn:#802CD7;--btnh:#6321A5;--err:#b3261e;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#211030;--card:#2b163f;--ink:#F0F0F0;--sub:#c9bfd6;--rule:#3a2652;--btn:#802CD7;--btnh:#B376F6;--err:#ffb4ab;color-scheme:dark}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.5 Roboto,system-ui,sans-serif;padding:24px}
.card{width:100%;max-width:380px;background:var(--card);border:1px solid var(--rule);border-radius:14px;padding:32px 28px}
.brand{display:flex;align-items:center;gap:12px;margin-bottom:24px}
.logo{height:34px;width:auto;background:#211030;border-radius:8px;padding:6px 10px}
h1{font:800 22px/1.2 Montserrat,sans-serif;margin:0}
p.sub{margin:0 0 20px;color:var(--sub);font-size:15px}
label{display:block;font-weight:500;font-size:14px;margin-bottom:6px}
input{width:100%;font:inherit;padding:11px 12px;border:1px solid var(--rule);border-radius:8px;background:transparent;color:var(--ink)}
input:focus{outline:2px solid var(--btn);outline-offset:1px}
button{margin-top:16px;width:100%;font:700 15px Montserrat,sans-serif;padding:12px;border:0;border-radius:8px;background:var(--btn);color:#fff;cursor:pointer}
button:hover{background:var(--btnh)}
.err{color:var(--err);font-size:14px;margin:12px 0 0}
</style></head><body>
<main class="card">
<div class="brand"><img class="logo" src="/nxt-logo-white.png" alt="NXT"><h1>News Desk</h1></div>
<p class="sub">Enter the team password to read this week's news.</p>
<form method="post" action="/login">
<input type="hidden" name="next" value="${esc(next)}">
<label for="pw">Password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
<button type="submit">Sign in</button>
${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : ""}
</form></main></body></html>`;
  return new Response(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function safeNext(n) {
  return typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/login") ? n : "/";
}

export default async (request, context) => {
  const url = new URL(request.url);
  const path = url.pathname;
  if (PUBLIC.has(path)) return context.next();

  const pw = String(SITE_PASSWORD || "");
  const ready = pw && pw !== "CHANGE-ME";

  if (path === "/logout") {
    return new Response(null, {
      status: 303,
      headers: { Location: "/login", "Set-Cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`, "Cache-Control": "no-store" },
    });
  }

  if (path === "/login") {
    if (request.method === "POST") {
      let given = "", next = "/";
      try { const f = await request.formData(); given = String(f.get("password") || ""); next = safeNext(String(f.get("next") || "/")); } catch (e) {}
      if (!ready) return page("The site password hasn't been set yet.", next, 503);
      if (!same(given, pw)) return page("That password isn't right. Please try again.", next, 401);
      return new Response(null, {
        status: 303,
        headers: {
          Location: next,
          "Set-Cookie": `${COOKIE}=${await token(pw)}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`,
          "Cache-Control": "no-store",
        },
      });
    }
    return page("", safeNext(url.searchParams.get("next") || "/"));
  }

  if (ready && same(cookieOf(request), await token(pw))) {
    const res = await context.next();
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "private, no-store");
    return out;
  }

  if (path.startsWith("/api/")) {
    return new Response(JSON.stringify({ error: "Please sign in." }), {
      status: 401, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  return new Response(null, {
    status: 303,
    headers: { Location: "/login?next=" + encodeURIComponent(path + url.search), "Cache-Control": "no-store" },
  });
};

export const config = { path: "/*" };
