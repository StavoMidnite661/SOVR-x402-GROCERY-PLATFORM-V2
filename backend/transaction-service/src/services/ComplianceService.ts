import winston from 'winston';
import Database from '../database/config';
import MessageQueueService from './MessageQueueService';
import { ComplianceCheckRequest } from '../models/interfaces';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'compliance-service' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/compliance.log' })
  ]
});

export interface ComplianceCheckResult {
  transaction_id: string;
  check_type: string;
  status: 'approved' | 'rejected' | 'requires_review';
  risk_score?: number;
  risk_factors?: string[];
  details?: any;
  checked_at: Date;
}

export interface KYCResult {
  user_id: string;
  status: 'approved' | 'rejected' | 'requires_review';
  document_verified: boolean;
  identity_verified: boolean;
  sanctions_check_passed: boolean;
  pep_check_passed: boolean;
  details?: any;
  checked_at: Date;
}

export class ComplianceService {
  constructor(private mqService: MessageQueueService) {}
  
  async runComplianceCheck(request: ComplianceCheckRequest): Promise<ComplianceCheckResult> {
    logger.info('Running compliance check', {
      transaction_id: request.transaction_id,
      check_type: request.check_type
    });
    
    try {
      let result: ComplianceCheckResult;
      
      switch (request.check_type) {
        case 'fraud':
          result = await this.runFraudCheck(request);
          break;
        case 'kyc':
          result = await this.runKYCCheck(request);
          break;
        case 'aml':
          result = await this.runAMLCheck(request);
          break;
        case 'sanctions':
          result = await this.runSanctionsCheck(request);
          break;
        default:
          throw new Error(`Unsupported check type: ${request.check_type}`);
      }
      
      // Update transaction compliance status
      await this.updateTransactionCompliance(request.transaction_id, result);
      
      // Publish result event
      await this.mqService.publish(
        'compliance.events',
        'compliance.check.completed',
        this.mqService.createMessage('compliance.check.completed', result)
      );
      
      logger.info('Compliance check completed', {
        transaction_id: request.transaction_id,
        check_type: request.check_type,
        status: result.status
      });
      
      return result;
      
    } catch (error) {
      logger.error('Compliance check failed', {
        transaction_id: request.transaction_id,
        check_type: request.check_type,
        error: error instanceof Error ? error.message : error
      });
      
      // Mark as requires review on error
      const errorResult: ComplianceCheckResult = {
        transaction_id: request.transaction_id,
        check_type: request.check_type,
        status: 'requires_review',
        details: { error: error instanceof Error ? error.message : error },
        checked_at: new Date()
      };
      
      await this.updateTransactionCompliance(request.transaction_id, errorResult);
      
      return errorResult;
    }
  }
  
  private async runFraudCheck(request: ComplianceCheckRequest): Promise<ComplianceCheckResult> {
    const { transaction_id, data } = request;
    
    // Simulate fraud detection logic
    const riskFactors: string[] = [];
    let riskScore = 0;
    
    // Check transaction amount
    const amount = parseFloat(data.amount);
    if (amount > 10000) {
      riskFactors.push('high_amount');
      riskScore += 30;
    }
    
    // Check for velocity patterns
    const recentTransactions = await this.getRecentTransactions(data.user_id, 24); // Last 24 hours
    if (recentTransactions.length > 5) {
      riskFactors.push('high_velocity');
      riskScore += 25;
    }
    
    // Check amount consistency
    const avgAmount = recentTransactions.reduce((sum, tx) => sum + parseFloat(tx.amount), 0) / recentTransactions.length;
    if (amount > avgAmount * 10) {
      riskFactors.push('amount_anomaly');
      riskScore += 20;
    }
    
    // Check time patterns (transactions at unusual hours)
    const hour = new Date().getHours();
    if (hour < 6 || hour > 23) {
      riskFactors.push('unusual_time');
      riskScore += 10;
    }
    
    // Determine status based on risk score
    let status: 'approved' | 'rejected' | 'requires_review';
    if (riskScore >= 70) {
      status = 'rejected';
    } else if (riskScore >= 40) {
      status = 'requires_review';
    } else {
      status = 'approved';
    }
    
    return {
      transaction_id,
      check_type: 'fraud',
      status,
      risk_score: riskScore / 100,
      risk_factors: riskFactors,
      details: {
        amount_checked: amount,
        velocity_checked: recentTransactions.length,
        time_checked: hour
      },
      checked_at: new Date()
    };
  }
  
