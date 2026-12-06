/**
 * Abbas Public School — Gmail sender.
 * Paste this whole file into a new Google Apps Script project (script.google.com) while signed in
 * as the school Gmail account, change SECRET below, then Deploy → New deployment → Web app:
 *   Execute as: Me    ·    Who has access: Anyone
 * Copy the web-app URL into Railway as GMAIL_SCRIPT_URL and the same SECRET as GMAIL_SCRIPT_SECRET.
 * Free Gmail accounts can send about 100 emails a day this way.
 */
const SECRET = 'CHANGE-ME-to-a-long-random-password';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.secret !== SECRET) return out({ ok: false, error: 'wrong secret' });
    const opts = { htmlBody: d.html || undefined, name: 'Abbas Public School' };
    if (d.replyTo) opts.replyTo = d.replyTo;
    if (d.attachments && d.attachments.length) {
      opts.attachments = d.attachments.map(function (a) { return Utilities.newBlob(Utilities.base64Decode(a.base64), a.type, a.name); });
    }
    GmailApp.sendEmail(d.to, d.subject, d.text || '', opts);
    return out({ ok: true, remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function doGet() { return out({ ok: true, service: 'Abbas Public School mailer' }); }

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
