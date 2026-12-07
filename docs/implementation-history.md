# BIMCheck — real IFC wall material checks

This version reads IFC STEP contents with web-ifc 0.0.44. It counts entities derived from IfcElement and checks IfcWall, IfcWallStandardCase and IfcWallElementedCase for a named material, directly or through their assigned type. Material lists, layers, profiles, constituents and usage wrappers are followed.

Results include real Express IDs and Global IDs. Excel exports those same issues. The dashboard shows the latest real result rather than generated categories. A model with no walls is explicitly not applicable.

## Scope

This is a limited data quality check, not full IFC schema certification, geometry validation, dimensional validation or engineering/code compliance. A material association passes if at least one reachable IfcMaterial has a non-empty name. It does not establish the completeness or engineering suitability of a layered assembly. Files are processed in the browser; the latest result is stored locally when browser storage is available. Supported upload size: non-empty .ifc files up to 50 MB. Large files may temporarily block the UI.

## Run

- Install dependencies: `npm ci --ignore-scripts`
- Start: `npm start`, then open http://localhost:3000/
- Real parser integration tests: `npm run test:real`

Eight integration tests exercise real IFC data: missing/direct/inherited/layered materials, blank material names, no walls, malformed/truncated inputs and repeatability. The old Jest/Cypress tests describe the previous simulated application and need migration; their previous pass counts are not evidence for this implementation.

The three examples are minimal data-only IFC4 fixtures, not complete architectural models. Browser checks verified missing material and type-inherited material. Matching browser JS/WASM assets are vendored in src/vendor to avoid CDN version drift.

## Publish

Publish the src directory to the existing Netlify site after review. No GitHub push or Netlify production deployment has been made by this local change. Netlify may use the existing static configuration.

## 3D issue review

Use **View in 3D** on a finding or dashboard row. The browser keeps the latest analysed IFC in IndexedDB; the file is not sent to an external service. Each analysis has a unique ID, and stale links are rejected. Element Express IDs and Global IDs are verified against that same model before rendering.

The viewer highlights the selected wall, supports orbit/zoom/pan, focus, fit model, isolation and transparent context. Walls without renderable geometry show an explanatory message. Review does not modify the IFC or resolve issues automatically. WebGL and browser storage are required. A new analysis replaces the saved model; closing the browser may retain it in local storage.

`npm run test:3d` runs five additional real-parser tests covering geometry identity, distinct placements, invalid selection, GlobalId mismatch geometry-free data and composite-wall selection. The **Try 3D review example** button loads a minimal two-wall IFC with one material issue.

Rendering large models still runs on the main thread and can briefly block the UI. This first viewer does not include clipping, model editing, BCF export or arbitrary element picking. Three.js and OrbitControls are vendored from the installed package; see src/vendor/THREE-LICENSE.txt.

Browser verification also used the existing 03.ifc model (3,822 elements, 934 walls, four material findings). Composite walls were followed through IfcRelAggregates/IfcRelNests to highlight their geometry parts. Material validation remains scoped to the wall and its type, not the materials of decomposed parts.

## Local review notes

Each finding has Review notes, a human review status (Open / In review / Resolved), an explicit Save note button and a last-saved timestamp. Notes are keyed by analysis ID, Express ID and Global ID in browser localStorage. A new analysis starts a separate review; notes are not automatically transferred to a revised IFC. Notes are local, not collaborative, and are lost if browser site data is cleared. Export before replacing an analysis if you need its review record.

The dashboard displays saved statuses. Excel export on the dashboard and results page includes saved notes, status and UTC timestamp, read at export time. Unsaved edits are retained while switching elements in the current page and trigger a navigation warning. Resolved is a human review decision and does not change findings or prove a corrected IFC passes validation.

Run npm run test:reviews for six checks covering persistence, isolation, latest export data, validation, storage errors and text-safe Excel cells.

## Configurable checks and comparison

Project checks now allow enabling named material, classification reference code and Pset_WallCommon.FireRating independently, for walls. These are presence checks only: the app does not verify that a code or fire rating is suitable for the project, interpret normative requirements, or implement IDS. FireRating requires a non-empty string; an occurrence property overrides a type property. Classification reads IFC4 Identification or IFC2x3 ItemReference. Choices are remembered locally and frozen into each analysis result.

