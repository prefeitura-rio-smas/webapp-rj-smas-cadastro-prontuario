const MAX_SKEW_SECONDS = 300;

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function toBase64Url(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function decodeBase64Url(str) {
  let padded = str.replace(/-/g, '+').replace(/_/g, '/');
  while (padded.length % 4 !== 0) padded += '=';
  return Utilities.newBlob(Utilities.base64Decode(padded)).getDataAsString('UTF-8');
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getWebhookSecret() {
  return (PropertiesService.getScriptProperties().getProperty('MAIL_WEBHOOK_SECRET') || '').trim();
}

function doPost(e) {
  try {
    const secret = getWebhookSecret();
    if (!secret) {
      return jsonResponse({ ok: false, error: 'secret_not_configured' });
    }

    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '';
    if (!raw) {
      return jsonResponse({ ok: false, error: 'empty_body' });
    }

    const envelope = JSON.parse(raw);
    const payloadB64 = String(envelope.payload || '');
    const sig = String(envelope.sig || '');
    if (!payloadB64 || !sig) {
      return jsonResponse({ ok: false, error: 'missing_fields' });
    }

    const expectedBytes = Utilities.computeHmacSha256Signature(payloadB64, secret);
    const expectedSig = toBase64Url(expectedBytes);
    if (!timingSafeEqual(sig, expectedSig)) {
      return jsonResponse({ ok: false, error: 'invalid_signature' });
    }

    const data = JSON.parse(decodeBase64Url(payloadB64));
    const now = Math.floor(Date.now() / 1000);
    if (typeof data.ts !== 'number' || Math.abs(now - data.ts) > MAX_SKEW_SECONDS) {
      return jsonResponse({ ok: false, error: 'expired_timestamp' });
    }

    const to = String(data.to || '').trim();
    const subject = String(data.subject || '').trim();
    const body = String(data.body || '');
    const htmlBody = String(data.html_body || '');
    const senderName = String(data.sender_name || 'Cadastro Prontuário Social').trim();

    if (!to || !subject || !body) {
      return jsonResponse({ ok: false, error: 'invalid_message' });
    }

    const mailOptions = {
      to: to,
      subject: subject,
      body: body,
      name: senderName,
    };
    if (htmlBody) {
      mailOptions.htmlBody = htmlBody;
    }

    MailApp.sendEmail(mailOptions);

    return jsonResponse({ ok: true });
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    const retryable = /Service invoked too many times|Limit Exceeded|temporar/i.test(msg);
    return jsonResponse({ ok: false, error: 'send_failed', retryable: retryable });
  }
}
