from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import html
import http.client
import json
import logging
import smtplib
import socket
import sqlite3
import ssl
import time
import urllib.error
import urllib.request
from contextlib import closing
from email.message import EmailMessage

from .config import Settings, resolve_smtp_security
from .db import connect

logger = logging.getLogger(__name__)
RETRY_DELAYS = (60, 300, 1800)
STALE_AFTER = 900


_WELCOME_PROFILE_LABELS = {
    "master": "Master",
    "admin_orgao": "Administrador de órgão",
    "gestor": "Gestor local",
    "preenchedor": "Preenchedor",
}


def enqueue_completion_mail(db: sqlite3.Connection, request: sqlite3.Row) -> None:
    recipients = dict.fromkeys(
        address.strip().lower()
        for address in (request["created_by_email"], request["email"])
        if address and address.strip()
    )
    db.executemany(
        "INSERT INTO request_completion_mail (request_id, recipient) VALUES (?, ?)",
        [(request["id"], address) for address in recipients],
    )


def enqueue_welcome_mail(
    db: sqlite3.Connection,
    *,
    user_id: int,
    recipient: str,
    nome: str | None,
    perfil: str,
    org_nome: str | None,
) -> None:
    address = recipient.strip().lower()
    if not address:
        return
    db.execute(
        """
        INSERT INTO user_welcome_mail (user_id, recipient, nome, perfil, org_nome, uses_cpf_temp_password)
        VALUES (?, ?, ?, ?, ?, 0)
        """,
        (user_id, address, nome, perfil, org_nome),
    )


def _claim(db: sqlite3.Connection, now: int) -> sqlite3.Row | None:
    with db:
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            """UPDATE request_completion_mail SET status = 'review', claimed_at = NULL
               WHERE status = 'sending' AND claimed_at <= ?""",
            (now - STALE_AFTER,),
        )
        item = db.execute(
            """SELECT m.*, r.protocolo, r.tipo_solicitacao, r.nome_completo, r.nome_social,
                      r.email AS profissional_email, o.nome AS org_nome, u.nome AS unit_nome
               FROM request_completion_mail m
               JOIN requests r ON r.id = m.request_id
               JOIN orgs o ON o.id = r.org_id
               JOIN units u ON u.id = r.unit_id
               WHERE m.status = 'pending' AND m.available_at <= ?
               ORDER BY m.available_at, m.request_id, m.recipient LIMIT 1""",
            (now,),
        ).fetchone()
        if item is not None:
            db.execute(
                """UPDATE request_completion_mail SET status = 'sending', claimed_at = ?, attempts = attempts + 1
                   WHERE request_id = ? AND recipient = ?""",
                (now, item["request_id"], item["recipient"]),
            )
        return item


