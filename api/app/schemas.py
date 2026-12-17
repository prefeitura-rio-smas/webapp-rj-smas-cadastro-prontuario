from __future__ import annotations

import re
from datetime import date
from math import isfinite
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, PositiveInt, TypeAdapter, field_validator, model_validator

from .forms import ACCOUNT_TYPES

Role = Literal["admin", "gestor", "preenchedor"]
DbRole = Literal["admin", "preenchedor"]
Profile = Literal["master", "admin_orgao", "gestor", "preenchedor"]
RequestStatus = Literal["PENDENTE", "EM_ANDAMENTO", "FEITO", "JA_EXISTENTE", "CANCELADO"]

_EMAIL_ADAPTER = TypeAdapter(EmailStr)
_VALID_DDDS = frozenset({
    "11", "12", "13", "14", "15", "16", "17", "18", "19",
    "21", "22", "24", "27", "28",
    "31", "32", "33", "34", "35", "37", "38",
    "41", "42", "43", "44", "45", "46", "47", "48", "49",
    "51", "53", "54", "55",
    "61", "62", "63", "64", "65", "66", "67", "68", "69",
    "71", "73", "74", "75", "77", "79",
    "81", "82", "83", "84", "85", "86", "87", "88", "89",
    "91", "92", "93", "94", "95", "96", "97", "98", "99",
})


class OrgMembership(BaseModel):
    id: int
    slug: str
    nome: str
    papel: str


class Me(BaseModel):
    email: str
    nome: str | None = None
    role: Role
    orgs: list[OrgMembership]
    perfil: Profile
    orgaos_administrados: list[OrgMembership]
    pode_solicitar_para_qualquer_orgao: bool
    must_change_password: bool = False
    onboarding_completed: bool = True


class Org(BaseModel):
    id: int
    slug: str
    nome: str
    sigla: str | None = None
    ativo: bool


class Unit(BaseModel):
    id: int
    org_id: int
    nome: str
    ativo: bool
    ordem: int = 0


class ProfessionalType(BaseModel):
    id: int
    org_id: int
    nome: str
    ativo: bool
    ordem: int = 0


class Gestor(BaseModel):
    user_id: int
    email: str
    nome: str | None = None
    ativo: bool


class OrgDetail(BaseModel):
    org: Org
    gestores: list[Gestor]
    units: list[Unit]
    professional_types: list[ProfessionalType]


class AdminUser(BaseModel):
    id: int
    email: str
    nome: str | None = None
    role: DbRole
    ativo: bool
    tem_senha: bool = False
    must_change_password: bool = False
    painel_autorizado: bool = False
    orgs: list[OrgMembership]
    perfil: Profile
    orgaos_administrados: list[OrgMembership]


def _validate_cpf_digits(value: str) -> str:
    cpf = value.strip()
    if not re.fullmatch(r"(?:[0-9]{11}|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2})", cpf):
        raise ValueError("CPF inválido.")
    digits = [int(digit) for digit in cpf if digit not in ".-"]
    if len(set(digits)) == 1:
        raise ValueError("CPF inválido.")
    for length in (9, 10):
        total = sum(digit * (length + 1 - index) for index, digit in enumerate(digits[:length]))
        if (total * 10 % 11) % 10 != digits[length]:
            raise ValueError("CPF inválido.")
    return "".join(str(d) for d in digits)


class AdminUserCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr
    nome: str | None = Field(default=None, max_length=200)
    role: DbRole = "preenchedor"
    perfil: Profile | None = None
    org_id: int | None = Field(default=None, gt=0)
    cpf: str | None = Field(default=None, max_length=20)

    @field_validator("cpf")
    @classmethod
    def validate_user_cpf(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return _validate_cpf_digits(value)


class RequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    org_id: int = Field(gt=0)
    unit_id: int = Field(gt=0)
    professional_type_id: int = Field(gt=0)
    tipo_conta: str | None = Field(default=None, max_length=100)
    tipo_solicitacao: str | None = Field(default=None, max_length=50)
    nome_completo: str = Field(min_length=3, max_length=200)
    nome_social: str | None = Field(default=None, max_length=200)
    email: EmailStr
    cpf: str | None = Field(default=None, max_length=20)
    data_nascimento: str | None = Field(default=None, max_length=20)
    matricula: str | None = Field(default=None, max_length=50)
    cargo: str | None = Field(default=None, max_length=200)
    funcao_efetiva: str | None = Field(default=None, max_length=200)
    telefone: str | None = Field(default=None, max_length=50)
    cbo: str | None = Field(default=None, max_length=20)
    inscricao_orgao_classe: str | None = Field(default=None, max_length=100)
    sexo_biologico: str | None = Field(default=None, max_length=50)
    identidade_genero: str | None = Field(default=None, max_length=100)
    responsavel_unidade_nome: str | None = Field(default=None, max_length=200)
    responsavel_email: str | None = Field(default=None, max_length=200)
    responsavel_preenchimento: str | None = Field(default=None, max_length=200)
    nome_responsavel_preenchimento: str | None = Field(default=None, max_length=200)
    email_institucional_responsavel: str | None = Field(default=None, max_length=200)
    declaracao_consentimento: bool = False
    obs: str | None = Field(default=None, max_length=2000)

    form_version_id: int | None = Field(default=None, gt=0)
    respostas_extras: dict[str, str | int | float | list[str] | None] = Field(default_factory=dict)

    @field_validator("cpf")
    @classmethod
    def validate_cpf(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None

        cpf = value.strip()
        if not re.fullmatch(r"(?:[0-9]{11}|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2})", cpf):
            raise ValueError("CPF inválido.")

        digits = [int(digit) for digit in cpf if digit not in ".-"]
        if len(set(digits)) == 1:
            raise ValueError("CPF inválido.")

        for length in (9, 10):
            total = sum(digit * (length + 1 - index) for index, digit in enumerate(digits[:length]))
            if (total * 10 % 11) % 10 != digits[length]:
                raise ValueError("CPF inválido.")
        return cpf

    @field_validator("data_nascimento")
    @classmethod
    def validate_data_nascimento(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None

        text = value.strip()
        try:
            parsed = date.fromisoformat(text)
        except ValueError as exc:
            raise ValueError("Data de nascimento inválida.") from exc
        if parsed.isoformat() != text or parsed.year < 1900 or parsed > date.today():
            raise ValueError("Data de nascimento inválida.")
        return text

    @field_validator("telefone")
    @classmethod
    def validate_telefone(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None

        phone = value.strip()
        if not re.fullmatch(r"\+?[0-9\s().-]+", phone):
            raise ValueError("Telefone inválido.")

        digits = re.sub(r"\D", "", phone)
        if len(digits) in (12, 13) and digits.startswith("55"):
            digits = digits[2:]
        if len(digits) not in (10, 11):
            raise ValueError("Telefone inválido.")

        ddd, subscriber = digits[:2], digits[2:]
        if ddd not in _VALID_DDDS:
            raise ValueError("Telefone inválido.")
        if len(set(digits)) == 1 or len(set(subscriber)) == 1:
            raise ValueError("Telefone inválido.")
        if len(digits) == 11 and not subscriber.startswith("9"):
            raise ValueError("Telefone inválido.")
        if len(digits) == 10 and subscriber[0] not in "2345":
            raise ValueError("Telefone inválido.")
        return phone

    @field_validator("tipo_conta")
    @classmethod
    def validate_tipo_conta(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        if value not in ACCOUNT_TYPES:
            raise ValueError("Tipo de conta inválido.")
        return value

    @field_validator("responsavel_email", "email_institucional_responsavel")
    @classmethod
    def validate_optional_email(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        normalized = value.strip().lower()
        _EMAIL_ADAPTER.validate_python(normalized)
        return normalized

    @field_validator("respostas_extras")
    @classmethod
    def validate_respostas_extras(
        cls, value: dict[str, str | int | float | list[str] | None]
    ) -> dict[str, str | int | float | list[str] | None]:
        if len(value) > 100:
            raise ValueError("Número máximo de respostas extras excedido.")
        for key, item in value.items():
            if not key or len(key) > 64:
                raise ValueError("Identificador de pergunta inválido.")
            if isinstance(item, str) and len(item) > 2000:
                raise ValueError("Resposta excede o tamanho máximo permitido.")
            if isinstance(item, float) and not isfinite(item):
                raise ValueError("Valor numérico inválido.")
            if isinstance(item, list):
                if len(item) > 50 or any(len(entry) > 200 for entry in item):
                    raise ValueError("Lista de respostas excede o limite permitido.")
        return value


class RequestEventOut(BaseModel):
    id: int
    tipo: str
    actor_email: str | None = None
    origem: str
    antes: str | None = None
    depois: str | None = None
    created_at: str


class ExportAuditOut(BaseModel):
    id: int
    actor_email: str
    export_format: Literal["csv", "json"]
    org_id: int | None = None
    status_filter: str | None = None
    since_filter: str | None = None
    until_filter: str | None = None
    record_count: int
    created_at: str


class AuditEventOut(BaseModel):
    id: int
    request_id: int
    protocolo: str
    org_nome: str
    tipo: str
    actor_email: str | None = None
    origem: str
    antes: str | None = None
    depois: str | None = None
    created_at: str


class RequestOut(BaseModel):
    pode_concluir: bool = False
    pode_cancelar: bool = False
    notificacao_conclusao: Literal["pendente", "aceita", "verificar"] | None = None
    id: int
    protocolo: str
    org_id: int
    org_nome: str
    unit_id: int
    unit_nome: str
    professional_type_id: int
    professional_type_nome: str
    tipo_conta: str | None = None
    tipo_solicitacao: str | None = None
    carimbo_data_hora: str
    nome_completo: str
    nome_social: str | None = None
    email: str
    cpf: str | None = None
    data_nascimento: str | None = None
    matricula: str | None = None
    cargo: str | None = None
    funcao_efetiva: str | None = None
    telefone: str | None = None
    cbo: str | None = None
    inscricao_orgao_classe: str | None = None
    sexo_biologico: str | None = None
    identidade_genero: str | None = None
    responsavel_unidade_nome: str | None = None
    responsavel_email: str | None = None
    responsavel_preenchimento: str | None = None
    nome_responsavel_preenchimento: str | None = None
    email_institucional_responsavel: str | None = None
    declaracao_consentimento: bool = False
    obs: str | None = None
    status: RequestStatus
    feito_por: str | None = None
    email_enviado: str | None = None
    created_by_email: str
    created_at: str
    updated_at: str
    form_version_id: int | None = None
    respostas_extras: list[dict] = Field(default_factory=list)


class StatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    status: RequestStatus
    obs: str | None = Field(default=None, max_length=2000)
    feito_por: str | None = Field(default=None, max_length=200)
    email_enviado: str | None = Field(default=None, max_length=50)


class RequestExportSelection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_ids: list[PositiveInt] | None = Field(default=None, max_length=5000)
    org_id: PositiveInt | None = None
    status: RequestStatus | None = None
    since: str | None = None
    until: str | None = None


class OrgCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{2,50}$")
    nome: str = Field(min_length=2, max_length=200)
    sigla: str | None = Field(default=None, max_length=30)


class OrgUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nome: str | None = Field(default=None, min_length=2, max_length=200)
    sigla: str | None = Field(default=None, max_length=30)
    ativo: bool | None = None


class GestorCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr


class UserRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: DbRole | None = None
    perfil: Profile | None = None
    org_id: int | None = Field(default=None, gt=0)
    ativo: bool | None = None
    painel_autorizado: bool | None = None

    @model_validator(mode="after")
    def require_any_field(self) -> UserRoleUpdate:
        if self.role is None and self.perfil is None and self.ativo is None and self.painel_autorizado is None:
            raise ValueError("Informe role, perfil, ativo ou painel_autorizado.")
        return self


class UnitCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nome: str = Field(min_length=2, max_length=200)
    ordem: int = 0


class UnitUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nome: str | None = Field(default=None, min_length=2, max_length=200)
    ativo: bool | None = None
    ordem: int | None = None


class ProfessionalTypeCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nome: str = Field(min_length=2, max_length=200)
    ordem: int = 0


class ProfessionalTypeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    nome: str | None = Field(default=None, min_length=2, max_length=200)
    ativo: bool | None = None
    ordem: int | None = None