  private async runKYCCheck(request: ComplianceCheckRequest): Promise<ComplianceCheckResult> {
    const { transaction_id, data } = request;
    
    // Get user KYC status
    const user = await this.getUser(data.user_id);
    if (!user) {
      throw new Error('User not found');
    }
    
    const riskFactors: string[] = [];
    let riskScore = 0;
    
    // Check KYC status
    if (user.kyc_status !== 'approved') {
      riskFactors.push('kyc_not_approved');
      riskScore += 50;
    }
    
    // Check document freshness (older than 1 year)
    const documentAge = user.kyc_document_url ? 
      this.getDocumentAge(user.kyc_document_url) : 365;
    
    if (documentAge > 365) {
      riskFactors.push('stale_documents');
      riskScore += 20;
    }
    
    // Determine status
    let status: 'approved' | 'rejected' | 'requires_review';
    if (user.kyc_status === 'approved' && riskScore < 30) {
      status = 'approved';
    } else if (riskScore >= 70) {
      status = 'rejected';
    } else {
      status = 'requires_review';
    }
    
    return {
      transaction_id,
      check_type: 'kyc',
      status,
      risk_score: riskScore / 100,
      risk_factors: riskFactors,
      details: {
        kyc_status: user.kyc_status,
        document_age: documentAge
      },
      checked_at: new Date()
    };
  }
  
  private async runAMLCheck(request: ComplianceCheckRequest): Promise<ComplianceCheckResult> {
    const { transaction_id, data } = request;
    
    // Check for suspicious patterns
    const riskFactors: string[] = [];
    let riskScore = 0;
    
    // Check for round number amounts (often suspicious)
    const amount = parseFloat(data.amount);
    if (amount % 100 === 0 && amount >= 1000) {
      riskFactors.push('round_amount');
      riskScore += 15;
    }
    
    // Check transaction patterns
    const patterns = await this.analyzeTransactionPatterns(data.user_id);
    if (patterns.structuring_detected) {
      riskFactors.push('structuring_pattern');
      riskScore += 40;
    }
    
    if (patterns.rapid_succession) {
      riskFactors.push('rapid_succession');
      riskScore += 25;
    }
    
    // Check geographic risks (simplified)
    const geographicRisk = await this.checkGeographicRisk(data.user_id);
    if (geographicRisk.high_risk) {
      riskFactors.push('high_risk_jurisdiction');
      riskScore += 30;
    }
    
    // Determine status
    let status: 'approved' | 'rejected' | 'requires_review';
    if (riskScore >= 60) {
      status = 'rejected';
    } else if (riskScore >= 30) {
      status = 'requires_review';
    } else {
      status = 'approved';
    }
    
    return {
      transaction_id,
      check_type: 'aml',
      status,
      risk_score: riskScore / 100,
      risk_factors: riskFactors,
      details: {
        amount: amount,
        patterns_detected: patterns
      },
      checked_at: new Date()
    };
  }
  
  private async runSanctionsCheck(request: ComplianceCheckRequest): Promise<ComplianceCheckResult> {
    const { transaction_id, data } = request;
    
    // This would integrate with sanctions screening services
    // For now, simulate the check
    
    const user = await this.getUser(data.user_id);
    if (!user) {
      throw new Error('User not found');
    }
    
    const riskFactors: string[] = [];
    let riskScore = 0;
    
    // Check against sanctions lists (simulated)
    const sanctionsMatch = await this.checkSanctionsList(user);
    if (sanctionsMatch.match_found) {
      riskFactors.push('sanctions_list_match');
      riskScore += 100;
    }
    
    // Check against PEP lists (Politically Exposed Persons)
    const pepMatch = await this.checkPEPlist(user);
    if (pepMatch.match_found) {
      riskFactors.push('pep_match');
      riskScore += 80;
    }
    
    // Determine status
    let status: 'approved' | 'rejected' | 'requires_review';
    if (sanctionsMatch.match_found) {
      status = 'rejected';
    } else if (pepMatch.match_found || riskScore >= 50) {
      status = 'requires_review';
    } else {
      status = 'approved';
    }
    
    return {
      transaction_id,
      check_type: 'sanctions',
      status,
      risk_score: riskScore / 100,
      risk_factors: riskFactors,
      details: {
        sanctions_match: sanctionsMatch,
        pep_match: pepMatch
      },
      checked_at: new Date()
    };
  }
  
