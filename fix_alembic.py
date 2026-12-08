
from sqlalchemy import text
from database import engine

with engine.begin() as connection:
    connection.execute(text("DELETE FROM alembic_version"))

print("Old Alembic version record cleared.")