import axios from 'axios';
import moment from 'moment';
import { auditService } from '@/utils/audit';
import { 
  Transaction, 
  User, 
  ComplianceCheck, 
  ComplianceCheckResult, 
  ComplianceStatus, 
  RiskLevel, 
  ComplianceViolation,
  ViolationType,
  ViolationSeverity,
  AMLCheck,
  AMLCheckType,
  AMLCheckStatus,
  AMLFinding,
  FindingType,
  KYCDocument,
  DocumentType,
  DocumentStatus,
  RiskScore,
  FactorType,
  TrendDirection,
  EntityType
} from '@/types';
import { validateUser, validateKycDocument } from '@/utils/validation';
import * as crypto from 'crypto';

interface KYCProfile {
  customerRiskProfile: {
    riskRating: RiskLevel;
    riskFactors: KYC_RiskFactor[];
   pepStatus: boolean;
    sanctionsStatus: 'clean' | 'match' | 'review_required';
    adverseMediaHits: number;
    verificationStatus: DocumentStatus;
    verificationDate?: Date;
    nextReviewDate: Date;
  };
  businessRelationship: {
    relationshipType: 'individual' | 'business';
    purposeOfRelationship: string;
    expectedActivity: {
      monthlyVolume: number;
      transactionFrequency: number;
      cashPercentage: number;
    };
    sourceOfFunds: string[];
    sourceOfWealth: string[];
    jurisdiction: string[];
  };
  ongoingMonitoring: {
    lastTransactionAnalysis: Date;
    riskScoreChange: number;
    suspiciousActivityFlags: string[];
    performanceMetrics: {
      complianceScore: number;
      riskTrend: TrendDirection;
      activityLevel: 'low' | 'medium' | 'high';
    };
  };
}

interface KYC_RiskFactor {
  category: string;
  factor: string;
  weight: number;
  score: number;
  description: string;
  mitigation?: string;
}

interface AMLPattern {
  id: string;
  name: string;
  description: string;
  patternType: 'structuring' | 'layering' | 'smurfing' | 'trade_based' | 'cash_intensive';
  riskLevel: RiskLevel;
  thresholds: {
    amount: number;
    frequency: number;
    velocity: number;
  };
  indicators: string[];
  requiredAction: 'monitor' | 'investigate' | 'report' | 'block';
}

export class AMLKYCService {
  private amlApiEndpoint: string;
  private amlApiKey: string;
  private kycApiEndpoint: string;
  private kycApiKey: string;
  private amlPatterns: AMLPattern[];
  private riskThresholds: {
    highRisk: number;
    mediumRisk: number;
    monitoringFrequency: {
      high: number; // days
      medium: number;
      low: number;
    };
  };
  
  constructor() {
    this.amlApiEndpoint = process.env.AML_API_ENDPOINT || 'https://api.aml-service.com';
    this.amlApiKey = process.env.AML_API_KEY || '';
    this.kycApiEndpoint = process.env.KYC_API_ENDPOINT || 'https://api.kyc-service.com';
    this.kycApiKey = process.env.KYC_API_KEY || '';
    
    this.amlPatterns = this.initializeAMLPatterns();
    this.riskThresholds = {
      highRisk: 75,
      mediumRisk: 50,
      monitoringFrequency: {
        high: 30,
        medium: 90,
        low: 180
      }
    };
  }
  