  private async updateTransactionCompliance(transactionId: string, result: ComplianceCheckResult): Promise<void> {
    try {
      // Get existing compliance checks
      const existingChecks = await Database.query(
        'SELECT compliance_checks FROM transactions WHERE id = $1',
        [transactionId]
      );
      
      let complianceChecks = existingChecks.rows[0]?.compliance_checks || {};
      complianceChecks[result.check_type] = {
        status: result.status,
        risk_score: result.risk_score,
        checked_at: result.checked_at,
        details: result.details
      };
      
      // Determine overall compliance status
      const overallStatus = this.determineOverallComplianceStatus(complianceChecks);
      
      // Update transaction
      await Database.query(
        `UPDATE transactions 
         SET compliance_status = $1, 
             compliance_checks = $2,
             risk_score = $3,
             updated_at = NOW()
         WHERE id = $4`,
        [
          overallStatus,
          JSON.stringify(complianceChecks),
          this.calculateOverallRiskScore(complianceChecks),
          transactionId
        ]
      );
      
      logger.info('Transaction compliance updated', {
        transaction_id: transactionId,
        check_type: result.check_type,
        overall_status: overallStatus
      });
      
    } catch (error) {
      logger.error('Failed to update transaction compliance', {
        transaction_id: transactionId,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  private determineOverallComplianceStatus(checks: any): string {
    const statuses = Object.values(checks).map((check: any) => check.status);
    
    if (statuses.includes('rejected')) {
      return 'rejected';
    }
    
    if (statuses.includes('requires_review')) {
      return 'requires_review';
    }
    
    if (statuses.every(status => status === 'approved')) {
      return 'approved';
    }
    
    return 'pending';
  }
  
  private calculateOverallRiskScore(checks: any): number {
    const scores = Object.values(checks)
      .filter((check: any) => check.risk_score !== undefined)
      .map((check: any) => check.risk_score);
    
    if (scores.length === 0) return 0;
    
    return scores.reduce((sum, score) => sum + score, 0) / scores.length;
  }
  
  private async getUser(userId: string): Promise<any> {
    const result = await Database.query('SELECT * FROM users WHERE id = $1', [userId]);
    return result.rows[0] || null;
  }
  
  private async getRecentTransactions(userId: string, hours: number): Promise<any[]> {
    const result = await Database.query(
      `SELECT * FROM transactions 
       WHERE user_id = $1 
       AND created_at > NOW() - INTERVAL '${hours} hours'
       ORDER BY created_at DESC`,
      [userId]
    );
    return result.rows;
  }
  
  private getDocumentAge(documentUrl: string): number {
    // Simplified - in reality, you'd get the file creation date
    const daysSinceCreation = 30; // Mock value
    return daysSinceCreation;
  }
  
  private async analyzeTransactionPatterns(userId: string): Promise<any> {
    const result = await Database.query(
      `SELECT 
         COUNT(*) as transaction_count,
         MIN(created_at) as first_transaction,
         MAX(created_at) as last_transaction
       FROM transactions 
       WHERE user_id = $1 
       AND created_at > NOW() - INTERVAL '1 hour'`,
      [userId]
    );
    
    const data = result.rows[0];
    return {
      structuring_detected: parseInt(data.transaction_count) >= 8 && 
                           parseInt(data.transaction_count) < 10000,
      rapid_succession: parseInt(data.transaction_count) >= 3
    };
  }
  
  private async checkGeographicRisk(userId: string): Promise<any> {
    // Simplified - would check against high-risk countries
    return { high_risk: false };
  }
  
  private async checkSanctionsList(user: any): Promise<any> {
    // This would integrate with actual sanctions screening services
    return { match_found: false };
  }
  
  private async checkPEPlist(user: any): Promise<any> {
    // This would integrate with PEP screening services
    return { match_found: false };
  }
  
  async runBatchComplianceCheck(transactionIds: string[]): Promise<void> {
    logger.info('Running batch compliance check', { transaction_count: transactionIds.length });
    
    const batchSize = 10; // Process 10 at a time
    for (let i = 0; i < transactionIds.length; i += batchSize) {
      const batch = transactionIds.slice(i, i + batchSize);
      
      await Promise.all(batch.map(async (transactionId) => {
        const result = await Database.query('SELECT * FROM transactions WHERE id = $1', [transactionId]);
        const transaction = result.rows[0];
        
        if (transaction) {
          const request: ComplianceCheckRequest = {
            transaction_id: transactionId,
            check_type: 'fraud',
            data: {
              amount: transaction.amount,
              currency: transaction.currency,
              user_id: transaction.user_id,
              payment_method_id: transaction.payment_method_id
            }
          };
          
          await this.runComplianceCheck(request);
        }
      }));
      
      // Small delay between batches to avoid overwhelming external services
      if (i + batchSize < transactionIds.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
    
    logger.info('Batch compliance check completed', { transaction_count: transactionIds.length });
  }
  
  async getComplianceReport(userId: string, startDate: Date, endDate: Date): Promise<any> {
    const result = await Database.query(
      `SELECT 
         c.check_type,
         c.status,
         COUNT(*) as count,
         AVG(c.risk_score) as avg_risk_score
       FROM (
         SELECT 
           jsonb_object_keys(compliance_checks) as check_type,
           (compliance_checks->jsonb_object_keys(compliance_checks))->>'status' as status,
           (compliance_checks->jsonb_object_keys(compliance_checks))->>'risk_score'::float as risk_score
         FROM transactions 
         WHERE user_id = $1 
         AND created_at BETWEEN $2 AND $3
       ) c
       GROUP BY c.check_type, c.status`,
      [userId, startDate, endDate]
    );
    
    return result.rows;
  }
}

export default new ComplianceService();
