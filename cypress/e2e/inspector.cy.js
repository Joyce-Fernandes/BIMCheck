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
