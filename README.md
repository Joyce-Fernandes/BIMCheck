# BIMCheck — IFC Validation & Model Review

**Understand your BIM model, find missing information and review issues in their 3D context — directly in your browser.**

[Open BIMCheck](https://bimcheckvalidator.netlify.app/) · [Explore the public roadmap](https://slow-field-83b.notion.site/BIMCheck-Project-Hub-42caeb1a73df810592ffe86f0fdac2f7) · [Report an issue](https://github.com/Joyce-Fernandes/BIMCheck/issues)

Created by **Joyce Fernandes**. BIMCheck began as a QA learning project and has grown into a browser-based BIM information review tool. It is a beta: feedback and testing with real projects help guide its development.

## New to BIM? Start here

**BIM** means Building Information Modelling: a digital model combines building geometry with information about its elements. **IFC** is a file format used to exchange these models between tools.

BIMCheck helps answer questions such as: *Which walls have no named material? Which elements are missing required properties? Where are those elements in the model?*

A **finding** is information that needs review under a selected rule. It is not automatically a construction defect.

## Who is it for?

- Architects and engineers reviewing model information before delivery.
- BIM coordinators locating and documenting information gaps.
- QA professionals testing model requirements and review workflows.
- Students and developers learning about IFC and browser-based BIM tools.

## Try it without installing anything

1. [Open the application](https://bimcheckvalidator.netlify.app/).
2. Choose **Take a guided demo** to explore the workflow with a sample model, or select your own `.ifc` file.
3. Choose the checks you want to run. Adapt project requirements when needed.
4. Review the dashboard and findings.
5. Choose **View in 3D** on a finding to locate its element, or **Open IFC inspector** to explore the model.
6. Add and save review notes, then export a report or review backup.

**Example:** a wall has no named material. BIMCheck lists the finding, lets you locate the wall in 3D and record who will review it. Correct the source model in your authoring tool, export a revised IFC and analyse it again.

## What can you do today?

| Feature | Practical use |
| --- | --- |
| IFC information checks | Check walls for named material, classification reference and FireRating information. |
| Project requirements | Define required properties and accepted values for selected element categories. |
| Results dashboard | See model counts, applied checks and findings. |
| Full-model 3D review | Explore, select, focus and isolate elements, with optional transparent context. |
| IFC properties inspector | Read identity, materials, classifications, property sets and available quantities, with element and type data distinguished. |
| Search and spatial navigation | Find elements by name, GlobalId, IFC category or validation result; navigate buildings and storeys. |
| Connected data table | Select a table row to inspect the same element in 3D. |
| Review tracking | Save status, responsible person and comments locally; group findings and apply batch updates. |
| Delivery comparison | Identify new, persistent and no-longer-failing findings across compatible analyses. |
| Saved views and filters | Return to a camera view or reuse filters in the same browser. |
| Section cuts | Inspect interior spaces using controls inside the 3D view. |
| Measurements | Measure between points, with mesh vertex/edge snapping and supported metre/millimetre units. |
| Reports and exports | Produce PDF and Excel reports, extracted JSON data and experimental BCF issue exports. |
| Review backup | Export and restore saved review notes and check configuration against the exact original IFC. |
| Guided demo | Learn the analysis-to-review workflow without providing a model. |

### Understanding the colours

- **Green:** passes the selected applicable information checks.
- **Red:** has a validation finding.
- **Grey:** unchecked.
- **Orange:** currently selected.

Passing the selected checks does not mean the entire model is correct. Marking a note **Resolved** records a human decision; it does not change automated validation results.

## File sizes and device requirements

| Operation | Maximum IFC size |
| --- | --- |
| Information analysis | **100 MiB** (104,857,600 bytes) |
| 3D inspection | **50 MiB** (52,428,800 bytes) |

Analysis runs in a background worker and can be cancelled. Actual performance depends on model complexity, available memory and the device. These limits are not a guarantee that every model will render on every device. The viewer requires WebGL and browser storage.

## Where does my data go?

IFC processing takes place **in your browser**; models are not uploaded to a model-processing server. Review notes, saved views and analysis history use browser storage. They are not automatically shared across devices or with other people.

Keep your original IFC and export important review records. Clearing site data can remove locally saved work. A review backup contains notes and rules, but **does not contain the IFC, snapshots, saved views, cuts or measurements**. Restoration requires the exact original IFC file and matching checks.

## Choose the right export

| Format | Use it for | Important boundary |
| --- | --- | --- |
| PDF | A readable review report with project details, findings and captured images. | Images depend on the snapshots you capture. |
| Excel | Reviewing findings and saved review metadata in a spreadsheet. | It is a report, not an edited IFC. |
| JSON | Reusing selected or filtered element data, properties and validation results. | Geometry is excluded; this is not a lossless IFC conversion. Partial data is flagged. |
| BCF 2.1 (experimental) | Sharing issue topics, comments, component references and snapshots. | No camera coordinates; import and interoperability with desktop BIM tools are not yet verified. |
| Review backup | Restoring saved notes, statuses, assignees and rules. | Keep the matching IFC separately. |

## What are the current boundaries?

BIMCheck reviews selected information requirements. It does **not** certify IFC schema compliance, engineering suitability, regulatory compliance or construction readiness.

- Built-in wall checks primarily verify information presence; a fire rating value alone does not establish fire performance.
- Measurements use rendered geometry and supported units; they are not certified survey measurements.
- Comparison tracks findings using GlobalIds and compatible rules, not geometric changes. A removed element is not proof of correction.
- Accounts, shared projects, live collaboration, IDS import and clash detection are not currently available.
- The application does not modify the source IFC.

## Follow the project

The [public BIMCheck Project Hub](https://slow-field-83b.notion.site/BIMCheck-Project-Hub-42caeb1a73df810592ffe86f0fdac2f7) contains the feature catalogue, roadmap, tasks and release documentation. Visitors can consult it without editing.

**Published** means delivered. **In progress** means work has started. **Backlog / Proposed** means a future improvement is being considered, not a promised delivery date. The hub is maintained separately from GitHub; updates are not automatically synchronized.

Current roadmap themes include real-model testing, more complete review recovery, detailed property comparison, BCF interoperability, IDS requirements and shared collaboration. Check the hub for the latest recorded status.

## Run locally — for developers

You need Git, Node.js and npm. The deployment configuration uses **Node.js 22**.

```sh
git clone https://github.com/Joyce-Fernandes/BIMCheck.git
cd BIMCheck
npm ci --ignore-scripts
npm start
```

Open **http://localhost:3000/**. Keep the terminal running while using the local application. Stop it with `Ctrl+C`.

### Architecture

- `src/`: static application, dashboard, viewer and browser modules.
- `src/vendor/`: vendored parser and rendering assets.
- `tests/`: parser, validation and review workflow tests.
- `cypress/`: browser interaction tests.
- `server.js`: local development server.
- `netlify.toml`: deployment checks and static publishing configuration.

The app uses **web-ifc**, **Three.js** and **SheetJS**. Detailed properties are read on demand. A background worker handles information analysis; geometry work can still occupy the main browser thread.

### Verification

Start with the real-data suites:

Use `npm run test:quality` to run all maintained Node suites plus the sample-model matrix. GitHub Actions and Netlify use the same command; browser tests remain a separate check.

```sh
npm run test:real
npm run test:inspector
npm run test:data
npm run test:construction
```

Additional scripts cover reviews, comparison, backups, views, cuts, measurements and BCF. The full deployment check sequence is recorded in `netlify.toml`.

For browser tests, keep the local server running, then use:

```sh
npx cypress install
npm run test:e2e:inspector
```

Some legacy Jest/Cypress tests describe the earlier simulated application. Do not treat their results as evidence for current features without checking their scope. No fixed test count here implies a fresh run on every commit.

### Deployment

Netlify publishes `src/` after the checks configured in `netlify.toml`. The `npm run build` and `npm run deploy` scripts are placeholders; they do not publish the site themselves.

## Feedback and contributions

Use the **Beta feedback** GitHub issue form to describe a problem. The [beta quality guide](docs/beta-quality.md) explains how to reproduce the model test matrix, record real-model evidence and distinguish verified results from untested cases. Run `npm run test:matrix` for the committed sample-model checks; reports are saved locally under `output/quality/`.

[Open a GitHub issue](https://github.com/Joyce-Fernandes/BIMCheck/issues) with what you expected, what happened, reproduction steps, browser, IFC size and authoring tool/version when known. Screenshots and a shareable minimal sample help. Do not upload confidential project models or personal information to public issues.

For larger contributions, discuss the proposed change first. Include relevant tests and describe any limitations.

## Further reading

[Implementation history](docs/implementation-history.md) preserves the detailed development notes. It is a chronological archive: early limits and missing-feature statements may have been superseded. Use this README for the current overview.

## License

BIMCheck is released under the [MIT License](LICENSE). Third-party libraries retain their own licenses.
