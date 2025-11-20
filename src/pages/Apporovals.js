// src/pages/Approvals.js
import React, { useEffect, useState } from "react";     // 1 ใช้ state + effect
import { useAuth } from "../AuthContext";               // 2 ใช้ auth ดู role + token

function Approvals() {
  const { user, token } = useAuth();                    // 3 ดึง user (name, role) + token สำหรับเรียก API
  const [requests, setRequests] = useState([]);         // 4 เก็บ list คำขออัตรา
  const [loading, setLoading] = useState(true);         // 5 loading ตอนโหลดข้อมูล
  const [error, setError] = useState("");               // 6 เก็บ error ถ้ามี

  const [form, setForm] = useState({                    // 7 ฟอร์มสำหรับสร้างคำขอใหม่
    positionTitle: "",
    department: "",
  });

  // 8 โหลดคำขออัตราจาก backend ตอนหน้า Approvals เปิดครั้งแรก
  useEffect(() => {
    async function fetchRequests() {
      try {
        setError("");
        setLoading(true);
        const res = await fetch("http://localhost:4000/api/headcount-requests", {
          headers: {
            Authorization: `Bearer ${token}`,           // 9 แนบ token ใน header
          },
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.message || "โหลดคำขออัตราไม่สำเร็จ");
        }

        const data = await res.json();
        setRequests(data);                              // 10 เก็บ list ลง state
      } catch (err) {
        setError(err.message);                          // 11 แสดง error ถ้ามี
      } finally {
        setLoading(false);                              // 12 ปิด loading
      }
    }

    if (token) {                                       // 13 มี token แล้วค่อยโหลด
      fetchRequests();
    }
  }, [token]);                                         // 14 ถ้า token เปลี่ยน โหลดใหม่

  // 15 อัปเดตฟอร์มเมื่อพิมพ์ใน input
  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // 16 สร้างคำขออัตราใหม่ (HR หรือ HEAD เท่านั้น)
  const handleCreateRequest = async (e) => {
    e.preventDefault();

    if (!form.positionTitle.trim() || !form.department.trim()) {
      alert("กรุณากรอกชื่อตำแหน่งและหน่วยงานให้ครบ");
      return;
    }

    try {
      setError("");
      const res = await fetch("http://localhost:4000/api/headcount-requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          positionTitle: form.positionTitle.trim(),
          department: form.department.trim(),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "ไม่สามารถสร้างคำขอใหม่ได้");
      }

      const newRequest = await res.json();
      setRequests((prev) => [...prev, newRequest]);   // 17 เพิ่มคำขอใหม่เข้า list
      setForm({ positionTitle: "", department: "" }); // 18 เคลียร์ฟอร์ม
    } catch (err) {
      setError(err.message);
    }
  };

  // 19 ฟังก์ชันกดอนุมัติ/เลื่อนขั้น
  const handleAdvance = async (id) => {
    try {
      setError("");
      const res = await fetch(
        `http://localhost:4000/api/headcount-requests/${id}/advance`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "ไม่สามารถเปลี่ยนขั้นตอนได้");
      }

      const updated = await res.json();

      // 20 อัปเดตรายการใน state ให้เป็นของใหม่
      setRequests((prev) =>
        prev.map((r) => (r.id === updated.id ? updated : r))
      );
    } catch (err) {
      setError(err.message);
    }
  };

  // 21 helper แสดงข้อความไทยให้เข้าใจง่ายตาม status
  function getStatusLabel(req) {
    switch (req.status) {
      case "HR_REVIEW":
        return "รอ HR ตรวจสอบ";
      case "HEAD_REVIEW":
        return "รอหัวหน้าหน่วยงานอนุมัติ";
      case "RECTOR_REVIEW":
        return "รอผู้บริหารอนุมัติ";
      case "APPROVED":
        return "อนุมัติเรียบร้อย";
      default:
        return req.status;
    }
  }

  // 22 เช็คว่า user ตอนนี้กดอนุมัติได้ไหม (ตาม role + step)
  function canAdvance(req) {
    if (req.status === "APPROVED") return false;       // 23 ถ้าอนุมัติแล้ว ห้ามกดเพิ่ม
    if (user.role === "HR" && req.currentStep === "HR") return true;
    if (user.role === "HEAD" && req.currentStep === "HEAD") return true;
    if (user.role === "RECTOR" && req.currentStep === "RECTOR") return true;
    return false;
  }

  return (
    <div>
      <h1>Headcount Requests (คำขออัตรา)</h1>
      <p>
        หน้านี้ใช้สำหรับดูและอนุมัติคำขออัตรา โดยมีขั้นตอน: HR → หัวหน้าหน่วยงาน → ผู้บริหาร
      </p>

      {error && <div className="error-box">{error}</div>}
      {loading && <div>กำลังโหลดรายการคำขอ...</div>}

      {/* 24 ตารางคำขอ */}
      {!loading && (
        <table className="table">
          <thead>
            <tr>
              <th>รหัส</th>
              <th>ชื่อตำแหน่ง</th>
              <th>หน่วยงาน</th>
              <th>ขั้นตอนปัจจุบัน</th>
              <th>สถานะ</th>
              <th>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((req) => (
              <tr key={req.id}>
                <td>{req.id}</td>
                <td>{req.positionTitle}</td>
                <td>{req.department}</td>
                <td>{req.currentStep}</td>
                <td>{getStatusLabel(req)}</td>
                <td>
                  {canAdvance(req) ? (
                    <button
                      className="btn-primary small"
                      onClick={() => handleAdvance(req.id)}
                    >
                      อนุมัติและส่งต่อ
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: "#6b7280" }}>
                      ไม่มีสิทธิ์ในขั้นนี้
                    </span>
                  )}
                </td>
              </tr>
            ))}
            {requests.length === 0 && (
              <tr>
                <td colSpan="6" style={{ textAlign: "center" }}>
                  ยังไม่มีคำขออัตรา
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}

      {/* 25 ฟอร์มสร้างคำขอใหม่ */}
      {(user.role === "HR" || user.role === "HEAD") && (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>ขออนุมัติส่งสำนักงานบุคคล(อัตราใหม่/อัตราทดเเทน)</h3>
          <form className="form-grid" onSubmit={handleCreateRequest}>
            <input
              type="text"
              name="positionTitle"
              placeholder="ชื่อตำแหน่ง"
              value={form.positionTitle}
              onChange={handleFormChange}
            />
            <input
              type="text"
              name="department"
              placeholder="หน่วยงาน/คณะ"
              value={form.department}
              onChange={handleFormChange}
            />
            <button type="submit" className="btn-primary">
              บันทึกคำขอ
            </button>
          </form>
        </div>
      )}

      {user.role === "RECTOR" && (
        <p style={{ marginTop: 16, fontSize: 14 }}>
          *ผู้บริหาร (RECTOR) เห็นเฉพาะคำขอที่มาถึงขั้นตอนของตนแล้ว และสามารถกด “อนุมัติและส่งต่อ” เพื่อจบขั้นตอน
        </p>
      )}
    </div>
  );
}

export default Approvals;
