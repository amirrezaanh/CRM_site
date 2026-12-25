from fastapi import HTTPException
from database import get_connection

def get_subtree_ids(user_id):
    conn = get_connection(); cur = conn.cursor()
    cur.execute("""WITH RECURSIVE sub AS (
            SELECT id FROM users WHERE id = ?
            UNION ALL SELECT u.id FROM users u JOIN sub s ON u.parent_id = s.id
        ) SELECT id FROM sub""", (user_id,))
    ids = [r['id'] for r in cur.fetchall()]; conn.close(); return ids

def build_scope(current_user):
    if current_user.get('role') == 'admin': return None
    ids = get_subtree_ids(current_user['id'])
    conn = get_connection(); cur = conn.cursor()
    ph = ",".join("?" * len(ids))
    usernames = [r['username'] for r in cur.execute(f"SELECT username FROM users WHERE id IN ({ph})", ids)]
    customer_ids = []
    if usernames:
        ph2 = ",".join("?" * len(usernames))
        customer_ids = [r['id'] for r in cur.execute(f"SELECT id FROM customers WHERE representative IN ({ph2})", usernames)]
    conn.close()
    return {'user_ids': ids, 'usernames': usernames, 'customer_ids': customer_ids}

def sql_in(values):
    values = list(values or [])
    if not values: return "NULL", []
    return ",".join("?" * len(values)), values

def validate_parent(role, parent_id, exclude_user_id=None):
    if role == 'admin': return None
    if not parent_id: raise HTTPException(400, "انتخاب بالاسری الزامی است")
    conn = get_connection(); cur = conn.cursor()
    cur.execute("SELECT id, role FROM users WHERE id = ?", (parent_id,))
    p = cur.fetchone(); conn.close()
    if not p: raise HTTPException(400, "بالاسری یافت نشد")
    if dict(p)['role'] != ('admin' if role == 'manager' else 'manager'):
        raise HTTPException(400, "بالاسری با نقش کاربر هم‌خوانی ندارد")
    if exclude_user_id is not None and (parent_id == exclude_user_id or parent_id in get_subtree_ids(exclude_user_id)):
        raise HTTPException(400, "بالاسری نمی‌تواند خود کاربر یا زیردست او باشد")
    return parent_id

def can_manage_user(current_user, target_id):
    if current_user.get('role') == 'admin': return True
    return target_id != current_user['id'] and target_id in get_subtree_ids(current_user['id'])

def check_customer(scope, customer):
    if scope is not None and customer and customer.get('representative') not in scope['usernames']:
        raise HTTPException(403, "شما به این مشتری دسترسی ندارید")

def check_customer_id(scope, customer_id):
    if scope is not None and customer_id not in scope['customer_ids']:
        raise HTTPException(403, "شما به این مشتری دسترسی ندارید")