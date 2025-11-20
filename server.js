// server.js
// =================== ส่วน import library ที่จำเป็น ===================

// ใช้ส่งอีเมลออกจากเซิร์ฟเวอร์
const nodemailer = require("nodemailer");

// ใช้สร้างค่า token แบบสุ่มเอาไปฝังในลิงก์อีเมล
const crypto = require("crypto");

// ใช้สร้างเว็บเซิร์ฟเวอร์ HTTP และกำหนด route ต่าง ๆ
const express = require("express");

// เปิดให้เว็บอื่น (เช่น React ที่รันบนพอร์ต 3000) เรียก API นี้ได้
const cors = require("cors");

// ใช้สร้าง/ตรวจสอบ JWT token สำหรับระบบ login
const jwt = require("jsonwebtoken");

// ใช้ hash และตรวจรหัสผ่าน
const bcrypt = require("bcryptjs");

// โหลดค่าตัวแปรจากไฟล์ .env เข้า process.env (เช่น JWT_SECRET, SMTP_HOST ฯลฯ)
require("dotenv").config();


// =================== ตั้งค่าพื้นฐานของแอป ===================

// สร้าง instance ของ Express (ตัวนี้คือ web server ของเรา)
const app = express();

// PORT ที่เซิร์ฟเวอร์จะใช้ฟัง request
// - บน Render จะส่งค่า PORT ผ่าน environment มาให้
// - ตอน dev บนเครื่อง ถ้าไม่มีก็ใช้ 4000
const PORT = process.env.PORT || 4000;

// secret key สำหรับเซ็น JWT token
// - ถ้าใน .env ไม่มี JWT_SECRET → ใช้ "dev-secret" เฉพาะตอน dev
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";

// base URL ของ backend เอาไว้สร้างลิงก์ในอีเมล
// - บนเครื่อง: http://localhost:4000
// - บน Render: https://hr-api-1.onrender.com (ตั้งใน ENV APP_BASE_URL)
const APP_BASE_URL = process.env.APP_BASE_URL || `http://localhost:${PORT}`;


// =================== การตั้งค่าอีเมล / email approval ===================

// array เก็บ token สำหรับอนุมัติผ่านอีเมล
// รูปแบบแต่ละตัว: { token, requestId, role, expiresAt, used }
const emailTokens = [];

// สร้าง Nodemailer transporter สำหรับส่งเมล
const transporter = nodemailer.createTransport({
  // host ของ SMTP เช่น smtp.gmail.com หรือ smtp.mailtrap.io
  host: process.env.SMTP_HOST,
  // port ของ SMTP เช่น 587 (TLS) หรือ 465 (SSL)
  port: Number(process.env.SMTP_PORT) || 587,
  // ถ้าใช้ 465 ให้ secure = true, ถ้า port อื่นให้ false
  secure: Number(process.env.SMTP_PORT) === 465,
  // ข้อมูลล็อกอินเข้า SMTP
  auth: {
    user: process.env.SMTP_USER, // อีเมลผู้ส่ง
    pass: process.env.SMTP_PASS, // รหัสผ่านหรือ app password
  },
});


// =================== middleware ทั่วไป (ใช้ทุก request) ===================

// อนุญาตให้ทุก origin เรียก API นี้ได้ (เช่น React localhost:3000)
app.use(cors());

// ให้ Express แปลง JSON body ให้กลายเป็น object ใน req.body ให้อัตโนมัติ
app.use(express.json());


// =================== mock users (จำลองผู้ใช้) ===================
// ตอนนี้ยังไม่ใช้ฐานข้อมูล เก็บไว้ใน memory ให้ระบบทำงานได้ก่อน

const users = [
  {
    id: 1,
    name: "HR User",
    email: "hr@example.com",
    // Hash ของรหัสผ่าน "hr123" (รันทุกครั้งที่ start server แต่โอเคใช้ทดสอบ)
    passwordHash: bcrypt.hashSync("hr123", 10),
    role: "HR", // สิทธิ์ = HR
  },
  {
    id: 2,
    name: "Head of Dept",
    email: "head@example.com",
    passwordHash: bcrypt.hashSync("head123", 10),
    role: "HEAD", // สิทธิ์ = หัวหน้าหน่วยงาน
  },
  {
    id: 3,
    name: "Rector",
    email: "rector@example.com",
    passwordHash: bcrypt.hashSync("rector123", 10),
    role: "RECTOR", // สิทธิ์ = ผู้บริหาร
  },
];


// =================== mock headcount requests (คำขออัตรา) ===================

