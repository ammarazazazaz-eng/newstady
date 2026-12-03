# STUDYMATE — AI-Powered Social Learning & Virtual Study Platform

STUDYMATE is a full-stack social learning platform built with React, TypeScript, Vite, Tailwind CSS, Framer Motion, Express, WebSockets, WebRTC, Firebase Authentication, Cloud Firestore, and Gemini AI.

## Features
- **Authentication & Student Profiles**: Google Sign-In, Email/Password registration, Email Verification gate, Password Reset, and customizable student profiles with privacy controls.
- **Virtual Study Rooms & Synchronized Pomodoro**: Public and private rooms with live WebSocket + Firestore synchronized Pomodoro focus/break timers, shared study resources, room chat, and room leaderboards.
- **WebRTC Voice, Video & Screen Sharing**: Peer-to-peer audio/video calls, microphone selection, speaking indicators, and screen sharing using STUN/TURN configuration.
- **Server-Validated Gamification & Leaderboards**: Anti-cheat study session verification (`/api/sessions/start` & `/api/sessions/claim`), XP levels, badge unlocks, daily missions, and global/country/region/university/friends leaderboards.
- **Social Network & Messaging**: "Find Your Study Partner" with country/university/language/schedule/timezone filters, friend requests, and real-time direct/group chat with replies, edits, reactions, attachments, typing indicators, and read receipts.
- **AI Study Assistant & Smart Planner**: Step-by-step concept tutoring, math proofs, code debugging, PDF/image/text upload analysis, MCQ quizzes, flashcards, smart session generator, and PDF notes export (`jspdf`).
- **Productivity Analytics & Calendar**: Interactive charts computed from verified Firestore study sessions, PDF report export, study calendar with conflict detection and `.ics` export.
- **Responsive Design & Motion System**: Mobile-first layout tested across `360px` to `1920px+` with collapsible desktop sidebar, compact tablet icon rail, mobile drawer + bottom navigation, keyboard-aware chat threads, and `MotionConfig` supporting OS and user-toggled `reducedMotion`.
- **Multilingual & RTL Architecture**: English, Arabic (full RTL with `Cairo`/`Tajawal`), and French interfaces using CSS logical properties (`padding-inline`, `margin-inline`, `text-align: start`) and Light/Dark/System themes.

## Installation & Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and fill in your server secrets:
   ```bash
   cp .env.example .env
   ```
   - `GEMINI_API_KEY`: Server-side Gemini API key (never exposed to browser code).
   - `REWARD_SIGNING_SECRET`: Optional HMAC secret for server-validated study rewards.
   - `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`: Optional TURN relay credentials for restrictive NATs.
3. **Firebase Configuration**:
   - Client web config lives in `firebase-applet-config.json`.
   - Firestore security rules live in `firestore.rules` (lint with `npx eslint firestore.rules`).
   - In Firebase Console → **Authentication → Sign-in method**, ensure **Google** and **Email/Password** are enabled.
4. **Run development server** (Express + Vite + WebSocket on port `3000`):
   ```bash
   npm run dev
   ```
5. **Type-check & build for production**:
   ```bash
   npm run lint
   npm run build
   npm start
   ```

## Pushing to GitHub

1. Initialize Git (if not already initialized) and verify no `.env` file is staged:
   ```bash
   git init -b main
   git status
   ```
2. Commit and push to your GitHub repository:
   ```bash
   git add .
   git commit -m "feat: responsive UI, RTL design tokens, animations, and GitHub Pages CI"
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```

## Deployment Options

### Option A — Full-Stack Hosting (Recommended for AI + WebSockets)
Deploy `npm run build && npm start` on **Google Cloud Run**, **Render**, or **Railway** with `GEMINI_API_KEY` set in server environment secrets so `/api/ai/*`, `/api/sessions/*`, `/api/webrtc/ice-servers`, and `/ws` run on the same origin.

### Option B — GitHub Pages via GitHub Actions (Static Frontend)
This repository includes `.github/workflows/deploy.yml`, which automatically detects the repository base path (e.g. `/newstady/` for project sites or `/` for `*.github.io` user sites), builds `dist/` with `dist/404.html` SPA fallback, and publishes on every push to `main`:
1. Push the repository to the `main` branch on GitHub.
2. Open **Settings → Pages** and set **Source** to **GitHub Actions** (do **not** use *Deploy from a branch*, as branch root serves unbuilt `index.html` referencing `/src/main.tsx` -> 404).
3. *(Optional for AI & WebSockets on GitHub Pages)* Deploy `server.ts` on Cloud Run / Render / Railway and add a repository variable `VITE_API_BASE_URL` (e.g. `https://your-backend.example.com`) under **Settings → Secrets and variables → Actions → Variables**.
4. In Firebase Console → **Authentication → Settings → Authorized domains**, add `<your-username>.github.io`.