def _compose_content(item: sqlite3.Row) -> tuple[str, str, str]:
    protocolo = item["protocolo"]
    nome = (item["nome_social"] or item["nome_completo"]).strip()
    profissional_email = str(item["profissional_email"]).strip()
    org_nome = str(item["org_nome"]).strip()
    unit_nome = str(item["unit_nome"]).strip()
    tipo = (item["tipo_solicitacao"] or "").strip().lower()
    is_alteracao = tipo in {"alteração", "alteracao"}
    is_account_owner = item["recipient"].strip().lower() == profissional_email.lower()
    greeting = f"Olá, {nome}!" if is_account_owner else "Olá!"

    if not is_account_owner:
        action = "Alteração" if is_alteracao else "Cadastro"
        subject = f"Solicitação concluída no Prontuário Carioca — {protocolo}"
        badge = f"Solicitação concluída · {action}"
        headline = "Sua solicitação foi concluída"
        intro = (
            "A solicitação que você enviou para alterar a conta de acesso ao Prontuário Carioca foi concluída."
            if is_alteracao else
            "A solicitação que você enviou para criar a conta de acesso ao Prontuário Carioca foi concluída."
        )
        next_step_title = "Acompanhamento"
        next_step_text = "Consulte o protocolo em Minhas solicitações no portal Cadastro Prontuário Social."
    elif is_alteracao:
        subject = f"Conta atualizada no Prontuário Carioca — {protocolo}"
        badge = "Solicitação concluída · Alteração"
        headline = "Sua conta foi atualizada"
        intro = "A solicitação de alteração de conta de acesso ao Prontuário Carioca foi concluída com sucesso."
        next_step_title = "Próximo passo"
        next_step_text = (
            f"As alterações já foram aplicadas ao seu cadastro. Caso haja novas orientações ou "
            f"credenciais de acesso, elas serão enviadas por este mesmo e-mail ({profissional_email})."
        )
    else:
        subject = f"Conta criada no Prontuário Carioca — {protocolo}"
        badge = "Solicitação concluída · Cadastro"
        headline = "Sua conta foi criada!"
        intro = "Sua solicitação de acesso ao Prontuário Carioca foi concluída e sua conta já foi criada."
        next_step_title = "Próximo passo — credenciais de login"
        next_step_text = (
            f"Em breve, suas credenciais de login e instruções de primeiro acesso chegarão "
            f"por este mesmo e-mail ({profissional_email}). Confira também a caixa de Spam ou Lixo Eletrônico."
        )

    text_body = (
        f"{greeting}\n\n"
        f"{intro}\n\n"
        f"{next_step_title}:\n"
        f"{next_step_text}\n\n"
        f"Resumo da solicitação:\n"
        f"- Protocolo: {protocolo}\n"
        f"- Profissional: {nome}\n"
        f"- E-mail da conta: {profissional_email}\n"
        f"- Órgão: {org_nome}\n"
        f"- Unidade: {unit_nome}\n\n"
        "Em caso de dúvidas sobre o acesso, procure o administrador do seu órgão ou consulte o portal "
        "Cadastro Prontuário Social.\n\n"
        "Cadastro Prontuário Social · SMAS / Prefeitura do Rio\n"
    )

    e_protocolo = html.escape(protocolo, quote=True)
    e_nome = html.escape(nome, quote=True)
    e_email = html.escape(profissional_email, quote=True)
    e_org = html.escape(org_nome, quote=True)
    e_unit = html.escape(unit_nome, quote=True)
    e_badge = html.escape(badge, quote=True)
    e_headline = html.escape(headline, quote=True)
    e_intro = html.escape(intro, quote=True)
    e_greeting = html.escape(greeting, quote=True)
    e_next_title = html.escape(next_step_title, quote=True)
    e_next_text = html.escape(next_step_text, quote=True)

    html_body = f"""<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;padding:24px 12px;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#142239;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f6f9;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#ffffff;border:1px solid #d7e0eb;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background-color:#193257;background-image:linear-gradient(135deg,#193257,#122541);padding:24px 28px;color:#ffffff;">
                <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#cfe2ff;">
                  SMAS · Prefeitura do Rio
                </p>
                <h1 style="margin:0;font-size:20px;line-height:1.25;font-weight:700;color:#ffffff;">
                  Prontuário Carioca de Proteção Social
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <p style="margin:0 0 16px;">
                  <span style="display:inline-block;padding:6px 12px;border-radius:999px;background-color:#dcf5e7;border:1px solid #83c9a0;color:#166534;font-size:12px;font-weight:700;">
                    &#10003;&nbsp; {e_badge}
                  </span>
                </p>
                <h2 style="margin:0 0 10px;font-size:22px;line-height:1.25;color:#193257;">
                  {e_headline}
                </h2>
                <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#334155;">
                  <strong style="color:#142239;">{e_greeting}</strong><br />
                  {e_intro}
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;background-color:#e9f0f8;border-left:4px solid #193257;border-radius:10px;">
                  <tr>
                    <td style="padding:16px 18px;">
                      <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#193257;">
                        {e_next_title}
                      </p>
                      <p style="margin:0;font-size:14px;line-height:1.55;color:#1e3a5f;">
                        {e_next_text}
                      </p>
                    </td>
                  </tr>
                </table>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;border:1px solid #d7e0eb;border-radius:12px;">
                  <tr>
                    <td style="padding:16px 18px;">
                      <p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#53647b;">
                        Resumo da solicitação
                      </p>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:14px;line-height:1.5;">
                        <tr>
                          <td style="padding:4px 0;color:#53647b;width:36%;">Protocolo</td>
                          <td style="padding:4px 0;font-weight:700;color:#193257;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;">{e_protocolo}</td>
                        </tr>
                        <tr>
                          <td style="padding:4px 0;color:#53647b;">Profissional</td>
                          <td style="padding:4px 0;font-weight:600;color:#142239;">{e_nome}</td>
                        </tr>
                        <tr>
                          <td style="padding:4px 0;color:#53647b;">E-mail da conta</td>
                          <td style="padding:4px 0;color:#142239;">{e_email}</td>
                        </tr>
                        <tr>
                          <td style="padding:4px 0;color:#53647b;">Órgão</td>
                          <td style="padding:4px 0;color:#142239;">{e_org}</td>
                        </tr>
                        <tr>
                          <td style="padding:4px 0;color:#53647b;">Unidade</td>
                          <td style="padding:4px 0;color:#142239;">{e_unit}</td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px 22px;border-top:1px solid #e2e8f0;background-color:#fbfcfe;">
                <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#53647b;">
                  Em caso de dúvidas sobre o acesso, procure o administrador do seu órgão ou acompanhe pelo portal Cadastro Prontuário Social.
                </p>
                <p style="margin:0;font-size:11px;color:#78879b;">
                  Cadastro Prontuário Social · SMAS / Gerência de Dados e Sistemas · Mensagem automática
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
"""
    return subject, text_body, html_body