The dashboard compares its current analysis against one of up to 10 earlier local summaries. Matching uses GlobalId + rule, never Express ID. The selected rules and rule-engine fingerprint must match. Results distinguish new, persistent, no-longer-failing, removed/unmatched and ambiguous identities. A removed element is not a confirmed correction. The user must select revisions of the same model; changed GlobalIds cannot be tracked reliably. Only the latest model geometry is kept; older analysis summaries support comparison without retaining their IFC bytes.

Review notes now include Assignee (person/team text, no notifications) and are isolated by rule as well as analysis and element. Excel includes assignee and rule columns. Human Resolved status does not affect the automated version comparison. No server accounts, shared assignments, IDS import or BCF export have been added.

npm run test:workflow exercises the rule toggles, classification and property fixtures, comparison outcomes, rule mismatch, duplicate GlobalIds and assignee/rule isolation. The existing parser, geometry and review suites also pass (26 tests in total).

## Larger-file analysis

Information analysis now runs in a dedicated module Web Worker with a 100 MiB limit (104,857,600 bytes). Full 3D remains limited to 50 MiB, because geometry generation/rendering is a separate main-thread workload. Worker progress reports real stages and wall counts; the activity bar is indeterminate, not an estimated percentage. Cancel analysis terminates the worker; Retry selected file restarts from the beginning. Cancellation is available through computation and disabled during final result saving. Files above the 3D cap are not transferred back to the main page or saved for geometry. Rendering of finding lists starts with 100 entries and can be expanded in batches.

Tests on this computer used the real 03.ifc enriched with synthetic IFC property records to produce exactly 50, 75 and 100 MiB files. They preserve 3,822 elements, 934 walls and four material findings. Node parser timings were 0.59 / 0.57 / 0.75 seconds; peak process RSS across the sequential run rose to 884 MiB (not a browser measurement or per-file isolated peak). The 100 MiB browser worker completed in approximately 1.27 seconds with 26 main-page timer updates while running. Browser cancellation was also checked. These are synthetic parsing benchmarks, not a claim that every 100 MiB real model will run this quickly or fit memory on all devices. No larger-geometry benchmark was performed.

The four test:large checks cover limit boundaries, worker cancellation, progress/result cleanup and worker errors. Existing real parser, rule and review tests were rerun. Geometry stays unchanged. Large result persistence, Excel export and 3D can still be limited by device memory and browser storage; this change does not add a server or 200 MiB support.


## BCF 2.1 export

Use **Export BCF** on the dashboard or validation results to download all findings as a `.bcfzip` archive. In 3D review, save your note, optionally select **Capture snapshot**, and use **Export this finding as BCF**. Snapshots are stored in IndexedDB per analysis, element and check, and reused in dashboard exports. A new capture replaces the previous image for that finding.

Exports include one topic per finding, the IFC filename, GlobalId selection when valid, saved status, assignee and comment. Topic identifiers remain stable when exporting the same analysis and rule again. Authors are labelled BIMCheck / BIMCheck local review because this application has no authenticated user identity. Invalid GlobalIds are described explicitly without exporting a misleading component reference. The IFC itself is not embedded.

This initial version includes snapshots and component selections, **not camera coordinates**. The viewer recentres geometry; coordinate conversion needs separate interoperability validation before camera export. Files over 50 MiB can still export information findings without 3D images. Save edits before exporting. Human review statuses do not change automated findings. BCF import, server collaboration and IDS validation are not implemented.

Validation: `npm run test:bcf` tests ZIP round trips, XML escaping, saved review metadata, stable identity, separate rules, missing GlobalIds, snapshots and empty/error cases. Official buildingSMART BCF 2.1 schemas are in `tests/bcf-schemas`, sourced from https://github.com/buildingSMART/BCF-XML/tree/release_2_1/Schemas. Use `tests/validate-bcf.py` with Python/lxml to validate the generated archive. Desktop BIM application interoperability has not yet been verified.


## Guided first visit

Select **Take a guided demo** on the home page. Four stages use the real `geometry_review.ifc` fixture: analyse, understand the missing-material finding, locate and annotate the wall, then export BCF. Snapshot capture is optional. The demo uses only the material check without changing saved check preferences. Its model is stored under a separate IndexedDB key and is not written to the working dashboard or analysis history. Exit/restart controls remain available. Reloading restarts the guidance for the current page; saved review notes remain associated with that demo analysis. No public deployment is performed by this change.


