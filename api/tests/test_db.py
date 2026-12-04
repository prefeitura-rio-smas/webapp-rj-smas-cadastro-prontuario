from __future__ import annotations

import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest

from app.db import get_db


@pytest.mark.usefixtures("client")
def test_request_connection_can_be_used_and_closed_on_another_thread():
    with closing(get_db()) as dependency, ThreadPoolExecutor(max_workers=1) as executor:
        connection = next(dependency)

        def foreign_keys_enabled():
            return connection.execute("PRAGMA foreign_keys").fetchone()[0]

        assert executor.submit(foreign_keys_enabled).result() == 1
        executor.submit(dependency.close).result()

        with pytest.raises(sqlite3.ProgrammingError, match="closed database"):
            connection.execute("SELECT 1")