// ข้อมูลคำขอตัวอย่าง เริ่มต้นมี 1 รายการ
let headcountRequests = [
  {
    id: 1,
    positionTitle: "อาจารย์ประจำสาขาคอมพิวเตอร์ธุรกิจ", // ชื่อตำแหน่ง
    department: "คณะวิทยาการจัดการ",                       // หน่วยงาน/คณะ
    requestedByUserId: 2,                                    // ใครเป็นคนขอ (HEAD)
    status: "HR_REVIEW",                                     // สถานะรวม
    currentStep: "HR",                                       // ขั้นตอน: HR -> HEAD -> RECTOR -> DONE
  },
];

// ตัวนับ id คำขอใหม่
let nextHeadcountId = 2;


// =================== ฟังก์ชันช่วยสำหรับ email approval ===================

// สร้าง token สำหรับอนุมัติผ่านอีเมลและเก็บไว้ใน memory
function createEmailToken(requestId, role) {
  // random 24 bytes แล้วแปลงเป็น string hex (ยาว ๆ เดายาก)
  const token = crypto.randomBytes(24).toString("hex");

  // กำหนดวันหมดอายุ (ที่นี่ตั้งเป็น 7 วัน)
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;

  // เก็บข้อมูล token ไว้ใช้ทีหลังตอนมีคนคลิกลิงก์ในเมล
  emailTokens.push({
    token,        // token ที่ฝังใน URL
    requestId,    // id ของคำขอที่เกี่ยวข้อง
    role,         // สิทธิ์ของลิงก์นี้ (HEAD หรือ RECTOR)
    expiresAt,    // timestamp ที่หมดอายุ
    used: false,  // ยังไม่ถูกใช้
  });

  // คืน token ไปให้คนเรียกใช้
  return token;
}

// ส่งอีเมลให้ผู้ที่ต้องอนุมัติในขั้นต่อไป (HEAD หรือ RECTOR)
async function sendApprovalEmail(request, nextRole) {
  // หา user ที่มี role ตรงกับ nextRole เช่น "HEAD"
  const recipient = users.find((u) => u.role === nextRole);
  if (!recipient) {
    console.warn("ไม่พบผู้ใช้ที่มี role:", nextRole);
    return;
  }

  // ถ้าไม่ได้ตั้งค่า SMTP_* ใน .env ให้ข้ามการส่งเมล (กัน crash)
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    console.warn("ยังไม่ได้ config SMTP_* → ข้ามการส่งอีเมล");
    return;
  }

  // สร้าง token สำหรับอนุมัติ และ URL ที่จะใส่ในอีเมล
  const token = createEmailToken(request.id, nextRole);
  const approveUrl = `${APP_BASE_URL}/email/approve/${token}`;

  // หัวข้อเมล
  const subject = `Headcount Request #${request.id} - ${request.positionTitle}`;

  // เนื้อหาเมล (HTML)
  const html = `
    <p>มีคำขออัตราใหม่รอการอนุมัติ</p>
    <ul>
      <li><b>รหัสคำขอ:</b> ${request.id}</li>
      <li><b>ชื่อตำแหน่ง:</b> ${request.positionTitle}</li>
      <li><b>หน่วยงาน:</b> ${request.department}</li>
      <li><b>ขั้นตอนปัจจุบัน:</b> ${request.currentStep}</li>
    </ul>
    <p>หากต้องการอนุมัติและส่งต่อขั้นตอน โปรดคลิกลิงก์นี้:</p>
    <p>
      <a href="${approveUrl}"
         style="padding:10px 16px;background:#2563eb;color:#fff;border-radius:6px;text-decoration:none;">
        อนุมัติคำขอนี้
      </a>
    </p>
    <p>หมายเหตุ: ลิงก์นี้ใช้ได้ครั้งเดียวและจะหมดอายุใน 7 วัน</p>
  `;

  // เรียก Nodemailer ส่งอีเมล
  await transporter.sendMail({
    from: `"HR System" <${process.env.SMTP_USER}>`, // from address
    to: recipient.email,                            // อีเมลผู้รับ
    subject,
    html,
  });

  console.log(
    `ส่งอีเมลขออนุมัติคำขอ #${request.id} ไปที่ ${recipient.email} (${nextRole}) แล้ว`
  );
}


// =================== middleware ตรวจ token (ต้อง login) ===================

