// src/pages/Login.js
import React, { useState } from "react";                // 1 ใช้ useState เก็บค่า email/password
import { useNavigate } from "react-router-dom";         // 2 ใช้ navigate เพื่อ redirect หลัง login
import { useAuth } from "../AuthContext";               // 3 ใช้ context เพื่อเรียก login()

function Login() {
  const [email, setEmail] = useState("");               // 4 email input
  const [password, setPassword] = useState("");         // 5 password input
  const [error, setError] = useState("");               // 6 เก็บข้อความ error ถ้า login fail
  const [loading, setLoading] = useState(false);        // 7 state กันกดซ้ำระหว่างส่ง request

  const auth = useAuth();                               // 8 ดึง context (user, login, logout ฯลฯ)
  const navigate = useNavigate();                       // 9 ใช้เปลี่ยนหน้า

  // 10 ฟังก์ชันส่งฟอร์ม login
  const handleSubmit = async (e) => {
    e.preventDefault();                                 // 11 กันไม่ให้ form reload หน้า
    setError("");                                       // 12 ล้าง error เดิม
    setLoading(true);                                   // 13 ตั้ง loading = true

    try {
      const res = await fetch("http://localhost:4000/auth/login", {
        method: "POST",                                 // 14 ส่งแบบ POST
        headers: {
          "Content-Type": "application/json",           // 15 บอกว่าข้อมูลเป็น JSON
        },
        body: JSON.stringify({ email, password }),      // 16 ส่ง email/password ไป backend
      });

      if (!res.ok) {                                    // 17 ถ้า status code ไม่ใช่ 2xx
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "เข้าสู่ระบบไม่สำเร็จ");
      }

      const data = await res.json();                    // 18 อ่าน JSON (token + user)
      auth.login(data.user, data.token);                // 19 เก็บ user+token ลง context + localStorage
      navigate("/approvals");                           // 20 พาไปหน้า approvals ทันทีหลัง login
    } catch (err) {
      setError(err.message);                            // 21 แสดงข้อความ error บนหน้าเว็บ
    } finally {
      setLoading(false);                                // 22 ปิด loading ไม่ว่าผลเป็นอะไร
    }
  };

  return (                                              // 23 UI ของหน้า Login
    <div className="login-page">
      <div className="login-card">
        <h1>เข้าสู่ระบบ HR Portal</h1>
        <p>กรอกอีเมลและรหัสผ่านเพื่อเข้าสู่ระบบ</p>

        {error && <div className="error-box">{error}</div>} {/* 24 ถ้ามี error แสดงกล่องสีแดง */}

        <form onSubmit={handleSubmit} className="login-form">
          <label>
            อีเมล
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}  // 25 อัปเดต state email
              placeholder="เช่น hr@example.com"
              required
            />
          </label>

          <label>
            รหัสผ่าน
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)} // 26 อัปเดต state password
              placeholder="รหัสผ่าน"
              required
            />
          </label>

          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}            {/* 27 เปลี่ยนข้อความตอน loading */}
          </button>
        </form>

        <div style={{ marginTop: 16, fontSize: 14 }}>
          <p>ทดสอบผู้ใช้:</p>
          <ul>
            <li>HR: hr@example.com / hr123</li>
            <li>หัวหน้า: head@example.com / head123</li>
            <li>ผู้บริหาร: rector@example.com / rector123</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export default Login;

