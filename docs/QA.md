# Release gates

Automated checks include domain tests and a real unpacked MV3 extension running in Playwright's bundled Chromium with a temporary profile and offline ChatGPT fixtures. The browser smoke also closes and relaunches Chromium with the same profile, checks the full persisted workspace and revision, theme, paused queue and disabled batch opening, and verifies no fixture conversation tabs were reopened at startup. The smoke also uses CDP to stop the exact extension service worker, observes a stopped lifecycle event, then opens the dashboard and checks that its normal read wakes the worker with the exact workspace and paused queue intact. Two independently loaded extension dashboards also issue conflicting writes at the same revision through the real runtime and IndexedDB transaction: exactly one commits, stale retries are rejected without changing state, and an explicit refreshed retry succeeds while the queue remains paused. This simulates MV3 idle suspension, not a browser crash or termination during an in-flight write. These checks do not establish production ChatGPT compatibility or test abrupt browser termination or the native side-panel surface. Run the remaining manual gates in a disposable profile. 

Reusable test-only lifecycle driver: `tests/mv3-lifecycle.mjs` exports `withSuspendedWorker(context, {scriptURL, scopeURL, timeout}, exercise)`. Supply the exact worker script/scope, an isolated context with existing extension views closed, and a callback that wakes the worker through normal application behavior. It observes both stop and wake, bounds each command/event or application-action/event pair by the configured per-stage deadline (15 seconds by default), and detaches CDP and removes event listeners on failure. An event alone never clears the stage deadline while its action is unresolved. Mock protocol tests cover target selection, already-idle workers, timeout, command rejection, invalid scope, stalled commands and actions after event delivery, late rejection, and normal completion; the Chromium smoke remains the integration check. The deadline does not cancel or roll back underlying actions, or bound page/session acquisition or teardown; callers must still close the disposable context on failure. The helper and six additional regressions are byte-identical to the source files checked in [PM PR #20](https://github.com/Svyable/PM/pull/20) (commit `373ddea061ea540f42d97b5c4048af9b180e7a2f`, with successful validation and Chromium CI). No production dependency is added. Reuse this pattern in other repositories after their own CI validation.

Local browser smoke (Node 22+): `npm install --no-save --package-lock=false playwright@1.65.2`, `npx playwright install chromium`, then `node tests/browser-smoke.mjs`. CI already uses the matching Playwright container. See [Playwright's upstream worker lifecycle test](https://github.com/microsoft/playwright/blob/v1.65.2/tests/library/chromium/extensions.spec.ts), [CDP ServiceWorker domain](https://chromedevtools.github.io/devtools-protocol/tot/ServiceWorker/), [Playwright extension testing](https://playwright.dev/docs/chrome-extensions) and [Chrome MV3 worker lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle).

- Install unpacked in Chrome and check for extension errors.
- Side panel and dashboard render in light/dark mode; keyboard navigation works.
- Register one actual Project and Chat conversation; verify exact URL and correct project.
- Register one actual Work conversation and open it from PM.
- Select two threads across project filters; verify selection count and queue preview.
- Copy an instruction, open target, paste/send manually, record handoff. No extension-generated Send.
- Attempt second handoff for same thread while one is working; ensure blocked.
- Pause queue, restart Chrome, verify state and no automatic handoff.
- Open dashboard and panel simultaneously; stale revision should fail without overwriting.
- Export, import in test profile, compare IDs and counts; confirm queue paused.
- Test 100, 1,000 and 10,000 synthetic records before claiming scale.
- Confirm existing user tabs are not regrouped; new managed thread tab can be grouped.
- Review permissions, privacy and OpenAI/Chrome terms; no public stable claim until live QA.

## v0.2 additions
- Link public repo and page; grant and deny optional permission, verify counts and timestamps, change repo to clear stale data.
- Open up to ten selected tabs; verify existing tabs are reused and no messages sent.
- Try the Pages sandbox, reset and confirm no real browser/GitHub actions.

## v0.2.1 interface
- Select a project to focus its HUD; switching via Manage threads clears prior selections.
- Filter by mode and status, select the visible page, check hidden-selection warning, and review targets.
- Queue filters show active, ready, review, history and all. Prepare & open copies instructions and opens the conversation; manual handoff still required.
- Check 320px side panel, desktop dashboard, reduced motion, light/dark themes and keyboard focus.

## v0.3 browser import
- Import exact project-scoped open and visited URLs; verify unrelated chats never imported; repeat import and preserve existing notes and repo mapping.
- Grant/deny optional history permission; no history reads during polling. Verify unknown and discarded tabs are not treated as active generation.
- Paste ordered links; select recent count; verify exact preview. Native project creation remains user operated.

- Native form assist: optional scripting permission, exact recognized control, name filled, no Create click; ambiguous/missing controls and existing dialogs/drafts must fall back safely. Test in a signed-in disposable project before recommending.

- Recent count accepts an integer from 1 to 1000, not only preset values. Verify invalid and unavailable counts do not queue anything.

## v0.3.1
- Change Light/Dark/System in toolbar and reload; verify appearance persists.
- Import a user-provided JSON file or review open unassigned tabs; verify selection defaults empty, explicit project assignment and no message body retained.
- Fill draft: exact thread identity, unique composer, existing draft preservation, no Send click, and graceful fallback in unknown UI.
