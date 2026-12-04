# Ponte de E-mail via Google Apps Script (`MailApp`)

Permite enviar os e-mails de conclusão ("conta criada no Prontuário Carioca") diretamente pela
conta **`gdados.smas@prefeitura.rio`** sobre **HTTPS (porta 443)**, sem depender de portas SMTP
(`25`/`465`/`587`) que costumam ser bloqueadas em VPS.

## 1. Gerar o segredo compartilhado

Gere uma chave aleatória:

```bash
openssl rand -hex 32
```

Guarde esse valor como `CADASTRO_MAIL_WEBHOOK_SECRET`.

## 2. Publicar o Web App no Google Apps Script

1. Acesse [script.google.com](https://script.google.com) logado na conta **`gdados.smas@prefeitura.rio`**.
2. Clique em **Novo projeto**, nomeie como **`Ponte E-mail — Cadastro Prontuário Social`** e cole o código abaixo em `Code.gs`:

```javascript
const MAX_SKEW_SECONDS = 300; // janela de 5 minutos contra replay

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
```

3. Salve o segredo nas propriedades do script (sem deixar no código):
   - No menu lateral do Apps Script, clique em **Configurações do projeto** (ícone de engrenagem) → **Propriedades do script** → **Adicionar propriedade de script**:
     - **Propriedade:** `MAIL_WEBHOOK_SECRET`
     - **Valor:** a chave gerada no passo 1
   - Clique em **Salvar propriedades de script**.
4. Clique em **Implantar → Nova implantação**:
   - Clique no ícone de engrenagem ao lado de *Selecionar tipo* e escolha **App da Web**.
   - **Executar como:** `Eu (gdados.smas@prefeitura.rio)`
   - **Quem pode acessar:** `Qualquer pessoa` *(necessário para a API chamar via POST sem cookie de navegador; a segurança é garantida pela assinatura HMAC-SHA256 + janela de 5 minutos)*.
   - Clique em **Implantar**, autorize o escopo de envio de e-mail (`MailApp`) e copie a **URL do app da Web** (`https://script.google.com/macros/s/.../exec`).

> **Nota sobre Google Workspace (`@prefeitura.rio`):** se a política do domínio bloquear a opção *"Qualquer pessoa"* em Apps Script, o mesmo código pode ser implantado em uma conta Gmail dedicada ou o administrador do Workspace pode liberar Web Apps externos para `gdados.smas@prefeitura.rio`.

## 3. Configurar na API

Adicione no `.env` da API (arquivo `600`, fora do repositório):

```ini
CADASTRO_MAIL_WEBHOOK_URL=https://script.google.com/macros/s/SEU_DEPLOYMENT_ID/exec
CADASTRO_MAIL_WEBHOOK_SECRET=SUA_CHAVE_HEX_GERADA_NO_PASSO_1
```

Quando `CADASTRO_MAIL_WEBHOOK_URL` está configurado, o worker de `request_completion_mail` envia automaticamente por essa ponte (prioridade sobre SMTP). Na prévia (`smas.enzostana.space`), salve as mesmas duas linhas em `/var/tmp/cadastro-prontuario-preview.Gp5WE6/mail-webhook.env` (`chmod 600`) e reinicie o `uvicorn`.
