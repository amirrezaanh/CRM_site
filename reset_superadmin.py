# reset_superadmin.py
import sqlite3
import hashlib
import os

MASTER_DB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "master.db")

def reset_superadmin(username, password, full_name):
    conn = sqlite3.connect(MASTER_DB)
    cursor = conn.cursor()
    
    # پاک کردن تمام سوپر ادمین‌های قبلی
    cursor.execute("DELETE FROM super_admins")
    
    # ساخت سوپر ادمین جدید
    hashed = hashlib.sha256(password.encode()).hexdigest()
    cursor.execute(
        "INSERT INTO super_admins (username, password, full_name) VALUES (?, ?, ?)",
        (username, hashed, full_name)
    )
    
    conn.commit()
    conn.close()
    print(f"✅ سوپر ادمین جدید ساخته شد: {username} ({full_name})")

if __name__ == "__main__":
    # ⚠️ اطلاعات سوپر ادمین جدید خود را اینجا وارد کن
    reset_superadmin(
        username="amirreza",
        password="YourSecurePassword123!",
        full_name="امیررضا آناهید"
    )