-- Remove a fila legada de sincronização com Google Sheets.
-- Mantém 0001..0003 intactas para preservar a validação de checksum em bancos já migrados.

DROP TABLE IF EXISTS sheet_sync;
