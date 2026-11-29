# Architecture — 0.1

Single MV3 extension, native ES modules and CSS. Extension UI → validated message boundary → service worker → IndexedDB read/write transaction → pure reducer. UI has no direct write authority. Revision compare-and-swap rejects stale writes from multiple views. All state survives service worker termination. Browser opens exact saved HTTPS ChatGPT URLs; user actions drive all handoffs. No external effect is replayed.

Projects group thread records; teams can cross projects; prompts are independent templates; queue records bind a target thread and exact instruction, priority and effort preference. Queue statuses are manual and distinct from provider state. A handoff/working/review item blocks another handoff in that thread. The queue never sends. Blocking and requeueing requires explicit reconciliation. Backup import validates entity references and pauses execution.

## Roadmap trace
- Side panel/dashboard, registry/search/pin, filters, selection and pagination: implemented.
- Chat and Work: user-registered URLs with explicit mode; authenticated smoke test pending.
- Queue, priority, manual status, notes, teams, prompts, inbox: implemented.
- Persistence and restart safety: IndexedDB; browser acceptance pending.
- Backup: versioned JSON replacement with confirmation; PM v0.13 board import converts tracked/linked threads and tasks into local records and notes without creating executable jobs.
- Chrome grouping and dashboard command: implemented; group/window restoration and automatic discovery deferred.
- No automatic dispatch, programmatic response harvesting, or unauthorized provider integration.

## Next gates
Test Chrome 120+ authenticated Chat and Work separately. Verify copied instructions and exact target URL, no unintended side effects, multi-view conflicts, DB restore, a large synthetic registry, and no data transmission. Improve storage normalization and query paging after measurement. Extend legacy migration to fleet and run-history exports only when supported source formats are available. Decide license and review relevant terms before public distribution.

## v0.2
Project records optionally store repository identity, website and last public GitHub snapshot. GitHub requests require optional origin access and never send conversation information. Repository change clears cached metrics. Batch navigation is user initiated, capped at ten, and never sends prompts. Pages demo uses identical source copies verified by CI; fixture transport is isolated from Chrome APIs.

## v0.3 browser discovery
Strict URL classification for project and conversation routes. Explicit import of browser metadata and user-provided links, no ChatGPT DOM reading. Optional history permission only on user action, local project-scoped filter. In-memory tab observations poll only when UI visible, do not change task statuses. Recent order is explicit ordered list first, browser last visit second. Do not equate loaded tabs with generation.

Native project assistance is a narrowly scoped, explicitly invoked optional scripting action: recognize one visible New project control and one recognized project dialog/name input, click the opening control once, preserve existing drafts, fill the name, and stop before Create. No site polling, no model output extraction, no private endpoint, no automatic retry. The authenticated native dialog shape is not yet verified.