def _build_message(settings: Settings, recipient: str, subject: str, text_body: str, html_body: str) -> EmailMessage:
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")
    return message


def _panel_url(settings: Settings) -> str:
    for origin in settings.cors_origins:
        if origin.startswith("https://"):
            return f"{origin.rstrip('/')}/painel"
    return "https://smas.enzostana.space/painel"


def _compose_welcome_content(settings: Settings, item: sqlite3.Row) -> tuple[str, str, str]:
    recipient = str(item["recipient"]).strip()
    nome = (item["nome"] or recipient).strip()
    perfil_label = _WELCOME_PROFILE_LABELS.get(str(item["perfil"]), str(item["perfil"]))
    org_nome = (item["org_nome"] or "").strip()
    panel_url = _panel_url(settings)

    subject = "Bem-vindo(a) ao Painel — Cadastro Prontuário Social"
    sign_in_hint = (
        "No painel, clique em Continuar com Google e escolha a conta institucional indicada neste e-mail. "
        "No primeiro acesso, você pode fazer um tour pelo painel."
    )

    org_line_text = f"- Órgão vinculado: {org_nome}\n" if org_nome else ""
    text_body = (
        f"Olá, {nome}!\n\n"
        "Sua conta de acesso ao Painel do Cadastro Prontuário Social foi criada.\n\n"
        f"Como acessar:\n"
        f"- Endereço do painel: {panel_url}\n"
        f"- E-mail de login: {recipient}\n"
        f"- Perfil: {perfil_label}\n"
        f"{org_line_text}\n"
        f"Primeiro acesso:\n{sign_in_hint}\n\n"
        "Cadastro Prontuário Social · SMAS / Prefeitura do Rio\n"
    )

    e_nome = html.escape(nome, quote=True)
    e_email = html.escape(recipient, quote=True)
    e_perfil = html.escape(perfil_label, quote=True)
    e_org = html.escape(org_nome, quote=True)
    e_url = html.escape(panel_url, quote=True)
    e_hint = html.escape(sign_in_hint, quote=True)
    org_row_html = (
        f'<tr><td style="padding:4px 0;color:#53647b;">Órgão vinculado</td>'
        f'<td style="padding:4px 0;color:#142239;">{e_org}</td></tr>'
        if org_nome
        else ""
    )

    html_body = f"""<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;padding:24px 12px;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#142239;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f4f6f9;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#ffffff;border:1px solid #d7e0eb;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background-color:#193257;background-image:linear-gradient(135deg,#193257,#122541);padding:24px 28px;color:#ffffff;">
                <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#cfe2ff;">
                  SMAS · Prefeitura do Rio
                </p>
                <h1 style="margin:0;font-size:20px;line-height:1.25;font-weight:700;color:#ffffff;">
                  Cadastro Prontuário Social — Painel
                </h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h2 style="margin:0 0 10px;font-size:22px;line-height:1.25;color:#193257;">
                  Bem-vindo(a), {e_nome}!
                </h2>
                <p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#334155;">
                  Sua conta de acesso ao painel administrativo do <strong>Cadastro Prontuário Social</strong> foi criada.
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;background-color:#e9f0f8;border-left:4px solid #193257;border-radius:10px;">
                  <tr>
                    <td style="padding:16px 18px;">
                      <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#193257;">
                        Instruções de primeiro acesso
                      </p>
                      <p style="margin:0;font-size:14px;line-height:1.55;color:#1e3a5f;">
                        {e_hint}
                      </p>
                    </td>
                  </tr>
                </table>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;background-color:#f8fafc;border:1px solid #d7e0eb;border-radius:12px;">
                  <tr>
                    <td style="padding:16px 18px;">
                      <p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#53647b;">
                        Dados da conta
                      </p>
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:14px;line-height:1.5;">
                        <tr>
                          <td style="padding:4px 0;color:#53647b;width:36%;">E-mail de login</td>
                          <td style="padding:4px 0;font-weight:600;color:#142239;">{e_email}</td>
                        </tr>
                        <tr>
                          <td style="padding:4px 0;color:#53647b;">Perfil</td>
                          <td style="padding:4px 0;font-weight:600;color:#193257;">{e_perfil}</td>
                        </tr>
                        {org_row_html}
                      </table>
                    </td>
                  </tr>
                </table>

                <p style="margin:0;">
                  <a href="{e_url}" style="display:inline-block;padding:12px 20px;border-radius:10px;background-color:#193257;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
                    Acessar o painel
                  </a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px 22px;border-top:1px solid #e2e8f0;background-color:#fbfcfe;">
                <p style="margin:0;font-size:11px;color:#78879b;">
                  Cadastro Prontuário Social · SMAS / Gerência de Dados e Sistemas · Mensagem automática
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
"""
    return subject, text_body, html_body