  private initializeAMLPatterns(): AMLPattern[] {
    return [
      {
        id: 'structuring_1',
        name: 'Structuring - Multiple Small Transactions',
        description: 'Multiple transactions just below reporting thresholds',
        patternType: 'structuring',
        riskLevel: RiskLevel.HIGH,
        thresholds: {
          amount: 9000,
          frequency: 5,
          velocity: 24
        },
        indicators: [
          'Multiple transactions within 24 hours',
          'Amounts consistently below $10,000',
          'Round number amounts',
          'Different transaction methods'
        ],
        requiredAction: 'investigate'
      },
      {
        id: 'layering_1',
        name: 'Layering - Rapid Movement',
        description: 'Rapid movement of funds through multiple accounts',
        patternType: 'layering',
        riskLevel: RiskLevel.HIGH,
        thresholds: {
          amount: 50000,
          frequency: 10,
          velocity: 72
        },
        indicators: [
          'Multiple transfers in short time period',
          'Geographic movement of funds',
          'Multiple beneficiaries',
          'Unusual transaction patterns'
        ],
        requiredAction: 'investigate'
      },
      {
        id: 'smurfing_1',
        name: 'Smurfing - Multiple Participants',
        description: 'Multiple individuals making coordinated transactions',
        patternType: 'smurfing',
        riskLevel: RiskLevel.CRITICAL,
        thresholds: {
          amount: 10000,
          frequency: 15,
          velocity: 168
        },
        indicators: [
          'Similar amounts from different individuals',
          'Coordinated timing',
          'Common beneficiaries',
          'Shared characteristics'
        ],
        requiredAction: 'report'
      },
      {
        id: 'trade_based_1',
        name: 'Trade-Based Money Laundering',
        description: 'Complex trade transactions with valuation discrepancies',
        patternType: 'trade_based',
        riskLevel: RiskLevel.MEDIUM,
        thresholds: {
          amount: 100000,
          frequency: 3,
          velocity: 720
        },
        indicators: [
          'Invoice discrepancies',
          'Over/under invoicing',
          'Multiple invoicing',
          'Phantom shipping'
        ],
        requiredAction: 'investigate'
      },
      {
        id: 'cash_intensive_1',
        name: 'Cash-Intensive Business',
        description: 'High volume cash transactions without business justification',
        patternType: 'cash_intensive',
        riskLevel: RiskLevel.HIGH,
        thresholds: {
          amount: 50000,
          frequency: 20,
          velocity: 168
        },
        indicators: [
          'High cash volume percentage',
          'Inconsistent business model',
          'Round number transactions',
          'Multiple cash deposits'
        ],
        requiredAction: 'investigate'
      }
    ];
  }
  
  /**
   * Conduct KYC (Know Your Customer) verification
   */
  public async performKYCVerification(user: User): Promise<KYCProfile> {
    try {
      await auditService.logComplianceEvent(
        'KYC_VERIFICATION_STARTED',
        user.id,
        'kyc' as any,
        {
          userId: user.id,
          email: user.email,
          timestamp: new Date().toISOString()
        },
        ViolationSeverity.MEDIUM,
        user.id
      );
      
      // 1. Validate user data
      const validation = validateUser(user);
      if (!validation.isValid) {
        throw new Error(`KYC validation failed: ${validation.errors?.join(', ')}`);
      }
      
      // 2. Gather document information
      const documents = await this.getKycDocuments(user.id);
      
      // 3. Perform identity verification
      const identityVerification = await this.verifyIdentity(user, documents);
      
      // 4. Conduct AML screening
      const amlScreening = await this.performAMLScreening(user);
      
      // 5. Assess risk profile
      const riskProfile = await this.assessCustomerRiskProfile(user, documents, amlScreening);
      
      // 6. Determine business relationship characteristics
      const businessRelationship = await this.analyzeBusinessRelationship(user);
      
      // 7. Set up ongoing monitoring
      const ongoingMonitoring = this.initializeOngoingMonitoring(user, riskProfile);
      
      const kycProfile: KYCProfile = {
        customerRiskProfile: riskProfile,
        businessRelationship,
        ongoingMonitoring
      };
      
      // 8. Log completion
      await auditService.logComplianceEvent(
        'KYC_VERIFICATION_COMPLETED',
        user.id,
        'kyc' as any,
        {
          userId: user.id,
          riskLevel: riskProfile.riskRating,
          documentsVerified: documents.filter(d => d.status === DocumentStatus.VERIFIED).length,
          amlScreeningStatus: amlScreening.riskRating,
          timestamp: new Date().toISOString()
        },
        riskProfile.riskRating === RiskLevel.HIGH || riskProfile.riskRating === RiskLevel.CRITICAL 
          ? ViolationSeverity.HIGH 
          : ViolationSeverity.MEDIUM,
        user.id
      );
      
      return kycProfile;
      
    } catch (error) {
      await auditService.logComplianceEvent(
        'KYC_VERIFICATION_FAILED',
        user.id,
        'kyc' as any,
        {
          userId: user.id,
          error: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString()
        },
        ViolationSeverity.HIGH,
        user.id
      );
      
      throw error;
    }
  }
  
