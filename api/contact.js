// Vercel serverless function: sends a contact-form message to Paul by email through Brevo.
// Environment variables (Vercel > Project > Settings > Environment Variables):
//   BREVO_API_KEY    required; the key needs the "Transactional email" permission
//   CONTACT_TO       optional; where messages go (default paul@laddacademy.com)
//   CONTACT_SENDER   optional; a sender verified in Brevo (default paul@laddacademy.com)

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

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

  if (body.company) { console.warn("Hidden anti-spam field was filled; sign-up skipped"); return res.status(200).json({ ok: true }); } // bot trap

  const name = String(body.name || "").trim().slice(0, 120);
  const email = String(body.email || "").trim().slice(0, 254);
  const message = String(body.message || "").trim().slice(0, 5000);

  if (!name || !EMAIL_RE.test(email) || message.length < 2) {
    return res.status(400).json({ ok: false, error: "Please enter your name, a valid email and a message." });
  }

  const apiKey = process.env.BREVO_API_KEY;
  const to = process.env.CONTACT_TO || "paul@laddacademy.com";
  const sender = process.env.CONTACT_SENDER || "paul@laddacademy.com";
  if (!apiKey) {
    console.error("Contact form not configured: missing BREVO_API_KEY");
    return res.status(500).json({ ok: false, error: "The contact form is not available right now. Please try again later." });
  }

  try {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "LADD Academy website", email: sender },
        to: [{ email: to, name: "Paul Ladd" }],
        replyTo: { email, name },
        subject: `Website message from ${name}`,
        textContent: `From: ${name} <${email}>\n\n${message}`,
        htmlContent: `<p><strong>From:</strong> ${esc(name)} &lt;${esc(email)}&gt;</p><p>${esc(message).replace(/\n/g, "<br>")}</p><p style="color:#777">Reply to this email to answer ${esc(name)} directly.</p>`,
        tags: ["website-contact"],
      }),
    });
    if (r.status === 201 || r.status === 200) return res.status(200).json({ ok: true });
    console.error("Brevo send error", r.status, await r.text());
    return res.status(502).json({ ok: false, error: "We couldn't send your message. Please try again, or email paul@laddacademy.com." });
  } catch (err) {
    console.error("Brevo send failed", err);
    return res.status(502).json({ ok: false, error: "We couldn't send your message. Please try again, or email paul@laddacademy.com." });
  }
}