def _sign_webhook_body(payload: dict[str, object], secret: str) -> bytes:
    raw_payload = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(raw_payload).rstrip(b"=").decode("ascii")
    sig_bytes = hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig_bytes).rstrip(b"=").decode("ascii")
    return json.dumps({"payload": payload_b64, "sig": sig_b64}).encode("utf-8")


def _create_ipv4_connection(address: tuple[str, int], timeout: float | None = None, source_address=None):
    host, port = address
    try:
        infos = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM)
    except socket.gaierror:
        return socket.create_connection(address, timeout, source_address)

    last_error: OSError | None = None
    for family, socktype, proto, _canonname, sockaddr in infos:
        sock = None
        try:
            sock = socket.socket(family, socktype, proto)
            if timeout is not None:
                sock.settimeout(timeout)
            if source_address:
                sock.bind(source_address)
            sock.connect(sockaddr)
            return sock
        except OSError as error:
            last_error = error
            if sock is not None:
                sock.close()
    if last_error is not None:
        raise last_error
    return socket.create_connection(address, timeout, source_address)


class _IPv4HTTPSConnection(http.client.HTTPSConnection):
    def connect(self) -> None:
        self.sock = _create_ipv4_connection((self.host, self.port), self.timeout, self.source_address)
        if self._tunnel_host:
            self._tunnel()
        server_hostname = self._tunnel_host if self._tunnel_host else self.host
        self.sock = self._context.wrap_socket(self.sock, server_hostname=server_hostname)