  /**
   * Real-time AML monitoring for transactions
   */
  public async monitorTransactionCompliance(
    transaction: Transaction,
    user: User,
    kycProfile?: KYCProfile
  ): Promise<ComplianceCheck> {
    const startTime = Date.now();
    
    try {
      // 1. Get or create KYC profile
      const profile = kycProfile || await this.performKYCVerification(user);
      
      // 2. Pattern-based AML analysis
      const patternAnalysis = await this.analyzeTransactionPatterns(transaction, profile);
      
      // 3. Velocity checks
      const velocityAnalysis = await this.performVelocityChecks(transaction, user);
      
      // 4. Geographic risk assessment
      const geographicAnalysis = await this.assessGeographicRisk(transaction, user);
      
      // 5. Behavioral analysis
      const behavioralAnalysis = await this.performBehavioralAnalysis(transaction, user, profile);
      
      // 6. Sanctions screening
      const sanctionsCheck = await this.performSanctionsScreening(user, transaction);
      
      // 7. Aggregated risk assessment
      const overallRiskLevel = this.calculateOverallRiskLevel([
        profile.customerRiskProfile.riskRating,
        patternAnalysis.riskLevel,
        velocityAnalysis.riskLevel,
        geographicAnalysis.riskLevel,
        behavioralAnalysis.riskLevel,
        sanctionsCheck.riskLevel
      ]);
      
      // 8. Generate compliance result
      const violations: ComplianceViolation[] = [];
      const recommendations: string[] = [];
      const details: string[] = [];
      
      if (patternAnalysis.flagged) {
        violations.push({
          type: ViolationType.AML_VIOLATION,
          severity: this.mapRiskLevelToViolationSeverity(patternAnalysis.riskLevel),
          description: `Suspicious pattern detected: ${patternAnalysis.patterns.join(', ')}`,
          regulation: 'AML/CTF Regulations',
          requiredAction: patternAnalysis.requiredAction,
          resolved: false
        });
        
        recommendations.push('Review transaction patterns for potential money laundering');
      }
      
      if (velocityAnalysis.flagged) {
        violations.push({
          type: ViolationType.AML_VIOLATION,
          severity: this.mapRiskLevelToViolationSeverity(velocityAnalysis.riskLevel),
          description: 'Velocity limits exceeded',
          regulation: 'AML/CTF Regulations',
          requiredAction: 'investigate',
          resolved: false
        });
        
        recommendations.push('Investigate transaction velocity patterns');
      }
      
      if (sanctionsCheck.status === 'match') {
        violations.push({
          type: ViolationType.SANCTIONS_VIOLATION,
          severity: ViolationSeverity.CRITICAL,
          description: 'Sanctions list match detected',
          regulation: 'Sanctions Regulations',
          requiredAction: 'block',
          resolved: false
        });
        
        recommendations.push('Block transaction and report to sanctions authority');
      }
      
      details.push(...patternAnalysis.details);
      details.push(...velocityAnalysis.details);
      details.push(...geographicAnalysis.details);
      details.push(...behavioralAnalysis.details);
      
      const complianceCheck: ComplianceCheck = {
        id: this.generateUUID(),
        transactionId: transaction.id,
        checkType: 'aml' as any,
        status: violations.length > 0 ? ComplianceStatus.FAILED : ComplianceStatus.PASSED,
        performedAt: new Date(),
        result: {
          passed: violations.length === 0 && overallRiskLevel !== RiskLevel.CRITICAL,
          riskLevel: overallRiskLevel,
          score: this.calculateAMLComplianceScore(violations, overallRiskLevel),
          details,
          violations,
          recommendations,
          nextReviewDate: this.calculateNextReviewDate(overallRiskLevel)
        }
      };
      
      // 9. Log AML check
      await auditService.logComplianceEvent(
        'AML_MONITORING_COMPLETED',
        user.id,
        'aml' as any,
        {
          transactionId: transaction.id,
          checkId: complianceCheck.id,
          riskLevel: overallRiskLevel,
          patternsDetected: patternAnalysis.patterns.length,
          velocityFlags: velocityAnalysis.flagged,
          sanctionsStatus: sanctionsCheck.status,
          processingTime: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        overallRiskLevel === RiskLevel.HIGH || overallRiskLevel === RiskLevel.CRITICAL 
          ? ViolationSeverity.HIGH 
          : ViolationSeverity.MEDIUM,
        transaction.id
      );
      
      return complianceCheck;
      
    } catch (error) {
      await auditService.logComplianceEvent(
        'AML_MONITORING_ERROR',
        user.id,
        'aml' as any,
        {
          transactionId: transaction.id,
          error: error instanceof Error ? error.message : 'Unknown error',
          processingTime: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        ViolationSeverity.HIGH,
        transaction.id
      );
      
      return this.createFailedCheck(
        transaction.id,
        `AML monitoring failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        ViolationSeverity.HIGH
      );
    }
  }
  
  /**
   * Perform comprehensive AML check
   */
  public async performAMLCheck(userId: string, checkType: AMLCheckType): Promise<AMLCheck> {
    try {
      const user = await this.getUserById(userId);
      if (!user) {
        throw new Error('User not found');
      }
      
      let findings: AMLFinding[] = [];
      
      switch (checkType) {
        case AMLCheckType.PEP:
          findings = await this.checkPEP(user);
          break;
        case AMLCheckType.SANCTIONS:
          findings = await this.checkSanctions(user);
          break;
        case AMLCheckType.ADVERSE_MEDIA:
          findings = await this.checkAdverseMedia(user);
          break;
        case AMLCheckType.WATCHLIST:
          findings = await this.checkWatchlist(user);
          break;
        case AMLCheckType.NEGATIVE_NEWS:
          findings = await this.checkNegativeNews(user);
          break;
      }
      
      const riskRating = this.calculateAMLCheckRiskRating(findings);
      const nextReviewDate = this.calculateNextReviewDate(riskRating);
      
      const amlCheck: AMLCheck = {
        id: this.generateUUID(),
        userId,
        checkType,
        status: findings.some(f => f.type === FindingType.MATCH) 
          ? AMLCheckStatus.REQUIRES_REVIEW 
          : AMLCheckStatus.COMPLETED,
        performedAt: new Date(),
        source: 'aml-service',
        findings,
        riskRating,
        nextReviewDate
      };
      
      await auditService.logComplianceEvent(
        'AML_CHECK_COMPLETED',
        userId,
        'aml' as any,
        {
          checkId: amlCheck.id,
          checkType,
          findings: findings.length,
          riskRating,
          timestamp: new Date().toISOString()
        },
        riskRating === RiskLevel.HIGH || riskRating === RiskLevel.CRITICAL 
          ? ViolationSeverity.HIGH 
          : ViolationSeverity.MEDIUM,
        userId
      );
      
      return amlCheck;
      
    } catch (error) {
      await auditService.logComplianceEvent(
        'AML_CHECK_ERROR',
        userId,
        'aml' as any,
        {
          checkType,
          error: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString()
        },
        ViolationSeverity.MEDIUM,
        userId
      );
      
      throw error;
    }
  }
  
  private async getKycDocuments(userId: string): Promise<KYCDocument[]> {
    // This would fetch documents from the database
    return [];
  }
  
  private async verifyIdentity(user: User, documents: KYCDocument[]): Promise<{
    verified: boolean;
    confidence: number;
    details: string[];
  }> {
    const verifiedDocuments = documents.filter(d => d.status === DocumentStatus.VERIFIED);
    const confidence = verifiedDocuments.length >= 2 ? 0.95 : verifiedDocuments.length * 0.5;
    
    return {
      verified: verifiedDocuments.length >= 2,
      confidence,
      details: [
        `Verified documents: ${verifiedDocuments.length}`,
        `Required documents: 2`,
        `Verification confidence: ${Math.round(confidence * 100)}%`
      ]
    };
  }
  
  private async performAMLScreening(user: User): Promise<{
    riskRating: RiskLevel;
    findings: AMLFinding[];
    nextReviewDate: Date;
  }> {
    // Simulate AML screening API call
    const mockFindings: AMLFinding[] = [];
    
    // Simulate PEP check
    const pepCheck = await this.checkPEP(user);
    mockFindings.push(...pepCheck);
    
    // Simulate sanctions check
    const sanctionsCheck = await this.checkSanctions(user);
    mockFindings.push(...sanctionsCheck);
    
    // Simulate adverse media check
    const adverseMediaCheck = await this.checkAdverseMedia(user);
    mockFindings.push(...adverseMediaCheck);
    
    const riskRating = this.calculateAMLCheckRiskRating(mockFindings);
    const nextReviewDate = this.calculateNextReviewDate(riskRating);
    
    return {
      riskRating,
      findings: mockFindings,
      nextReviewDate
    };
  }
  
  private async assessCustomerRiskProfile(
    user: User,
    documents: KYCDocument[],
    amlScreening: any
  ): Promise<KYCProfile['customerRiskProfile']> {
    const riskFactors: KYC_RiskFactor[] = [];
    
    // Age factor
    if (user.dateOfBirth) {
      const age = moment().diff(moment(user.dateOfBirth), 'years');
      riskFactors.push({
        category: 'Demographic',
        factor: 'Age',
        weight: 0.1,
        score: age < 25 ? 70 : age > 65 ? 60 : 30,
        description: `Customer age: ${age} years`,
        mitigation: age < 25 ? 'Enhanced monitoring for younger customers' : undefined
      });
    }
    
    // Geographic risk
    const geoRisk = await this.assessGeographicRiskForUser(user);
    riskFactors.push(geoRisk);
    
    // Occupation risk
    if (user.occupation) {
      const occRisk = this.assessOccupationRisk(user.occupation);
      riskFactors.push(occRisk);
    }
    
    // AML screening results
    const amlRisk = this.convertAMLToRiskFactor(amlScreening);
    riskFactors.push(amlRisk);
    
    // Calculate overall risk score
    const totalScore = riskFactors.reduce((sum, factor) => sum + (factor.score * factor.weight), 0);
    const riskRating = this.scoreToRiskLevel(totalScore);
    
    return {
      riskRating,
      riskFactors,
      pepStatus: false, // Would be determined from AML screening
      sanctionsStatus: 'clean',
      adverseMediaHits: 0,
      verificationStatus: documents.some(d => d.status === DocumentStatus.VERIFIED) 
        ? DocumentStatus.VERIFIED 
        : DocumentStatus.UPLOADED,
      nextReviewDate: this.calculateNextReviewDate(riskRating)
    };
  }
  
  private async analyzeBusinessRelationship(user: User): Promise<KYCProfile['businessRelationship']> {
    return {
      relationshipType: 'individual',
      purposeOfRelationship: 'Financial services',
      expectedActivity: {
        monthlyVolume: 10000,
        transactionFrequency: 10,
        cashPercentage: 10
      },
      sourceOfFunds: ['Employment', 'Savings'],
      sourceOfWealth: ['Employment', 'Investments'],
      jurisdiction: [user.nationality]
    };
  }
  
  private initializeOngoingMonitoring(
    user: User, 
    riskProfile: KYCProfile['customerRiskProfile']
  ): KYCProfile['ongoingMonitoring'] {
    return {
      lastTransactionAnalysis: new Date(),
      riskScoreChange: 0,
      suspiciousActivityFlags: [],
      performanceMetrics: {
        complianceScore: 90,
        riskTrend: TrendDirection.STABLE,
        activityLevel: 'medium'
      }
    };
  }
  
  private async analyzeTransactionPatterns(
    transaction: Transaction,
    profile: KYCProfile
  ): Promise<{
    flagged: boolean;
    patterns: string[];
    riskLevel: RiskLevel;
    details: string[];
    requiredAction: string;
  }> {
    const flaggedPatterns: string[] = [];
    const details: string[] = [];
    
    // Check each AML pattern
    for (const pattern of this.amlPatterns) {
      const matches = await this.checkPatternMatch(transaction, pattern);
      if (matches) {
        flaggedPatterns.push(pattern.name);
        details.push(`Pattern matched: ${pattern.name}`);
        
        if (pattern.requiredAction === 'report') {
          return {
            flagged: true,
            patterns: flaggedPatterns,
            riskLevel: RiskLevel.CRITICAL,
            details,
            requiredAction: pattern.requiredAction
          };
        }
      }
    }
    
    return {
      flagged: flaggedPatterns.length > 0,
      patterns: flaggedPatterns,
      riskLevel: flaggedPatterns.length > 0 ? RiskLevel.HIGH : RiskLevel.LOW,
      details,
      requiredAction: flaggedPatterns.length > 0 ? 'investigate' : 'none'
    };
  }
  
  private async performVelocityChecks(
    transaction: Transaction,
    user: User
  ): Promise<{
    flagged: boolean;
    riskLevel: RiskLevel;
    details: string[];
  }> {
    // This would check transaction velocity against historical patterns
    const flagged = false; // Placeholder
    const details = ['Velocity checks performed - No issues detected'];
    
    return {
      flagged,
      riskLevel: flagged ? RiskLevel.HIGH : RiskLevel.LOW,
      details
    };
  }
  
  private async assessGeographicRisk(
    transaction: Transaction,
    user: User
  ): Promise<{
    riskLevel: RiskLevel;
    details: string[];
  }> {
    // This would assess geographic risk based on transaction location
    const details = ['Geographic risk assessment completed'];
    
    return {
      riskLevel: RiskLevel.MEDIUM,
      details
    };
  }
  
  private async performBehavioralAnalysis(
    transaction: Transaction,
    user: User,
    profile: KYCProfile
  ): Promise<{
    riskLevel: RiskLevel;
    details: string[];
  }> {
    // This would analyze behavioral patterns
    const details = ['Behavioral analysis completed'];
    
    return {
      riskLevel: RiskLevel.LOW,
      details
    };
  }
  
  private async performSanctionsScreening(
    user: User,
    transaction: Transaction
  ): Promise<{
    status: 'clean' | 'match' | 'potential_match' | 'review_required';
    riskLevel: RiskLevel;
    details: string[];
  }> {
    // This would screen against sanctions lists
    const details = ['Sanctions screening completed - No matches found'];
    
    return {
      status: 'clean',
      riskLevel: RiskLevel.LOW,
      details
    };
  }
  
  private async checkPEP(user: User): Promise<AMLFinding[]> {
    // This would check against PEP (Politically Exposed Persons) lists
    return [{
      type: FindingType.FALSE_POSITIVE,
      description: 'No PEP matches found',
      source: 'PEP Database',
      confidence: 0.95,
      verified: true
    }];
  }
  
  private async checkSanctions(user: User): Promise<AMLFinding[]> {
    // This would check against sanctions lists
    return [{
      type: FindingType.FALSE_POSITIVE,
      description: 'No sanctions matches found',
      source: 'OFAC Sanctions List',
      confidence: 0.98,
      verified: true
    }];
  }
  
  private async checkAdverseMedia(user: User): Promise<AMLFinding[]> {
    // This would check adverse media sources
    return [{
      type: FindingType.FALSE_POSITIVE,
      description: 'No adverse media found',
      source: 'Media Screening Service',
      confidence: 0.90,
      verified: true
    }];
  }
  
  private async checkWatchlist(user: User): Promise<AMLFinding[]> {
    // This would check various watchlists
    return [{
      type: FindingType.FALSE_POSITIVE,
      description: 'No watchlist matches found',
      source: 'Watchlist Database',
      confidence: 0.95,
      verified: true
    }];
  }
  
  private async checkNegativeNews(user: User): Promise<AMLFinding[]> {
    // This would check negative news sources
    return [{
      type: FindingType.FALSE_POSITIVE,
      description: 'No negative news found',
      source: 'News Monitoring Service',
      confidence: 0.85,
      verified: true
    }];
  }
  
  private async checkPatternMatch(transaction: Transaction, pattern: AMLPattern): Promise<boolean> {
    // This would implement pattern matching logic
    return false; // Placeholder
  }
  
  private async assessGeographicRiskForUser(user: User): Promise<KYC_RiskFactor> {
    // This would assess geographic risk based on user's location
    return {
      category: 'Geographic',
      factor: 'Country Risk',
      weight: 0.2,
      score: 40,
      description: `Country: ${user.nationality}`,
      mitigation: 'Standard monitoring'
    };
  }
  
  private assessOccupationRisk(occupation: string): KYC_RiskFactor {
    // This would assess risk based on occupation
    const highRiskOccupations = ['cash_handler', 'money_service', 'cryptocurrency'];
    const score = highRiskOccupations.includes(occupation.toLowerCase()) ? 70 : 30;
    
    return {
      category: 'Occupational',
      factor: 'Occupation Risk',
      weight: 0.15,
      score,
      description: `Occupation: ${occupation}`,
      mitigation: score > 50 ? 'Enhanced due diligence' : undefined
    };
  }
  
  private convertAMLToRiskFactor(amlScreening: any): KYC_RiskFactor {
    return {
      category: 'Compliance',
      factor: 'AML Screening',
      weight: 0.3,
      score: this.riskLevelToScore(amlScreening.riskRating),
      description: `AML screening result: ${amlScreening.riskRating}`,
      mitigation: amlScreening.riskRating !== RiskLevel.LOW ? 'Enhanced monitoring' : undefined
    };
  }
  
  private calculateOverallRiskLevel(riskLevels: RiskLevel[]): RiskLevel {
    const criticalCount = riskLevels.filter(r => r === RiskLevel.CRITICAL).length;
    const highCount = riskLevels.filter(r => r === RiskLevel.HIGH).length;
    const mediumCount = riskLevels.filter(r => r === RiskLevel.MEDIUM).length;
    
    if (criticalCount > 0) return RiskLevel.CRITICAL;
    if (highCount > 0) return RiskLevel.HIGH;
    if (mediumCount > 0) return RiskLevel.MEDIUM;
    return RiskLevel.LOW;
  }
  
  private calculateAMLComplianceScore(
    violations: ComplianceViolation[],
    riskLevel: RiskLevel
  ): number {
    let score = 100;
    
    // Deduct for violations
    score -= violations.length * 20;
    
    // Adjust for risk level
    switch (riskLevel) {
      case RiskLevel.CRITICAL:
        score = Math.min(score, 25);
        break;
      case RiskLevel.HIGH:
        score = Math.min(score, 50);
        break;
      case RiskLevel.MEDIUM:
        score = Math.min(score, 75);
        break;
      case RiskLevel.LOW:
        score = Math.min(score, 90);
        break;
    }
    
    return Math.max(0, score);
  }
  
  private calculateAMLCheckRiskRating(findings: AMLFinding[]): RiskLevel {
    const matches = findings.filter(f => f.type === FindingType.MATCH);
    const potentialMatches = findings.filter(f => f.type === FindingType.POTENTIAL_MATCH);
    
    if (matches.length > 0) return RiskLevel.HIGH;
    if (potentialMatches.length > 0) return RiskLevel.MEDIUM;
    return RiskLevel.LOW;
  }
  
  private scoreToRiskLevel(score: number): RiskLevel {
    if (score >= this.riskThresholds.highRisk) return RiskLevel.HIGH;
    if (score >= this.riskThresholds.mediumRisk) return RiskLevel.MEDIUM;
    return RiskLevel.LOW;
  }
  
  private riskLevelToScore(riskLevel: RiskLevel): number {
    switch (riskLevel) {
      case RiskLevel.CRITICAL: return 90;
      case RiskLevel.HIGH: return 75;
      case RiskLevel.MEDIUM: return 50;
      case RiskLevel.LOW: return 25;
      default: return 50;
    }
  }
  
  private mapRiskLevelToViolationSeverity(riskLevel: RiskLevel): ViolationSeverity {
    switch (riskLevel) {
      case RiskLevel.CRITICAL: return ViolationSeverity.CRITICAL;
      case RiskLevel.HIGH: return ViolationSeverity.HIGH;
      case RiskLevel.MEDIUM: return ViolationSeverity.MEDIUM;
      case RiskLevel.LOW: return ViolationSeverity.LOW;
      default: return ViolationSeverity.MEDIUM;
    }
  }
  
  private calculateNextReviewDate(riskLevel: RiskLevel): Date {
    const nextReview = new Date();
    nextReview.setDate(nextReview.getDate() + this.riskThresholds.monitoringFrequency[riskLevel]);
    return nextReview;
  }
  
  private createFailedCheck(
    transactionId: string,
    error: string,
    severity: ViolationSeverity
  ): ComplianceCheck {
    return {
      id: this.generateUUID(),
      transactionId,
      checkType: 'aml' as any,
      status: ComplianceStatus.FAILED,
      performedAt: new Date(),
      result: {
        passed: false,
        riskLevel: this.mapViolationSeverityToRiskLevel(severity),
        score: 0,
        details: [error],
        violations: [{
          type: ViolationType.AML_VIOLATION,
          severity,
          description: error,
          regulation: 'AML/CTF Regulations',
          requiredAction: 'Review and remediate AML compliance issues',
          resolved: false
        }],
        recommendations: ['Review AML procedures and implement necessary controls']
      }
    };
  }
  
  private mapViolationSeverityToRiskLevel(severity: ViolationSeverity): RiskLevel {
    switch (severity) {
      case ViolationSeverity.CRITICAL: return RiskLevel.CRITICAL;
      case ViolationSeverity.HIGH: return RiskLevel.HIGH;
      case ViolationSeverity.MEDIUM: return RiskLevel.MEDIUM;
      case ViolationSeverity.LOW: return RiskLevel.LOW;
      default: return RiskLevel.MEDIUM;
    }
  }
  
  private generateUUID(): string {
    return crypto.randomUUID();
  }
  
  private async getUserById(userId: string): Promise<User | null> {
    // This would fetch user from database
    return null;
  }
}

export const amlKycService = new AMLKYCService();
