import json

from fastapi import APIRouter, Depends, HTTPException

from ..auth import get_current_user, require_admin
from ..db import SCHEMA_PATH, get_db
from ..forms import Draft, OPTIONAL_FIELDS, published_form, seed_smas_professional_types

router = APIRouter(prefix="/orgs/{org_id}/form")


def find_org(db, org_id, *, active=False):
    row = db.execute("SELECT slug, ativo FROM orgs WHERE id = ?", (org_id,)).fetchone()
    if row is None or (active and not row["ativo"]):
        raise HTTPException(404, "Órgão não encontrado.")
    return row


def get_draft_data(db, org_id):
    row = db.execute(
        """SELECT f.draft, o.hidden_fields FROM org_forms f
           LEFT JOIN form_optional_drafts o ON o.org_id = f.org_id WHERE f.org_id = ?""",
        (org_id,),
    ).fetchone()
    return {
        "questions": json.loads(row["draft"]) if row else [],
        "hidden_fields": json.loads(row["hidden_fields"] or "[]") if row else [],
    }


def save_hidden_fields(db, org_id, hidden_fields):
    db.execute(
        """INSERT INTO form_optional_drafts (org_id, hidden_fields) VALUES (?, ?)
           ON CONFLICT(org_id) DO UPDATE SET hidden_fields = excluded.hidden_fields""",
        (org_id, json.dumps(hidden_fields)),
    )


def publish(db, org_id, model, questions, hidden_fields):
    row = db.execute(
        "INSERT INTO form_versions (org_id, model, questions) VALUES (?, ?, ?)",
        (org_id, model, questions),
    )
    db.execute(
        """INSERT INTO org_forms (org_id, published_id, draft) VALUES (?, ?, ?)
           ON CONFLICT(org_id) DO UPDATE SET published_id = excluded.published_id""",
        (org_id, row.lastrowid, questions),
    )
    if hidden_fields:
        db.execute(
            "INSERT INTO form_optional_versions (version_id, hidden_fields) VALUES (?, ?)",
            (row.lastrowid, json.dumps(hidden_fields)),
        )


@router.get("")
def get_form(org_id: int, user: dict = Depends(get_current_user), db=Depends(get_db)):
    find_org(db, org_id, active=True)
    return published_form(db, org_id)


@router.get("/draft")
def get_draft(org_id: int, user: dict = Depends(require_admin), db=Depends(get_db)):
    find_org(db, org_id)
    return {**get_draft_data(db, org_id), "published": published_form(db, org_id)}


@router.put("/draft")
def save_draft(org_id: int, payload: Draft, user: dict = Depends(require_admin), db=Depends(get_db)):
    with db:
        db.execute("BEGIN IMMEDIATE")
        find_org(db, org_id)
        model = published_form(db, org_id)["model"]
        configuration = payload.model_dump()
        if "hidden_fields" not in payload.model_fields_set:
            configuration["hidden_fields"] = get_draft_data(db, org_id)["hidden_fields"]
        hidden_fields = configuration["hidden_fields"]
        if set(hidden_fields) - set(OPTIONAL_FIELDS[model]):
            raise HTTPException(422, "Somente perguntas opcionais podem ser desmarcadas.")
        db.execute(
            """INSERT INTO org_forms (org_id, draft) VALUES (?, ?)
               ON CONFLICT(org_id) DO UPDATE SET draft = excluded.draft""",
            (org_id, json.dumps([question.model_dump() for question in payload.questions])),
        )
        save_hidden_fields(db, org_id, hidden_fields)
    return configuration


@router.post("/publish")
def publish_draft(org_id: int, payload: Draft, user: dict = Depends(require_admin), db=Depends(get_db)):
    with db:
        db.execute("BEGIN IMMEDIATE")
        find_org(db, org_id)
        draft = get_draft_data(db, org_id)
        configuration = payload.model_dump()
        if "hidden_fields" not in payload.model_fields_set:
            configuration["hidden_fields"] = draft["hidden_fields"]
        if configuration != draft:
            raise HTTPException(409, "O rascunho mudou. Salve a versão desejada antes de publicar.")
        model = published_form(db, org_id)["model"]
        publish(db, org_id, model, json.dumps(draft["questions"]), draft["hidden_fields"])
        return published_form(db, org_id)


@router.post("/activate-smas")
def activate_smas(org_id: int, user: dict = Depends(require_admin), db=Depends(get_db)):
    with db:
        db.execute("BEGIN IMMEDIATE")
        org = find_org(db, org_id, active=True)
        current = published_form(db, org_id)
        if current["model"] != "smas":
            visible_options = set(OPTIONAL_FIELDS["smas"])
            hidden = [field for field in current["hidden_fields"] if field in visible_options]
            publish(db, org_id, "smas", json.dumps(current["questions"]), hidden)
            draft = get_draft_data(db, org_id)
            save_hidden_fields(db, org_id, [field for field in draft["hidden_fields"] if field in visible_options])
        if org["slug"] == "smas":
            names = json.loads(SCHEMA_PATH.with_name("smas-units.json").read_text(encoding="utf-8"))
            db.executemany(
                """INSERT INTO units (org_id, nome, ordem) VALUES (?, ?, ?)
                   ON CONFLICT(org_id, nome) DO NOTHING""",
                [(org_id, name, order) for order, name in enumerate(names, 1)],
            )
            seed_smas_professional_types(db)
        return published_form(db, org_id)
