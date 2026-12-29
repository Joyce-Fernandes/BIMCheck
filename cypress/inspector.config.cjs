const { defineConfig } = require('cypress');
module.exports = defineConfig({
  video: false,
  e2e: {
    baseUrl: 'http://localhost:3000',
    supportFile: false,
    specPattern: [
      'cypress/e2e/inspector.cy.js',
      'cypress/e2e/construction.cy.js',
      'cypress/e2e/beta-stability.cy.js',
    ],
    defaultCommandTimeout: 20000,
  },
  viewportWidth: 1440,
  viewportHeight: 1000,
});
