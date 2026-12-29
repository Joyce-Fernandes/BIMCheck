# Real-model evidence log

## Duplex architectural export — 23 December 2026

**State: observed, independently unverified.** This is a public reference export, not a customer's project or an official certification result.

- Attribution: BSI (2020), "Duplex Apartment Test Files," buildingSMART International.
- [Source and CC BY 4.0 licence](https://github.com/buildingsmart-community/Community-Sample-Test-Files/blob/9246c02f479e39f928ce11545f89c9b53023a932/IFC%202.3.0.1%20(IFC%202x3)/Duplex%20Apartment/README.md).
- [Unmodified IFC download](https://media.githubusercontent.com/media/buildingsmart-community/Community-Sample-Test-Files/9246c02f479e39f928ce11545f89c9b53023a932/IFC%202.3.0.1%20(IFC%202x3)/Duplex%20Apartment/Duplex_A_20110907.ifc).
- File: `Duplex_A_20110907.ifc`, 2,380,763 bytes; the IFC header identifies IFC2X3 and Autodesk Revit Architecture 2011.
- SHA-256 matched the source's Git LFS pointer: `b347a2c8aa8fff6db896a4417a9c50c22ac0ccd7c5cfc22b99b8d29336c606ed`.
- Analysis environment: Node 22.16.0 on Windows; material, classification and fire-rating checks enabled.
- Observed: 295 elements, 57 walls checked, 114 findings. No expected values have been established independently, so the matrix correctly reports **unverified** and exits nonzero.
- One local run recorded 129 ms for reading/validation after parser initialization and 92,280 KiB peak Node process RSS. These are not browser benchmarks or capacity guarantees.

The model is stored only under the ignored `.local/real-models/` folder. No IFC geometry was modified or committed. The local observation report is `output/quality/duplex-observation.json`.

## Remaining work

### Independently checked subset: wall classification

Direct inspection of STEP entity declarations, without the BIMCheck parser, counted 1 `IFCWALL`, 56 `IFCWALLSTANDARDCASE` and zero `IFCRELASSOCIATESCLASSIFICATION` records. For this exact file, the independently established expectation is therefore 57 walls and 57 missing-classification findings when only classification is enabled. The validator matched those expectations. This verifies that subset only; the earlier all-rules observation remains unverified for material and fire-rating outcomes.

After saving the pinned, unmodified download above at `.local/real-models/Duplex_A_20110907.ifc` and confirming its checksum, reproduce this check with:

```sh
node scripts/model-matrix.cjs tests/duplex-classification.json output/quality/duplex-classification.json
```

This optional corpus test is separate from the default fixture suite and does not download or redistribute the model.

- Independently verify expected rule outcomes, including representative element/type material and property associations.
- Record browser geometry, selection, export and recovery results.
- Extend coverage to other authoring tools, IFC4, disciplines and size bands before making broad compatibility claims.
