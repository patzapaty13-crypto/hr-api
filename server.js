// server.js

// 1) import library ที่ต้องใช้
const express = require("express");     // ใช้สร้างเว็บเซิร์ฟเวอร์และกำหนด route
const cors = require("cors");           // เปิดให้ domain อื่น (เช่น React) เรียก API ได้
const jwt = require("jsonwebtoken");    // ใช้สร้างและตรวจสอบ JWT token
const bcrypt = require("bcryptjs");     // ใช้ hash และตรวจรหัสผ่าน
require("dotenv").config();             // โหลดตัวแปรจากไฟล์ .env มาอยู่ใน process.env

// 2) ตั้งค่าพื้นฐานของแอป
const app = express();                  // สร้าง instance ของ Express (คือตัวเซิร์ฟเวอร์)
const PORT = process.env.PORT || 4000;  // ใช้ PORT จาก .env ถ้าไม่มีก็ใช้ 4000
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret"; // ถ้าไม่มีใน .env ให้ใช้ dev-secret (แค่ตอนพัฒนา)

// 3) ติดตั้ง middleware ทั่วไป
app.use(cors());                        // ให้ทุก origin (เช่น http://localhost:3000) เรียก API นี้ได้
app.use(express.json());                // แปลง JSON ใน body (req.body) ให้ใช้ได้โดยอัตโนมัติ

// 4) mock users จำลองผู้ใช้ในระบบ (ตอนนี้ยังไม่ต่อ DB)
const users = [
  {
    id: 1,
    name: "HR User",
    email: "hr@example.com",
    passwordHash: bcrypt.hashSync("hr123", 10),  // hash รหัสผ่าน "hr123" ด้วย bcrypt (round = 10)
    role: "HR",                                  // สิทธิ์ = HR
  },
  {
    id: 2,
    name: "Head of Dept",
    email: "head@example.com",
    passwordHash: bcrypt.hashSync("head123", 10),
    role: "HEAD",                                // สิทธิ์ = หัวหน้าหน่วยงาน
  },
  {
    id: 3,
    name: "Rector",
    email: "rector@example.com",
    passwordHash: bcrypt.hashSync("rector123", 10),
    role: "RECTOR",                              // สิทธิ์ = ผู้บริหาร
  },
];

// 5) mock ข้อมูลคำขออัตรา (Headcount Requests)
//   - ยังเก็บใน memory ธรรมดา (ไม่ใช้ DB) เพื่อให้ flow ทำงานก่อน
let headcountRequests = [
  {
    id: 1,
    positionTitle: "อาจารย์ประจำสาขาคอมพิวเตอร์ธุรกิจ", // ชื่อตำแหน่งที่ขออัตรา
    department: "คณะวิทยาการจัดการ",                       // หน่วยงาน/คณะ
    requestedByUserId: 2,                                    // id ของคนที่ขอ (เช่น HEAD)
    status: "HR_REVIEW",                                     // สถานะรวม
    currentStep: "HR",                                       // ขั้นตอนปัจจุบัน: HR -> HEAD -> RECTOR -> DONE
  },
];

let nextHeadcountId = 2;                                     // ใช้เพิ่ม id เวลาสร้างคำขอใหม่

// 6) middleware ตรวจ token (ใช้กับ route ที่ต้อง login ก่อน)
function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;              // ดึง header Authorization ออกมา

  if (!authHeader) {
    // ถ้าไม่มี header นี้ แปลว่ายังไม่ login
    return res.status(401).json({ message: "Missing Authorization header" });
  }

  // ตัวอย่าง header จะเป็น "Bearer <token>"
  const token = authHeader.replace("Bearer ", "");           // ตัดคำว่า "Bearer " ออกให้เหลือแต่ token จริง

  try {
    const payload = jwt.verify(token, JWT_SECRET);           // ตรวจว่า token ถูกเซ็นและยังไม่หมดอายุ
    req.user = payload;                                      // เก็บข้อมูล user (จาก payload) ไว้ที่ req.user
    next();                                                  // ไปทำ middleware ถัดไป หรือ handler ของ route นั้น
  } catch (err) {
    // ถ้า token ผิดหรือหมดอายุ
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

// 7) middleware ตรวจ role ว่ามีสิทธิ์เข้า route นี้ไหม
function requireRole(roles) {
  // roles = array เช่น ["HR", "HEAD"]
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      // ถ้าไม่มี user (ไม่ login) หรือ role ไม่อยู่ในรายการที่อนุญาต
      return res.status(403).json({ message: "Forbidden" }); // ห้ามเข้า
    }
    next(); // ผ่าน -> ไปต่อ
  };
}

