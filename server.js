// server.js
// -------------------- ส่วน import library ที่ต้องใช้ --------------------

// ใช้ส่งอีเมลออกจากเซิร์ฟเวอร์
const nodemailer = require("nodemailer");

// ใช้สร้าง token แบบสุ่ม (เอาไว้ทำลิงก์อนุมัติในอีเมล)
const crypto = require("crypto");

// ใช้สร้างเว็บเซิร์ฟเวอร์และกำหนด route ต่าง ๆ
const express = require("express");

// เปิดให้ domain อื่น (เช่น React ที่รันบน localhost:3000) เรียก API นี้ได้
const cors = require("cors");

// ใช้สร้างและตรวจสอบ JWT token (สำหรับ auth/login)
const jwt = require("jsonwebtoken");

// ใช้ hash และตรวจสอบรหัสผ่าน
const bcrypt = require("bcryptjs");

// โหลดตัวแปรจากไฟล์ .env มาไว้ใน process.env (เช่น JWT_SECRET, SMTP_HOST ฯลฯ)
require("dotenv").config();


// -------------------- ตั้งค่าพื้นฐานของแอป --------------------

// สร้าง instance ของ Express (คือตัวเว็บเซิร์ฟเวอร์)
const app = express();

// port ที่เซิร์ฟเวอร์จะฟังอยู่
// - ถ้ามี PORT ใน environment (เช่นตอนรันบน Render) ก็ใช้ค่านั้น
// - ถ้าไม่มี ให้ใช้ 4000 เวลา dev บนเครื่อง
const PORT = process.env.PORT || 4000;

// secret key สำหรับเซ็น JWT
// - ถ้าใน .env ไม่มี JWT_SECRET ให้ fallback เป็น "dev-secret" (ใช้เฉพาะตอน dev)
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";

// base URL ของ backend
// - ใช้ตอนสร้างลิงก์อนุมัติในอีเมล
// - ตอนรันบน Render ให้ตั้ง APP_BASE_URL เป็น https://xxx.onrender.com
const APP_BASE_URL = process.env.APP_BASE_URL || `http://localhost:${PORT}`;


// -------------------- การตั้งค่าอีเมลสำหรับอนุมัติผ่าน email --------------------

// array เก็บ token สำหรับการอนุมัติผ่านอีเมล
// แต่ละ token จะมีข้อมูล: { token, requestId, role, expiresAt, used }
const emailTokens = [];

// สร้าง transporter ของ Nodemailer จากค่าที่ตั้งใน .env
const transporter = nodemailer.createTransport({
  // host ของ SMTP (เช่น smtp.gmail.com หรือ smtp.mailtrap.io)
  host: process.env.SMTP_HOST,
  // port ของ SMTP (เช่น 587 หรือ 465)
  port: Number(process.env.SMTP_PORT) || 587,
  // ถ้าใช้ port 465 (SSL) ให้ secure = true, แต่ถ้า 587 (TLS) ให้ secure = false
  secure: Number(process.env.SMTP_PORT) === 465,
  // ข้อมูล auth สำหรับล็อกอิน SMTP
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});


// -------------------- middleware ทั่วไป --------------------

// อนุญาตให้ทุก origin เรียก API นี้ได้ (ถ้าอยากจำกัดทีหลังค่อยมาแก้)
app.use(cors());

// แปลง JSON ใน body ของ request ให้มาอยู่ใน req.body ได้เลย
app.use(express.json());


// -------------------- mock users จำลองผู้ใช้ในระบบ --------------------
// ยังไม่ใช้ DB จริง แค่เก็บใน memory เพื่อให้ flow ทำงานก่อน

