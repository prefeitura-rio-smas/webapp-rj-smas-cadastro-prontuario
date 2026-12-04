import json
from datetime import date
from math import isfinite
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

CONSENT = (
    "Declaro que estou ciente que os dados pessoais informados neste formulário serão tratados "
    "pela Secretaria Municipal de Assistência Social – SMAS, em conformidade com a Lei Federal "
    "nº 13.709/2018 (LGPD) e o Decreto Rio nº 49.558/2021, para fins administrativos e de execução "
    "de políticas públicas, observadas as normas de proteção de dados vigentes."
)

ACCOUNT_TYPES = (
    "Nível médio",
    "Nível superior",
    "Gestor local",
    "Gestor Local / Prof. Nível Superior",
    "Acesso Personalizado",
)
SMAS_PROFESSIONS = (
    "Recepcionista",
    "Entrevistador Social",
    "Articulador Comunitário",
    "Orientador Social",
    "Assistente Administrativo",
    "Tutor",
    "Assistente Social",
    "Pedagogo(a)",
    "Psicólogo(a)",
    "Advogado(a)",
)
SMAS_CHOICES = {
    "tipo_conta": list(ACCOUNT_TYPES),
    "sexo_biologico": ["Feminino", "Masculino", "Intersexo"],
    "identidade_genero": [
        "Mulher cisgênero", "Homem cisgênero", "Mulher transgênero", "Homem transgênero",
        "Travesti", "Pessoa Não Binária", "Outro", "Não desejo informar",
    ],
    "responsavel_preenchimento": ["Diretor(a)", "Assistente administrativo"],
}
SMAS_REQUIRED = (
    "cpf", "data_nascimento", "cargo", "telefone", "nome_responsavel_preenchimento",
    *SMAS_CHOICES,
)
CHOICE_TYPES = {"single", "multiple", "select"}


def seed_smas_professional_types(db):
    org = db.execute(
        """SELECT o.id FROM orgs o
           JOIN org_forms f ON f.org_id = o.id
           JOIN form_versions v ON v.id = f.published_id
           WHERE o.slug = 'smas' AND o.ativo = 1 AND v.model = 'smas'"""
    ).fetchone()
    if org is None:
        return

    db.executemany(
        """INSERT INTO professional_types (org_id, nome, ordem) VALUES (?, ?, ?)
           ON CONFLICT(org_id, nome) DO NOTHING""",
        [(org["id"], name, order) for order, name in enumerate(SMAS_PROFESSIONS, 1)],
    )


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    label: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=1000)
    type: Literal["text", "paragraph", "number", "date", "single", "multiple", "select"]
    required: bool = False
    options: list[str] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def check_options(self):
        if self.type in CHOICE_TYPES:
            if not self.options or len(set(self.options)) != len(self.options) or any(
                not option.strip() or len(option) > 200 for option in self.options
            ):
                raise ValueError("Informe opções distintas e não vazias.")
        elif self.options:
            raise ValueError("Este tipo de pergunta não usa opções.")
        return self


OPTIONAL_FIELDS = {
    "current": ("nome_social", "cpf"),
    "smas": ("nome_social", "matricula", "cbo", "inscricao_orgao_classe"),
}


class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid")
    questions: list[Question] = Field(max_length=100)
    hidden_fields: list[str] = Field(default_factory=list, max_length=4)

    @model_validator(mode="after")
    def unique_questions(self):
        if len({question.id for question in self.questions}) != len(self.questions):
            raise ValueError("Perguntas devem ter identificadores distintos.")
        if len(set(self.hidden_fields)) != len(self.hidden_fields):
            raise ValueError("Campos opcionais devem ser distintos.")
        return self


def published_form(db, org_id):
    row = db.execute(
        """SELECT v.id, v.model, v.questions, opt.hidden_fields FROM org_forms f
           JOIN form_versions v ON v.id = f.published_id
           LEFT JOIN form_optional_versions opt ON opt.version_id = v.id WHERE f.org_id = ?""",
        (org_id,),
    ).fetchone()
    if row is None:
        return {
            "id": None, "model": "current", "questions": [], "choices": {},
            "account_types": list(ACCOUNT_TYPES), "consent": None, "hidden_fields": [],
        }
    return {
        "id": row["id"], "model": row["model"], "questions": json.loads(row["questions"]),
        "choices": SMAS_CHOICES if row["model"] == "smas" else {},
        "account_types": list(ACCOUNT_TYPES),
        "consent": CONSENT if row["model"] == "smas" else None,
        "hidden_fields": json.loads(row["hidden_fields"] or "[]"),
    }


def is_iso_date(value):
    if not isinstance(value, str):
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def valid_answer(question, value):
    kind = question["type"]
    if kind == "number":
        return type(value) is int or (type(value) is float and isfinite(value))
    if kind == "date":
        return is_iso_date(value)
    if kind in {"single", "select"}:
        return isinstance(value, str) and value in question["options"]
    if kind == "multiple":
        return (
            isinstance(value, list) and all(isinstance(item, str) and item in question["options"] for item in value)
            and len(set(value)) == len(value)
        )
    return isinstance(value, str) and len(value) <= (2000 if kind == "paragraph" else 200)


def validate_submission(db, payload):
    form = published_form(db, payload.org_id)
    if payload.form_version_id != form["id"]:
        raise HTTPException(409, "O formulário mudou. Atualize as perguntas antes de enviar.")
    if any((getattr(payload, name) or "").strip() for name in form["hidden_fields"]):
        raise HTTPException(422, "A solicitação contém um campo opcional desabilitado.")
    if form["model"] == "smas":
        for name in SMAS_REQUIRED:
            if not (getattr(payload, name) or "").strip():
                raise HTTPException(422, f"Campo obrigatório: {name}.")
        if not is_iso_date(payload.data_nascimento):
            raise HTTPException(422, "Data de nascimento inválida.")
        for name, options in SMAS_CHOICES.items():
            if getattr(payload, name) not in options:
                raise HTTPException(422, f"Opção inválida: {name}.")
        if not payload.declaracao_consentimento:
            raise HTTPException(422, "É necessário aceitar a declaração.")

    answers = payload.respostas_extras
    questions = {question["id"]: question for question in form["questions"]}
    if answers.keys() - questions.keys():
        raise HTTPException(422, "Pergunta fora da versão publicada.")
    for key, question in questions.items():
        value = answers.get(key)
        empty = value is None or value == [] or (isinstance(value, str) and not value.strip())
        if (empty and question["required"]) or (not empty and not valid_answer(question, value)):
            raise HTTPException(422, f"Resposta inválida ou ausente: {question['label']}.")
