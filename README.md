# Chat Command

**Every conversation. Under control.**

A local-first Chrome command center for ChatGPT Chat and Work. Version **0.3.1 candidate**. Independent of OpenAI; no backend, API keys or account.

[Product site and interactive sandbox](https://svyable.github.io/chat-command/) (requires Pages enabled from main /docs).

## v0.3.1 — Usable import and appearance
Explicit System, Light and Dark themes with neutral surfaces and cobalt accents. Guided import, local browser-tab membership review, user-selected conversation JSON metadata import, clearer empty states and per-item queue preparation. Optional Fill draft prepares a recognized Chat composer and stops before Send, preserving existing drafts; live signed-in UI support is unverified. No automatic assignment of unscoped conversation IDs, no page scraping and no automated submission.

## v0.3 — Browser-aware project import
Import the active native project, discover matching already-open tabs and optionally import previously visited project-scoped URLs from Chrome history. Paste a newest-first list of conversation links to establish a manual recent order. Use Prompt recent threads to select a batch. Browser activity is polled every ten seconds while the panel is visible; this counts open, focused, loading and discarded tabs, not model generation. Native project creation can optionally open and fill the exact recognized New project dialog using Chrome scripting. The user reviews and clicks Create. If controls are not recognized or permissions declined, fall back to opening ChatGPT and copying the name. Experimental; authenticated UI verification is pending. No page extraction or automated submit. Project inventory may be incomplete, and browser visit order is not server update order.

## v0.2.1 — Interface refinement
Focused project selection, quieter navigation, status/mode filters, explicit target review, expandable command options, queue filters and one-click assisted preparation. `/` focuses search. No new provider permissions or execution capabilities.

## v0.2 — GitHub project HUD
Link a public owner/repository and optional HTTPS website in Edit project. Refresh GitHub requests optional access to api.github.com; issues and PRs are separate search counts, latest workflow/commit and stars are displayed with a timestamp. No GitHub writes or private repository access. Select up to ten threads or open the next ten eligible queue targets together; these are tab launches, not automatic sends. The website sandbox runs identical UI and domain sources with a fixture transport; no live accounts. Changes to the UI require `npm run sync:demo`.

## Install
1. Download the repository ZIP and extract it (or clone the repository).
2. Open chrome://extensions, turn on Developer mode, choose Load unpacked and select the extracted repository root containing manifest.json.
3. Pin Chat Command and click the toolbar icon. The side panel opens. Use ↗ for a larger dashboard.

## Quick start
- Register an open ChatGPT Project tab using Projects → Register active tab, or enter a project URL manually.
- Open an actual Chat or Work conversation, then Threads → Register active tab. Set its project and mode; PM does not guess or change modes.
- Select conversations, choose a reusable instruction or write your own, choose a priority, then queue the instruction. Selection spans filters; confirm the target count.
- Queue → copy instruction → open target → paste and send yourself. Mark handed off only after you have checked the target and performed the intended action. Update working/review/done based on your own observations.
- Save selected conversations as a team; use Library to restore a team's selection and manage reusable prompts.
- Inbox collects blocked, review and handed-off items. Record results in thread or queue notes.
- Settings exports or replaces a local JSON backup, and imports PM v0.13 project-board exports as local project/thread records and notes. Restore or import pauses the queue.

## Scope and limitations
v0.2 uses assisted execution, not automated ChatGPT submission or extraction. It does not enumerate a ChatGPT account, create native projects, read assistant messages, detect generation, switch modes or select model effort. Effort is an instruction preference displayed for manual use. To start a new thread, open the native project and create it in ChatGPT, then register it. Saved URLs must be real chatgpt.com URLs. Chrome tab groups are applied only to newly opened registered threads. Work compatibility is URL-based and requires signed-in verification. The extension cannot run while Chrome is closed; local queue state survives restarts. No automatic replay or sending takes place.

The repository is a clean implementation, not a renamed PM fork. v0.2 uses native JavaScript and IndexedDB without build dependencies to make unpacked installation transparent. Scale targets and authenticated compatibility are not yet validated. The database uses a single transactional workspace record; benchmark before promising large fleets. No license grant has been chosen.

## Development
Node 22+: npm run check, npm test, npm run package (creates dist/chat-command-0.3.1.zip; requires zip CLI). CI runs syntax and domain tests. See docs/QA.md for authenticated acceptance and docs/ARCHITECTURE.md for boundaries and open gates.

No private API calls, cookie access, automatic sending, programmatic model-output extraction or usage-limit circumvention. Review current OpenAI terms and Chrome Web Store policies before distribution.
