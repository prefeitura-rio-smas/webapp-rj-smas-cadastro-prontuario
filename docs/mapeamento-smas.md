# Mapeamento SMAS → Cadastro Prontuário Social

> **Status:** proposta para aprovação (F0). Nada foi copiado/alterado na planilha da SMAS.

Fonte: planilha **“Cadastro/alteração de conta - Prontuário Carioca (respostas)”**
(`1XGWKhQkm4uCW6I-OgkEHZwNbJkwwpNdm3mknWtQ_A_E`), dono `gdados.smas@prefeitura.rio`, 460 linhas,
28 colunas. Script atual: `Cadastro Prontuário Eletrônico atualização` (onEdit; envia e-mail quando
`Status = FEITO`).

## Colunas

| # | Coluna SMAS | Campo no app | Origem |
|---|---|---|---|
| 1 | Carimbo de data/hora | `carimbo_data_hora` | automático |
| 2 | Endereço de e-mail | `created_by_email` | login Google |
| 3 | Nome do equipamento de referência | `unit_id` | lista de unidades do órgão |
| 4 | Quem, na unidade, está responsável pelo preenchimento? | `responsavel_unidade_nome` | formulário |
| 5 | Informe o e-mail institucional do responsável pelo preenchimento. | `responsavel_email` | formulário |
| 6 | Tipo de solicitação | `tipo_solicitacao` | formulário (vazio no export atual) |
| 7 | Nome Completo | `nome_completo` | formulário |
| 8 | CPF | `cpf` | formulário |
| 9 | Data de nascimento | `data_nascimento` | formulário |
| 10 | Matrícula | `matricula` | formulário |
| 11 | Cargo | `cargo` | formulário |
| 12 | Função efetiva | `funcao_efetiva` | formulário |
| 13 | Telefone | `telefone` | formulário |
| 14 | E-mail | `email` | formulário (destino do e-mail de boas-vindas) |
| 15 | Sexo Biológico | `sexo_biologico` | formulário |
| 16 | CBO | `cbo` | formulário |
| 17 | Responsável pelo preenchimento | `responsavel_preenchimento` | formulário |
| 18 | Informe o e-mail institucional do responsável pelo preenchimento | `email_institucional_responsavel` | formulário |
| 19 | Nome do responsável pelo preenchimento | `nome_responsavel_preenchimento` | formulário |
| 20 | Inscrição no Órgão de classe | `inscricao_orgao_classe` | formulário |
| 21 | Nome Social | `nome_social` | formulário |
| 22 | Identidade de Gênero | `identidade_genero` | formulário |
| 23 | Declaração de ciência (LGPD) | `declaracao_consentimento` | formulário (texto completo a recuperar do Forms) |
| 24 | Qual a sua secretaria? | `org_id` | seleção de órgão (substitui a pergunta) |
| 25 | Status | `status` | operacional (gestor) |
| 26 | Feito por (EQUIPE GDS) | `feito_por` | operacional (gestor) |
| 27 | EMAIL_ENVIADO | `email_enviado` | operacional (gestor, manual) |
| 28 | Obs | `obs` | operacional (gestor) |

## Pontos que precisam da sua decisão

1. **Duplicatas 4/5 × 17/19.** A planilha tem dois blocos de “responsável pelo preenchimento”.
   Proposta: manter as duas origens (o bloco 4/5 é o responsável da unidade; o 17/19 é quem
   preencheu o formulário), como no formulário atual. Confirma?
2. **Cargo × tipo de profissional.** O gestor vai manter uma lista de **tipos de profissional**
   (`professional_type_id`). O campo `Cargo` (texto livre) continua existindo. O tipo entra como
   nova pergunta no formulário? (Obrigatório para o filtro multi-órgão.)
3. **Tipo de solicitação.** A coluna existe e está vazia no export. O formulário atual pergunta
   “Cadastro” ou “Alteração”? Se sim, copiamos; se não, o gestor preenche na planilha.
4. **Declaração LGPD.** Preciso do texto integral da pergunta 23 (está truncado no cabeçalho da
   planilha). Copio exatamente.
5. **Modelo de e-mail.** O texto é o da SMAS (assunto/corpo/assinatura). O gestor envia manualmente;
   a planilha não terá campo novo, só o `EMAIL_ENVIADO`.
6. **Protocolo.** Única adição técnica: coluna `ID/Protocolo` protegida, para casar linha ↔ registro
   e permitir o read-back sem confundir linhas. O resto é cópia fiel.
7. **Template.** Cópia da planilha da SMAS com os dados limpos, mesmos cabeçalhos/formatos, mais o
   protocolo. Sem CPF/dados da SMAS em outras planilhas.

## Fluxo

1. Solicitante (login @prefeitura.rio) escolhe órgão → unidade → tipo; preenche os campos da SMAS.
2. API grava no SQLite (original + evento) e enfileira o append na planilha do órgão.
3. Gestor abre a planilha do órgão, vê a linha, processa, envia o e-mail manualmente e marca
   `EMAIL_ENVIADO`.
4. O app relê a planilha e atualiza o status no SQLite; o solicitante e o GDS acompanham.

## Fora do escopo agora

- Migração dos 460 registros da SMAS (F7).
- Envio automático de e-mail (volta opcional na F7, reaproveitando o Apps Script).
- Alterações no formulário/planilha/script atuais da SMAS.