## Interactive IFC data inspector

The 3D workspace supports selecting IFC elements by clicking their geometry or entering an Express ID. The collapsible properties panel shows identity, material associations, classifications, property sets and available quantities. Element data and type data are labelled separately; values are not merged or rewritten. Unsupported values and missing data are explicit. Units are read from the quantity/property or the project; no missing quantities are calculated.

The viewer reuses the saved analysis. Green means a checked element passes the selected information checks; red means it has a finding; grey means unchecked. Orange indicates the selection. Geometric children are highlighted when inspecting a composite parent, but do not inherit that parent's validation status. The panel links each finding to its existing review notes and BCF controls. Resolving a review note does not change validation results. Passed models can be opened through **Open IFC inspector**.

Detailed properties are read on demand through the viewer's existing web-ifc instance. Compact relationship indexes are built in batches, with a 20-element LRU cache and a 2,000-record display budget per selection. Very deep/cyclic relationships are omitted with an explanation. The parser stays open alongside the geometry until the viewer closes, so peak memory is higher than geometry-only review. Actual capacity depends on model complexity and the device. Limits remain **100 MiB analysis / 50 MiB 3D**. Processing remains in the browser; this feature adds no external service or runtime dependency.

Controls: click to inspect; drag to orbit; **Isolate element** hides other geometry; **Fit model** restores all geometry and fits the camera while retaining selection; **Reset view** clears selection and restores visibility, opacity and camera. **Properties** collapses the inspector. At narrower widths the inspector stacks below the viewport.

Validation: `npm run test:inspector` exercises real IFC4/IFC2x3 property extraction, identity checks, rule synchronization, cache eviction and safe text rendering. `npm run test:e2e:inspector` runs the dedicated Cypress suite (start the local server first); it does not use the legacy support file that suppresses browser exceptions. CI installs the Cypress browser runner and runs this suite after the existing integration suites.


## Construction review workspace

- **Search and filters:** name, GlobalId, Express ID, IFC category, validation result and finding rule. Combine filters, show only matches, focus matches or clear them. The list is paginated in groups of 100.
- **Spatial navigation:** expand project, site, building, storey and element relationships. View a branch in the model. The tree reflects IFC relationships; it does not invent missing storeys.
- **Project requirements:** configure up to 50 single-value property checks by category, property set and name, with optional exact allowed values. Names and values are case-sensitive. Element properties take precedence over inherited type properties. Unsupported or ambiguous values produce findings. Save up to 20 named configurations locally; built-in wall check toggles remain separate. This does not implement IDS or engineering compliance checks.
- **Visual delivery comparison:** choose an earlier analysis with identical rules. Red = new findings, amber = persisting, green = no longer failing and grey = no mapped change. Orange remains the selected element. Matching uses unique GlobalIds and the current model geometry. Removed, ambiguous and no-longer-applicable findings are not presented as resolved elements. This compares findings, not geometry; only the latest working IFC is retained for 3D.
- **Review report / PDF:** opens a printable English report with a branded cover, editable project/author/organisation/reference/revision, executive summary, distinct affected-element and finding counts, review progress, rules, scope, detailed findings, saved comments and snapshots. Cover details are retained for this analysis in the current browser session. After editing, choose **Update report**, then **Print / Save PDF** and **Save as PDF** (A4, browser headers/footers off). The print layout includes page numbers in supported browsers. Capture snapshots in the 3D viewer first: visible cuts and measurements appear in the captured image, not as independently validated dimensions. Unsaved drafts are excluded. Snapshot images have a cumulative 32 MiB budget with explicit omission notices. No data is sent to a reporting service. Run `node --test tests/report.cjs` for summary, safe content, unchecked results, full comments and snapshot-budget coverage.

The existing limits remain 100 MiB for analysis and 50 MiB for full 3D review. Navigation stores compact element identities and loads spatial branches lazily; detailed properties remain on-demand. Histories, project configurations and review notes belong to this browser, not a shared project server.

Run `npm run test:construction` for real IFC property checks, spatial relationships, filter intersections, comparison identity/applicability and report content. The dedicated browser suite also includes `cypress/e2e/construction.cy.js` and runs with `npm run test:e2e:inspector`.


## 3D distance measurements

