from database import Base, engine
import models

print("Registered tables:", list(Base.metadata.tables.keys()))

Base.metadata.create_all(bind=engine)

print("Tables created successfully!")