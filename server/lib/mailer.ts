// Sends email without SMTP (Railway blocks SMTP on Free/Trial/Hobby plans).
// Option 1 (recommended): the school's own Gmail through a small Google Apps Script web app — see docs/gmail-mailer.gs.
//   GMAIL_SCRIPT_URL, GMAIL_SCRIPT_SECRET
// Option 2: Brevo (HTTPS API).  BREVO_API_KEY, MAIL_FROM
export interface Attachment { name: string; type: string; base64: string }
export interface Mail { to: string; subject: string; text: string; html?: string; replyTo?: string; attachments?: Attachment[] }

export const mailEnabled = () => !!(process.env.GMAIL_SCRIPT_URL && process.env.GMAIL_SCRIPT_SECRET) || !!process.env.BREVO_API_KEY;
export const mailProvider = () => (process.env.GMAIL_SCRIPT_URL && process.env.GMAIL_SCRIPT_SECRET ? 'gmail' : process.env.BREVO_API_KEY ? 'brevo' : 'none');

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Simple branded HTML version of a plain-text email. */
export function htmlFrom(text: string, title = 'Abbas Public School') {
  return `<div style="font-family:Arial,sans-serif;background:#f0f9ff;padding:24px"><div style="max-width:560px;margin:auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e0f2fe">
<div style="background:#0284c7;color:#fff;padding:16px 22px;font-size:18px;font-weight:bold">${esc(title)}</div>
<div style="padding:22px;color:#0f172a;font-size:15px;line-height:1.6;white-space:pre-line">${esc(text).replace(/(https?:\/\/[^\s]+)/g, '<a href="$1" style="color:#0284c7">$1</a>')}</div>
<div style="padding:12px 22px;color:#64748b;font-size:12px;border-top:1px solid #e2e8f0">Abbas Public School · Learn Today, Lead Tomorrow</div></div></div>`;
}

export async function sendMail(m: Mail): Promise<{ ok: boolean; error?: string }> {
  const html = m.html ?? htmlFrom(m.text);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let res: Response;
    if (mailProvider() === 'gmail') {
      res = await fetch(process.env.GMAIL_SCRIPT_URL!, {
        method: 'POST', signal: ctrl.signal, redirect: 'follow', headers: { 'content-type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ secret: process.env.GMAIL_SCRIPT_SECRET, to: m.to, subject: m.subject, text: m.text, html, replyTo: m.replyTo ?? '', attachments: m.attachments ?? [] }),
      });
    } else if (mailProvider() === 'brevo') {
      const from = process.env.MAIL_FROM || '';
      res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', 'api-key': process.env.BREVO_API_KEY! },
        body: JSON.stringify({ sender: { email: from, name: 'Abbas Public School' }, to: [{ email: m.to }], subject: m.subject, textContent: m.text, htmlContent: html,
          ...(m.replyTo ? { replyTo: { email: m.replyTo } } : {}), ...(m.attachments?.length ? { attachment: m.attachments.map((a) => ({ name: a.name, content: a.base64 })) } : {}) }),
      });
    } else return { ok: false, error: 'Email is not set up.' };
    clearTimeout(timer);
    const body = await res.text();
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}: ${body.slice(0, 200)}` };
    if (mailProvider() === 'gmail') {
      try { const j = JSON.parse(body); if (!j.ok) return { ok: false, error: j.error || 'Gmail script refused the message.' }; }
      catch { return { ok: false, error: 'Gmail script did not answer as expected (check that it is deployed for "Anyone").' }; }
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Fire-and-forget email; failures are only logged so a page never breaks because mail is down. */
export function sendMailLater(m: Mail) {
  if (!mailEnabled()) return;
  sendMail(m).then((r) => { if (!r.ok) console.warn('[mail] not sent:', m.subject, r.error); });
}