Choose **Measure** in the viewer toolbar, then click two visible model surfaces. Dragging still orbits; clicks measure instead of changing element selection. Optional snapping uses vertices and physical mesh edges on the pointed triangle, within a 12-pixel screen tolerance. Coplanar triangulation diagonals are excluded (1-degree mesh edge threshold). Snapping is to the rendered mesh, not analytic IFC curves or a global survey grid. When no nearby snap is available, the point is explicitly marked as a surface point. Mesh-edge caches are created on demand and retain at most three geometries.

A line, endpoint markers and distance label appear in the model. Choose metres or millimetres, **Save measurement**, **New measurement**, or **Clear current**. Saved entries can be shown/hidden or deleted individually. They persist locally for the exact IFC file content (up to 30 per model, 200 in this browser), independently of check configurations. **Reset view** clears the unfinished measurement but retains saved entries. Measurement and section-editing panels are mutually exclusive. Clipped/filtered endpoints hide their annotations; saved measurements do not modify geometry or validation results. Captured snapshots include visible measurement annotations. Review backups and saved-view records do not embed measurements.

The current web-ifc geometry transforms normalize supported SI length units to metres; distance calculations use transformed world points and do not apply the IFC scale a second time. Metre and millimetre geometry fixtures are verified in automated tests. Missing, inconsistent, conversion-based (including feet) or unrecognized length units disable point measurement until supported. Display precision is 0.001 m or 0.1 mm, not a guarantee of model accuracy. Measurements depend on IFC tessellation and floating-point geometry and are for review, not certified survey dimensions. Run `npm run test:measurements` for distance, units, persistence and storage bounds; browser checks cover snapping and two-point interaction.

## Section cuts

Choose **Section cut** in the viewer toolbar. A compact panel opens over the model with **Side (X)**, **Horizontal (Y)** and **Front (Z)** controls. Enable a direction, move its slider, and use **Reverse side** to keep the opposite side. Coloured translucent planes and matching control accents show the cut locations. Close the panel (or press Escape) to hide the guides while keeping the cuts active. Up to three axis-aligned planes may be combined. Directions follow viewer/model axes, not the current camera or geographic orientation; positions are percentages of full model bounds, not dimension measurements. Empty geometry and zero-extent axes are disabled. Guides are not pickable and do not enter the IFC model. The model is clipped during rendering without rebuilding or modifying its geometry; cut surfaces are not filled/capped.

Ray picking skips intersections discarded by any active plane. Filters, isolation and validation/comparison colours continue to apply. **Remove all cuts** clears only section cuts, whereas **Reset view** also resets the wider viewing state. Saved full views retain cuts; legacy views without cut settings restore with no cuts. Filter-only presets leave the current cuts unchanged. Captured snapshots show the current rendered section, but no clipping planes are exported as BCF camera/viewpoint data or in review backups. Validation results are unchanged.

Run `npm run test:cuts` for coordinate bounds, inversion, multiple planes, picking predicates, invalid states, empty geometry and reset controls. Browser coverage also exercises rendered image changes, saved-view/reload restoration, isolation, transparency and mobile layout.

## Saved views and reusable filters

In the inspector, expand **Saved views & reusable filters** below the model. Enter a name, choose **View, selection & filters** or **Filters only**, and save. Select an item and use **Apply saved item** to restore it; **Delete saved item** removes the saved entry without changing the displayed model.

A view retains camera position/target/up, projection settings, selected element and finding, spatial/search/category/status/rule filters, isolation, transparent context, property-panel visibility and the active validation/comparison colour mode. Filter-only items apply the filters without moving the camera or replacing the selection. Spatial filters store a branch root rather than duplicating all descendant IDs. Missing comparison history or unavailable filter options prevent restoration with an explicit message before changing the workspace.

Views are stored locally for the exact IFC bytes and normalized project check configuration. Reanalysing the unchanged file with the same configuration can reuse them. They are not shared across browsers and are not yet included in review backup files. Limits: 20 saved items per model/check configuration, 100 total in this browser. Saving does not duplicate IFC geometry, change findings or save unsaved review notes. Run `npm run test:views` for persistence, scope isolation, camera validation, storage limits and explorer restoration tests.

## Portable review backups

In the IFC inspector, expand **Save & restore review** and choose **Save review file**. Version 1 backups include saved comments, review statuses, assignees, original note timestamps and project check configuration. Unsaved drafts, snapshots, geometry and the IFC itself are excluded. Keep the original IFC separately. This workflow is available for models supported by the 50 MiB inspector; analysis limits are unchanged.

