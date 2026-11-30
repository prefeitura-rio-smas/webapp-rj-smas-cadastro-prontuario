from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

Role = Literal["admin", "gestor", "preenchedor"]
DbRole = Literal["admin", "preenchedor"]
RequestStatus = Literal["PENDENTE", "EM_ANDAMENTO", "FEITO", "JA_EXISTENTE", "CANCELADO"]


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
    orgs: list[OrgMembership]


class RequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    org_id: int = Field(gt=0)
    unit_id: int = Field(gt=0)
    professional_type_id: int = Field(gt=0)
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


class RequestOut(BaseModel):
    id: int
    protocolo: str
    org_id: int
    org_nome: str
    unit_id: int
    unit_nome: str
    professional_type_id: int
    professional_type_nome: str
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


class StatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: RequestStatus
    obs: str | None = Field(default=None, max_length=2000)
    feito_por: str | None = Field(default=None, max_length=200)
    email_enviado: str | None = Field(default=None, max_length=50)


class OrgCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: str = Field(pattern=r"^[a-z0-9-]{2,50}$")
    nome: str = Field(min_length=2, max_length=200)
    sigla: str | None = Field(default=None, max_length=30)


class OrgUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str | None = Field(default=None, min_length=2, max_length=200)
    sigla: str | None = Field(default=None, max_length=30)
    ativo: bool | None = None


class GestorCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class UserRoleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: DbRole


class UnitCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str = Field(min_length=2, max_length=200)
    ordem: int = 0


class UnitUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str | None = Field(default=None, min_length=2, max_length=200)
    ativo: bool | None = None
    ordem: int | None = None


class ProfessionalTypeCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str = Field(min_length=2, max_length=200)
    ordem: int = 0


class ProfessionalTypeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    nome: str | None = Field(default=None, min_length=2, max_length=200)
    ativo: bool | None = None
    ordem: int | None = None
