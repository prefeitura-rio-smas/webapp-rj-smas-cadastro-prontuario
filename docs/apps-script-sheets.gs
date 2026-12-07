const MAX_SKEW_SECONDS = 300;
const SHEET_TAB_NAME = 'Solicitações';

const HEADERS = [
  'Protocolo',
  'Status',
  'Carimbo de data/hora',
  'Órgão',
  'Unidade',
  'Tipo de profissional',
  'Tipo de conta',
  'Tipo de solicitação',
  'Nome completo',
  'Nome social',
  'E-mail',
  'CPF',
  'Data de nascimento',
  'Matrícula',
  'Cargo',
  'Função efetiva',
  'Telefone',
  'CBO',
  'Inscrição órgão de classe',
  'Sexo biológico',
  'Identidade de gênero',
  'Responsável pela unidade',
  'E-mail do responsável',
  'Responsável pelo preenchimento',
  'Nome do responsável pelo preenchimento',
  'E-mail institucional do responsável',
  'Respostas extras',
  'Observações',
  'Atendido por',
  'E-mail enviado',
  'Solicitado por',
  'Criado em',
  'Atualizado em',
];

const FIELDS = [
  'protocolo',
  'status',
  'carimbo_data_hora',
  'org_nome',
  'unit_nome',
  'professional_type_nome',
  'tipo_conta',
  'tipo_solicitacao',
  'nome_completo',
  'nome_social',
  'email',
  'cpf',
  'data_nascimento',
  'matricula',
  'cargo',
  'funcao_efetiva',
  'telefone',
  'cbo',
  'inscricao_orgao_classe',
  'sexo_biologico',
  'identidade_genero',
  'responsavel_unidade_nome',
  'responsavel_email',
  'responsavel_preenchimento',
  'nome_responsavel_preenchimento',
  'email_institucional_responsavel',
  'respostas_extras',
  'obs',
  'feito_por',
  'email_enviado',
  'created_by_email',
  'created_at',
  'updated_at',
];

const OPERATIONAL_COLUMNS = {
  status: 2,
  obs: 28,
  feito_por: 29,
  email_enviado: 30,
  updated_at: 33,
};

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
  return (PropertiesService.getScriptProperties().getProperty('SHEETS_WEBHOOK_SECRET') || '').trim();
}

function isAllowedSheetId(sheetId) {
  const raw = (PropertiesService.getScriptProperties().getProperty('ALLOWED_SHEET_IDS') || '').trim();
  if (!raw) return true;
  const allowed = raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  return allowed.indexOf(sheetId) !== -1;
}

function getOrCreateTab(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(SHEET_TAB_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_TAB_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function findRowByProtocol(sheet, protocolo) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const values = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0] || '').trim() === protocolo) {
      return i + 2;
    }
  }
  return -1;
}

function buildRow(record) {
  return FIELDS.map(function (key) {
    const val = record && record[key] !== undefined && record[key] !== null ? String(record[key]) : '';
    return val;
  });
}

function updateOperationalColumns(sheet, rowIndex, record) {
  Object.keys(OPERATIONAL_COLUMNS).forEach(function (field) {
    const col = OPERATIONAL_COLUMNS[field];
    const value = record && record[field] !== undefined && record[field] !== null ? String(record[field]) : '';
    const cell = sheet.getRange(rowIndex, col);
    cell.setNumberFormat('@');
    cell.setValue(value);
  });
}

function appendFullRow(sheet, record) {
  const row = buildRow(record);
  const targetRow = sheet.getLastRow() + 1;
  const range = sheet.getRange(targetRow, 1, 1, row.length);
  range.setNumberFormat('@');
  range.setValues([row]);
}

function doPost(e) {
  const lock = LockService.getScriptLock();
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

    const sheetId = String(data.sheet_id || '').trim();
    const protocolo = String(data.protocolo || '').trim();
    const action = String(data.action || 'append').trim();
    const record = data.record || {};

    if (!sheetId || !protocolo) {
      return jsonResponse({ ok: false, error: 'invalid_payload' });
    }
    if (!isAllowedSheetId(sheetId)) {
      return jsonResponse({ ok: false, error: 'sheet_not_allowed' });
    }

    if (!lock.tryLock(20000)) {
      return jsonResponse({ ok: false, error: 'lock_timeout', retryable: true });
    }

    const spreadsheet = SpreadsheetApp.openById(sheetId);
    const sheet = getOrCreateTab(spreadsheet);
    const existingRow = findRowByProtocol(sheet, protocolo);

    if (existingRow === -1) {
      appendFullRow(sheet, record);
    } else if (action === 'update' || action === 'append') {
      updateOperationalColumns(sheet, existingRow, record);
    }

    return jsonResponse({ ok: true, protocolo: protocolo, row: existingRow === -1 ? sheet.getLastRow() : existingRow });
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    const retryable = /Service invoked too many times|Limit Exceeded|temporar|timed out|lock/i.test(msg);
    return jsonResponse({ ok: false, error: 'sync_failed', detail: msg.slice(0, 160), retryable: retryable });
  } finally {
    try {
      lock.releaseLock();
    } catch (_) {}
  }
}

function autorizarPlanilhas() {
  // Execute esta função uma única vez no editor do Apps Script para conceder permissão ao Drive/Sheets.
  Logger.log('Conta ativa: ' + Session.getActiveUser().getEmail());
  Logger.log('Segredo configurado: ' + Boolean(getWebhookSecret()));
}
