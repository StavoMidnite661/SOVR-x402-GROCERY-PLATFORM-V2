/**
 * Compliance Checker for E-commerce Adapters
 * Integrates with PCI DSS, AML, KYC, and fraud detection
 */

import {
  Transaction,
  ComplianceResult,
  ComplianceCheck,
  BalanceVerification,
  PaymentData
} from '../base/types';

export interface ComplianceConfig {
  enablePCICheck: boolean;
  enableAMLCheck: boolean;
  enableKYC: boolean;
  enableSanctionsScreening: boolean;
  enableFraudDetection: boolean;
  maxTransactionAmount: number;
  dailyTransactionLimit: number;
  weeklyTransactionLimit: number;
  monthlyTransactionLimit: number;
  highRiskCountries: string[];
  merchantCategories: string[];
}

export interface CustomerRiskProfile {
  customerId: string;
  riskScore: number;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  flags: string[];
  lastAssessment: Date;
  sanctionsScreened: boolean;
  pepStatus: boolean;
}

export interface TransactionMonitoringRule {
  id: string;
  name: string;
  description: string;
  condition: string;
  action: 'block' | 'review' | 'flag' | 'allow';
  enabled: boolean;
}

/**
 * Real-time transaction monitoring service
 */
export class TransactionMonitor {
  private rules: TransactionMonitoringRule[] = [];
  private transactionHistory: Map<string, { amount: number; date: Date; merchantId: string }[]> = new Map();
  private config: ComplianceConfig;

  constructor(config: ComplianceConfig) {
    this.config = config;
    this.initializeRules();
  }

  /**
   * Monitor transaction for compliance violations
   */
  async monitorTransaction(transaction: Transaction, customerProfile?: CustomerRiskProfile): Promise<{
    violations: string[];
    shouldBlock: boolean;
    riskScore: number;
  }> {
    const violations: string[] = [];
    let riskScore = 0;

    // Check transaction limits
    const limitViolation = await this.checkTransactionLimits(transaction);
    if (limitViolation.violated) {
      violations.push(limitViolation.reason);
      riskScore += 0.3;
    }

    // Check customer risk profile
    if (customerProfile) {
      if (customerProfile.riskLevel === 'high' || customerProfile.riskLevel === 'critical') {
        violations.push('High-risk customer');
        riskScore += 0.4;
      }

      if (!customerProfile.sanctionsScreened) {
        violations.push('Customer not screened for sanctions');
        riskScore += 0.2;
      }
    }

    // Check geographic risk
    const geoRisk = this.checkGeographicRisk(transaction);
    if (geoRisk.risky) {
      violations.push(geoRisk.reason);
      riskScore += geoRisk.riskScore;
    }

    // Apply monitoring rules
    const ruleViolations = await this.applyMonitoringRules(transaction);
    violations.push(...ruleViolations.violations);
    riskScore += ruleViolations.riskScore;

    // Check suspicious patterns
    const patternRisk = await this.checkSuspiciousPatterns(transaction);
    riskScore += patternRisk.riskScore;

    const shouldBlock = riskScore > 0.7 || violations.length >= 3;

    return {
      violations,
      shouldBlock,
      riskScore: Math.min(riskScore, 1.0)
    };
  }

  private async checkTransactionLimits(transaction: Transaction): Promise<{ violated: boolean; reason?: string }> {
    // Check daily limit
    const dailyTotal = this.getDailyTotal(transaction.merchantId, transaction.customerId);
    if (dailyTotal + transaction.amount > this.config.dailyTransactionLimit) {
      return {
        violated: true,
        reason: 'Daily transaction limit exceeded'
      };
    }

    // Check weekly limit
    const weeklyTotal = this.getWeeklyTotal(transaction.merchantId, transaction.customerId);
    if (weeklyTotal + transaction.amount > this.config.weeklyTransactionLimit) {
      return {
        violated: true,
        reason: 'Weekly transaction limit exceeded'
      };
    }

    // Check monthly limit
    const monthlyTotal = this.getMonthlyTotal(transaction.merchantId, transaction.customerId);
    if (monthlyTotal + transaction.amount > this.config.monthlyTransactionLimit) {
      return {
        violated: true,
        reason: 'Monthly transaction limit exceeded'
      };
    }

    // Check single transaction limit
    if (transaction.amount > this.config.maxTransactionAmount) {
      return {
        violated: true,
        reason: 'Transaction amount exceeds maximum limit'
      };
    }

    return { violated: false };
  }

