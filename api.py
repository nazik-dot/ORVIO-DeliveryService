import secrets
from django.template import engine
from fastapi import FastAPI, Depends, Cookie, HTTPException, Response
from auth import check_password, hash_password
from sqlalchemy.orm import Session
from models import User, UserSession, Order
from pydantic import BaseModel
from database import Base, get_db
import uvicorn

app = FastAPI()

class OUser(BaseModel):
    username: str
    password: str
    role: str

class OrderIn(BaseModel):
    category: str
    city: str
    location_from: str
    location_to: str
    delivery_fee: int
    comment: str

class OrderOut(OrderIn):
    id: int
    user_id: int

def current_user(session_id: str = Cookie(None), db: Session = Depends(get_db)):
    if not session_id:
        raise HTTPException(401, "Please, login to continue.")
    s = db.get(UserSession, session_id)
    if not s:
        raise HTTPException(401, "Please, login to ontinue.")
    user = db.get(User, s.user_id)
    if not user:
        raise HTTPException(401, "Please, login to continue.")
    return user

def get_role(data: OUser, db: Session = Depends(get_db)):
    return data.role

@app.post("/register", status_code=201)
def register(data: OUser, db: Session = Depends(get_db)):
    q = db.query(User).filter_by(username=data.username)
    if q.first():
        raise HTTPException(400, "The name is already in use.")
    user = User(username=data.username, role=data.role, password_hash=hash_password(data.password))

    db.add(user)
    db.commit()
    return {"user_id": user.id}

@app.post("/login")
def login(data: OUser, resp: Response, db: Session = Depends(get_db)):
    q = db.query(User).filter_by(username=data.username)
    user = q.first()
    if not user or not check_password(data.password, user.password_hash):
        raise HTTPException(401, "Incorrect data.")
    sid = secrets.token_hex(8)
    session = UserSession(id=sid, user_id=user.id)
    db.add(session)
    db.commit()
    resp.set_cookie("session_id", sid, httponly=True)
    return {"logged_in": True}

@app.post("/logout")
def logout(res: Response, session_id: str = Cookie(None), db: Session = Depends(get_db)):
    if session_id:
        db.query(UserSession).filter_by(id=session_id).delete()
        db.commit()
    res.delete_cookie("session_id")
    return {"logged_out": True}

@app.post("/add_order")
def add_order(data: OrderIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    order = Order(**data.model_dump(), user_id=user.id)
    db.add(order)
    db.commit()
    db.refresh(order)
    return order

@app.put("/orders/{order_id}", response_model=OrderOut)
def edit_order(order_id: int, data: OrderIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if not order or order.user_id != user.id:
        raise HTTPException(404, "Not Found")
    order.category = data.category
    order.city = data.city
    order.location_from = data.location_from
    order.location_to = data.location_to
    order.delivery_fee = data.delivery_fee
    order.comment = data.comment
    db.commit()
    return order


@app.delete("/orders/{order_id}", status_code=204)
def delete_order(order_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if order and order.user_id == user.id:
        db.delete(order)
        db.commit()
    return {"deleted": True}

@app.put("/pick_up_order", response_model=OrderOut)
def pick_up_order(order_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Not Found")
    picked_up = order.picked_up
    if picked_up == True:
        raise HTTPException(401, "Order is already picked up.")
    order.picked_up = True
    db.commit()
    return order

@app.get("/orders", response_model=list[OrderOut])
def order_list(db: Session = Depends(get_db)):
    return db.query(Order).all()

@app.get("/orders/city/{city}", response_model=list[OrderOut])
def get_orders_by_city(city: str, db: Session = Depends(get_db)):
    return db.query(Order).filter_by(city=city).all()

@app.get("/orders/{order_id}", response_model=OrderOut)
def get_order_by_id(order_id: int, db: Session = Depends(get_db)):
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(404, "Not Found")
    return order

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8080)