function authMiddleware(req, res, next) {
  // อ่าน header Authorization
  const authHeader = req.headers.authorization;

  // ถ้าไม่มี header นี้ แปลว่ายังไม่ login
  if (!authHeader) {
    return res.status(401).json({ message: "Missing Authorization header" });
  }

  // header จะเป็นรูป "Bearer <token>" → ตัดคำว่า Bearer ออก
  const token = authHeader.replace("Bearer ", "");

  try {
    // ตรวจ token ด้วย JWT_SECRET
    const payload = jwt.verify(token, JWT_SECRET);
    // เก็บข้อมูล user จาก token ใส่ req.user
    req.user = payload;
    // ส่งต่อไป handler ถัดไป
    next();
  } catch (err) {
    // ถ้า token ผิด/หมดอายุ → ให้ 401
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}


// =================== middleware ตรวจ role ===================
// ใช้กับ route ที่ต้องการจำกัดสิทธิ์เฉพาะ role บางประเภท

function requireRole(roles) {
  // roles เป็น array เช่น ["HR", "HEAD"]
  return (req, res, next) => {
    // ถ้ายังไม่มี req.user หรือ role ของ user ไม่อยู่ใน list
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden" });
    }
    // ผ่าน → ไปต่อ
    next();
  };
}


// =================== route ทดสอบว่าระบบยังรันอยู่ไหม ===================

app.get("/", (req, res) => {
  // ถ้าเปิด / แล้วเห็นข้อความนี้ แปลว่า API ทำงานอยู่
  res.send("HR API is running");
});


// =================== route login: POST /auth/login ===================