  private checkGeographicRisk(transaction: Transaction): { risky: boolean; reason?: string; riskScore: number } {
    // This would typically check against a database of high-risk countries
    // For now, using a simplified implementation
    const highRiskCountries = this.config.highRiskCountries;
    
    // Extract country from transaction metadata or use default
    const country = transaction.metadata?.country || 'US';
    
    if (highRiskCountries.includes(country)) {
      return {
        risky: true,
        reason: `Transaction from high-risk country: ${country}`,
        riskScore: 0.4
      };
    }

    return { risky: false, riskScore: 0 };
  }

  private async applyMonitoringRules(transaction: Transaction): Promise<{ violations: string[]; riskScore: number }> {
    const violations: string[] = [];
    let riskScore = 0;

    for (const rule of this.rules.filter(r => r.enabled)) {
      // This would typically evaluate complex conditions
      // For now, using simplified rule evaluation
      if (this.evaluateRule(rule, transaction)) {
        violations.push(`Rule violated: ${rule.name}`);
        
        switch (rule.action) {
          case 'block':
            riskScore += 0.5;
            break;
          case 'review':
            riskScore += 0.3;
            break;
          case 'flag':
            riskScore += 0.1;
            break;
          case 'allow':
            riskScore += 0.0;
            break;
        }
      }
    }

    return { violations, riskScore };
  }

  private evaluateRule(rule: TransactionMonitoringRule, transaction: Transaction): boolean {
    // Simplified rule evaluation - in production, this would use a proper rule engine
    switch (rule.condition) {
      case 'high_amount':
        return transaction.amount > 10000;
      case 'multiple_failures':
        // This would check for multiple failed transactions
        return false; // Simplified
      case 'velocity_check':
        // This would check transaction velocity
        return false; // Simplified
      default:
        return false;
    }
  }

  private async checkSuspiciousPatterns(transaction: Transaction): Promise<{ riskScore: number }> {
    let riskScore = 0;

    // Check for round number amounts (common in money laundering)
    if (transaction.amount % 100 === 0 && transaction.amount >= 1000) {
      riskScore += 0.1;
    }

    // Check for frequent small transactions (structuring)
    const recentTransactions = this.getRecentTransactions(transaction.customerId);
    const smallTransactions = recentTransactions.filter(t => t.amount < 100);
    if (smallTransactions.length > 5) {
      riskScore += 0.2;
    }

    return { riskScore };
  }

  private getDailyTotal(merchantId: string, customerId: string): number {
    const key = `${merchantId}:${customerId}`;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    
    const transactions = this.transactionHistory.get(key) || [];
    return transactions
      .filter(t => t.date >= today)
      .reduce((sum, t) => sum + t.amount, 0);
  }

  private getWeeklyTotal(merchantId: string, customerId: string): number {
    const key = `${merchantId}:${customerId}`;
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - 7);
    
