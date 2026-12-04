# Ponte Google Apps Script (reconhecimento 100% automático, igual ao Google Forms)

Como o Google Forms roda no domínio `docs.google.com`, ele lê a conta Google Workspace logada no navegador sem pedir nenhum clique de OAuth.

Em domínios externos (ex.: `https://smas.enzostana.space`), navegadores proíbem ler cookies `.google.com` na 1ª visita. Com o Google One Tap já ativo em `/cadastro`, o servidor precisa de apenas 1 clique na primeira vez e 0 cliques nas próximas.

Se você quiser **0 cliques já na primeira visita** (idêntico ao Google Forms), publique este mini Web App no **Google Apps Script** com uma conta `@prefeitura.rio`:

## 1. Gerar um segredo compartilhado

Gere uma chave aleatória (ex.: `openssl rand -hex 32`) e configure:
- Na API: `CADASTRO_WORKSPACE_TICKET_SECRET=<sua_chave>`
- Na prévia (`smas.enzostana.space`): salve a mesma chave em `/var/tmp/cadastro-prontuario-preview.Gp5WE6/workspace-ticket-secret` e reinicie o `uvicorn`.

## 2. Publicar o Web App no Google Apps Script

1. Acesse [script.google.com](https://script.google.com) logado em uma conta **`@prefeitura.rio`**.
2. Crie um novo projeto e cole o código abaixo em `Code.gs`:

```javascript
const TARGET_URL = 'https://smas.enzostana.space/cadastro';
const TICKET_SECRET = 'COLE_AQUI_O_MESMO_CADASTRO_WORKSPACE_TICKET_SECRET';

function toBase64Url(bytes) {
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function doGet() {
  const email = (Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  if (!email) {
    return HtmlService.createHtmlOutput(
      '<p>Abra esta página com uma conta oficial <strong>@prefeitura.rio</strong>.</p>'
    );
  }

  const payload = JSON.stringify({
    email: email,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
  const payloadB64 = toBase64Url(Utilities.newBlob(payload).getBytes());
  const sigBytes = Utilities.computeHmacSha256Signature(payloadB64, TICKET_SECRET);
  const ticket = payloadB64 + '.' + toBase64Url(sigBytes);
  const dest = TARGET_URL + '?ticket=' + encodeURIComponent(ticket);

  return HtmlService.createHtmlOutput(
    '<script>window.top.location.replace(' + JSON.stringify(dest) + ');</script>'
  );
}
```

3. Clique em **Implantar → Nova implantação → App da Web**:
   - **Executar como:** `Usuário acessando o app da Web`
   - **Quem pode acessar:** `Qualquer pessoa em prefeitura.rio`
4. Copie a URL gerada (`https://script.google.com/a/macros/prefeitura.rio/s/.../exec`) e use-a como link principal do formulário.

Ao abrir esse link:
- O Google identifica a conta `@prefeitura.rio` no próprio domínio Google (0 cliques, igual ao Forms).
- O script assina um ticket válido por **60 segundos** e redireciona instantaneamente para `https://smas.enzostana.space/cadastro?ticket=...`.
- O frontend troca o ticket em `POST /api/auth/workspace-ticket`, remove `?ticket=` da URL e cria a sessão verificada no SQLite.
