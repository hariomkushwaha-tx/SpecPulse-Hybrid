export interface SpecPreset {
  id: string;
  label: string;
  summary: string;
  content: string;
}

export const SPEC_PRESETS: SpecPreset[] = [
  {
    id: "edgemed-triage",
    label: "EdgeMed Triage",
    summary: "Offline-first clinic intake + cloud specialist escalation",
    content: `# EdgeMed Triage — Hybrid Clinical Intake Assistant

## Problem
Rural outpatient clinics face intermittent cellular backhaul while nurses still need fast intake note structuring and red-flag symptom checks during triage.

## Proposed Architecture
- Client PWA built with React + TypeScript and IndexedDB local queue.
- Hybrid AI layer via Firebase AI Logic:
  - Local path (PREFER_ON_DEVICE / Gemini Nano): Normalize free-text intake notes, extract vital signs, and mask patient names before any network call.
  - Cloud path (IN_CLOUD / Gemini): Run differential red-flag analysis and multi-drug interaction checks only after PHI redaction and when connectivity is healthy.

## Failure & Privacy Requirements
- Escalation Desk Contact: triage-ops@ruralclinic.example (555-019-4820)
- Patient identifiers must never leave the device unredacted.
- If on-device inference fails or model download is incomplete, defer cloud escalation until manual nurse confirmation or fall back to rule-based vital thresholds offline.

## Hackathon Demo Goal
Show instant offline intake formatting on-device, then trigger a redacted cloud interaction check.`,
  },
  {
    id: "offline-fieldops",
    label: "FieldOps Copilot",
    summary: "Substation inspection copilot with hybrid diagnostics",
    content: `# FieldOps Copilot — Hybrid Grid Inspection Workspace

## Problem
Utility field technicians inspect remote substations with spotty LTE coverage. They log messy voice-to-text observations and need immediate checklist formatting offline, plus deeper root-cause diagnostics when back in range.

## Proposed Architecture
- Browser-first inspection pad using Firebase AI Logic hybrid routing.
- Quick Local Tasks (PREFER_ON_DEVICE): Clean up raw technician dictations into standardized NERC inspection bullets and tag severity locally with sub-second latency.
- Deep Cloud Tasks (ONLY_IN_CLOUD): Cross-reference transformer thermal anomalies against historical maintenance manuals and generate an engineering work order.

## Constraints
- Must degrade gracefully when Chrome Built-in AI (Gemini Nano) is unavailable on older ruggedized laptops.
- Every generated work order must log whether it ran on-device or fell back to cloud for audit compliance.`,
  },
];
