# SpecPulse Hybrid

**SpecPulse Hybrid** is a single-page developer workspace built for the **#BuildHybridAI 2026** hackathon. It helps engineers draft and stress-test technical project pitches using **Firebase AI Logic hybrid inference**, transparently routing tasks between on-device Gemini Nano and cloud Gemini models with safe fallback handling.

## Key Features

- **Hybrid Routing Modes**: Switch between **Auto Hybrid** (Quick Polish favors on-device, Deep Critique uses cloud), **Local Preferred** (`InferenceMode.PREFER_ON_DEVICE`), and **Cloud Preferred** (`InferenceMode.ONLY_IN_CLOUD`).
- **Dual Spec Workflows**:
  - **Quick Polish**: Fast structural edits and tight bulleting (favors local inference when available).
  - **Deep Critique**: Thorough hackathon readiness review, hybrid architecture analysis, edge cases, and prioritized next steps (routes to cloud reasoning).
- **One-Click Sample Presets**: Pre-loaded *EdgeMed Triage* and *FieldOps Copilot* technical specs for instant testing and demos.
- **Transparent Routing & Fallback Log**: Audits every run with the Firebase `InferenceMode`, resolved route badge (`Local`, `Cloud`, or `Fallback`), engine/model used, fallback flag, local PII scrub count, latency, and exact routing rationale.
- **Local Privacy Guard**: Automatically scrubs emails, phone numbers, API keys, and bearer tokens locally in the browser before any Cloud or Fallback network call when **Redact PII before Cloud** is enabled (on-device runs keep data 100% local), with a live detection preview in the editor.
- **Real-Time Streaming & Workspace Persistence**: Streams tokens live across Firebase AI Logic (`generateContentStream`), Chrome Prompt API (`promptStreaming`), and server SSE (`/api/infer/stream`), while persisting your draft, outputs, and audit log in `localStorage` with one-click **Undo Apply**.
- **Runtime Diagnostics & One-Click Nano Download**: Inspect live Chrome Built-in AI (`LanguageModel`), Firebase AI Logic SDK status, and network state, or trigger on-device Gemini Nano download when supported.
- **Dual-Tab Comparison & `.md` Export**: Switch cleanly between **Quick Polish** and **Deep Critique** outputs and export the complete spec, critique, and routing audit log as Markdown.
- **Multi-Layer Safe Fallback Chain**:
  1. When `VITE_FIREBASE_*` config is provided, uses `firebase/ai` (`getAI` + `GoogleAIBackend` + `getGenerativeModel` with `InferenceMode`) and inspects `result.response.inferenceSource`.
  2. When Firebase Web Config is omitted, probes Chrome's built-in Prompt API (`LanguageModel`) for on-device execution when favored.
  3. If on-device inference is unavailable, unsupported, or errors, safely falls back to the server-side `POST /api/infer/stream` Express endpoint powered by `@google/genai` (`gemini-4-hydrogen` with automatic secondary failover to `gemini-3.1-flash-lite` on transient demand spikes).

## Project Structure

```
├── server.ts                      # Express server + /api/infer & /api/infer/stream Gemini cloud fallback
├── src/
│   ├── config/firebase.ts         # Firebase AI Logic init & browser on-device capability prober
│   ├── services/
│   │   ├── hybridInference.ts     # Hybrid router (Firebase AI Logic -> Prompt API -> /api/infer/stream)
│   │   ├── privacyGuard.ts        # Local client-side PII & secret redaction before cloud calls
│   │   └── prompts.ts             # Task-specific system instructions & prompt builders
│   ├── components/
│   │   ├── Header.tsx             # Title, active route badge, and routing mode selector
│   │   ├── SpecEditor.tsx         # Spec textarea, sample presets, PII toggle, and action buttons
│   │   ├── OutputPanel.tsx        # Formatted markdown output, streaming, tabs, copy/apply, export
│   │   ├── RoutingLog.tsx         # Compact Routing & Fallback Log
│   │   ├── DiagnosticsModal.tsx   # Live runtime diagnostics & Chrome Gemini Nano download modal
│   │   ├── RouteBadge.tsx         # Accessible Local / Cloud / Fallback indicator
│   │   └── MarkdownRenderer.tsx   # Safe JSX markdown renderer
│   ├── data/presets.ts            # Demo technical spec presets
│   ├── types/hybrid.ts            # Shared TypeScript interfaces
│   └── App.tsx                    # Main workspace state, persistence & layout
└── .env.example                   # Environment variable template (no hardcoded secrets)
```

## Environment Setup

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Set `GEMINI_API_KEY` in `.env` (or in your hosting platform's secret manager) for the server-side `/api/infer` cloud path.
3. *(Optional)* To route client-side calls directly through your Firebase project's **Firebase AI Logic** service, populate the `VITE_FIREBASE_*` variables in `.env` and enable the Gemini Developer API in your Firebase console.

## Development & Deployment

```bash
# Install dependencies
npm install

# Run development server (Express + Vite on port 3000)
npm run dev

# Type-check
npm run lint

# Build for production
npm run build

# Start production server
npm start
```

## Deploying to Vercel

This repository includes `vercel.json` and Vercel Serverless Functions under `api/` (`/api/health`, `/api/infer`, `/api/infer/stream`) alongside the Vite SPA.

1. Import your GitHub repository in Vercel.
2. Open **Project Settings → Environment Variables** and add `GEMINI_API_KEY` (and optional `VITE_FIREBASE_*` keys if using direct Firebase AI Logic client routing).
3. Redeploy so the `/api/*` functions pick up the environment variables.

