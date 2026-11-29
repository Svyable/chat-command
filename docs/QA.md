# Release gates

Automated tests are domain-level only; they do not establish production ChatGPT compatibility.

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
