from sqlalchemy import create_engine 
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from dotenv import load_dotenv
import os

load_dotenv()

URL = os.getenv("URL")

engine = create_engine(URL) 
SessionLocal = sessionmaker(bind=engine)  

class Base(DeclarativeBase): 
    pass

def get_db(): 
    db = SessionLocal() 
    try: 
        yield db 
    finally: 
        db.close()

print("Database:", engine.url.database)
print("Tables before:", Base.metadata.tables.keys())

from sqlalchemy import inspect
print("Tables in DB:", inspect(engine).get_table_names())