    const transactions = this.transactionHistory.get(key) || [];
    return transactions
      .filter(t => t.date >= weekStart)
      .reduce((sum, t) => sum + t.amount, 0);
  }

  private getMonthlyTotal(merchantId: string, customerId: string): number {
    const key = `${merchantId}:${customerId}`;
    const monthStart = new Date();
    monthStart.setDate(monthStart.getDate() - 30);
    
    const transactions = this.transactionHistory.get(key) || [];
    return transactions
      .filter(t => t.date >= monthStart)
      .reduce((sum, t) => sum + t.amount, 0);
  }

  private getRecentTransactions(customerId: string, limit: number = 10): { amount: number; date: Date; merchantId: string }[] {
    const transactions: { amount: number; date: Date; merchantId: string }[] = [];
    
    for (const [key, txns] of this.transactionHistory.entries()) {
      if (key.includes(`:${customerId}`)) {
        transactions.push(...txns);
      }
    }
    
    return transactions
      .sort((a, b) => b.date.getTime() - a.date.getTime())
      .slice(0, limit);
  }

  /**
   * Record transaction for future monitoring
   */
  recordTransaction(transaction: Transaction): void {
    const key = `${transaction.merchantId}:${transaction.customerId}`;
    const history = this.transactionHistory.get(key) || [];
    
    history.push({
      amount: transaction.amount,
      date: transaction.timestamp,
      merchantId: transaction.merchantId
    });
    
    // Keep only last 1000 transactions per customer
    if (history.length > 1000) {
      history.splice(0, history.length - 1000);
    }
    
    this.transactionHistory.set(key, history);
  }

  private initializeRules(): void {
    this.rules = [
      {
        id: 'high_amount',
        name: 'High Amount Transaction',
        description: 'Flag transactions above $10,000',
        condition: 'high_amount',
        action: 'review',
        enabled: true
      },
      {
        id: 'velocity_check',
        name: 'Transaction Velocity',
        description: 'Monitor rapid successive transactions',
        condition: 'velocity_check',
        action: 'flag',
        enabled: true
      },
      {
        id: 'multiple_failures',
        name: 'Multiple Failed Transactions',
        description: 'Flag accounts with multiple failed payment attempts',
        condition: 'multiple_failures',
        action: 'review',
        enabled: true
      }
    ];
  }
}

/**
 * Comprehensive compliance checker
 */
export class EcommerceComplianceChecker {
  private config: ComplianceConfig;
  private transactionMonitor: TransactionMonitor;

  constructor(config: ComplianceConfig) {
    this.config = config;
    this.transactionMonitor = new TransactionMonitor(config);
  }

  /**
   * Perform comprehensive compliance check on transaction
   */
  async performComplianceCheck(transaction: Transaction, customerProfile?: CustomerRiskProfile): Promise<ComplianceResult> {
    const checks: ComplianceCheck[] = [];
    let passedChecks = 0;
    let totalChecks = 0;

    // PCI DSS Compliance Check
    if (this.config.enablePCICheck) {
      const pciCheck = await this.performPCICheck(transaction);
      checks.push(pciCheck);
      totalChecks++;
      if (pciCheck.passed) passedChecks++;
    }

    // AML Check
    if (this.config.enableAMLCheck) {
      const amlCheck = await this.performAMLCheck(transaction, customerProfile);
      checks.push(amlCheck);
      totalChecks++;
      if (amlCheck.passed) passedChecks++;
    }

    // KYC Check
    if (this.config.enableKYC && customerProfile) {
      const kycCheck = await this.performKYCCheck(customerProfile);
      checks.push(kycCheck);
      totalChecks++;
      if (kycCheck.passed) passedChecks++;
    }

    // Sanctions Screening
    if (this.config.enableSanctionsScreening) {
      const sanctionsCheck = await this.performSanctionsScreening(transaction);
      checks.push(sanctionsCheck);
      totalChecks++;
      if (sanctionsCheck.passed) passedChecks++;
    }

    // Fraud Detection
    if (this.config.enableFraudDetection) {
      const fraudCheck = await this.performFraudCheck(transaction, customerProfile);
      checks.push(fraudCheck);
      totalChecks++;
      if (fraudCheck.passed) passedChecks++;
    }

    // Transaction Monitoring
    const monitoringResult = await this.transactionMonitor.monitorTransaction(transaction, customerProfile);
    
    // Record transaction for future monitoring
    this.transactionMonitor.recordTransaction(transaction);

    const passed = checks.every(check => check.passed) && !monitoringResult.shouldBlock;
    const riskScore = 1 - (passedChecks / totalChecks) + (monitoringResult.riskScore * 0.5);

    let recommendation: 'approve' | 'review' | 'decline';
    if (riskScore < 0.3) {
      recommendation = 'approve';
    } else if (riskScore < 0.7) {
      recommendation = 'review';
    } else {
      recommendation = 'decline';
    }

    return {
      passed,
      riskScore: Math.min(riskScore, 1.0),
      checks,
      recommendation,
      message: passed ? 'Transaction approved' : 'Transaction requires review',
      details: {
        monitoringViolations: monitoringResult.violations,
        shouldBlock: monitoringResult.shouldBlock,
        customerProfile: customerProfile ? {
          riskLevel: customerProfile.riskLevel,
          flags: customerProfile.flags
        } : undefined
      }
    };
  }

