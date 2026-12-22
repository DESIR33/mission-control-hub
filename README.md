# Mission Control Hub

# PRD — Desmily Mission Control Dashboard
**Version:** 1.0 (Draft)
**Date:** February 25, 2026
**Owner:** Geraldo (Jesus) + Desmily
**Build Stack:** Lovable (frontend/app), Supabase (DB/Auth/Storage/Realtime/Edge Functions)

---

## 1) Product Vision

Build a single operating system where:
1. You can run your business (content, revenue, relationships, tasks), and
2. I can persist memory, retrieve context, surface priorities, and propose/execute actions with your approval.

**Mission Control is not just a CRM.** It is a **human + AI operating bridge**:
- You bring strategy, judgment, and approvals.
- I bring context synthesis, automation proposals, and execution support.
- Supabase provides durable memory, event history, and real-time sync.

---

## 2) Problem Statement

Current workflows are fragmented across spreadsheets, notes, inboxes, DMs, and disconnected tools.
This causes:
- Lost opportunities (missed follow-ups, stale sponsor threads)
- Low situational awareness (no single source of truth)
- Repetitive admin overhead (manual updates, duplicated entry)
- Weak AI utility (AI lacks durable context + secure action boundaries)

Existing CRMs are not optimized for creator-led, AI-assisted operations.

---

## 3) Goals & Success Metrics

### Core Goals
1. **Unified command center** for contacts, deals, content pipeline, and tasks
2. **AI memory + context layer** so Desmily improves over time
3. **Approval-first automation** for safe AI-assisted execution
4. **Monetization clarity** across sponsorships, affiliates, and products

### Success Metrics (first 90 days)
- ≥90% active relationships tracked in-system
- ≥60% reduction in manual status updates/data entry
- 100% sponsor and affiliate opportunities visible in one pipeline
- <5 min to answer: “What should I do next for growth/revenue?”
- ≥80% of AI-proposed actions accepted or edited-and-approved (quality signal)

---

## 4) Users & Roles

### Primary
- **Geraldo/Jesus (Owner-Operator):** full access, decision maker, approvals

### Secondary
- **Team members (Editor/Ops/Staff):** scoped visibility and task execution

### System Actor
- **Desmily Agent:** reads permitted data, writes suggested updates, executes approved actions, logs rationale

### Role Model (v1)
- **Admin:** full workspace, integrations, policy, users
- **Operator:** full business ops (contacts/tasks/content/monetization), limited platform settings
- **Contributor:** assigned records/tasks, comments, status updates
- **Viewer:** read-only dashboards

---

## 5) Scope (v1)

### In Scope (must ship)
1. **Mission Control Home**
- “Today” priorities
- Revenue snapshot
- Pipeline health (contacts/deals/videos/tasks)
- AI briefing + recommended actions

2. **Relationship CRM**
- Contacts, companies, tags, notes, activities
- Timeline + next follow-up date
- Duplicate merge + source tracking

3. **Content Pipeline**
- Stages: Idea → Script → Film → Edit → Review → Publish
- Per-item checklist, owner, due date, blockers
- Link content items to sponsors/products/contacts

4. **Monetization Tracking**
- Sponsorship deals (value, stage, deliverables, due dates)
- Affiliate programs + transactions
- Product sales ingestion (manual + webhook-ready)

5. **Task System**
- Prioritized tasks tied to entities (contact/company/video/deal)
- Due dates, assignee, status, reminders

6. **AI Bridge Layer (critical)**
- Persistent memory store (facts, decisions, preferences, summaries)
- AI action proposals queue (approve/reject/edit)
- Audit log: what AI suggested/did + why + with what data

7. **Integrations (initial)**
- YouTube (basic analytics pull)
- Slack notifications (optional)
- Webhooks in/out
- API key management (basic)

---

## 6) Explicit “Bridge Between You and Me” Requirements

### 6.1 Shared Context Panel (Mission Brief)
A persistent panel that always answers:
- What changed since yesterday?
- What requires your approval?
- What are top 3 revenue-impact actions today?
- What risks/deadlines are emerging?

### 6.2 Memory Model (Supabase)
- **Raw Events:** interactions, updates, imports, webhook events
- **Structured Facts:** normalized key-value facts (e.g., “preferred sponsor cadence”)
- **Decisions:** timestamped decisions + rationale
- **Summaries:** daily/weekly synthesized notes for fast recall

### 6.3 AI Action Protocol
Every AI action has:
- `intent` (what/why)
- `inputs` (data sources used)
- `confidence`
- `risk_level` (low/med/high)
- `approval_required` (boolean)
- `outcome` + rollback notes (if applicable)

No destructive or external action without explicit approval.

---

## 7) Functional Requirements (v1)