app.post("/auth/login", (req, res) => {
  // ดึง email / password จาก body
  const { email, password } = req.body;

  // หา user จาก email
  const user = users.find((u) => u.email === email);
  if (!user) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  // ตรวจสอบรหัสผ่าน
  const isPasswordValid = bcrypt.compareSync(password, user.passwordHash);
  if (!isPasswordValid) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  // payload ที่จะใส่ใน JWT
  const payload = {
    userId: user.id,
    name: user.name,
    role: user.role,
    email: user.email,
  };

  // สร้าง token อายุ 8 ชั่วโมง
  const token = jwt.sign(payload, JWT_SECRET, { expiresIn: "8h" });

  // ส่ง token + ข้อมูล user กลับไป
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


// =================== ดึงรายการคำขอทั้งหมด ===================

app.get("/api/headcount-requests", authMiddleware, (req, res) => {
  // ส่ง array headcountRequests ทั้งก้อนกลับไป
  res.json(headcountRequests);
});


// =================== สร้างคำขอใหม่ (HR / HEAD) ===================
// เมื่อ HR/HEAD กรอกฟอร์มแล้วกด "บันทึกคำขอใหม่"

app.post(
  "/api/headcount-requests",
  authMiddleware,              // ต้อง login
  requireRole(["HR", "HEAD"]), // เฉพาะ HR และ HEAD
  async (req, res) => {        // ใช้ async เพราะจะ await sendApprovalEmail
    const { positionTitle, department } = req.body;

    // validation แบบง่าย ๆ
    if (!positionTitle || !department) {
      return res
        .status(400)
        .json({ message: "กรุณากรอกชื่อตำแหน่งและหน่วยงาน" });
    }

    // สร้าง object คำขอใหม่
    const newRequest = {
      id: nextHeadcountId++,
      positionTitle,
      department,
      requestedByUserId: req.user.userId,
      status: "HR_REVIEW",
      currentStep: "HR",
    };

    // เก็บคำขอใหม่ไว้ใน memory
    headcountRequests.push(newRequest);

    // ส่งอีเมลให้ HEAD อนุมัติจากเมลได้เลย
    try {
      await sendApprovalEmail(newRequest, "HEAD");
    } catch (err) {
      console.error("ส่งอีเมลตอนสร้างคำขอใหม่ไม่สำเร็จ:", err);
    }

    // ส่งกลับไปให้ frontend
    res.status(201).json(newRequest);
  }
);


// =================== เปลี่ยนขั้นอนุมัติ (advance step) ===================
// HR (currentStep=HR) → HEAD → RECTOR → DONE

app.patch(
  "/api/headcount-requests/:id/advance",
  authMiddleware,
  async (req, res) => {
    // อ่าน id จาก URL
    const id = parseInt(req.params.id, 10);

    // หา request ตาม id
    const request = headcountRequests.find((r) => r.id === id);

    if (!request) {
      return res.status(404).json({ message: "ไม่พบคำขอนี้" });
    }

    // เคส 1: HR อนุมัติในระบบ
    if (req.user.role === "HR" && request.currentStep === "HR") {
      request.currentStep = "HEAD";
      request.status = "HEAD_REVIEW";

      // ส่งเมลให้ HEAD อนุมัติ (อีกที) หรือใช้กรณีไม่ได้ใช้ตอน create
      try {
        await sendApprovalEmail(request, "HEAD");
      } catch (err) {
        console.error("ส่งอีเมลไปหา HEAD ไม่สำเร็จ:", err);
      }

    // เคส 2: HEAD อนุมัติในระบบ
    } else if (req.user.role === "HEAD" && request.currentStep === "HEAD") {
      request.currentStep = "RECTOR";
      request.status = "RECTOR_REVIEW";

      // ส่งเมลให้ RECTOR อนุมัติ
      try {
        await sendApprovalEmail(request, "RECTOR");
      } catch (err) {
        console.error("ส่งอีเมลไปหา RECTOR ไม่สำเร็จ:", err);
      }

    // เคส 3: RECTOR อนุมัติในระบบ
    } else if (req.user.role === "RECTOR" && request.currentStep === "RECTOR") {
      request.currentStep = "DONE";
      request.status = "APPROVED";

      // จบ flow ไม่ต้องส่งเมลต่อแล้ว

    // ถ้า role / step ไม่ตรงตาม logic
    } else {
      return res.status(400).json({
        message: "คุณไม่มีสิทธิ์อนุมัติในขั้นตอนนี้",
      });
    }

    // ส่ง request ที่อัปเดตแล้วกลับไป
    res.json(request);
  }
);


// =================== อนุมัติผ่านลิงก์ในอีเมล ===================
// เมื่อผู้อนุมัติคลิก URL เช่น /email/approve/<token>

app.get("/email/approve/:token", async (req, res) => {
  const { token } = req.params;

  // หา token ใน emailTokens
  const tokenEntry = emailTokens.find((t) => t.token === token);

  if (!tokenEntry) {
    return res
      .status(400)
      .send("<h2>ลิงก์ไม่ถูกต้อง หรือถูกใช้ไปแล้ว</h2>");
  }

  if (tokenEntry.used) {
    return res.status(400).send("<h2>ลิงก์นี้ถูกใช้ไปแล้ว</h2>");
  }

  if (tokenEntry.expiresAt < Date.now()) {
    return res.status(400).send("<h2>ลิงก์หมดอายุแล้ว</h2>");
  }

  // หา request ที่ token นั้นผูกอยู่
  const request = headcountRequests.find(
    (r) => r.id === tokenEntry.requestId
  );

  if (!request) {
    return res.status(404).send("<h2>ไม่พบคำขอนี้</h2>");
  }

  // ตรวจว่า step ปัจจุบันตรงกับ role ของ token หรือไม่
  if (request.currentStep !== tokenEntry.role) {
    return res
      .status(400)
      .send("<h2>ขั้นตอนของคำขอไม่ตรงกับสิทธิ์ของลิงก์นี้</h2>");
  }

  // กรณี HEAD คลิกจากอีเมล
  if (tokenEntry.role === "HEAD") {
    request.currentStep = "RECTOR";
    request.status = "RECTOR_REVIEW";
    tokenEntry.used = true;

    // ส่งเมลให้ RECTOR ต่อ
    try {
      await sendApprovalEmail(request, "RECTOR");
    } catch (err) {
      console.error("ส่งเมลจากลิงก์ HEAD → RECTOR ไม่สำเร็จ:", err);
    }

    return res.send(`
      <h2>อนุมัติคำขอ #${request.id} สำเร็จแล้ว ✅</h2>
      <p>คำขอนี้ถูกส่งต่อให้ผู้บริหาร (RECTOR) ตรวจสอบต่อแล้ว</p>
    `);
  }

  // กรณี RECTOR คลิกจากอีเมล
  if (tokenEntry.role === "RECTOR") {
    request.currentStep = "DONE";
    request.status = "APPROVED";
    tokenEntry.used = true;

    return res.send(`
      <h2>อนุมัติคำขอ #${request.id} สำเร็จเรียบร้อย ✅</h2>
      <p>ชื่อตำแหน่ง: ${request.positionTitle}</p>
      <p>หน่วยงาน: ${request.department}</p>
      <p>สถานะปัจจุบัน: ${request.status}</p>
    `);
  }

  // ถ้า role แปลก ๆ
  return res.status(400).send("<h2>role ของลิงก์นี้ไม่ถูกต้อง</h2>");
});


// =================== เริ่มเปิดเซิร์ฟเวอร์ ===================

app.listen(PORT, () => {
  console.log(`HR API is running on port ${PORT}`);
});
