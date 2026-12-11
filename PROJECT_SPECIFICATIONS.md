# Growth99 Central Hub: Project Intelligence & Operational Specifications

## 1. Executive Summary
The **Growth99 Central Hub (Core SST)** is an enterprise-grade centralized management and security ecosystem designed to govern high-scale WordPress infrastructure. It integrates real-time security telemetry, multi-model AI intelligence, and a unified authentication layer to ensure secure, streamlined operations for the Growth99 engineering and support teams.

---

## 2. Technical Infrastructure Status

### 🖥️ Frontend (Client Layer)
- **Tech Stack**: React 18, TypeScript, Vite, Tailwind CSS.
- **Design Language**: "Cyber-Premium" (Dark mode by default, glassmorphism, high-fidelity micro-animations).
- **Core Components**: 
  - `DashboardLayout`: Unified navigation and real-time system clock/telemetry.
  - `AuthContext`: Robust state management for session persistence and magic-link generation.
  - `AICenter`: Multi-mode chat interface communicating with central LLMs.

### ⚙️ Backend (Intelligence Layer)
- **Tech Stack**: Node.js, Express.js.
- **Security Engine**: Custom Middleware with:
  - **Geo-Restriction**: Access limited exclusively to US and India (plus Philippines for authorized users).
  - **VPN Blocking**: Real-time detection of anonymized proxies and hosting providers.
  - **Local-Trust Bypass**: Zero-latency bypass for 127.0.0.1/local development to prevent connection bottlenecks.
- **AI Gateway**: Unified API for **Google Gemini 1.5/2.5**, **DeepSeek V3**, and **OpenAI GPT-3.5**.

### 🗄️ Database (Persistence Layer)
- **Engine**: MySQL 8.0+ (InnoDB).
- **Relational Schema**:
  - `users`: Managed identities with role-based access (Super Admin, Admin, User).
  - `teams`: Organizational units with identity colors and lead credentials.
  - `sites`: Controlled WordPress assets with Identity Hub connectivity.
  - `login_logs`: Comprehensive audit trail with risk-scoring.
  - `security_alerts`: AI-flagged critical events.

---

## 3. Operational Feature Walkthrough

### 🔒 Centralized Authentication System (CAS)
- **Mechanism**: Email OTP-based secure login.
- **Reliability**: Dual-layer verification (Frontend Local Storage + Backend DB check).
- **Debug Mode**: Dedicated bypass code for rapid testing without email delays.

### 🤖 AI Intelligence Hub
- **Gemini Core**: Primary model for WordPress security audits and code optimization.
- **DeepSeek V3**: Secondary high-performance model for complex reasoning.
- **Real-time Diagnostics**: One-click "Test Sync" to verify AI availability.

### 📊 Security Monitoring Dashboard
- **Regional Impact Hub**: Visual distribution of traffic (US vs. India).
- **Risk Scoring**: Automated calculation of site risk (0-100%) based on failed login attempts.
- **Threat Feed**: Real-time streaming of blocked IPs and suspicious activities.

---

## 4. Current Stability & Maintenance Report (Feb 2026)

| Component | Status | Detail |
| :--- | :--- | :--- |
| **Database Sync** | ✅ OPTIMIZED | Manual dashboard changes are now permanent and protected from resets. |
| **API Connectivity** | ✅ RESOLVED | Fixed "Failed to fetch" errors by optimizing middleware path detection. |
| **Local Performance** | ✅ HIGH | Integrated IPv4/IPv6 binding and immediate local-trust bypass. |
| **AI Services** | ✅ ACTIVE | Gemini 2.5 Flash integrated with fallback to Gemini Pro. |

---

## 5. Deployment & Launch Instructions

### Phase 1: Preparation
1. Ensure MySQL is running on port `3306`.
2. Verify `.env` contains valid `GEMINI_API_KEY` and `DB_PASSWORD`.

### Phase 2: Backend Deployment
```powershell
cd backend
npm install
npm run dev
```
*Wait for: "🚀 Server running on: http://localhost:3000"*

### Phase 3: Frontend Launch
```powershell
# In root directory
npm install
npm run dev
```
*Wait for: "VITE vX.X.X  ready in X ms"*

---

## 6. Development Philosophy
*"Security is not a feature; it is the foundation."*
The SST Core is built to be resilient, respecting human overrides (Database) while maintaining a strict automated security perimeter (Geo-fence).

---
**Document Status**: Final Version 2.4  
**Classification**: Growth99 Internal / Authorized Personnel Only