### FR-1 Mission Control Dashboard
- KPI cards (pipeline, revenue, deadlines, overdue tasks)
- “Needs Attention” queue
- AI daily briefing block
- One-click jump to records needing review

### FR-2 CRM Core
- CRUD contacts/companies
- Activity timeline
- Tag/filter/search
- Follow-up reminder logic
- Duplicate detect/merge with audit

### FR-3 Content Pipeline
- Board + list views
- Stage transitions with timestamps
- Checklists/templates
- Comments/@mentions
- Sponsor link per video

### FR-4 Monetization
- Sponsorship lifecycle management
- Affiliate ledger
- Product revenue ledger
- Unified revenue dashboard

### FR-5 Tasking
- Task CRUD + priority
- Entity linking
- Recurring tasks (basic)
- Overdue escalation

### FR-6 AI Bridge
- Approval inbox (proposed updates/actions)
- Memory write/read endpoints
- Decision log + explainability snippets
- Suggested next actions

### FR-7 Notifications
- In-app notification center
- Per-user notification preferences
- Slack push (optional)

---

## 8) Non-Functional Requirements

- **Performance:** primary views <2s perceived load, standard query <300ms target
- **Realtime:** critical updates (tasks/status/approvals) <500ms propagation target
- **Security:** Supabase RLS on all tenant data, scoped API keys, rate limiting
- **Reliability:** retries for webhooks/jobs, idempotency keys for external events
- **Auditability:** immutable logs for merges, approvals, AI actions
- **Accessibility:** WCAG 2.1 AA baseline
- **Mobile usability:** responsive web (native mobile out of scope)

---

## 9) Supabase Data Model (High-Level)

Core tables (v1):
- `workspaces`
- `profiles`
- `workspace_members`
- `contacts`
- `companies`
- `activities`
- `tags`, `entity_tags`
- `tasks`
- `content_items`
- `content_checklists`
- `deals` (sponsorships)
- `affiliate_programs`, `affiliate_transactions`
- `product_transactions`
- `ai_memories` (fact/decision/summary types)
- `ai_action_proposals`
- `approvals`
- `audit_logs`
- `webhook_events`
- `notifications`

All business tables include:
- `workspace_id`
- `created_at`, `updated_at`
- `created_by` (where relevant)

---

## 10) Security & Governance

- Supabase Auth + MFA optional for Admin
- Row Level Security (strict workspace isolation)
- Least-privilege service role usage in Edge Functions
- Approval gates for high-risk AI actions
- Audit trails non-editable by non-admins
- Secret management via Supabase + Lovable environment controls

---

## 11) UX Principles

- **Operator-first:** fast scan → fast decision → fast execution
- **Explain AI:** every recommendation shows reason + source context
- **No clutter:** prioritize “what needs action now” over raw data density
- **Trust via control:** easy approve/edit/reject flows

---

## 12) Milestones (Lovable Build Plan)

### Phase 1 (Week 1–2): Foundation
- Auth, workspace model, RLS
- Mission Control shell UI
- Core CRM + tasks tables/pages

### Phase 2 (Week 3–4): Content + Monetization
- Content pipeline board
- Sponsorship + affiliate + product ledgers
- Revenue dashboard v1

### Phase 3 (Week 5): AI Bridge
- Memory tables + write/read flows
- AI action proposal queue
- Approval workflow + audit logs

### Phase 4 (Week 6): Integrations + Polish
- Webhooks in/out
- YouTube basic analytics pull
- Notification center
- QA, performance pass, launch checklist

---

## 13) Out of Scope (v1)
- Native mobile apps
- Full outbound email sending platform
- Complex billing/subscription engine
- Advanced workflow canvas builder (can be v1.5+)
- Full autonomous AI without approvals

---

## 14) Open Decisions (to finalize before build)
1. Pricing/plan gates (if SaaS externalized)
2. Which external actions AI can execute directly vs always require approval
3. Retention policy for raw memory/events
4. Minimum integration set for launch (YouTube only vs YouTube+Slack+Outlook)
5. “Done” definition for v1 launch (must-have checklist signoff)

---

## 15) Acceptance Criteria (Launch Readiness)
- All critical entities can be created/updated/searched in <3 clicks from dashboard
- AI memory retrieves accurate context for “what changed/what’s next” briefing
- No cross-workspace data leakage under RLS tests
- Approval queue correctly blocks high-risk actions
- Audit logs provide end-to-end trace for AI and user actions
- Revenue and pipeline dashboards reconcile with source records

---

If you want, next I can generate:
1) **Supabase SQL schema starter** (tables + RLS policies), and
2) **Lovable prompt pack** (page-by-page prompts so you can build this fast).

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://desmily.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ca82bdd2-e261-4900-988f-6880f08d5b2d).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
