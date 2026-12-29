# Beta quality and real-model validation

## Current evidence

The committed matrix contains four small IFC4 fixtures. Passing these checks does not demonstrate compatibility with real exports from Revit, Archicad, Tekla or other authoring tools. Large synthetic files are also not substitutes for complex real geometry.

See the [real-model evidence log](real-model-evidence.md) for public source attribution and observed results. Unverified observations are deliberately kept separate from passing regression fixtures.

## Reproduce the information checks

Run `npm run test:quality` for the maintained Node regression suites and the sample-model matrix together. GitHub Actions and Netlify use this same command. GitHub Actions also runs the inspector browser suite. No report or screenshot artifact upload is configured. These checks run after the configuration is pushed; local edits do not change the hosted site.

Run `npm run test:matrix`. The report is written to `output/quality/model-matrix.json`. Each model runs in a separate process with a two-minute timeout. Reports include rules, independently specified expected counts, observed counts, processing time and peak process RSS. RSS covers the whole Node process, including engine startup; it is not browser memory usage.

Missing files, parser failures, timeouts and mismatched expectations fail the run. A model without expected results is marked **unverified**, never passed, and gives a nonzero exit code. This command checks information analysis only; geometry and browser workflows require separate checks.

## Add a real model locally

Copy `tests/model-matrix.json` to a private local folder. Set each file path relative to that manifest. Record a neutral model ID, `kind: real`, authoring tool/version and discipline in `source`, and the intended `rules`. Run:

```sh
node scripts/model-matrix.cjs path/to/private-matrix.json output/quality/private-results.json
```

Establish expected counts and findings independently in the source authoring tool or through documented manual inspection. Do not copy the validator's output into expectations and call that validation. Record the IFC schema, export settings, permission to use the file and expected outcomes in a private evidence log. Reports omit full source paths but may still contain sensitive error text; review before sharing.

## Browser acceptance matrix

Run `npm run test:browser` from a regular terminal (for example VS Code). This verifies Cypress, starts the local server if needed, runs the inspector, construction and beta-recovery suites, and stops only the server it started. If the locally installed cache exists, it uses `.local/cypress`; otherwise Cypress uses its usual cache. Install the matching binary with `npx cypress install` if no binary is available.

A Windows smoke-test exit of `2147483651` occurs before application tests start. It was reproduced in the restricted agent environment even with GPU acceleration disabled; the underlying cause is not yet confirmed. Do not mark the browser checks as passed, skip verification or suppress exceptions. Compare the same command in the normal VS Code terminal before changing application code or dependencies.

### Saved-view regression follow-up — 2026-12-29

The VS Code run reported 11 passing browser tests and one failure in `restores a saved view after reset and reload`. The failure screenshot shows the saved-item selector on its empty placeholder when the test attempts to apply it. The test used a query alias for the selected ID, which re-reads the selector after reload instead of retaining the saved value.

The test now captures a static ID, checks that saving succeeded and the ID is nonempty, and verifies selection and application before asserting the restored state. No application behavior was changed. All four Node saved-view tests passed after this correction.

Joyce supplied the completed VS Code rerun screenshot on 2026-12-29: `npm run test:browser` reports **12 passed, zero failed**, with all three specs passing (inspector: 8, construction: 2, beta stability: 2), in 1 minute 24 seconds. This confirms the saved-view regression and completes this browser acceptance run. The separate agent smoke-test startup limitation remains environment-specific; the passing evidence comes from Joyce's VS Code execution. This result does not establish additional real-model coverage or confirm deployment.

For each real model, record browser/version, device, file size, schema, authoring tool, rules, expected result, observed result and evidence. Use **Not tested**, **Passed**, **Failed** or **Blocked** for each case:

- Analysis completes with the expected information findings.
- Cancel, retry and malformed-file recovery work.
- Selection and properties match the element in the source model.
- Search, filters, cuts, measurements and isolation work with supported units.
- Saved comments and statuses survive reload; exports contain saved values.
- Backup restoration accepts the original file and rejects a different file.
- Above 50 MiB, analysis remains available without claiming 3D support; above 100 MiB, the upload is rejected.
- Desktop and narrow layouts remain usable and errors explain the next action.

Target several authoring tools, IFC2x3/IFC4, different disciplines and size bands. Real-model coverage remains pending until evidence is recorded. Do not publish private models with reports.

## Feedback triage

Use the GitHub **Beta feedback** form. Record reproduction status, impact, affected feature and a minimal shareable example when available. Fix data loss, incorrect findings and crashes before cosmetic issues. Link each fix to a regression test and retest the original scenario. Mirror confirmed work in the Notion roadmap manually; no automatic synchronization or notification service is introduced by this workflow.
