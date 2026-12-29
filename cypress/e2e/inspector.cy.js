// Real browser + WASM + WebGL. No suppression of browser exceptions.
describe('IFC inspector', () => {
  beforeEach(() => {
    cy.visit('/index.html');
    cy.get('#fileInput').selectFile('src/examples/geometry_review.ifc', {
      force: true,
    });
    cy.contains('a', 'Open IFC inspector').click();
    cy.get('#reset-view').should('be.enabled');
  });
  const inspect = (id) => {
    cy.get('#element-id').clear().type(String(id));
    cy.get('#inspect-form').submit();
  };
  it('snaps to mesh edges and vertices without using triangulation diagonals', () => {
    cy.window().then(async (win) => {
      const T = await win.Function(
        'return import("/vendor/three.module.js")'
      )();
      const { createMeasurementSnap } = await win.Function(
        'return import("/measurement-snap.mjs")'
      )();
      const mesh = new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.MeshBasicMaterial()
      );
      mesh.userData.expressID = 2;
      mesh.updateMatrixWorld();
      const camera = new T.PerspectiveCamera(45, 1, 0.1, 100);
      camera.position.set(0, 0, 5);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const snapper = createMeasurementSnap();
      const pick = (x, y) => {
        const point = new T.Vector3(x, y, 0),
          screen = point.clone().project(camera);
        return snapper.pick(
          { object: mesh, face: { a: 0, b: 2, c: 1 }, point },
          camera,
          { left: 0, top: 0, width: 600, height: 600 },
          { x: (screen.x + 1) * 300, y: (1 - screen.y) * 300 },
          true,
          () => true
        );
      };
      expect(pick(-0.99, 0.99).snap).to.equal('vertex');
      expect(pick(-0.99, 0).snap).to.equal('edge');
      expect(pick(0, 0).snap).to.equal('surface');
      snapper.clear();
      mesh.geometry.dispose();
      mesh.material.dispose();
    });
    cy.get('#toggle-measure').click();
    cy.get('#measurement-panel').should('be.visible');
    cy.get('#toggle-cuts').click();
    cy.get('#measurement-panel').should('not.be.visible');
    cy.get('#section-cuts').should('be.visible');
  });
  it('saves section cuts with a view and removes them on reset', () => {
    cy.get('#toggle-cuts').click();
    cy.get('#cut-x').check();
    cy.get('#cut-invert-x').check();
    cy.get('#cut-position-x').invoke('val', 35).trigger('input');
    cy.get('#cut-status').should('contain', '1 active');
    cy.get('#saved-views summary').click();
    cy.get('#saved-view-name').type('Internal section');
    cy.get('#save-view').should('be.enabled').click();
    cy.get('#reset-view').click();
    cy.get('#cut-x').should('not.be.checked');
    cy.get('#load-view').click();
    cy.get('#cut-x').should('be.checked');
    cy.get('#cut-invert-x').should('be.checked');
    cy.get('#cut-position-x').should('have.value', '35');
    cy.get('#reset-cuts').click();
    cy.get('#cut-x').should('not.be.checked');
    cy.get('#cut-position-x').should('be.disabled');
  });
  it('restores a saved view after reset and reload', () => {
    cy.get('#issue-select').select('2|material');
    cy.get('#filter-status').select('Failed');
    cy.get('#filter-only').check();
    cy.get('#context').check();
    cy.get('#isolate').click();
    cy.get('#saved-views summary').click();
    cy.get('#saved-view-name').type('Wall review');
    cy.get('#save-view').should('be.enabled').click();
    cy.get('#saved-view-feedback').should('contain', 'Saved “Wall review”');
    // Keep the saved ID: a query alias would re-read the empty select after reload.
    cy.get('#saved-view-list')
      .invoke('val')
      .should('not.be.empty')
      .as('savedViewId', { type: 'static' });
    cy.reload();
    cy.get('#reset-view').should('be.enabled').click();
    cy.get('#saved-views summary').click();
    cy.get('@savedViewId').then((id) => {
      cy.get('#saved-view-list').should('be.enabled').select(id);
      cy.get('#saved-view-list').should('have.value', id);
    });
    cy.get('#load-view').should('be.enabled').click();
    cy.get('#saved-view-feedback').should('contain', 'Applied “Wall review”');
    cy.get('#element-id').should('have.value', '2');
    cy.get('#filter-status').should('have.value', 'Failed');
    cy.get('#filter-only').should('be.checked');
    cy.get('#context').should('be.checked');
    cy.get('#isolate').should('have.attr', 'aria-pressed', 'true');
  });
  it('previews and restores a portable review without overwriting existing notes', () => {
    cy.get('#issue-select').select('2|material');
    cy.get('#review-text').type('Portable review note');
    cy.get('#review-assignee').type('Coordination team');
    cy.get('#review-status').select('In review');
    cy.get('#save-review').click();
    cy.window()
      .then(async (win) => {
        const { readModel } = await win.Function(
          'return import("/model-store.mjs")'
        )();
        const { createReviewBackup } = await win.Function(
          'return import("/review-backup.mjs")'
        )();
        const params = new URLSearchParams(win.location.search);
        const saved = await readModel(params.get('analysis'));
        const text = await createReviewBackup(
          saved.result,
          saved.bytes,
          win.localStorage
        );
        for (const key of Object.keys(win.localStorage))
          if (key.startsWith('bimcheck_review:'))
            win.localStorage.removeItem(key);
        return text;
      })
      .as('reviewBackup');
    cy.reload();
    cy.get('#reset-view').should('be.enabled');
    cy.get('#review-backup summary').click();
    cy.get('@reviewBackup').then((text) => {
      cy.get('[data-backup="file"]').selectFile({
        contents: Cypress.Buffer.from(text),
        fileName: 'review.json',
        mimeType: 'application/json',
      });
    });
    cy.get('[data-backup="status"]').should('contain', '1 notes ready');
    cy.get('#review-text').should('have.value', '');
    cy.get('[data-backup="apply"]').click();
    cy.get('#review-text').should('have.value', 'Portable review note');
    cy.get('#review-assignee').should('have.value', 'Coordination team');
    cy.get('#review-status').should('have.value', 'In review');
    cy.get('@reviewBackup').then((text) => {
      cy.get('[data-backup="file"]').selectFile({
        contents: Cypress.Buffer.from(text),
        fileName: 'review.json',
        mimeType: 'application/json',
      });
    });
    cy.get('[data-backup="status"]').should('contain', '1 existing notes');
    cy.get('[data-backup="apply"]').should('not.be.visible');
  });
  it('synchronizes the data table with filters, findings and element inspection', () => {
    cy.get('#model-table summary').click();
    cy.get('#model-table tbody tr').should('have.length', 2);
    cy.get('[data-table-element-id="3"]').click();
    cy.get('#properties-content').should('contain', 'Concrete');
    cy.get('#element-id').should('have.value', '3');
    cy.get('#issue-select').select('2|material');
    cy.get('[data-table-element-id="2"]').should(
      'have.attr',
      'aria-pressed',
      'true'
    );
    cy.get('#filter-status').select('Failed');
    cy.get('#model-table tbody tr').should('have.length', 1);
    cy.get('[data-action="filtered"]').should('contain', '(1)');
    cy.get('#reset-view').click();
    cy.get('[data-action="selected"]').should('be.disabled');
    cy.get('#model-table tbody tr').should('have.length', 2);
  });
  it('synchronizes findings, properties, drafts and passed elements', () => {
    cy.get('#issue-select').select('2|material');
    cy.get('#properties-content')
      .should('contain', 'Failed')
      .and('contain', 'IFCWALL');
    cy.get('#review-text').type('Preserve this draft');
    inspect(3);
    cy.get('#properties-content')
      .should('contain', 'Passed')
      .and('contain', 'Concrete');
    cy.get('#issue-select').should('have.value', '');
    cy.get('#review-editor').should('not.be.visible');
    cy.get('#export-bcf').should('be.disabled');
    cy.get('#issue-select').select('2|material');
    cy.get('#review-text').should('have.value', 'Preserve this draft');
    cy.get('#save-review').click();
    cy.get('#isolate').click().should('have.attr', 'aria-pressed', 'true');
    cy.get('#reset-view').click();
    cy.get('#isolate').should('be.disabled');
    cy.get('#properties-content').should('contain', 'Select an element');
  });
  it('raycasts a real wall, ignores drag, and supports a collapsible mobile panel', () => {
    inspect(3);
    cy.get('#properties-content').should('contain', 'Concrete');
    cy.get('#element-id').clear();
    // Focus places this wall in the centre of the canvas; click traverses the actual raycaster.
    cy.get('#viewport canvas')
      .trigger('pointerdown', {
        button: 0,
        pointerId: 1,
        clientX: 900,
        clientY: 400,
      })
      .trigger('pointerup', {
        button: 0,
        pointerId: 1,
        clientX: 920,
        clientY: 400,
      });
    cy.get('#element-id').should('have.value', '');
    cy.get('#viewport canvas').then(($canvas) => {
      const rect = $canvas[0].getBoundingClientRect();
      const point = {
        button: 0,
        pointerId: 1,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      };
      cy.wrap($canvas)
        .trigger('pointerdown', point)
        .trigger('pointerup', point);
    });
    cy.get('#element-id').should('have.value', '3');
    cy.get('#toggle-properties')
      .click()
      .should('have.attr', 'aria-expanded', 'false');
    cy.get('#properties-panel').should('not.be.visible');
    cy.get('#toggle-properties').click();
    cy.viewport(390, 844);
    cy.get('#properties-panel').should('be.visible');
    cy.document().then((doc) =>
      expect(doc.documentElement.scrollWidth).to.be.at.most(390)
    );
    cy.screenshot('inspector-mobile', { capture: 'fullPage' });
  });
  it('opens a model without findings and keeps doors unchecked', () => {
    cy.visit('/index.html');
    cy.readFile('src/examples/geometry_review.ifc').then((source) => {
      const content = source
        .replace('(#3),#4', '(#2,#3),#4')
        .replace(
          'ENDSEC;\r\nEND-ISO',
          "#60=IFCDOOR('0000000000000000000060',$,'Door',$,$,#20,#30,$,2.,1.,.DOOR.,.NOTDEFINED.,$);\r\nENDSEC;\r\nEND-ISO"
        );
      // Normalize line endings for both Windows and Linux checkouts.
      const normalized = content.includes('#60=')
        ? content
        : content.replace(
            'ENDSEC;\nEND-ISO',
            "#60=IFCDOOR('0000000000000000000060',$,'Door',$,$,#20,#30,$,2.,1.,.DOOR.,.NOTDEFINED.,$);\nENDSEC;\nEND-ISO"
          );
      cy.get('#fileInput').selectFile(
        {
          contents: Cypress.Buffer.from(normalized),
          fileName: 'passed-with-door.ifc',
        },
        { force: true }
      );
    });
    cy.get('#totalIssues').should('have.text', '0');
    cy.contains('a', 'Open IFC inspector').click();
    cy.get('#reset-view').should('be.enabled');
    inspect(60);
    cy.get('#properties-content')
      .should('contain', 'IFCDOOR')
      .and('contain', 'Unchecked');
    cy.get('#export-bcf').should('be.disabled');
  });
});