  /**
   * Verify real-time balance with compliance checks
   */
  async verifyBalanceWithCompliance(accountId: string, transactionAmount: number): Promise<BalanceVerification> {
    // This would integrate with actual balance verification services
    const verification: BalanceVerification = {
      accountId,
      verified: true,
      availableBalance: 10000, // Mock data
      pendingBalance: 500,
      currency: 'USD',
      lastVerifiedAt: new Date()
    };

    // Add compliance validation
    if (transactionAmount > verification.availableBalance) {
      verification.verified = false;
      verification.error = 'Insufficient balance for transaction';
    }

    return verification;
  }

  private async performPCICheck(transaction: Transaction): Promise<ComplianceCheck> {
    // Mock PCI DSS check - in production, this would validate against PCI standards
    const passed = transaction.paymentMethod !== undefined && transaction.amount > 0;
    
    return {
      name: 'PCI DSS Compliance',
      passed,
      score: passed ? 1.0 : 0.0,
      details: passed ? 'Payment data handled according to PCI DSS standards' : 'PCI compliance validation failed',
      timestamp: new Date()
    };
  }

  private async performAMLCheck(transaction: Transaction, customerProfile?: CustomerRiskProfile): Promise<ComplianceCheck> {
    // Mock AML check - in production, this would integrate with AML systems
    let score = 1.0;
    
    if (customerProfile?.riskLevel === 'high' || customerProfile?.riskLevel === 'critical') {
      score = 0.0;
    }
    
    const passed = score > 0.5;
    
    return {
      name: 'AML Screening',
      passed,
      score,
      details: passed ? 'AML screening passed' : 'AML red flags detected',
      timestamp: new Date()
    };
  }

  private async performKYCCheck(customerProfile: CustomerRiskProfile): Promise<ComplianceCheck> {
    // Mock KYC check - in production, this would integrate with KYC providers
    const passed = customerProfile.lastAssessment > new Date(Date.now() - 365 * 24 * 60 * 60 * 1000); // Within 1 year
    
    return {
      name: 'KYC Verification',
      passed,
      score: passed ? 1.0 : 0.0,
      details: passed ? 'KYC verification current' : 'KYC verification expired',
      timestamp: new Date()
    };
  }

  private async performSanctionsScreening(transaction: Transaction): Promise<ComplianceCheck> {
    // Mock sanctions screening - in production, this would check against sanctions lists
    const passed = !transaction.metadata?.sanctionsFlag;
    
    return {
      name: 'Sanctions Screening',
      passed,
      score: passed ? 1.0 : 0.0,
      details: passed ? 'No sanctions violations detected' : 'Sanctions screening failed',
      timestamp: new Date()
    };
  }

  private async performFraudCheck(transaction: Transaction, customerProfile?: CustomerRiskProfile): Promise<ComplianceCheck> {
    // Mock fraud check - in production, this would use ML fraud detection
    let score = 0.8; // Start with good score
    
    // Reduce score based on risk factors
    if (customerProfile?.riskLevel === 'high') {
      score -= 0.4;
    }
    
    if (transaction.amount > 5000) {
      score -= 0.2;
    }
    
    const passed = score > 0.5;
    
    return {
      name: 'Fraud Detection',
      passed,
      score,
      details: passed ? 'No fraud indicators detected' : 'Fraud risk detected',
      timestamp: new Date()
    };
  }

  /**
   * Get customer risk profile
   */
  async getCustomerRiskProfile(customerId: string): Promise<CustomerRiskProfile> {
    // Mock implementation - in production, this would fetch from risk management system
    return {
      customerId,
      riskScore: 0.3,
      riskLevel: 'low',
      flags: [],
      lastAssessment: new Date(),
      sanctionsScreened: true,
      pepStatus: false
    };
  }
}
