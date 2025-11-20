// src/App.js
import React from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  NavLink,
  Navigate,                         // 1 เพิ่ม Navigate ใช้ redirect เวลาไม่ login
} from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import Positions from "./pages/Positions";
import Approvals from "./pages/Approvals";         // 2 เดี๋ยวเราจะสร้างไฟล์นี้
import Login from "./pages/Login";                 // 3 หน้า login
import "./App.css";
import { useAuth } from "./AuthContext";           // 4 ใช้ auth เช็ค login

// 5 component ช่วยกันหน้าให้เฉพาะคน login เท่านั้น
function RequireAuth({ children }) {
  const { user, loading } = useAuth();             // 6 ดึง user + loading จาก context

  if (loading) {                                   // 7 ถ้า auth ยัง load ไม่เสร็จ
    return <div>กำลังตรวจสอบสถานะการเข้าสู่ระบบ...</div>;
  }

  if (!user) {                                     // 8 ถ้าไม่มี user แปลว่ายังไม่ได้ login
    return <Navigate to="/login" replace />;       // 9 redirect ไปหน้า login
  }

  return children;                                 // 10 ถ้า login แล้ว แสดง children ตามปกติ
}

function App() {
  const { user, logout } = useAuth();              // 11 ดึง user + logout ไว้ใช้ในเมนูขวาบน

  return (
    <Router>
      <div className="app-layout">
        {/* 12 แสดง sidebar เฉพาะตอน user login แล้ว */}
        {user && (
          <aside className="sidebar">
            <h2 className="logo">HR Portal</h2>
            <nav className="nav">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  "nav-link" + (isActive ? " active" : "")
                }
              >
                Dashboard
              </NavLink>

              <NavLink
                to="/positions"
                className={({ isActive }) =>
                  "nav-link" + (isActive ? " active" : "")
                }
              >
                Positions (ตำแหน่งงาน)
              </NavLink>

              <NavLink
                to="/approvals"
                className={({ isActive }) =>
                  "nav-link" + (isActive ? " active" : "")
                }
              >
                Approvals (คำขออัตรา)
              </NavLink>
            </nav>

            {/* 13 ปุ่ม logout ด้านล่าง sidebar */}
            <div style={{ marginTop: "auto", fontSize: 14 }}>
              <p style={{ marginBottom: 8 }}>เข้าสู่ระบบเป็น: {user.name}</p>
              <button className="btn-danger" onClick={logout}>
                ออกจากระบบ
              </button>
            </div>
          </aside>
        )}

        <main className="content">
          <Routes>
            {/* 14 หน้า login เข้าถึงได้แม้ยังไม่ login */}
            <Route path="/login" element={<Login />} />

            {/* 15 หน้าอื่นต้อง wrap ด้วย RequireAuth */}
            <Route
              path="/"
              element={
                <RequireAuth>
                  <Dashboard />
                </RequireAuth>
              }
            />
            <Route
              path="/positions"
              element={
                <RequireAuth>
                  <Positions />
                </RequireAuth>
              }
            />
            <Route
              path="/approvals"
              element={
                <RequireAuth>
                  <Approvals />
                </RequireAuth>
              }
            />

            {/* 16 path ที่ไม่ตรงอะไรเลยให้ redirect ไป / */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
