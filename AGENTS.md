# AGENTS.md — Boletos.la Backend Publicidad & Totems

> Guidelines, deployment architecture, branching strategy, and specialized skills for Autonomous AI Agents working on `boletos-la-backend-publicidad`.

---

## 1. Project Overview & Role
* **Repository**: `boletos-la/boletos-la-backend-publicidad`
* **Role**: Microservice for advertising campaigns, banner management, digital totems in bus terminals (Asunción, CDE, Encarnación), and terminal screen sync.
* **Tech Stack**: Node.js, Express, MySQL (RDS Lightsail `publicidad`), Docker (`docker-compose.yml`), Postman gen.

---

## 2. Production Deployment & Branch Strategy

### 2.1. Production Target
* **Active Production Branch**: `main`
* **Hosting**: AWS Lightsail (`Boletos_N8N_WhatsApp` / Docker container @ `44.201.44.213:3000`)
* **Database**: AWS Lightsail RDS MySQL (`ls-5a5730dd2931d900bf6066eb089ab83876172175.cs9gyyc0moxd.us-east-1.rds.amazonaws.com`)
* **Live Port**: 3000 (`boletos_backend`)

### 2.2. Strict Branching Convention
AI Agents and developers **MUST NOT** push directly to `main`. All work must be isolated into feature branches:

| Branch Pattern | Usage | Base Branch | Example |
| :--- | :--- | :--- | :--- |
| `feature/totem-<desc>` | Totem screen sync, QR ad campaigns | `main` | `feature/totem-qr-campaign-terminal` |
| `feature/ads-<desc>` | Advertising schedule & asset distribution | `main` | `feature/ads-schedule-rotator` |
| `fix/<scope>-<desc>` | High priority bugfixes | `main` | `fix/publicidad-db-reconnect` |

### 2.3. Development Workflow
```bash
git checkout main
git pull origin main
git checkout -b feature/<branch-name>
# Implement changes, verify syntax
node -c src/server.js
git add .
git commit -m "feat(<scope>): <description>"
```

---

## 3. Specialized Skills Catalog (`.agents/skills/`)
The following curated Antigravity skills are active in `.agents/skills/` for this repository:
* `clean-code`: Clean modular code.
* `backend-dev-guidelines`: Express controller and service architecture.
* `database-design`: Ad impression tracking, totem heartbeats.
* `sql-optimization-patterns`: High frequency query optimizations.
* `systematic-debugging`: Debugging connection timeouts and schema errors.
* `api-patterns`: RESTful endpoints for totems and web banners.
* `api-security-best-practices`: Protection of upload endpoints and totem authentication tokens.

---

## 4. Key Verification & Run Commands
* **Start**: `npm start` (`node src/server.js`)
* **Dev**: `npm run dev` (`nodemon src/server.js`)
* **Postman Docs**: `npm run postman:gen`

---

## 5. Agent Rules & Handoff Protocol
* Ensure terminal ad campaigns properly sync with physical totems (agency BO1 in Delta Bus).
* Update `.agents/<agent_id>/handoff.md` after work.
