// src/AuthContext.js
import React, { createContext, useContext, useState, useEffect } from "react"; // 1 import hook ที่ใช้ทำ context

// 2 สร้าง context เปล่า ๆ ไว้ก่อน
const AuthContext = createContext(null);

// 3 component ที่เอาไว้ครอบทั้งแอป เพื่อให้ลูกใช้ useAuth ได้
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);              // 4 เก็บข้อมูล user (id, name, role, email)
  const [token, setToken] = useState(null);            // 5 เก็บ JWT token สำหรับเรียก backend
  const [loading, setLoading] = useState(true);        // 6 loading state ตอนเริ่มแอป

  // 7 ตอน component นี้ mount ครั้งแรก ลองอ่าน auth จาก localStorage
  useEffect(() => {
    const stored = localStorage.getItem("auth");       // 8 ลองดึงข้อมูลจาก localStorage
    if (stored) {
      try {
        const parsed = JSON.parse(stored);             // 9 แปลง string เป็น object
        setUser(parsed.user);                          // 10 ตั้งค่า user จากที่เคย login
        setToken(parsed.token);                        // 11 ตั้งค่า token
      } catch (e) {
        console.error("Failed to parse auth from storage", e); // 12 ถ้า parse error log ไว้
      }
    }
    setLoading(false);                                 // 13 โหลดเสร็จแล้ว
  }, []);

  // 14 ฟังก์ชัน login เรียกหลังจาก login สำเร็จ
  function login(newUser, newToken) {
    setUser(newUser);                                  // 15 อัปเดต user ใน state
    setToken(newToken);                                // 16 อัปเดต token
    localStorage.setItem(                              // 17 เก็บลง localStorage เผื่อเปิดหน้าใหม่/รีเฟรชแล้วไม่หลุด
      "auth",
      JSON.stringify({ user: newUser, token: newToken })
    );
  }

  // 18 ฟังก์ชัน logout
  function logout() {
    setUser(null);                                     // 19 ล้าง user
    setToken(null);                                    // 20 ล้าง token
    localStorage.removeItem("auth");                   // 21 ลบจาก localStorage
  }

  // 22 เตรียม value ที่จะส่งให้ลูกใช้
  const value = {
    user,
    token,
    loading,
    login,
    logout,
  };

  // 23 คืน provider ที่ห่อ children ทั้งหมด
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// 24 hook สะดวก ๆ ให้ component อื่นเรียกใช้ auth ได้ง่าย
export function useAuth() {
  return useContext(AuthContext);
}