On another browser/device, load the backup using **Load project checks from a review backup** on the homepage. Review the preview and choose **Use backup checks**, then analyse the original IFC. In the inspector, choose the backup again, review the matching-note counts, and select **Restore matching notes**. Check configuration is loaded into the form without overwriting saved project profiles. Save the project separately if desired.

Restore requires an exact SHA-256 match of the IFC bytes and matching normalized check configuration. Finding identity includes Express ID, GlobalId and rule. Another export/version of a model is rejected even if its filename is identical. Existing saved notes are preserved, including notes saved after preview; repeated restore does not duplicate them. Imported notes map to the new analysis ID, retain timestamps and do not alter validation results. Unsaved editor drafts remain in place. On storage failure, writes are rolled back; any rollback failure is reported explicitly.

Backup files are limited to 10 MiB and 50,000 notes. They are ordinary JSON containing review text and assignee names, without encryption. Share them only with intended collaborators. All processing remains local; this is file-based review portability, not real-time collaboration. Run `npm run test:backup` for identity, schema, conflict and storage-failure coverage.

## Element data table and JSON export

In the IFC inspector, expand **Element data & JSON export** below the model. The table shares the explorer's search, category, validation, rule, spatial and comparison filters. It displays 25 rows per page; **Export filtered JSON** exports all matching elements, not only the current page. Row selection, model selection and finding selection use the same inspector. Elements without geometry can still be inspected and exported.

**Export selected JSON** exports the current element, including when it is outside the active table filters. JSON contains file/analysis identity, configured rules, filter scope, validation results, materials, classifications, property sets and quantities. `data` contains typed property values (including zero, false and null); `value` remains the human-readable display. Units and element/type origins are retained separately. Geometry is excluded; this is extracted review data, not a lossless conversion of an IFC file.

Properties are read on demand with the existing bounded cache. Export yields between batches, supports cancellation, and stops above 128 MiB of serialized JSON. The inspector's 2,000-record per-element detail limit and nesting safeguards remain in place; omissions and read failures are marked explicitly with warnings/errors and `complete: false`. All processing remains in the browser. The existing 100 MiB analysis and 50 MiB viewer file limits are unchanged.

Run `npm run test:data` for real IFC typed export, inheritance, units, validation, pagination/selection, partial reads, cancellation and output size safeguards. The inspector Cypress suite also covers table/filter synchronization.

## Guided architecture delivery checklist

The homepage offers an opt-in starter checklist for architecture coordination. Users explicitly select suggested properties (wall IsExternal / LoadBearing, door FireRating), adapt the requirement source, rationale, allowed values and review priority, and then analyse an IFC. The checklist is a product suggestion, not a normative specification or certification. FireRating presence alone does not verify fire performance.

Saved project profiles now also retain the selected built-in wall checks and delivery purpose. Existing profiles remain readable. Results are grouped by rule and review priority with lazy, paginated finding lists; categories with no applicable elements are distinct from passing checks. Custom-property findings record the expected value, actual value and element/type origin, available in the results, viewer and PDF. This adds report content without redesigning its layout.

Requirement metadata is preserved per analysis. Changes to reference text or review priority do not invalidate version comparisons; changes to executable requirements still do. This workflow remains browser-local and does not add accounts, shared projects, IDS conformance or automated delivery approval.

### Grouped finding review
The dashboard now groups findings by rule, IFC category, storey or responsible person, with a review-status filter. Select shown findings (up to 100 per batch), then apply a status and/or responsible person. Selection clears when the filter changes. Comments are preserved; marking Resolved does not change validation results. Exports still include the complete analysis. Changes use the existing local review store, with rollback on write failure and explicit notification if rollback itself fails.
New analyses include compact IFC entity and storey identities for findings. Older results show unavailable spatial/category metadata until reanalysed. Uncontained elements are distinct from unavailable metadata; storeys include Express IDs to distinguish identical names. Multiple storey associations remain explicit. No geometry is loaded for grouping, and existing file-size limits remain unchanged.
Run `node --test tests/finding-groups.cjs tests/construction-workflow.cjs` for grouping, bulk-review persistence, rollback and real IFC spatial metadata coverage.
