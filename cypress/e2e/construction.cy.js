const fixture = require('../construction-fixture.cjs');

describe('Construction review workflow', () => {
  it('saves requirements, navigates the model, reports saved reviews and compares deliveries', () => {
    cy.visit('/index.html');
    cy.get('#project-name').type('Hospital review');
    cy.get('#add-requirement').click();
    cy.get('.requirement-row').within(() => {
      cy.get('select').first().select('IFCDOOR');
      cy.get('input').eq(0).clear().type('Pset_DoorCommon');
      cy.get('input').eq(2).type('EI60');
    });
    cy.get('#save-project').click();
    const upload = (text, name) => {
      cy.get('#fileInput').selectFile(
        {
          contents: Cypress.Buffer.from(text),
          fileName: name,
          mimeType: 'application/octet-stream',
        },
        { force: true }
      );
      cy.contains('a', 'Open IFC inspector').click();
      cy.get('#reset-view').should('be.enabled');
    };
    upload(fixture, 'delivery-1.ifc');
    cy.location('search').then((search) => {
      const baseline = new URLSearchParams(search).get('analysis');
      cy.get('#filter-entity').select('IFCDOOR');
      cy.get('#filter-status').select('Failed');
      cy.get('#match-count').should('contain', '1 matching elements');
      cy.get('#filter-only').check();
      cy.get('#model-matches [data-element-id="70"]').click();
      cy.get('#properties-content')
        .should('contain', 'IFCDOOR')
        .and('contain', 'EI30');
      cy.get('#review-text').type('Confirm the specified door rating.');
      cy.get('#save-review').click();
      cy.get('#capture-bcf').click();
      cy.get('#bcf-feedback').should('contain', 'Snapshot saved');
      cy.get('#clear-filters').click();
      cy.get('#model-search').type('0000000000000000000003');
      cy.get('#match-count').should('contain', '1 matching elements');
      cy.get('#clear-filters').click();
      cy.get('#spatial-tree > summary').click();
      cy.contains('#spatial-tree summary', 'IFCPROJECT').click();
      cy.contains('#spatial-tree summary', 'Building A').click();
      cy.contains('#spatial-tree summary', 'Ground floor').click();
      cy.get('#spatial-tree [data-element-id="70"]').should('be.visible');
      cy.get('#viewer-pdf').click();
      cy.get('#print-report').should('be.enabled');
      cy.get('main').should('contain', 'Confirm the specified door rating.');
      cy.get('main img').should('have.length', 1);
      cy.window().then((win) => cy.stub(win, 'print').as('print'));
      cy.get('#print-report').click();
      cy.get('@print').should('have.been.calledOnce');
      cy.visit('/index.html');
      cy.get('#project-profile').select('Hospital review');
      upload(
        fixture.replace("IFCLABEL('EI30')", "IFCLABEL('EI60')"),
        'delivery-2.ifc'
      );
      cy.visit('/dashboard.html');
      cy.get('#baseline').select(baseline);
      cy.contains('a', 'View comparison in 3D').click();
      cy.get('#reset-view').should('be.enabled');
      cy.get('#visual-comparison-note').should(
        'contain',
        'No longer failing: 1'
      );
      cy.get('#filter-change').select('resolved');
      cy.get('#match-count').should('contain', '1 matching elements');
      cy.get('#model-matches [data-element-id="70"]').should('exist');
      cy.get('#comparison-legend').should('be.visible');
      cy.get('#reset-view').click();
      cy.get('#comparison-legend').should('not.be.visible');
      cy.viewport(390, 844);
      cy.document().then((doc) =>
        expect(doc.documentElement.scrollWidth).to.be.at.most(390)
      );
    });
  });
});

describe('Guided architecture delivery', () => {
  it('requires an explicit checklist choice and preserves review evidence', () => {
    cy.visit('/index.html');
    cy.get('#apply-delivery').click();
    cy.get('#delivery-status').should('contain', 'Select at least one');
    cy.get('[data-delivery-candidate="coord-door-fire-v1"]').check();
    cy.get('#apply-delivery').click().click();
    cy.get('.requirement-row').should('have.length', 1);
    cy.get('#project-name').type('Coordination QA');
    cy.get('.requirement-row').within(() => {
      cy.get('[aria-label="Allowed values (separate with |)"]').type('EI60');
      cy.get('[aria-label="Requirement source / reference"]')
        .clear()
        .type('Project brief section 2');
      cy.get('[aria-label="Review priority"]').select('High');
    });
    cy.get('#rule-material').uncheck();
    cy.get('#save-project').click();
    cy.reload();
    cy.get('#project-profile').select('Coordination QA');
    cy.get('#rule-material').should('not.be.checked');
    cy.get('#fileInput').selectFile(
      {
        contents: Cypress.Buffer.from(fixture),
        fileName: 'coordination.ifc',
        mimeType: 'application/octet-stream',
      },
      { force: true }
    );
    cy.get('#delivery-review summary')
      .should('contain', 'High priority')
      .click();
    cy.get('#delivery-review')
      .should('contain', 'EI30')
      .and('contain', 'Project brief section 2');
    cy.contains('#delivery-review a', 'Inspect in 3D').click();
    cy.get('#reset-view').should('be.enabled');
    cy.get('#properties-content')
      .should('contain', 'EI30')
      .and('contain', 'Project brief section 2');
    cy.get('#viewer-pdf').click();
    cy.get('#print-report').should('be.enabled');
    cy.get('main')
      .should('contain', 'Architecture delivery for coordination')
      .and('contain', 'Project brief section 2');
  });
});