class _IPv4HTTPSHandler(urllib.request.HTTPSHandler):
    def https_open(self, req):
        return self.do_open(_IPv4HTTPSConnection, req, context=self._context)


def _open_webhook(request: urllib.request.Request, *, prefer_ipv4: bool, timeout: float):
    if not prefer_ipv4:
        return urllib.request.urlopen(request, timeout=timeout)
    opener = urllib.request.build_opener(_IPv4HTTPSHandler(context=ssl.create_default_context()))
    return opener.open(request, timeout=timeout)


def _webhook_send(settings: Settings, recipient: str, subject: str, text_body: str, html_body: str) -> str:
    request_body = _sign_webhook_body(
        {
            "ts": int(time.time()),
            "to": recipient,
            "subject": subject,
            "body": text_body,
            "html_body": html_body,
            "sender_name": "Cadastro Prontuário Social",
        },
        settings.mail_webhook_secret,
    )
    request = urllib.request.Request(
        settings.mail_webhook_url,
        data=request_body,
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with _open_webhook(request, prefer_ipv4=settings.prefer_ipv4, timeout=15) as response:
            status_code = getattr(response, "status", 200)
            raw = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        if error.code == 429 or 500 <= error.code < 600:
            return "pending"
        logger.warning("Ponte de e-mail Apps Script retornou HTTP %s", error.code)
        return "review"
    except urllib.error.URLError as error:
        if isinstance(error.reason, TimeoutError):
            return "review"
        return "pending"
    except (TimeoutError, OSError):
        # O Web App pode já ter recebido o POST antes da queda da conexão.
        return "review"

    if status_code != 200:
        return "pending" if status_code == 429 or 500 <= status_code < 600 else "review"

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        logger.warning(
            "Resposta não-JSON da ponte de e-mail (verifique se o Apps Script está publicado para 'Qualquer pessoa')"
        )
        return "review"

    if isinstance(data, dict) and data.get("ok") is True:
        return "accepted"
    if isinstance(data, dict) and data.get("retryable") is True:
        return "pending"
    error_code = data.get("error") if isinstance(data, dict) else "resposta_invalida"
    logger.warning("Ponte de e-mail recusou envio (erro=%s)", error_code)
    return "review"


def _smtp_send(settings: Settings, recipient: str, subject: str, text_body: str, html_body: str) -> str:
    message = _build_message(settings, recipient, subject, text_body, html_body)
    security = resolve_smtp_security(settings)
    tls_context = ssl.create_default_context() if security in {"ssl", "starttls"} else None

    try:
        if security == "ssl":
            smtp: smtplib.SMTP = smtplib.SMTP_SSL(
                settings.smtp_host,
                settings.smtp_port,
                timeout=10,
                context=tls_context,
            )
        else:
            smtp = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10)
    except smtplib.SMTPResponseException as error:
        return "pending" if 400 <= error.smtp_code < 500 else "review"
    except (OSError, smtplib.SMTPServerDisconnected):
        return "pending"

    with closing(smtp):
        try:
            if security == "starttls":
                smtp.ehlo()
                smtp.starttls(context=tls_context)
                smtp.ehlo()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
        except smtplib.SMTPAuthenticationError:
            logger.warning("Falha de autenticação no servidor SMTP ao enviar notificação")
            return "review"
        except smtplib.SMTPResponseException as error:
            return "pending" if 400 <= error.smtp_code < 500 else "review"
        except (OSError, smtplib.SMTPServerDisconnected):
            return "pending"
        except smtplib.SMTPException:
            return "review"

        try:
            smtp.send_message(message)
        except smtplib.SMTPRecipientsRefused as error:
            code, _ = next(iter(error.recipients.values()))
            return "pending" if 400 <= code < 500 else "review"
        except smtplib.SMTPResponseException as error:
            return "pending" if 400 <= error.smtp_code < 500 else "review"
        except (OSError, smtplib.SMTPException):
            # The server may have accepted DATA before the connection failed.
            return "review"
    return "accepted"


