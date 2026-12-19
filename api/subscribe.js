// Vercel serverless function: adds a sign-up to a Brevo list.
// Environment variables (set in Vercel > Project > Settings > Environment Variables):
//   BREVO_API_KEY          required, never commit it
//   BREVO_LIST_ID          list for the home page sign-up
//   BREVO_CEMENT_LIST_ID   list for the CEMENT self-check (optional until /cement exists)

const LISTS = {
  home: "BREVO_LIST_ID",
  cement: "BREVO_CEMENT_LIST_ID",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  // Hidden field that people never fill in. Bots often do.
  if (body.company) return res.status(200).json({ ok: true });

  const firstName = String(body.firstName || "").trim().slice(0, 80);
  const email = String(body.email || "").trim().toLowerCase().slice(0, 254);
  const source = LISTS[body.source] ? body.source : "home";

  if (!firstName || !EMAIL_RE.test(email)) {
    return res.status(400).json({ ok: false, error: "Please enter your first name and a valid email." });
  }

  const apiKey = process.env.BREVO_API_KEY;
  const listId = Number(process.env[LISTS[source]]);
  if (!apiKey || !listId) {
    console.error(`Sign-up not configured: missing BREVO_API_KEY or ${LISTS[source]}`);
    return res.status(500).json({ ok: false, error: "Sign-up is not available right now. Please try again later." });
  }

  try {
    const r = await fetch("https://api.brevo.com/v3/contacts", {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        email,
        attributes: { FIRSTNAME: firstName },
        listIds: [listId],
        updateEnabled: true, // existing contacts are added to the list instead of failing
      }),
    });

    if (r.status === 201 || r.status === 204) {
      return res.status(200).json({ ok: true });
    }
    const detail = await r.text();
    console.error("Brevo error", r.status, detail);
    return res.status(502).json({ ok: false, error: "We couldn't save your sign-up. Please try again." });
  } catch (err) {
    console.error("Brevo request failed", err);
    return res.status(502).json({ ok: false, error: "We couldn't save your sign-up. Please try again." });
  }
}
