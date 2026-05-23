## Goal

Give the chat agent the ability to create and update Tasks, Contacts, Companies, and Reports automatically, and to create/update/delete Skills, Memories, and Agent Profiles. Deletes on the four CRM-style entities always require a proposal you approve in the UI.

## What gets built

### 1. `hermes-proxy` — agent tools via Responses API

Add a `tools` array to the `/v1/responses` call and a tool-dispatch loop. All writes execute server-side using the caller-scoped Supabase client (RLS-enforced).

**Auto-execute tools (writes):**
- `task_create`, `task_update`
- `contact_create`, `contact_update`
- `company_create`, `company_update`
- `weekly_report_create`, `weekly_report_update`
- `skill_create`, `skill_update`, `skill_delete`
- `memory_create`, `memory_update`, `memory_delete`
- `agent_profile_create`, `agent_profile_update`, `agent_profile_delete`

**Proposal-only tools (deletes for CRM/reports):**
- `task_delete_request`, `contact_delete_request`, `company_delete_request`, `weekly_report_delete_request`

Each delete request inserts a row into a new `pending_deletions` table (workspace-scoped, RLS) with entity type, entity id, snapshot of the row, reason, and `status: 'pending'`. The chat surfaces it as a tool card; the user approves/rejects from the AI Hub.

### 2. Database

New migration:
- `pending_deletions` table: `id, workspace_id, entity_type, entity_id, entity_snapshot jsonb, reason text, requested_by uuid, status (pending/approved/rejected), approved_at, created_at`. RLS: workspace members read, agent (via RLS) inserts, operator+ approves.
- RPC `approve_pending_deletion(id)` — security definer; soft-deletes the target row (sets `deleted_at = now()`), marks deletion approved.
- RPC `reject_pending_deletion(id, reason)`.

### 3. AI Hub UI — fill in management gaps

**Memory tab** — add inline create/edit/delete actions on memory rows + a "New memory" button (currently read-mostly).

**Agents tab** — add Edit + Delete actions on `AgentCard` (system prompt, model, skills list, schedule). Already has Create-by-running; add explicit "New agent" dialog.

**Skills tab** — already has create/import/delete; add Edit dialog (name, description, category, schema).

**New: Pending Deletions panel** under the Agents tab header — list of `pending_deletions` rows with Approve / Reject buttons. Real-time refresh.

### 4. Chat rendering

`HermesChatPage` already shows tool cards. Extend the renderer so:
- Write tools render a compact success card (`✓ Updated contact "Acme"`).
- Delete-request tools render a yellow pending card with an "Open approval" button that deep-links to the AI Hub > Agents tab.

## Technical notes

- All tools validate inputs with Zod inside the proxy and scope by `workspace_id` derived from the caller's JWT (matching existing MCC pattern).
- Tool dispatch loop: when the model emits `function_call` events, the proxy executes, streams a tool card to the client, appends the tool result, and re-invokes `/v1/responses` until a final message — same shape we already do for the built-in terminal tool.
- `weekly_reports` and any saved-report tables: I'll inspect the schema and expose `_create/_update` matching their required columns. If the "other reports" table is something custom I can't infer, I'll only wire `weekly_reports` and ask before adding more.
- Soft-delete uses existing `deleted_at` columns where present; for `assistant_memory` / `skills` / `agent_definitions` deletes are hard (these don't have soft-delete columns today).
- No new secrets needed.

## Out of scope

- No changes to auth, the streaming transport, or MCC context injection beyond passing `pending_deletions` count in the snapshot.
- No bulk-delete tool. Each delete is one request → one approval.

## Rollout order

1. Migration: `pending_deletions` + approve/reject RPCs.
2. `hermes-proxy`: tools array, dispatch loop, all 19 tools.
3. AI Hub UI: Pending Deletions panel + edit dialogs for memory/agent/skill.
4. Chat: write/delete tool card variants.
5. Smoke test: "create a contact named Test Co", "archive task X" (proposal), approve from UI.
