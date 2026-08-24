# Enterprise Modular WhatsApp Automation & AI Assistant Platform

A production-grade, highly extensible WhatsApp automation platform built on **Node.js** and **Baileys**, featuring **Google Gemini Multimodal AI (Vision & Function Calling)**, **Industrial Meter OCR**, **Automated Sandbox Code Execution**, and **Resilient Multi-Tier API Fallback Architectures**.

---

## 🏗️ System Architecture

```text
├── index.js                  # Dynamic Multi-Directory Module Auto-Loader & Baileys Client
├── coba/                     # Vision & Analytics Handlers
│   ├── kwh-vision.js         # Industrial Meter OCR -> Google Sheets Ledger Integration
│   ├── tren.js               # E-Commerce Trend Intelligence & Seasonal Cron Analyzer
│   ├── quran.js / sholat.js  # Scheduled Utility Services
├── penting/                  # Core System & AI Automation Engine
│   ├── ai-otomasi.js         # Interactive AI Sandbox, Function Calling & Self-Upgrading Module Compiler
│   └── utils.js              # Identity Guard (RBAC) & Global Helper Suite
├── tugas/                    # Background Cron Workers & Operations
│   ├── rekap-grup.js         # RAM-Buffered Chat Logger & Circuit-Breaker AI Summarizer
│   ├── jadwal-grup.js        # Automated Scheduled Broadcasting
│   └── keuangan.js           # Smart Transaction Logger
└── .gitignore                # Credential, Session, and Local DB Isolation