// 8) route ทดสอบว่าระบบยังรันอยู่ไหม
app.get("/", (req, res) => {
  res.send("HR API is running");
});

// 9) route สำหรับ login
app.post("/auth/login", (req, res) => {
  const { email, password } = req.body;                  // ดึง email และ password จาก body

  const user = users.find((u) => u.email === email);     // หา user ที่มี email ตรงกัน
  if (!user) {
    // ไม่เจอ user ในระบบ
    return res.status(401).json({ message: "Invalid credentials" });
  }

  const isPasswordValid = bcrypt.compareSync(password, user.passwordHash); // ตรวจรหัสผ่าน
  if (!isPasswordValid) {
    // ถ้ารหัสผ่านไม่ตรง
    return res.status(401).json({ message: "Invalid credentials" });
  }

  // เตรียม payload ที่จะใส่ใน token
  const payload = {
    userId: user.id,
    name: user.name,
    role: user.role,
    email: user.email,
  };

  // สร้าง token อายุ 8 ชั่วโมง
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: "8h" });

  // ส่ง token + ข้อมูล user (ไม่รวม passwordHash) กลับไปให้ frontend
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      role: user.role,
      email: user.email,
    },
  });
});

// 10) ดึงรายการคำขออัตราทั้งหมด (ต้อง login ก่อน)
app.get("/api/headcount-requests", authMiddleware, (req, res) => {
  res.json(headcountRequests);                           // ส่ง array ทั้งก้อนกลับไป
});

// 11) สร้างคำขออัตราใหม่ (เฉพาะ HR และ HEAD)
app.post(
  "/api/headcount-requests",
  authMiddleware,                                        // ต้อง login
  requireRole(["HR", "HEAD"]),                           // ต้องเป็น HR หรือ HEAD
  (req, res) => {
    const { positionTitle, department } = req.body;      // ดึงข้อมูลจาก request body

    if (!positionTitle || !department) {
      // validation แบบง่าย: ห้ามปล่อยว่าง
      return res
        .status(400)
        .json({ message: "กรุณากรอกชื่อตำแหน่งและหน่วยงาน" });
    }

    const newRequest = {
      id: nextHeadcountId++,                             // ใช้ตัวนับ nextHeadcountId แล้ว +1
      positionTitle,
      department,
      requestedByUserId: req.user.userId,                // คนที่สร้างคำขอ = user ปัจจุบัน
      status: "HR_REVIEW",                               // เริ่มจาก HR ตรวจสอบก่อน
      currentStep: "HR",
    };

    headcountRequests.push(newRequest);                  // เพิ่มเข้า array ใน memory
    res.status(201).json(newRequest);                    // ส่งกลับไปให้ frontend
  }
);

// 12) เปลี่ยนขั้นอนุมัติ (advance step)
// HR (currentStep=HR) -> HEAD -> RECTOR -> APPROVED
app.patch(
  "/api/headcount-requests/:id/advance",
  authMiddleware,                                        // ต้อง login
  (req, res) => {
    const id = parseInt(req.params.id, 10);              // ดึง id จาก URL แล้วแปลงเป็น number
    const request = headcountRequests.find((r) => r.id === id); // หาคำขอที่มี id ตรงกัน

    if (!request) {
      return res.status(404).json({ message: "ไม่พบคำขอนี้" });
    }

    // ตรวจ logic ตาม role + ขั้นตอน
    if (req.user.role === "HR" && request.currentStep === "HR") {
      // ถ้าเป็น HR และโจทย์ปัจจุบันอยู่ขั้น HR
      request.currentStep = "HEAD";                      // ส่งต่อไปขั้นหัวหน้า
      request.status = "HEAD_REVIEW";
    } else if (req.user.role === "HEAD" && request.currentStep === "HEAD") {
      // ถ้าเป็น HEAD และอยู่ขั้น HEAD
      request.currentStep = "RECTOR";                    // ส่งต่อไปขั้นผู้บริหาร
      request.status = "RECTOR_REVIEW";
    } else if (req.user.role === "RECTOR" && request.currentStep === "RECTOR") {
      // ถ้าเป็น RECTOR และอยู่ขั้น RECTOR
      request.currentStep = "DONE";                      // ขั้นตอนจบ
      request.status = "APPROVED";                       // อนุมัติเรียบร้อย
    } else {
      // ถ้า role/step ไม่ตรง logic ข้างบน
      return res.status(400).json({
        message: "คุณไม่มีสิทธิ์อนุมัติในขั้นตอนนี้",
      });
    }

    res.json(request);                                   // ส่งคำขอที่ถูกอัปเดตแล้วกลับไป
  }
);

// 13) เริ่มเปิดเซิร์ฟเวอร์
const port = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`HR API is running on port ${PORT}`);
});
