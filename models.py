from sqlalchemy import Integer, Column, String, ForeignKey, Text, Boolean
from sqlalchemy.orm import relationship
from database import Base

class User(Base):
    __tablename__ = "o_users"
    id = Column(Integer, primary_key=True)
    username = Column(String(50), unique=True)
    role = Column(String(50), default="customer")
    password_hash = Column(String(200))

class Order(Base):
    __tablename__ = "orders"
    id = Column(Integer, primary_key=True)
    user_id = Column(ForeignKey("o_users.id"), nullable=False)
    category = Column(String(70))
    city = Column(String(300))
    location_from = Column(String(300), nullable=False)
    location_to = Column(String(300), nullable=False)
    delivery_fee = Column(Integer, nullable=False)
    comment = Column(Text)
    picked_up = Column(Boolean, default=False)

class UserSession(Base):
    __tablename__ = "o_sessions"
    id = Column(String(32), primary_key=True)
    user_id = Column(ForeignKey("o_users.id"))