// Asks for the site password before showing any page or API call.
// The password lives in the Netlify environment variable SITE_PASSWORD,
// never in this repo. Any username is accepted; only the password counts.
// If SITE_PASSWORD isn't set, the site stays locked.

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function locked(msg) {
  return new Response(msg, {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="NXT News Desk", charset="UTF-8"',
      "Cache-Control": "no-store",
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

export default async (request, context) => {
  const pw = Netlify.env.get("SITE_PASSWORD");
  if (!pw) return locked("This site is locked until a password is set.");
  const h = request.headers.get("authorization") || "";
  if (h.startsWith("Basic ")) {
    try {
      const raw = new TextDecoder().decode(
        Uint8Array.from(atob(h.slice(6)), (c) => c.charCodeAt(0))
      );
      const given = raw.slice(raw.indexOf(":") + 1);
      if (same(given, pw)) {
        const res = await context.next();
        res.headers.set("Cache-Control", "private, no-store");
        return res;
      }
    } catch (e) {}
  }
  return locked("Enter the NXT News Desk password to continue.");
};

export const config = { path: "/*" };
