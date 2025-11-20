import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import { AuthProvider } from "./AuthContext";     // 1 ดึง AuthProvider มาใช้

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    {/* 2 ครอบ App ด้วย AuthProvider เพื่อให้ใช้ useAuth ได้ทุกหน้า */}
    <AuthProvider>
      <App />
    </AuthProvider>
  </React.StrictMode>
);