def _webhook_result(settings: Settings, item: sqlite3.Row) -> str:
    subject, text_body, html_body = _compose_content(item)
    return _webhook_send(settings, item["recipient"], subject, text_body, html_body)


def _smtp_result(settings: Settings, item: sqlite3.Row) -> str:
    subject, text_body, html_body = _compose_content(item)
    return _smtp_send(settings, item["recipient"], subject, text_body, html_body)


def _deliver(settings: Settings, recipient: str, subject: str, text_body: str, html_body: str) -> str:
    if settings.mail_webhook_url:
        return _webhook_send(settings, recipient, subject, text_body, html_body)
    return _smtp_send(settings, recipient, subject, text_body, html_body)


def _claim_welcome(db: sqlite3.Connection, now: int) -> sqlite3.Row | None:
    with db:
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            """UPDATE user_welcome_mail SET status = 'review', claimed_at = NULL
               WHERE status = 'sending' AND claimed_at <= ?""",
            (now - STALE_AFTER,),
        )
        item = db.execute(
            """SELECT * FROM user_welcome_mail
               WHERE status = 'pending' AND available_at <= ?
               ORDER BY available_at, id LIMIT 1""",
            (now,),
        ).fetchone()
        if item is not None:
            db.execute(
                """UPDATE user_welcome_mail SET status = 'sending', claimed_at = ?, attempts = attempts + 1
                   WHERE id = ?""",
                (now, item["id"]),
            )
        return item


def send_next_welcome(settings: Settings) -> bool:
    now = int(time.time())
    with closing(connect()) as db:
        item = _claim_welcome(db, now)
        if item is None:
            return False
        subject, text_body, html_body = _compose_welcome_content(settings, item)
        try:
            status = _deliver(settings, item["recipient"], subject, text_body, html_body)
        except ValueError:
            status = "review"
        next_attempt = 0
        if status == "pending":
            retries = item["attempts"]
            if retries < len(RETRY_DELAYS):
                next_attempt = int(time.time()) + RETRY_DELAYS[retries]
            else:
                status = "review"
        with db:
            db.execute(
                """UPDATE user_welcome_mail SET status = ?, available_at = ?, claimed_at = NULL
                   WHERE id = ? AND status = 'sending' AND claimed_at = ?""",
                (status, next_attempt, item["id"], now),
            )
        if status == "review":
            logger.warning("E-mail de boas-vindas requer revisão (usuário %s)", item["user_id"])
    return True


def send_next(settings: Settings) -> bool:
    now = int(time.time())
    with closing(connect()) as db:
        item = _claim(db, now)
        if item is None:
            return send_next_welcome(settings)
        try:
            if settings.mail_webhook_url:
                status = _webhook_result(settings, item)
            else:
                status = _smtp_result(settings, item)
        except ValueError:
            status = "review"
        next_attempt = 0
        if status == "pending":
            retries = item["attempts"]
            if retries < len(RETRY_DELAYS):
                next_attempt = int(time.time()) + RETRY_DELAYS[retries]
            else:
                status = "review"
        with db:
            db.execute(
                """UPDATE request_completion_mail SET status = ?, available_at = ?, claimed_at = NULL
                   WHERE request_id = ? AND recipient = ? AND status = 'sending' AND claimed_at = ?""",
                (status, next_attempt, item["request_id"], item["recipient"], now),
            )
        if status == "review":
            logger.warning("Notificação de conclusão requer revisão (solicitação %s)", item["request_id"])
    return True


async def run_completion_mail(settings: Settings, stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            if await asyncio.to_thread(send_next, settings):
                continue
        except sqlite3.Error:
            logger.error("Falha ao processar fila de notificações de conclusão")
        try:
            await asyncio.wait_for(stop.wait(), timeout=5)
        except TimeoutError:
            pass
