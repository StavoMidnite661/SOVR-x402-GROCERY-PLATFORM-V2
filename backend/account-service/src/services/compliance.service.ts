import axios from 'axios';
import { logger } from '../database/logger';
import { CacheManager } from '../database/redis';
import { User, AMLStatus, ComplianceError, FinancialMath } from '../types';
import { config } from '../config';
import { v4 as uuidv4 } from 'uuid';

/**
 * Compliance Service Integration
 * Handles AML, KYC, sanctions screening, and Travel Rule compliance
 */
export class ComplianceService {
  private serviceUrl: string;

  constructor() {
    this.serviceUrl = config.services.compliance;
  }

  /**
   * Check AML (Anti-Money Laundering) status for a user
   */
  async checkAML(userId: string, amount?: string): Promise<AMLStatus> {
    try {
      // Check cache first
      const cacheKey = `aml:${userId}`;
      const cached = await CacheManager.getCachedComplianceCheck(userId, 'aml');
      
      if (cached && !amount) {
        return cached.status;
      }

      // Check if amount requires enhanced screening
      const amountBN = amount ? FinancialMath.from(amount) : FinancialMath.ZERO;
      const screeningThreshold = FinancialMath.from(config.compliance.travelRuleThreshold.toString());

      if (amount && amountBN.lt(screeningThreshold)) {
        // Below threshold, return cached status or clear status
        const status = cached?.status || AMLStatus.CLEAR;
        await CacheManager.cacheComplianceCheck(userId, 'aml', { status, checkedAt: new Date() });
        return status;
      }

      // Make API call to compliance service
      const response = await axios.post(`${this.serviceUrl}/aml/check`, {
        userId,
        amount: amountBN.toString(),
        timestamp: new Date().toISOString()
      }, {
        timeout: 10000,
        headers: {
          'Content-Type': 'application/json',
          'X-Request-ID': uuidv4()
        }
      });

      const result = response.data;
      
      // Cache the result
      await CacheManager.cacheComplianceCheck(userId, 'aml', {
        status: result.status,
        riskScore: result.riskScore,
        checkedAt: new Date(),
        details: result.details
      });

      logger.complianceCheck(userId, result.status, {
        amount: amountBN.toString(),
        riskScore: result.riskScore
      });

      return result.status;
    } catch (error) {
      logger.error('AML check failed', {
        userId,
        amount,
        error: error instanceof Error ? error.message : 'Unknown error'
      });

      // On error, default to UNDER_REVIEW for safety
      return AMLStatus.UNDER_REVIEW;
    }
  }

