describe('SOVR Financial Platform E2E Tests', () => {
  beforeEach(() => {
    cy.visit('/');
    cy.clearLocalStorage();
    cy.clearCookies();
  });

  describe('User Registration and KYC Flow', () => {
    it('should complete full registration with KYC verification', () => {
      // Step 1: Navigate to registration
      cy.get('[data-cy=register-link]').click();
      cy.url().should('include', '/register');

      // Step 2: Fill registration form
      cy.get('[data-cy=email-input]').type('test.user@example.com');
      cy.get('[data-cy=password-input]').type('SecurePassword123!');
      cy.get('[data-cy=confirm-password-input]').type('SecurePassword123!');
      cy.get('[data-cy=terms-checkbox]').check();
      cy.get('[data-cy=privacy-checkbox]').check();

      // Step 3: Submit registration
      cy.get('[data-cy=register-button]').click();
      cy.url().should('include', '/kyc');
      
      // Step 4: Complete KYC Level 1
      cy.get('[data-cy=first-name-input]').type('John');
      cy.get('[data-cy=last-name-input]').type('Doe');
      cy.get('[data-cy=dob-input]').type('1990-01-01');
      cy.get('[data-cy=address-input]').type('123 Main St');
      cy.get('[data-cy=city-input]').type('New York');
      cy.get('[data-cy=zip-input]').type('10001');
      cy.get('[data-cy=country-select]').select('US');
      
      cy.get('[data-cy=upload-id-button]').selectFile('cypress/fixtures/test-id.jpg');
      cy.get('[data-cy=upload-proof-address-button]').selectFile('cypress/fixtures/test-proof.jpg');
      
      cy.get('[data-cy=submit-kyc-button]').click();
      
      // Step 5: Verify KYC processing message
      cy.get('[data-cy=kyc-processing-message]').should('contain', 'KYC verification in progress');
      cy.url().should('include', '/kyc/pending');
    });

    it('should handle KYC rejection and resubmission', () => {
      cy.login('test.user@example.com', 'SecurePassword123!');
      cy.visit('/kyc');
      
      // Simulate rejection
      cy.get('[data-cy=kyc-status]').should('contain', 'rejected');
      cy.get('[data-cy=rejection-reason]').should('contain', 'Document quality insufficient');
      
      // Reupload documents
      cy.get('[data-cy=resubmit-documents-button]').click();
      cy.get('[data-cy=upload-id-button]').selectFile('cypress/fixtures/test-id-hd.jpg');
      cy.get('[data-cy=upload-proof-address-button]').selectFile('cypress/fixtures/test-proof-hd.jpg');
      cy.get('[data-cy=submit-kyc-button]').click();
      
      cy.get('[data-cy=kyc-processing-message]').should('be.visible');
    });
  });

  describe('Wallet Management Flow', () => {
    beforeEach(() => {
      cy.login('test.user@example.com', 'SecurePassword123!');
      cy.visit('/dashboard');
    });

    it('should create Bitcoin wallet successfully', () => {
      // Step 1: Navigate to wallets
      cy.get('[data-cy=wallets-menu]').click();
      cy.get('[data-cy=create-wallet-button]').click();

      // Step 2: Configure wallet
      cy.get('[data-cy=currency-select]').select('BTC');
      cy.get('[data-cy=wallet-label-input]').type('My Main Wallet');
      cy.get('[data-cy=encryption-level-select]').select('standard');
      cy.get('[data-cy=backup-phrase-checkbox]').check();

      // Step 3: Generate wallet
      cy.get('[data-cy=generate-wallet-button]').click();
      
      // Step 4: Backup phrase verification
      cy.get('[data-cy=backup-phrase-display]').should('be.visible');
      cy.get('[data-cy=backup-phrase-words]').should('have.length', 12);
      
      // Verify backup phrase
      cy.get('[data-cy=word-1-input]').type('abandon');
      cy.get('[data-cy=word-2-input]').type('ability');
      cy.get('[data-cy=word-3-input]').type('able');
      cy.get('[data-cy=backup-confirm-checkbox]').check();
      
      cy.get('[data-cy=complete-wallet-creation-button]').click();

      // Step 5: Verify wallet created
      cy.get('[data-cy=wallet-list]').should('contain', 'My Main Wallet');
      cy.get('[data-cy=wallet-address]').should('be.visible');
      cy.get('[data-cy=wallet-balance]').should('contain', '0.00000000');
    });

    it('should create multi-signature wallet', () => {
      cy.get('[data-cy=create-wallet-button]').click();
      cy.get('[data-cy=wallet-type-select]').select('multi-signature');
      
      // Configure multi-sig
      cy.get('[data-cy=required-signatures-input]').type('2');
      cy.get('[data-cy=add-signer-button]').click();
      cy.get('[data-cy=signer-1-input]').type('0x742d35Cc6634C0532925a3b8D4d9c1eD8b3C3F3e');
      cy.get('[data-cy=add-signer-button]').click();
      cy.get('[data-cy=signer-2-input]').type('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed');
      
      cy.get('[data-cy=currency-select]').select('ETH');
      cy.get('[data-cy=wallet-label-input]').type('MultiSig Treasury');
      
      cy.get('[data-cy=generate-wallet-button]').click();
      cy.get('[data-cy=complete-wallet-creation-button]').click();
      
      cy.get('[data-cy=wallet-list]').should('contain', 'MultiSig Treasury');
      cy.get('[data-cy=required-signatures]').should('contain', '2 of 2');
    });

    it('should backup and recover wallet', () => {
      // Go to existing wallet
      cy.get('[data-cy=wallet-item]').first().click();
      cy.get('[data-cy=backup-wallet-button]').click();
      
      // Show backup phrase
      cy.get('[data-cy=show-backup-phrase]').click();
      cy.get('[data-cy=backup-phrase-display]').should('be.visible');
      
      // Download backup
      cy.get('[data-cy=download-backup-button]').click();
      
      // Test recovery
      cy.get('[data-cy=recover-wallet-button]').click();
      cy.get('[data-cy=import-backup-input]').selectFile('cypress/fixtures/wallet-backup.json');
      cy.get('[data-cy=recover-button]').click();
      
      cy.get('[data-cy=recovered-wallet-address]').should('be.visible');
    });
  });

  describe('Transaction Flow', () => {
    beforeEach(() => {
      cy.login('test.user@example.com', 'SecurePassword123!');
      cy.visit('/dashboard');
      
      // Ensure we have a funded wallet
      cy.get('[data-cy=wallets-menu]').click();
      cy.get('[data-cy=wallet-item]').first().click();
      
      // Mock funding for testing
      cy.get('[data-cy=fund-wallet-button]').click();
      cy.get('[data-cy=fund-amount-input]').type('1.0');
      cy.get('[data-cy=confirm-funding-button]').click();
    });

    it('should complete simple transaction flow', () => {
      // Step 1: Create transaction
      cy.get('[data-cy=send-transaction-button]').click();
      
      // Step 2: Fill transaction details
      cy.get('[data-cy=from-wallet-select]').should('be.visible');
      cy.get('[data-cy=to-address-input]').type('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
      cy.get('[data-cy=amount-input]').type('0.1');
      cy.get('[data-cy=transaction-fee-select]').select('standard');
      cy.get('[data-cy=memo-input]').type('Test transaction');
      
      // Step 3: Review and confirm
      cy.get('[data-cy=review-transaction-button]').click();
      cy.get('[data-cy=transaction-summary]').should('contain', '0.1 BTC');
      cy.get('[data-cy=transaction-fee]').should('be.visible');
      cy.get('[data-cy=confirm-send-button]').click();
      
      // Step 4: Enter password to sign
      cy.get('[data-cy=transaction-password-input]').type('SecurePassword123!');
      cy.get('[data-cy=sign-transaction-button]').click();
      
      // Step 5: Verify transaction created
      cy.get('[data-cy=transaction-created-message]').should('contain', 'Transaction created');
      cy.get('[data-cy=transaction-hash]').should('be.visible');
      
      // Step 6: Check transaction status
      cy.visit('/transactions');
      cy.get('[data-cy=transaction-item]').first().should('contain', '0.1 BTC');
      cy.get('[data-cy=transaction-status]').should('contain', 'pending');
    });

    it('should handle transaction with compliance checks', () => {
      cy.get('[data-cy=send-transaction-button]').click();
      cy.get('[data-cy=to-address-input]').type('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
      cy.get('[data-cy=amount-input]').type('10'); // High value to trigger compliance
      cy.get('[data-cy=review-transaction-button]').click();
      
      // Step 3: Verify compliance checks
      cy.get('[data-cy=compliance-checks-section]').should('be.visible');
      cy.get('[data-cy=aml-check]').should('contain', 'checking...');
      cy.get('[data-cy=kyc-check]').should('contain', 'verified');
      cy.get('[data-cy=risk-assessment]').should('be.visible');
      
      // Wait for compliance checks to complete
      cy.get('[data-cy=compliance-checks-complete]', { timeout: 30000 }).should('be.visible');
      
      if (cy.get('[data-cy=compliance-passed]').should('be.visible')) {
        cy.get('[data-cy=confirm-send-button]').click();
      } else {
        cy.get('[data-cy=compliance-failed]').should('be.visible');
        cy.get('[data-cy=transaction-rejected-message]').should('contain', 'Failed compliance');
      }
    });

    it('should handle transaction failure gracefully', () => {
      // Mock network failure
      cy.intercept('POST', '/api/transactions', { forceNetworkError: true }).as('networkError');
      
      cy.get('[data-cy=send-transaction-button]').click();
      cy.get('[data-cy=to-address-input]').type('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
      cy.get('[data-cy=amount-input]').type('0.1');
      cy.get('[data-cy=review-transaction-button]').click();
      cy.get('[data-cy=confirm-send-button]').click();
      
      // Wait for network error
      cy.wait('@networkError');
      
      // Verify error handling
      cy.get('[data-cy=error-message]').should('contain', 'Network error');
      cy.get('[data-cy=retry-button]').should('be.visible');
      
      // Retry transaction
      cy.get('[data-cy=retry-button]').click();
      cy.url().should('include', '/transactions/new');
    });
  });

  describe('Multi-signature Transaction Flow', () => {
    beforeEach(() => {
      cy.login('admin@example.com', 'AdminPassword123!');
      cy.visit('/dashboard');
    });

    it('should create multi-signature transaction', () => {
      // Go to multi-sig wallet
      cy.get('[data-cy=wallets-menu]').click();
      cy.get('[data-cy=multi-sig-wallet]').click();
      
      // Create transaction
      cy.get('[data-cy=create-transaction-button]').click();
      cy.get('[data-cy=to-address-input]').type('0x742d35Cc6634C0532925a3b8D4d9c1eD8b3C3F3e');
      cy.get('[data-cy=amount-input]').type('5.0');
      cy.get('[data-cy=memo-input]').type('Multi-sig transaction');
      
      cy.get('[data-cy=review-transaction-button]').click();
      cy.get('[data-cy=required-signatures]').should('contain', '2 of 2');
      
      cy.get('[data-cy=confirm-send-button]').click();
      
      // Sign as first signer
      cy.get('[data-cy=signature-prompt]').should('be.visible');
      cy.get('[data-cy=password-input]').type('AdminPassword123!');
      cy.get('[data-cy=sign-button]').click();
      
      cy.get('[data-cy=signature-1-confirmed]').should('be.visible');
      cy.get('[data-cy=awaiting-signatures]').should('contain', '1 remaining');
    });

    it('should approve transaction as second signer', () => {
      // Login as second signer
      cy.logout();
      cy.login('signer2@example.com', 'SignerPassword123!');
      cy.visit('/wallets');
      
      // Find pending transaction
      cy.get('[data-cy=pending-transactions]').should('be.visible');
      cy.get('[data-cy=pending-transaction-item]').first().click();
      
      // Review and approve
      cy.get('[data-cy=transaction-details]').should('contain', '5.0 ETH');
      cy.get('[data-cy=signature-1-present]').should('be.visible');
      cy.get('[data-cy=approve-button]').click();
      cy.get('[data-cy=password-input]').type('SignerPassword123!');
      cy.get('[data-cy=sign-button]').click();
      
      // Verify transaction executed
      cy.get('[data-cy=transaction-executed]').should('be.visible');
      cy.get('[data-cy=transaction-hash]').should('be.visible');
    });
  });

  describe('Compliance and Reporting', () => {
    beforeEach(() => {
      cy.login('admin@example.com', 'AdminPassword123!');
      cy.visit('/compliance');
    });

    it('should view compliance dashboard', () => {
      cy.get('[data-cy=compliance-overview]').should('be.visible');
      cy.get('[data-cy=compliance-score]').should('contain', '%');
      cy.get('[data-cy=kyc-completion-rate]').should('be.visible');
      cy.get('[data-cy=aml-alerts]').should('be.visible');
      
      // Check different compliance metrics
      cy.get('[data-cy=pci-dss-status]').should('contain', 'compliant');
      cy.get('[data-cy=gdpr-compliance]').should('contain', 'compliant');
      cy.get('[data-cy=sox-compliance]').should('contain', 'compliant');
    });

    it('should generate compliance report', () => {
      cy.get('[data-cy=generate-report-button]').click();
      
      // Select report type
      cy.get('[data-cy=report-type-select]').select('PCI-DSS');
      cy.get('[data-cy=date-range-select]').select('last-quarter');
      cy.get('[data-cy=include-violations-checkbox]').check();
      cy.get('[data-cy=include-recommendations-checkbox]').check();
      
      cy.get('[data-cy=generate-button]').click();
      
      // Verify report generation
      cy.get('[data-cy=report-generation-progress]').should('be.visible');
      cy.get('[data-cy=download-report-button]', { timeout: 30000 }).should('be.visible');
    });

    it('should review AML alerts', () => {
      cy.get('[data-cy=aml-alerts-tab]').click();
      
      // Check alert list
      cy.get('[data-cy=alert-item]').should('have.length.greaterThan', 0);
      
      // Review specific alert
      cy.get('[data-cy=alert-item]').first().click();
      cy.get('[data-cy=alert-details]').should('be.visible');
      cy.get('[data-cy=alert-risk-score]').should('contain', 'Risk Score:');
      
      // Take action on alert
      cy.get('[data-cy=mark-false-positive-button]').click();
      cy.get('[data-cy=action-reason-input]').type('False positive - legitimate transaction');
      cy.get('[data-cy=submit-action-button]').click();
      
      cy.get('[data-cy=alert-status]').should('contain', 'resolved');
    });
  });

  describe('Security Features', () => {
    beforeEach(() => {
      cy.login('test.user@example.com', 'SecurePassword123!');
      cy.visit('/settings');
    });

    it('should enable two-factor authentication', () => {
      cy.get('[data-cy=security-tab]').click();
      cy.get('[data-cy=enable-2fa-button]').click();
      
      // Scan QR code with authenticator app
      cy.get('[data-cy=qr-code]').should('be.visible');
      cy.get('[data-cy=secret-key]').should('be.visible');
      
      // Enter TOTP code
      cy.get('[data-cy=totp-input]').type('123456');
      cy.get('[data-cy=verify-2fa-button]').click();
      
      // Verify 2FA enabled
      cy.get('[data-cy=2fa-enabled-message]').should('contain', '2FA enabled successfully');
    });

    it('should handle device authorization', () => {
      cy.get('[data-cy=trusted-devices-section]').should('be.visible');
      cy.get('[data-cy=add-device-button]').click();
      
      // Name new device
      cy.get('[data-cy=device-name-input]').type('Chrome Browser');
      cy.get('[data-cy=device-ip-input]').should('contain', '127.0.0.1');
      cy.get('[data-cy=device-location-input]').type('New York, US');
      
      cy.get('[data-cy=authorize-device-button]').click();
      
      cy.get('[data-cy=device-list]').should('contain', 'Chrome Browser');
    });

    it('should show login history', () => {
      cy.get('[data-cy=login-history-tab]').click();
      
      // Check login history
      cy.get('[data-cy=login-history-item]').should('have.length.greaterThan', 0);
      
      // Check latest login details
      cy.get('[data-cy=login-item]').first().should('contain', 'Successful');
      cy.get('[data-cy=login-ip]').should('be.visible');
      cy.get('[data-cy=login-location]').should('be.visible');
      cy.get('[data-cy=login-timestamp]').should('be.visible');
      
      // Test revoke suspicious session
      if (cy.get('[data-cy=suspicious-login-indicator]').should('be.visible')) {
        cy.get('[data-cy=revoke-session-button]').click();
        cy.get('[data-cy=revoke-confirm-button]').click();
      }
    });
  });
});
