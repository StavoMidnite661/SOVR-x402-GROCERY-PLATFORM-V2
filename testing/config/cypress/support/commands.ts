// Custom commands for Cypress tests
import 'cypress-real-events';

Cypress.Commands.add('login', (username: string, password: string) => {
  cy.session([username, password], () => {
    cy.visit('/login');
    cy.get('[data-cy=username-input]').type(username);
    cy.get('[data-cy=password-input]').type(password);
    cy.get('[data-cy=login-button]').click();
    cy.url().should('not.include', '/login');
  });
});

Cypress.Commands.add('createAccount', (userData: any) => {
  cy.get('[data-cy=create-account-button]').click();
  cy.get('[data-cy=email-input]').type(userData.email);
  cy.get('[data-cy=phone-input]').type(userData.phone);
  cy.get('[data-cy=kyc-level-select]').select(userData.kycLevel);
  cy.get('[data-cy=submit-account-button]').click();
});

Cypress.Commands.add('createWallet', (walletData: any) => {
  cy.get('[data-cy=create-wallet-button]').click();
  cy.get('[data-cy=currency-select]').select(walletData.currency);
  cy.get('[data-cy=wallet-label-input]').type(walletData.label);
  cy.get('[data-cy=submit-wallet-button]').click();
});

Cypress.Commands.add('createTransaction', (txData: any) => {
  cy.get('[data-cy=create-transaction-button]').click();
  cy.get('[data-cy=from-wallet-select]').select(txData.fromWallet);
  cy.get('[data-cy=to-address-input]').type(txData.toAddress);
  cy.get('[data-cy=amount-input]').type(txData.amount.toString());
  cy.get('[data-cy=currency-select]').select(txData.currency);
  cy.get('[data-cy=memo-input]').type(txData.memo);
  cy.get('[data-cy=submit-transaction-button]').click();
});

Cypress.Commands.add('checkCompliance', (transactionId: string) => {
  cy.visit(`/transactions/${transactionId}`);
  cy.get('[data-cy=compliance-status]').should('be.visible');
  cy.get('[data-cy=compliance-report]').should('contain', 'compliant');
});

Cypress.Commands.add('mockApiResponse', (endpoint: string, response: any) => {
  cy.intercept('GET', endpoint, {
    statusCode: 200,
    body: response,
  }).as(endpoint.replace('/', '_'));
});

Cypress.Commands.add('mockApiError', (endpoint: string, errorCode: number = 500) => {
  cy.intercept('GET', endpoint, {
    statusCode: errorCode,
    body: { error: 'Mocked API error' },
  }).as(endpoint.replace('/', '_'));
});

declare global {
  namespace Cypress {
    interface Chainable {
      login(username: string, password: string): Chainable<void>;
      createAccount(userData: any): Chainable<void>;
      createWallet(walletData: any): Chainable<void>;
      createTransaction(txData: any): Chainable<void>;
      checkCompliance(transactionId: string): Chainable<void>;
      mockApiResponse(endpoint: string, response: any): Chainable<void>;
      mockApiError(endpoint: string, errorCode?: number): Chainable<void>;
    }
  }
}