  /**
   * Perform sanctions screening for a user
   */
  async performSanctionsScreening(userId: string): Promise<boolean> {
    try {
      // Check cache first
      const cached = await CacheManager.getCachedComplianceCheck(userId, 'sanctions');
      
      if (cached && cached.screened) {
        return cached.result;
      }

      // Make API call to compliance service
      const response = await axios.post(`${this.serviceUrl}/sanctions/screen`, {
        userId,
        timestamp: new Date().toISOString()
      }, {
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'X-Request-ID': uuidv4()
        }
      });

      const result = response.data;
      
      // Cache the result
      await CacheManager.cacheComplianceCheck(userId, 'sanctions', {
        screened: true,
        result: result.cleared,
        checkedAt: new Date(),
        details: result.details
      });

      logger.complianceCheck(userId, result.cleared ? 'sanctions_cleared' : 'sanctions_flagged', {
        method: 'automated_screening'
      });

      return result.cleared;
    } catch (error) {
      logger.error('Sanctions screening failed', {
        userId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });

      // On error, assume flagged for safety
      return false;
    }
  }

  /**
   * Get Travel Rule compliance for cross-border transactions
   */
  async getTravelRuleCompliance(
    amount: string,
    fromCountry: string,
    toCountry: string,
    userId: string
  ): Promise<boolean> {
    try {
      const amountBN = FinancialMath.from(amount);
      const threshold = FinancialMath.from(config.compliance.travelRuleThreshold.toString());

      // Only apply Travel Rule for amounts above threshold
      if (amountBN.lt(threshold)) {
        return true; // Clear by default for small amounts
      }

      // Check cache first
      const cacheKey = `travel_rule:${userId}:${fromCountry}:${toCountry}:${amountBN.toFixed(0)}`;
      const cached = await redis.get(cacheKey);
      
      if (cached) {
        return JSON.parse(cached).compliant;
      }

      // Make API call to compliance service
      const response = await axios.post(`${this.serviceUrl}/travel-rule/check`, {
        userId,
        amount: amountBN.toString(),
        fromCountry,
        toCountry,
        timestamp: new Date().toISOString()
      }, {
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'X-Request-ID': uuidv4()
        }
      });

      const result = response.data;
      
      // Cache for 1 hour
      await redis.setex(cacheKey, 3600, JSON.stringify({
        compliant: result.compliant,
        requirements: result.requirements,
        checkedAt: new Date()
      }));

      logger.complianceCheck(userId, result.compliant ? 'travel_rule_clear' : 'travel_rule_required', {
        amount: amountBN.toString(),
        fromCountry,
        toCountry
      });

      return result.compliant;
    } catch (error) {
      logger.error('Travel Rule compliance check failed', {
        userId,
        amount,
        fromCountry,
        toCountry,
        error: error instanceof Error ? error.message : 'Unknown error'
      });

      // On error, require Travel Rule compliance
      return false;
    }
  }

  /**
   * Update user risk score based on various factors
   */
  async updateRiskScore(userId: string, riskScore: number): Promise<void> {
    try {
      // Validate risk score
      if (riskScore < 0 || riskScore > 100) {
        throw new Error('Risk score must be between 0 and 100');
      }

      // Determine risk level
      let riskLevel: string;
      if (riskScore <= 25) {
        riskLevel = 'LOW';
      } else if (riskScore <= 50) {
        riskLevel = 'MEDIUM';
      } else if (riskScore <= 75) {
        riskLevel = 'HIGH';
      } else {
        riskLevel = 'CRITICAL';
      }

      // Update user in database
      await db.query(
        'UPDATE users SET risk_score = $1, risk_level = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3',
        [riskScore, riskLevel, userId]
      );

      // Log the update
      logger.complianceCheck(userId, 'risk_score_updated', {
        riskScore,
        riskLevel
      });

      // Emit event for real-time notification
      this.emitRiskScoreUpdate(userId, riskScore, riskLevel);
    } catch (error) {
      logger.error('Failed to update risk score', {
        userId,
        riskScore,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Comprehensive compliance check before account operations
   */
  async performComprehensiveComplianceCheck(userId: string, operation: string, amount?: string): Promise<{
    amlStatus: AMLStatus;
    sanctionsCleared: boolean;
    riskScore: number;
    blocked: boolean;
    reasons: string[];
  }> {
    try {
      const reasons: string[] = [];
      let blocked = false;

      // 1. Get user data
      const userQuery = 'SELECT * FROM users WHERE id = $1';
      const userResult = await db.query(userQuery, [userId]);
      
      if (userResult.rows.length === 0) {
        throw new ComplianceError('User not found');
      }

      const user = userResult.rows[0];

      // 2. Check user status
      if (user.status !== 'ACTIVE') {
        reasons.push(`User status is ${user.status}`);
        blocked = true;
      }

      // 3. Check KYC status (if required)
      if (config.compliance.kycRequired && user.kyc_status !== 'VERIFIED') {
        reasons.push('KYC not verified');
        blocked = true;
      }

      // 4. Check sanctions screening
      let sanctionsCleared = true;
      if (config.compliance.sanctionsScreeningEnabled) {
        sanctionsCleared = await this.performSanctionsScreening(userId);
        if (!sanctionsCleared) {
          reasons.push('Failed sanctions screening');
          blocked = true;
        }
      }

      // 5. Check AML status
      let amlStatus: AMLStatus = user.aml_status || AMLStatus.CLEAR;
      if (config.compliance.amlCheckEnabled) {
        amlStatus = await this.checkAML(userId, amount);
        
        if (amlStatus === AMLStatus.BLOCKED || amlStatus === AMLStatus.FLAGGED) {
          reasons.push(`AML status: ${amlStatus}`);
          blocked = true;
        }
      }

      // 6. Check Travel Rule compliance (for cross-border transactions)
      if (amount && operation === 'TRANSFER') {
        // This would need actual country information
        const fromCountry = user.country || 'US';
        const toCountry = 'US'; // This would come from the transaction data
        
        const travelRuleCompliant = await this.getTravelRuleCompliance(amount, fromCountry, toCountry, userId);
        if (!travelRuleCompliant) {
          reasons.push('Travel Rule compliance required');
          // Don't block, but log for review
        }
      }

      const result = {
        amlStatus,
        sanctionsCleared,
        riskScore: user.risk_score || 0,
        blocked,
        reasons
      };

      logger.complianceCheck(userId, blocked ? 'compliance_blocked' : 'compliance_passed', {
        operation,
        amount,
        reasons,
        amlStatus,
        riskScore: result.riskScore
      });

      return result;
    } catch (error) {
      logger.error('Comprehensive compliance check failed', {
        userId,
        operation,
        amount,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Generate compliance report for a user
   */
  async generateComplianceReport(userId: string, startDate?: Date, endDate?: Date): Promise<any> {
    try {
      // Get user data
      const userQuery = 'SELECT * FROM users WHERE id = $1';
      const userResult = await db.query(userQuery, [userId]);
      
      if (userResult.rows.length === 0) {
        throw new ComplianceError('User not found');
      }

      const user = userResult.rows[0];

      // Get compliance checks
      const checksQuery = `
        SELECT * FROM compliance_checks 
        WHERE user_id = $1 
        AND ($2 IS NULL OR checked_at >= $2)
        AND ($3 IS NULL OR checked_at <= $3)
        ORDER BY checked_at DESC
      `;

      const checksResult = await db.query(checksQuery, [userId, startDate, endDate]);

      // Get transactions for risk analysis
      const transactionsQuery = `
        SELECT t.*, a.account_number, w.chain, w.label as wallet_label
        FROM transactions t
        JOIN accounts a ON t.account_id = a.id
        JOIN wallets w ON t.wallet_id = w.id
        JOIN accounts acc ON w.id = acc.wallet_id
        WHERE acc.user_id = $1
        AND ($2 IS NULL OR t.created_at >= $2)
        AND ($3 IS NULL OR t.created_at <= $3)
        ORDER BY t.created_at DESC
        LIMIT 1000
      `;

      const transactionsResult = await db.query(transactionsQuery, [userId, startDate, endDate]);

      const report = {
        user: {
          id: user.id,
          email: user.email,
          status: user.status,
          kycStatus: user.kyc_status,
          amlStatus: user.aml_status,
          riskScore: user.risk_score,
          riskLevel: user.risk_level,
          createdAt: user.created_at
        },
        complianceChecks: checksResult.rows,
        transactionAnalysis: {
          totalTransactions: transactionsResult.rows.length,
          totalAmount: transactionsResult.rows.reduce((sum, tx) => 
            sum + parseFloat(tx.amount || '0'), 0),
          chainsUsed: [...new Set(transactionsResult.rows.map(tx => tx.chain))],
          dateRange: {
            start: startDate,
            end: endDate
          }
        },
        generatedAt: new Date(),
        period: {
          start: startDate,
          end: endDate
        }
      };

      logger.info('Compliance report generated', {
        userId,
        startDate,
        endDate,
        transactionCount: transactionsResult.rows.length
      });

      return report;
    } catch (error) {
      logger.error('Failed to generate compliance report', {
        userId,
        startDate,
        endDate,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  // Private helper methods

  private emitRiskScoreUpdate(userId: string, riskScore: number, riskLevel: string): void {
    // Emit event for real-time notifications
    // This would integrate with the WebSocket service
    logger.complianceCheck(userId, 'risk_score_updated', {
      riskScore,
      riskLevel,
      method: 'automated'
    });
  }
}

// Import required modules
import { redis } from '../database/redis';
import { db } from '../database/connection';

// Singleton instance
export const complianceService = new ComplianceService();
