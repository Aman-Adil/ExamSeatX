# ExamSeatX — VJCET Exam Seating & Hall Management System

Built for **Viswajyothi College of Engineering and Technology (VJCET)** with separate portals for the **Exam Cell Office**, **Department HODs & Teachers**, and **Students (Zero-Login Seat Finder)**.

## Portals
- **Exam Cell Office:** `/office/login` — manage KTU departments & HODs, rooms, students, conflict groups, 2-seater seating, PDFs, and publishing.
- **Faculty & HOD Portal:** `/faculty/login` — phone-friendly portal where **HODs** add teachers & classrooms, assign teachers within their department, check suitability/details, and **teachers** verify rooms & unequal-row bench layouts.
- **Student Seat Finder:** `/lookup` — zero-login mobile pass card & mini bench map via notice board QR.

## Tech Stack
- **Frontend:** React (Vite) + Tailwind CSS + Lucide React + Recharts + SheetJS (`xlsx`)
- **Backend:** Node.js + Express (REST API)
- **Database:** PostgreSQL (`pg` + numbered SQL migrations)
- **Auth:** JWT + Role-Based Access Control (`ADMIN`, `HOD`, `FACULTY`) + bcrypt
- **Exports & QR:** `pdfkit` + `qrcode`

## Quick Setup (For Teammates)

1. **Install dependencies:**
   ```powershell
   npm run install:all
   ```
2. **Copy env file & set your PostgreSQL `DATABASE_URL`:**
   ```powershell
   Copy-Item server\.env.example server\.env
   ```
   *(On Windows dev laptop, you can also use `.\scripts\local-pg.ps1 start` if using the local port `5433` cluster.)*
3. **Migrate & seed sample data:**
   ```powershell
   npm run db:migrate
   npm run db:seed
   ```
4. **Run API + Frontend (two terminals):**
   ```powershell
   npm run dev:server   # http://localhost:5000
   npm run dev:client   # http://localhost:5173
   ```

## Demo Logins (Seeded)
| Portal | Role | Email | Password |
| :--- | :--- | :--- | :--- |
| Office | Exam Cell Admin | `admin@vjcet.ac.in` | `Admin@123` |
| Faculty / HOD | IT HOD (Ms. Jesline) | `jesline.it@vjcet.ac.in` | `Hod@123` |
| Faculty / HOD | IT Teacher (Ms. Anitha) | `anitha.it@vjcet.ac.in` | `Faculty@123` |
| Student Lookup | Register No | `VJC23IT001` | Code: `VJC2026` |

## Daily Team Git Workflow
```powershell
git pull origin main
# make your changes
git add .
git commit -m "Describe what you changed"
git push origin main
```

## Tests & Build
```powershell
node --test server/src/services/seatingEngine/__tests__/engine.test.js
npm run build
```
