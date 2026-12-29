describe('Beta recovery and feedback', () => {
  it('recovers from a corrupt IFC and opens the next valid model', () => {
    cy.visit('/index.html');
    cy.get('#fileInput').selectFile({
      contents: Cypress.Buffer.from('This is not an IFC STEP file'),
      fileName: 'broken.ifc',
    }, { force: true });
    cy.get('#analysis-feedback').should('contain', 'Invalid or incomplete IFC');
    cy.get('#resultsSection').should('not.be.visible');
    cy.get('#fileInput').selectFile('src/examples/geometry_review.ifc', { force: true });
    cy.get('#totalIssues').should('have.text', '1');
    cy.contains('a', 'Open IFC inspector').click();
    cy.get('#reset-view').should('be.enabled');
    cy.get('#viewport canvas').should('be.visible');
  });

  it('offers the structured feedback form from each main workspace', () => {
    for (const page of ['index.html', 'dashboard.html', 'viewer.html']) {
      cy.visit('/' + page);
      cy.contains('a', 'Share feedback')
        .should('have.attr', 'href', 'https://github.com/Joyce-Fernandes/BIMCheck/issues/new?template=beta-feedback.yml')
        .and('not.contain', 'analysis=');
    }
  });
});
