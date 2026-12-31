// Vercel serverless function: adds a sign-up to a Brevo list.
// Environment variables (Vercel > Project > Settings > Environment Variables):
//   BREVO_API_KEY   required, never commit it
// Brevo list numbers are not secret, so they live here. A Vercel variable of the
// same name, if set, overrides the number below.
//   BREVO_LIST_ID          home page sign-up       (Brevo list 2)
//   BREVO_CEMENT_LIST_ID   Leadership Values Snapshot  (Brevo list 5)
// Optional Brevo contact attributes (created in Brevo > Contacts > Settings):
//   FOCUS_VALUE (text), SNAPSHOT_PATH (text: Leader or Employee),
//   FOCUS_BAND (text: High, Middle, Mixed or Low),
//   SNAPSHOT_SCORES (text: the six scores), FOCUS_ANSWERS (text: the two answers for the focus value),
//   WANTS_CORE (boolean), WANTS_CRUCIBLE (boolean)
// If they don't exist yet, the contact is still saved without them.

const LISTS = {
  home:   { env: "BREVO_LIST_ID",        fallback: 2 },
  cement: { env: "BREVO_CEMENT_LIST_ID", fallback: 5 },
};

const VALUES = ["Compassion", "Empathy", "Morality", "Enlightenment", "Nobility", "Trust"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function addContact(apiKey, payload) {
  return fetch("https://api.brevo.com/v3/contacts", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload),
  });
}

// Take a returning person off the snapshot list first, so adding them back
// counts as a new sign-up and Brevo starts the emails again with their new results.
// A person who isn't on the list yet makes Brevo answer 400; that's fine.
async function removeFromList(apiKey, listId, email) {
  try {
    await fetch(`https://api.brevo.com/v3/contacts/lists/${listId}/contacts/remove`, {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ emails: [email] }),
    });
  } catch (err) {
    console.warn("Could not take the contact off the list first", err);
  }
}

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
  if (body.company) { console.warn("Hidden anti-spam field was filled; sign-up skipped"); return res.status(200).json({ ok: true }); }

  const firstName = String(body.firstName || "").trim().slice(0, 80);
  const email = String(body.email || "").trim().toLowerCase().slice(0, 254);
  const source = LISTS[body.source] ? body.source : "home";

  if (!firstName || !EMAIL_RE.test(email)) {
    return res.status(400).json({ ok: false, error: "Please enter your first name and a valid email." });
  }

  const apiKey = process.env.BREVO_API_KEY;
  const listId = Number(process.env[LISTS[source].env]) || LISTS[source].fallback;
  if (!apiKey) {
    console.error("Sign-up not configured: missing BREVO_API_KEY");
    return res.status(500).json({ ok: false, error: "Sign-up is not available right now. Please try again later." });
  }

  // Extra details: only set what the person chose, so an earlier "yes" is never erased.
  const extra = {};
  const focus = String(body.focus || "");
  if (VALUES.includes(focus)) extra.FOCUS_VALUE = focus;
  const path = String(body.path || "");
  if (path === "Leader" || path === "Employee") extra.SNAPSHOT_PATH = path;
  const fband = String(body.band || "");
  if (["High", "Middle", "Mixed", "Low"].includes(fband)) extra.FOCUS_BAND = fband;
  const clean = (t, n) => String(t || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, n);
  const scores = clean(body.scores, 200);
  if (/^(Compassion|Empathy|Morality|Enlightenment|Nobility|Trust) /.test(scores)) extra.SNAPSHOT_SCORES = scores;
  const answers = clean(body.answers, 400);
  if (answers.startsWith("You said")) extra.FOCUS_ANSWERS = answers;
  if (body.interests && body.interests.core === true) extra.WANTS_CORE = true;
  if (body.interests && body.interests.crucible === true) extra.WANTS_CRUCIBLE = true;

  const base = { email, listIds: [listId], updateEnabled: true }; // existing contacts are added to the list
  try {
    if (source === "cement") await removeFromList(apiKey, listId, email);
    let r = await addContact(apiKey, { ...base, attributes: { FIRSTNAME: firstName, ...extra } });

    // If Brevo rejects the extra details (for example, the attributes don't exist yet),
    // save the contact anyway with just the name.
    if (r.status === 400 && Object.keys(extra).length) {
      console.warn("Brevo rejected extra attributes, retrying without them:", await r.text());
      r = await addContact(apiKey, { ...base, attributes: { FIRSTNAME: firstName } });
    }

    if (r.status === 201 || r.status === 204) {
      return res.status(200).json({ ok: true });
    }
    console.error("Brevo error", r.status, await r.text());
    return res.status(502).json({ ok: false, error: "We couldn't save your sign-up. Please try again." });
  } catch (err) {
    console.error("Brevo request failed", err);
    return res.status(502).json({ ok: false, error: "We couldn't save your sign-up. Please try again." });
  }
}
