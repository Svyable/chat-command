# Chat Command

**Every conversation. Under control.**

A local-first Chrome command center for ChatGPT Chat and Work. Version **0.1.0 candidate**. Independent of OpenAI; no backend, API keys or account.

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
v0.1 uses assisted execution, not automated ChatGPT submission or extraction. It does not enumerate a ChatGPT account, create native projects, read assistant messages, detect generation, switch modes or select model effort. Effort is an instruction preference displayed for manual use. To start a new thread, open the native project and create it in ChatGPT, then register it. Saved URLs must be real chatgpt.com URLs. Chrome tab groups are applied only to newly opened registered threads. Work compatibility is URL-based and requires signed-in verification. The extension cannot run while Chrome is closed; local queue state survives restarts. No automatic replay or sending takes place.

The repository is a clean implementation, not a renamed PM fork. v0.1 uses native JavaScript and IndexedDB without build dependencies to make unpacked installation transparent. Scale targets and authenticated compatibility are not yet validated. The database uses a single transactional workspace record; benchmark before promising large fleets. No license grant has been chosen.

## Development
Node 22+: npm run check, npm test, npm run package (creates dist/chat-command-0.1.0.zip; requires zip CLI). CI runs syntax and domain tests. See docs/QA.md for authenticated acceptance and docs/ARCHITECTURE.md for boundaries and open gates.

No private API calls, cookie access, automatic sending, programmatic model-output extraction or usage-limit circumvention. Review current OpenAI terms and Chrome Web Store policies before distribution.
