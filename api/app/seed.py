from __future__ import annotations

from contextlib import closing

from .db import connect, init_db


def seed() -> None:
    init_db()
    with closing(connect()) as db, db:
        db.execute(
            "INSERT OR IGNORE INTO orgs (slug, nome, sigla) VALUES ('org-teste', 'Órgão Teste', 'TESTE')"
        )
        org = db.execute("SELECT id FROM orgs WHERE slug = 'org-teste'").fetchone()
        org_id = int(org["id"])

        for ordem, nome in enumerate(["Unidade A", "Unidade B"], start=1):
            db.execute(
                "INSERT OR IGNORE INTO units (org_id, nome, ordem) VALUES (?, ?, ?)",
                (org_id, nome, ordem),
            )

        for ordem, nome in enumerate(
            ["Assistente Social", "Psicólogo", "Educador Social"], start=1
        ):
            db.execute(
                "INSERT OR IGNORE INTO professional_types (org_id, nome, ordem) VALUES (?, ?, ?)",
                (org_id, nome, ordem),
            )

    print("seed ok: org-teste (Unidade A/B + 3 tipos)")


if __name__ == "__main__":
    seed()
