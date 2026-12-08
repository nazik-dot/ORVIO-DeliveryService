from sqlalchemy import text
from database import engine

with engine.connect() as connection:
    rows = connection.execute(
        text("SELECT id, user_id FROM o_sessions")
    ).fetchall()

    print("Sessions:", rows)