const users = [
  {
    id: 1,
    name: "HR User",
    email: "hr@example.com",
    // สร้าง hash ของรหัสผ่าน "hr123" (salt rounds = 10)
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


// -------------------- mock ข้อมูลคำขออัตรา (Headcount Requests) --------------------
// ยังเก็บใน memory เหมือนเดิม (ยังไม่ใช้ฐานข้อมูล)

let headcountRequests = [
  {
    id: 1,
    positionTitle: "อาจารย์ประจำสาขาคอมพิวเตอร์ธุรกิจ", // ชื่อตำแหน่งที่ขออัตรา
    department: "คณะวิทยาการจัดการ", // หน่วยงาน/คณะ
    requestedByUserId: 2, // id ของคนที่ขอ (เช่น HEAD)
    status: "HR_REVIEW", // สถานะรวม
    // ขั้นตอนปัจจุบัน: HR -> HEAD -> RECTOR -> DONE
    currentStep: "HR",
  },
];

// ตัวนับ id สำหรับคำขอใหม่
let nextHeadcountId = 2;


// -------------------- ฟังก์ชันช่วยเกี่ยวกับอีเมลอนุมัติ --------------------

// สร้าง token สำหรับการอนุมัติผ่านอีเมล
function createEmailToken(requestId, role) {
  // สร้าง random bytes แล้วแปลงเป็น string ในรูป hex
  const token = crypto.randomBytes(24).toString("hex");

  // set วันหมดอายุ (ตรงนี้กำหนด 7 วัน)
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;

  // เก็บรายละเอียด token ไว้ใน array
  emailTokens.push({
    token,        // token ที่จะใส่ในลิงก์
    requestId,    // id ของคำขอที่เกี่ยวข้อง
    role,         // role ที่มีสิทธิ์ใช้ลิงก์นี้ (HEAD หรือ RECTOR)
    expiresAt,    // เวลา timestamp ที่ลิงก์หมดอายุ
    used: false,  // flag ว่าใช้ไปแล้วหรือยัง
  });

  // คืน token กลับไปให้คนเรียกใช้
  return token;
}

// ส่งอีเมลอนุมัติให้ role ที่กำหนด (เช่นส่งให้ HEAD หรือ RECTOR)
async function sendApprovalEmail(request, nextRole) {
  // หา user ที่มี role ตรงกับ nextRole (เช่น "HEAD")
  const recipient = users.find((u) => u.role === nextRole);
  if (!recipient) {
    console.warn("ไม่พบผู้ใช้ที่มี role:", nextRole);
    return;
  }

  // ถ้าไม่มีการ config SMTP ไว้ ก็ไม่ต้องพยายามส่ง (กัน crash)
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    console.warn("ยังไม่ได้ตั้งค่า SMTP_* ใน .env / Render, ข้ามการส่งเมล");
    return;
  }

  // สร้าง token และลิงก์อนุมัติจากอีเมล
  const token = createEmailToken(request.id, nextRole);
  const approveUrl = `${APP_BASE_URL}/email/approve/${token}`;

  // หัวข้อเมล
  const subject = `Headcount Request #${request.id} - ${request.positionTitle}`;

  // เนื้อหาของอีเมล (ใช้ HTML)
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

  // เรียก Nodemailer ส่งเมลออก
  await transporter.sendMail({
    from: `"HR System" <${process.env.SMTP_USER}>`, // ชื่อผู้ส่ง
    to: recipient.email,                            // อีเมลผู้รับ
    subject,                                        // หัวข้อ
    html,                                           // เนื้อหา HTML
  });

  console.log(
    `ส่งอีเมลขออนุมัติคำขอ #${request.id} ไปที่ ${recipient.email} (${nextRole}) แล้ว`
  );
}


// -------------------- middleware ตรวจ token (ต้อง login) --------------------

// ใช้กับ route ที่ต้องการให้ผู้ใช้ login มาก่อน
function authMiddleware(req, res, next) {
  // อ่าน header Authorization ออกมา
  const authHeader = req.headers.authorization;

  // ถ้าไม่มี header นี้ แปลว่ายังไม่ได้ login
  if (!authHeader) {
    return res.status(401).json({ message: "Missing Authorization header" });
  }

  // header จะมีรูปแบบ "Bearer <token>" → ตัดคำว่า "Bearer " ออก
  const token = authHeader.replace("Bearer ", "");

  try {
    // ตรวจสอบว่า token ถูกและยังไม่หมดอายุ
    const payload = jwt.verify(token, JWT_SECRET);
    // เก็บข้อมูล user ใส่ req.user เพื่อใช้ใน route ถัด ๆ ไป
    req.user = payload;
    // ส่งต่อให้ middleware หรือ handler ถัดไป
    next();
  } catch (err) {
    // ถ้า token ไม่ถูกต้องหรือหมดอายุแล้ว
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}


// -------------------- middleware ตรวจ role --------------------
// ใช้บอกว่า route นี้อนุญาตเฉพาะ role อะไรบ้าง

function requireRole(roles) {
  // roles = array เช่น ["HR", "HEAD"]
  return (req, res, next) => {
    // ถ้ายังไม่มี req.user (ยังไม่ได้ login) หรือ role ของ user ไม่อยู่ใน list
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden" });
    }
    // ผ่านเงื่อนไขแล้ว → ไปต่อ
    next();
  };
}


// -------------------- route ทดสอบว่าระบบยังรันอยู่ไหม --------------------

app.get("/", (req, res) => {
  // ส่งข้อความสั้น ๆ กลับไป ถ้าเห็นแปลว่า API ทำงานอยู่
  res.send("HR API is running");
});


// -------------------- route /auth/login (เข้าสู่ระบบ) --------------------

app.post("/auth/login", (req, res) => {
  // ดึง email และ password ที่ผู้ใช้ส่งมาใน body
  const { email, password } = req.body;

  // หา user ที่มี email ตรงกัน
  const user = users.find((u) => u.email === email);

  // ถ้าไม่เจอ user เลย → แจ้งว่า credentials ไม่ถูกต้อง
  if (!user) {
    return res.status(401).json({ message: "Invalid credentials" });
  }

  // ตรวจสอบว่ารหัสผ่านที่ส่งมา ตรงกับ hash ที่เก็บไว้ไหม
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


// -------------------- ดึงรายการคำขออัตราทั้งหมด --------------------
// ใช้ในหน้า Approvals เพื่อโหลด list

app.get("/api/headcount-requests", authMiddleware, (req, res) => {
  // ส่ง array ทั้งก้อนกลับไปให้ frontend
  res.json(headcountRequests);
});


// -------------------- สร้างคำขออัตราใหม่ --------------------
// ใช้เมื่อ HR/HEAD กรอกฟอร์มแล้วกด "บันทึกคำขอใหม่"

app.post(
  "/api/headcount-requests",
  authMiddleware,              // ต้อง login ก่อน
  requireRole(["HR", "HEAD"]), // เฉพาะคนที่มี role HR หรือ HEAD เท่านั้นที่สร้างได้
  (req, res) => {
    // ดึงชื่อตำแหน่งและหน่วยงานจาก body
    const { positionTitle, department } = req.body;

    // validation แบบง่าย ๆ → ห้ามว่าง
    if (!positionTitle || !department) {
      return res
        .status(400)
        .json({ message: "กรุณากรอกชื่อตำแหน่งและหน่วยงาน" });
    }

    // สร้าง object คำขอใหม่
    const newRequest = {
      id: nextHeadcountId++,          // ใช้ตัวนับ nextHeadcountId แล้ว +1
      positionTitle,                  // ชื่อตำแหน่งจากแบบฟอร์ม
      department,                     // หน่วยงานจากแบบฟอร์ม
      requestedByUserId: req.user.userId, // คนที่สร้างคำขอ = user ปัจจุบัน
      status: "HR_REVIEW",            // เริ่มจากสถานะ HR_REVIEW
      currentStep: "HR",              // ขั้นตอนแรกคือ HR
    };

    // เพิ่มคำขอใหม่เข้า array ใน memory
    headcountRequests.push(newRequest);

    // ส่งสถานะ 201 (created) + object คำขอกลับไป
    res.status(201).json(newRequest);
  }
);


// -------------------- เปลี่ยนขั้นอนุมัติ (advance step) --------------------
// HR (currentStep=HR) -> HEAD -> RECTOR -> DONE
// จุดนี้เราจะ "ผูก" กับอีเมลด้วย: ถ้า HR หรือ HEAD กดอนุมัติในระบบ จะส่งเมลหา step ถัดไปทันที

app.patch(
  "/api/headcount-requests/:id/advance",
  authMiddleware, // ต้อง login
  async (req, res) => {
    // ดึง id จาก URL แล้วแปลงเป็น number
    const id = parseInt(req.params.id, 10);

    // หาคำขอที่มี id ตรงกัน
    const request = headcountRequests.find((r) => r.id === id);

    // ถ้าไม่เจอ ให้ตอบ 404
    if (!request) {
      return res.status(404).json({ message: "ไม่พบคำขอนี้" });
    }

    // เคสที่ 1: HR อนุมัติ → ส่งต่อให้ HEAD และส่งเมลหา HEAD
    if (req.user.role === "HR" && request.currentStep === "HR") {
      request.currentStep = "HEAD";        // เปลี่ยน step เป็น HEAD
      request.status = "HEAD_REVIEW";      // สถานะรวมเป็น HEAD_REVIEW

      // ลองส่งอีเมลไปให้ HEAD ถ้า config SMTP ครบ
      try {
        await sendApprovalEmail(request, "HEAD");
      } catch (err) {
        console.error("ส่งเมลไปหา HEAD ไม่สำเร็จ:", err);
      }

      // เคสที่ 2: HEAD อนุมัติ → ส่งต่อให้ RECTOR และส่งเมลหา RECTOR
    } else if (req.user.role === "HEAD" && request.currentStep === "HEAD") {
      request.currentStep = "RECTOR";      // ต่อไปเป็นขั้นผู้บริหาร
      request.status = "RECTOR_REVIEW";    // สถานะรวมเป็น RECTOR_REVIEW

      try {
        await sendApprovalEmail(request, "RECTOR");
      } catch (err) {
        console.error("ส่งเมลไปหา RECTOR ไม่สำเร็จ:", err);
      }

      // เคสที่ 3: RECTOR อนุมัติ → จบกระบวนการ
    } else if (req.user.role === "RECTOR" && request.currentStep === "RECTOR") {
      request.currentStep = "DONE";        // ขั้นตอนจบแล้ว
      request.status = "APPROVED";         // สถานะเป็น APPROVED (อนุมัติเรียบร้อย)

      // ไม่ต้องส่งเมลต่อ เพราะ workflow จบแล้ว

      // ถ้าไม่เข้าเงื่อนไขใด ๆ ด้านบน แปลว่า role ไม่ตรงกับ step ปัจจุบัน
    } else {
      return res.status(400).json({
        message: "คุณไม่มีสิทธิ์อนุมัติในขั้นตอนนี้",
      });
    }

    // ส่ง object request ที่อัปเดตแล้วกลับไป
    res.json(request);
  }
);


// -------------------- route อนุมัติผ่านลิงก์ในอีเมล --------------------
// เมื่อผู้อนุมัติคลิกลิงก์ เช่น https://.../email/approve/<token>

app.get("/email/approve/:token", async (req, res) => {
  // อ่าน token จาก URL
  const { token } = req.params;

  // หา token ใน emailTokens
  const tokenEntry = emailTokens.find((t) => t.token === token);

  // ถ้าไม่เจอ token เลย
  if (!tokenEntry) {
    return res
      .status(400)
      .send("<h2>ลิงก์ไม่ถูกต้อง หรือถูกใช้ไปแล้ว</h2>");
  }

  // ถ้า token นี้ถูกใช้ไปแล้ว
  if (tokenEntry.used) {
    return res.status(400).send("<h2>ลิงก์นี้ถูกใช้ไปแล้ว</h2>");
  }

  // ถ้าลิงก์หมดอายุ
  if (tokenEntry.expiresAt < Date.now()) {
    return res.status(400).send("<h2>ลิงก์หมดอายุแล้ว</h2>");
  }

  // หา request ที่เกี่ยวข้องกับ token นี้
  const request = headcountRequests.find(
    (r) => r.id === tokenEntry.requestId
  );

  if (!request) {
    return res.status(404).send("<h2>ไม่พบคำขอนี้</h2>");
  }

  // ตรวจว่าขั้นตอนของคำขอ ตรงกับ role ที่ลิงก์นี้มีสิทธิ์หรือไม่
  if (request.currentStep !== tokenEntry.role) {
    return res
      .status(400)
      .send("<h2>ขั้นตอนของคำขอไม่ตรงกับสิทธิ์ของลิงก์นี้</h2>");
  }

  // ------------- กรณี HEAD คลิกลิงก์อนุมัติจากอีเมล -------------
  if (tokenEntry.role === "HEAD") {
    // HEAD อนุมัติ → ส่งต่อให้ RECTOR
    request.currentStep = "RECTOR";
    request.status = "RECTOR_REVIEW";

    // mark ว่า token นี้ใช้แล้ว
    tokenEntry.used = true;

    // ส่งเมลแจ้งให้ RECTOR อนุมัติต่อ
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

  // ------------- กรณี RECTOR คลิกลิงก์อนุมัติจากอีเมล -------------
  if (tokenEntry.role === "RECTOR") {
    // RECTOR อนุมัติ → จบ workflow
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

  // ถ้า role อื่นที่เราไม่ได้ handle
  return res.status(400).send("<h2>role ของลิงก์นี้ไม่ถูกต้อง</h2>");
});


// -------------------- เริ่มเปิดเซิร์ฟเวอร์ --------------------

app.listen(PORT, () => {
  // log ขึ้น console เพื่อเช็คว่ารันสำเร็จ
  console.log(`HR API is running on port ${PORT}`);
});
