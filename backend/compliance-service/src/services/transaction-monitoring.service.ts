import axios from 'axios';
import moment from 'moment';
import * as natural from 'natural';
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
  RiskScore,
  RiskFactor,
  FactorType,
  TrendDirection,
  EntityType,
  TransactionFlag
} from '@/types';
import * as crypto from 'crypto';

interface TransactionPattern {
  id: string;
  name: string;
  description: string;
  patternType: PatternType;
  riskLevel: RiskLevel;
  indicators: PatternIndicator[];
  thresholds: PatternThresholds;
  requiredAction: 'monitor' | 'investigate' | 'report' | 'block';
  confidenceThreshold: number;
}

enum PatternType {
  STRUCTURING = 'structuring',
  LAYERING = 'layering',
  SMURFING = 'smurfing',
  ROUND_AMOUNT = 'round_amount',
  RAPID_MOVEMENT = 'rapid_movement',
  GEOGRAPHIC_ANOMALY = 'geographic_anomaly',
  TIME_BASED = 'time_based',
  VELOCITY = 'velocity',
  CASH_INTENSIVE = 'cash_intensive',
  TRADE_BASED = 'trade_based',
  NEXUS_BASED = 'nexus_based'
}

interface PatternIndicator {
  metric: string;
  condition: 'gt' | 'lt' | 'eq' | 'contains' | 'regex';
  value: any;
  weight: number;
  description: string;
}

interface PatternThresholds {
  amount?: number;
  frequency?: number;
  velocity?: number;
  timeWindow?: number; // hours
  geographicDistance?: number; // km
}

interface RiskProfile {
  userId: string;
  historicalBehavior: HistoricalBehavior;
  transactionPatterns: TransactionPatternAnalysis[];
  riskFactors: DynamicRiskFactor[];
  riskTrend: RiskTrend;
  lastUpdate: Date;
}

interface HistoricalBehavior {
  averageTransactionAmount: number;
  medianTransactionAmount: number;
  standardDeviation: number;
  transactionFrequency: number;
  preferredTimeWindows: TimeWindow[];
  geographicFootprint: GeographicRegion[];
  channelPreferences: ChannelUsage[];
  counterpartyTypes: CounterpartyType[];
  seasonalPatterns: SeasonalPattern[];
}

interface TimeWindow {
  startHour: number;
  endHour: number;
  frequency: number;
  averageAmount: number;
}

interface GeographicRegion {
  country: string;
  region: string;
  city?: string;
  frequency: number;
  lastVisit: Date;
  riskLevel: RiskLevel;
}

interface ChannelUsage {
  channel: string; // web, mobile, atm, branch
  frequency: number;
  averageAmount: number;
  riskLevel: RiskLevel;
}

interface CounterpartyType {
  type: string; // individual, business, financial_institution
  frequency: number;
  averageAmount: number;
  riskLevel: RiskLevel;
}

interface SeasonalPattern {
  month: number;
  frequency: number;
  averageAmount: number;
  trendDirection: TrendDirection;
}

interface TransactionPatternAnalysis {
  patternId: string;
  patternName: string;
  matchScore: number;
  confidence: number;
  indicatorsMatched: PatternIndicator[];
  firstOccurrence: Date;
  lastOccurrence: Date;
  frequency: number;
  severity: ViolationSeverity;
}

interface DynamicRiskFactor {
  category: string;
  factor: string;
  currentScore: number;
  trendDirection: TrendDirection;
  weight: number;
  lastUpdated: Date;
 影响因素: string[]; // Contributing factors
}

interface RiskTrend {
  direction: TrendDirection;
  magnitude: number; // 0-1 scale
  confidence: number;
  underlyingFactors: string[];
}

interface VelocityAnalysis {
  transactionsInWindow: number;
  totalAmount: number;
  averageAmount: number;
  velocityScore: number;
  anomalies: VelocityAnomaly[];
  riskLevel: RiskLevel;
}

interface VelocityAnomaly {
  type: string;
  description: string;
  severity: ViolationSeverity;
  metrics: Record<string, number>;
}

interface GeographicAnalysis {
  distanceTraveled: number;
  timeElapsed: number;
  speedKMPH: number;
  regionRisk: RiskLevel;
  anomalies: GeographicAnomaly[];
}

interface GeographicAnomaly {
  type: string;
  description: string;
  severity: ViolationSeverity;
  location: string;
  timestamp: Date;
}

interface MLScoringRequest {
  transactionId: string;
  userId: string;
  features: TransactionFeatures;
  historicalFeatures: HistoricalFeatures;
}

interface TransactionFeatures {
  amount: number;
  currency: string;
  timestamp: Date;
  merchantCategoryCode?: string;
  location?: {
    latitude: number;
    longitude: number;
    country: string;
  };
  channel: string;
  deviceFingerprint?: string;
  ipAddress?: string;
  dayOfWeek: number;
  hourOfDay: number;
}

interface HistoricalFeatures {
  averageAmount: number;
  transactionFrequency: number;
  lastTransactionDate: Date;
  accountAge: number;
  failedTransactionRate: number;
  geographicDiversity: number;
  counterpartyDiversity: number;
}

export class TransactionMonitoringService {
  private patterns: TransactionPattern[];
  private mlEndpoint: string;
  private mlApiKey: string;
  private riskThresholds: {
    high: number;
    medium: number;
    monitoringFrequency: Record<RiskLevel, number>;
  };
  private historicalProfiles: Map<string, RiskProfile> = new Map();
  
  constructor() {
    this.mlEndpoint = process.env.ML_MODEL_ENDPOINT || 'https://api.ml-model.com/scoring';
    this.mlApiKey = process.env.ML_API_KEY || '';
    
    this.riskThresholds = {
      high: 75,
      medium: 50,
      monitoringFrequency: {
        [RiskLevel.CRITICAL]: 1,
        [RiskLevel.HIGH]: 3,
        [RiskLevel.MEDIUM]: 7,
        [RiskLevel.LOW]: 30
      }
    };
    
    this.patterns = this.initializeTransactionPatterns();
  }
  
  private initializeTransactionPatterns(): TransactionPattern[] {
    return [
      {
        id: 'structuring_pattern',
        name: 'Structuring - Multiple Threshold-Breaking Transactions',
        description: 'Multiple transactions designed to avoid reporting thresholds',
        patternType: PatternType.STRUCTURING,
        riskLevel: RiskLevel.HIGH,
        indicators: [
          {
            metric: 'amount',
            condition: 'lt',
            value: 10000,
            weight: 0.3,
            description: 'Transaction amount below $10,000 threshold'
          },
          {
            metric: 'frequency_24h',
            condition: 'gt',
            value: 3,
            weight: 0.25,
            description: 'Multiple transactions in 24 hours'
          },
          {
            metric: 'amount_pattern',
            condition: 'regex',
            value: '^9[0-9]{3}$|^9[5-9][0-9]{2}$',
            weight: 0.2,
            description: 'Amounts ending in specific patterns'
          },
          {
            metric: 'time_gap',
            condition: 'lt',
            value: 1800, // 30 minutes
            weight: 0.15,
            description: 'Short time gaps between transactions'
          },
          {
            metric: 'round_amounts',
            condition: 'gt',
            value: 0.8,
            weight: 0.1,
            description: 'High proportion of round amounts'
          }
        ],
        thresholds: {
          amount: 10000,
          frequency: 3,
          velocity: 3,
          timeWindow: 24
        },
        requiredAction: 'investigate',
        confidenceThreshold: 70
      },
      {
        id: 'layering_pattern',
        name: 'Layering - Complex Fund Movement',
        description: 'Rapid movement of funds through multiple accounts/entities',
        patternType: PatternType.LAYERING,
        riskLevel: RiskLevel.HIGH,
        indicators: [
          {
            metric: 'account_hops',
            condition: 'gt',
            value: 3,
            weight: 0.3,
            description: 'Multiple account transfers in sequence'
          },
          {
            metric: 'geographic_movement',
            condition: 'gt',
            value: 1000, // km
            weight: 0.25,
            description: 'Rapid geographic movement of funds'
          },
          {
            metric: 'velocity_score',
            condition: 'gt',
            value: 80,
            weight: 0.25,
            description: 'High transaction velocity'
          },
          {
            metric: 'cross_border',
            condition: 'eq',
            value: true,
            weight: 0.2,
            description: 'Cross-border transactions'
          }
        ],
        thresholds: {
          amount: 50000,
          frequency: 5,
          velocity: 5,
          geographicDistance: 1000
        },
        requiredAction: 'investigate',
        confidenceThreshold: 75
      },
      {
        id: 'smurfing_pattern',
        name: 'Smurfing - Coordinated Multiple Actors',
        description: 'Multiple individuals making coordinated transactions',
        patternType: PatternType.SMURFING,
        riskLevel: RiskLevel.CRITICAL,
        indicators: [
          {
            metric: 'similar_amounts',
            condition: 'gt',
            value: 0.7,
            weight: 0.3,
            description: 'High similarity in transaction amounts'
          },
          {
            metric: 'temporal_coordination',
            condition: 'lt',
            value: 300, // 5 minutes
            weight: 0.25,
            description: 'Tight timing coordination'
          },
          {
            metric: 'shared_characteristics',
            condition: 'gt',
            value: 0.6,
            weight: 0.25,
            description: 'Shared demographic or behavioral characteristics'
          },
          {
            metric: 'common_beneficiaries',
            condition: 'gt',
            value: 0.5,
            weight: 0.2,
            description: 'Common beneficiary accounts'
          }
        ],
        thresholds: {
          amount: 3000,
          frequency: 10,
          velocity: 10
        },
        requiredAction: 'report',
        confidenceThreshold: 80
      },
      {
        id: 'round_amount_pattern',
        name: 'Round Amount Transactions',
        description: 'Unusual frequency of round-amount transactions',
        patternType: PatternType.ROUND_AMOUNT,
        riskLevel: RiskLevel.MEDIUM,
        indicators: [
          {
            metric: 'round_amount_frequency',
            condition: 'gt',
            value: 0.8,
            weight: 0.4,
            description: 'High frequency of round amounts'
          },
          {
            metric: 'business_model_mismatch',
            condition: 'gt',
            value: 0.7,
            weight: 0.3,
            description: 'Round amounts inconsistent with business model'
          },
          {
            metric: 'no_receipts',
            condition: 'gt',
            value: 0.6,
            weight: 0.3,
            description: 'Lack of supporting documentation'
          }
        ],
        thresholds: {
          amount: 1000,
          frequency: 5
        },
        requiredAction: 'monitor',
        confidenceThreshold: 60
      },
      {
        id: 'velocity_pattern',
        name: 'Unusual Transaction Velocity',
        description: 'Transaction frequency exceeding historical norms',
        patternType: PatternType.VELOCITY,
        riskLevel: RiskLevel.MEDIUM,
        indicators: [
          {
            metric: 'frequency_deviation',
            condition: 'gt',
            value: 3, // 3 standard deviations
            weight: 0.4,
            description: 'Frequency exceeds 3 standard deviations'
          },
          {
            metric: 'amount_acceleration',
            condition: 'gt',
            value: 0.5,
            weight: 0.3,
            description: 'Rapid increase in transaction amounts'
          },
          {
            metric: 'channel_switching',
            condition: 'gt',
            value: 0.7,
            weight: 0.3,
            description: 'Unusual channel usage patterns'
          }
        ],
        thresholds: {
          velocity: 3,
          timeWindow: 24
        },
        requiredAction: 'investigate',
        confidenceThreshold: 70
      },
      {
        id: 'geographic_anomaly_pattern',
        name: 'Geographic Anomaly',
        description: 'Transactions from unusual or high-risk locations',
        patternType: PatternType.GEOGRAPHIC_ANOMALY,
        riskLevel: RiskLevel.MEDIUM,
        indicators: [
          {
            metric: 'impossible_travel',
            condition: 'gt',
            value: 0.9,
            weight: 0.4,
            description: 'Impossible travel scenarios detected'
          },
          {
            metric: 'high_risk_location',
            condition: 'eq',
            value: true,
            weight: 0.3,
            description: 'Transaction from high-risk location'
          },
          {
            metric: 'location_change_frequency',
            condition: 'gt',
            value: 0.8,
            weight: 0.3,
            description: 'Unusual frequency of location changes'
          }
        ],
        thresholds: {
          timeWindow: 24,
          geographicDistance: 1000
        },
        requiredAction: 'monitor',
        confidenceThreshold: 65
      },
      {
        id: 'time_based_pattern',
        name: 'Unusual Time Patterns',
        description: 'Transactions outside normal business hours',
        patternType: PatternType.TIME_BASED,
        riskLevel: RiskLevel.LOW,
        indicators: [
          {
            metric: 'off_hours_frequency',
            condition: 'gt',
            value: 0.3,
            weight: 0.5,
            description: 'High frequency during off hours'
          },
          {
            metric: 'weekend_activity',
            condition: 'gt',
            value: 0.7,
            weight: 0.3,
            description: 'Unusual weekend activity'
          },
          {
            metric: 'holiday_activity',
            condition: 'gt',
            value: 0.8,
            weight: 0.2,
            description: 'Activity during holidays'
          }
        ],
        thresholds: {
          timeWindow: 168 // 1 week
        },
        requiredAction: 'monitor',
        confidenceThreshold: 50
      }
    ];
  }
  
  /**
   * Monitor transaction for compliance and risk
   */
  public async monitorTransaction(
    transaction: Transaction,
    user: User
  ): Promise<ComplianceCheck> {
    const startTime = Date.now();
    
    try {
      // 1. Get or create risk profile for user
      const riskProfile = await this.getRiskProfile(user.id);
      
      // 2. Analyze transaction patterns
      const patternAnalysis = await this.analyzeTransactionPatterns(transaction, riskProfile);
      
      // 3. Perform velocity analysis
      const velocityAnalysis = await this.performVelocityAnalysis(transaction, user);
      
      // 4. Conduct geographic analysis
      const geographicAnalysis = await this.performGeographicAnalysis(transaction, user);
      
      // 5. Behavioral analysis
      const behavioralAnalysis = await this.performBehavioralAnalysis(transaction, riskProfile);
      
      // 6. ML-based risk scoring
      const mlScore = await this.performMLScoring(transaction, user, riskProfile);
      
      // 7. Aggregate risk factors
      const riskFactors = this.aggregateRiskFactors(
        patternAnalysis,
        velocityAnalysis,
        geographicAnalysis,
        behavioralAnalysis,
        mlScore
      );
      
      // 8. Calculate overall risk score
      const overallRiskScore = this.calculateOverallRiskScore(riskFactors);
      const riskLevel = this.scoreToRiskLevel(overallRiskScore);
      
      // 9. Generate violations and flags
      const violations: ComplianceViolation[] = [];
      const flags: TransactionFlag[] = [];
      const recommendations: string[] = [];
      const details: string[] = [];
      
      // Process pattern analysis results
      for (const analysis of patternAnalysis) {
        if (analysis.matchScore >= analysis.severity === ViolationSeverity.CRITICAL ? 80 : 70) {
          flags.push({
            type: analysis.patternName,
            description: `Suspicious pattern detected: ${analysis.patternName}`,
            severity: analysis.severity,
            timestamp: transaction.timestamp
          });
          
          if (analysis.severity === ViolationSeverity.CRITICAL || analysis.severity === ViolationSeverity.HIGH) {
            violations.push({
              type: ViolationType.REGULATORY_BREACH,
              severity: analysis.severity,
              description: `Suspicious transaction pattern: ${analysis.patternName}`,
              regulation: 'AML/CTF Regulations',
              requiredAction: 'Enhanced due diligence required',
              resolved: false
            });
            
            recommendations.push('Review transaction pattern and conduct enhanced due diligence');
          }
        }
        
        details.push(`${analysis.patternName}: ${analysis.matchScore}% match (${analysis.confidence}% confidence)`);
      }
      
      // Process velocity analysis
      if (velocityAnalysis.riskLevel !== RiskLevel.LOW) {
        details.push(`Velocity Analysis: ${velocityAnalysis.riskLevel} risk - Score: ${velocityAnalysis.velocityScore}`);
        
        if (velocityAnalysis.riskLevel === RiskLevel.HIGH || velocityAnalysis.riskLevel === RiskLevel.CRITICAL) {
          recommendations.push('Review transaction velocity patterns');
        }
      }
      
      // Process geographic analysis
      if (geographicAnalysis.riskLevel !== RiskLevel.LOW) {
        details.push(`Geographic Analysis: ${geographicAnalysis.riskLevel} risk`);
        
        if (geographicAnalysis.anomalies.length > 0) {
          recommendations.push('Verify transaction locations and user presence');
        }
      }
      
      // Update risk profile
      await this.updateRiskProfile(user.id, transaction, riskFactors);
      
      const complianceCheck: ComplianceCheck = {
        id: this.generateUUID(),
        transactionId: transaction.id,
        checkType: 'transaction_monitoring' as any,
        status: violations.length > 0 ? ComplianceStatus.FAILED : ComplianceStatus.PASSED,
        performedAt: new Date(),
        result: {
          passed: violations.length === 0,
          riskLevel,
          score: Math.round(overallRiskScore),
          details,
          violations,
          recommendations,
          nextReviewDate: this.calculateNextReviewDate(riskLevel)
        }
      };
      
      // 10. Log monitoring results
      await auditService.logComplianceEvent(
        'TRANSACTION_MONITORING_COMPLETED',
        user.id,
        'aml' as any,
        {
          transactionId: transaction.id,
          checkId: complianceCheck.id,
          riskLevel,
          riskScore: overallRiskScore,
          patternsDetected: patternAnalysis.length,
          velocityScore: velocityAnalysis.velocityScore,
          mlScore: mlScore.score,
          processingTime: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        violations.some(v => v.severity === ViolationSeverity.CRITICAL) 
          ? ViolationSeverity.CRITICAL 
          : violations.length > 0 
            ? ViolationSeverity.HIGH 
            : ViolationSeverity.MEDIUM,
        transaction.id
      );
      
      return complianceCheck;
      
    } catch (error) {
      await auditService.logComplianceEvent(
        'TRANSACTION_MONITORING_ERROR',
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
        `Transaction monitoring failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        ViolationSeverity.HIGH
      );
    }
  }
  
  /**
   * Get or create risk profile for user
   */
  private async getRiskProfile(userId: string): Promise<RiskProfile> {
    let profile = this.historicalProfiles.get(userId);
    
    if (!profile) {
      profile = await this.createInitialRiskProfile(userId);
      this.historicalProfiles.set(userId, profile);
    }
    
    return profile;
  }
  
  /**
   * Create initial risk profile for new user
   */
  private async createInitialRiskProfile(userId: string): Promise<RiskProfile> {
    // This would load historical data from database
    return {
      userId,
      historicalBehavior: {
        averageTransactionAmount: 0,
        medianTransactionAmount: 0,
        standardDeviation: 0,
        transactionFrequency: 0,
        preferredTimeWindows: [],
        geographicFootprint: [],
        channelPreferences: [],
        counterpartyTypes: [],
        seasonalPatterns: []
      },
      transactionPatterns: [],
      riskFactors: [],
      riskTrend: {
        direction: TrendDirection.STABLE,
        magnitude: 0,
        confidence: 1,
        underlyingFactors: []
      },
      lastUpdate: new Date()
    };
  }
  
  /**
   * Analyze transaction against known patterns
   */
  private async analyzeTransactionPatterns(
    transaction: Transaction,
    profile: RiskProfile
  ): Promise<TransactionPatternAnalysis[]> {
    const analyses: TransactionPatternAnalysis[] = [];
    
    for (const pattern of this.patterns) {
      const analysis = await this.analyzePattern(pattern, transaction, profile);
      if (analysis.matchScore > 0) {
        analyses.push(analysis);
      }
    }
    
    return analyses.sort((a, b) => b.matchScore - a.matchScore);
  }
  
  /**
   * Analyze transaction against specific pattern
   */
  private async analyzePattern(
    pattern: TransactionPattern,
    transaction: Transaction,
    profile: RiskProfile
  ): Promise<TransactionPatternAnalysis> {
    const indicatorsMatched: PatternIndicator[] = [];
    let totalWeight = 0;
    let weightedScore = 0;
    
    for (const indicator of pattern.indicators) {
      const score = await this.evaluateIndicator(indicator, transaction, profile);
      
      if (score > 0) {
        indicatorsMatched.push(indicator);
        weightedScore += score * indicator.weight;
        totalWeight += indicator.weight;
      }
    }
    
    const matchScore = totalWeight > 0 ? (weightedScore / totalWeight) * 100 : 0;
    const confidence = this.calculatePatternConfidence(indicatorsMatched, pattern);
    
    return {
      patternId: pattern.id,
      patternName: pattern.name,
      matchScore: Math.round(matchScore),
      confidence: Math.round(confidence),
      indicatorsMatched,
      firstOccurrence: transaction.timestamp,
      lastOccurrence: transaction.timestamp,
      frequency: 1,
      severity: matchScore >= 80 ? ViolationSeverity.CRITICAL 
              : matchScore >= 60 ? ViolationSeverity.HIGH 
              : matchScore >= 40 ? ViolationSeverity.MEDIUM 
              : ViolationSeverity.LOW
    };
  }
  
  /**
   * Evaluate pattern indicator
   */
  private async evaluateIndicator(
    indicator: PatternIndicator,
    transaction: Transaction,
    profile: RiskProfile
  ): Promise<number> {
    // This would implement complex logic for each indicator type
    // For now, returning simplified evaluation
    
    switch (indicator.metric) {
      case 'amount':
        if (indicator.condition === 'lt' && transaction.amount < indicator.value) return 1;
        if (indicator.condition === 'gt' && transaction.amount > indicator.value) return 1;
        break;
        
      case 'frequency_24h':
        // Would calculate actual frequency from historical data
        const frequency24h = await this.getTransactionFrequency24h(transaction.userId);
        if (indicator.condition === 'gt' && frequency24h > indicator.value) return 1;
        break;
        
      case 'amount_pattern':
        const amountStr = transaction.amount.toString();
        if (indicator.condition === 'regex' && new RegExp(indicator.value as string).test(amountStr)) return 1;
        break;
        
      case 'round_amounts':
        const roundAmountFrequency = await this.getRoundAmountFrequency(transaction.userId);
        if (indicator.condition === 'gt' && roundAmountFrequency > indicator.value) return 1;
        break;
        
      case 'velocity_score':
        const velocityScore = await this.calculateVelocityScore(transaction);
        if (indicator.condition === 'gt' && velocityScore > (indicator.value as number)) return 1;
        break;
        
      default:
        return 0;
    }
    
    return 0;
  }
  
  /**
   * Perform velocity analysis
   */
  private async performVelocityAnalysis(
    transaction: Transaction,
    user: User
  ): Promise<VelocityAnalysis> {
    // This would analyze transaction velocity against historical patterns
    const transactionsInWindow = await this.getTransactionCountInWindow(
      transaction.userId,
      transaction.timestamp,
      24 // 24 hours
    );
    
    const totalAmount = await this.getTotalAmountInWindow(
      transaction.userId,
      transaction.timestamp,
      24
    );
    
    const averageAmount = transactionsInWindow > 0 ? totalAmount / transactionsInWindow : 0;
    const velocityScore = this.calculateVelocityScoreFromData(transactionsInWindow, totalAmount);
    
    return {
      transactionsInWindow,
      totalAmount,
      averageAmount,
      velocityScore,
      anomalies: [],
      riskLevel: this.scoreToRiskLevel(velocityScore)
    };
  }
  
  /**
   * Perform geographic analysis
   */
  private async performGeographicAnalysis(
    transaction: Transaction,
    user: User
  ): Promise<GeographicAnalysis> {
    // This would analyze geographic patterns
    const recentTransactions = await this.getRecentTransactions(
      transaction.userId,
      transaction.timestamp,
      24
    );
    
    return {
      distanceTraveled: 0, // Would calculate actual distance
      timeElapsed: 0, // Would calculate actual time
      speedKMPH: 0,
      regionRisk: RiskLevel.LOW,
      anomalies: []
    };
  }
  
  /**
   * Perform behavioral analysis
   */
  private async performBehavioralAnalysis(
    transaction: Transaction,
    profile: RiskProfile
  ): Promise<{
    riskLevel: RiskLevel;
    details: string[];
  }> {
    // This would analyze behavioral patterns
    const details: string[] = [];
    
    // Check transaction timing
    const hourOfDay = moment(transaction.timestamp).hour();
    const isOffHours = hourOfDay < 6 || hourOfDay > 22;
    
    if (isOffHours) {
      details.push('Transaction during off hours');
    }
    
    // Check day of week
    const dayOfWeek = moment(transaction.timestamp).day();
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    
    if (isWeekend) {
      details.push('Weekend transaction');
    }
    
    const riskLevel = details.length > 0 ? RiskLevel.MEDIUM : RiskLevel.LOW;
    
    return {
      riskLevel,
      details
    };
  }
  
  /**
   * Perform ML-based risk scoring
   */
  private async performMLScoring(
    transaction: Transaction,
    user: User,
    profile: RiskProfile
  ): Promise<{ score: number; confidence: number; features: Record<string, number> }> {
    try {
      // Prepare features
      const features: TransactionFeatures = {
        amount: transaction.amount,
        currency: transaction.currency,
        timestamp: transaction.timestamp,
        merchantCategoryCode: transaction.merchantCategoryCode,
        location: transaction.location,
        channel: 'web', // Would determine from transaction metadata
        dayOfWeek: moment(transaction.timestamp).day(),
        hourOfDay: moment(transaction.timestamp).hour()
      };
      
      const historicalFeatures: HistoricalFeatures = {
        averageAmount: profile.historicalBehavior.averageTransactionAmount,
        transactionFrequency: profile.historicalBehavior.transactionFrequency,
        lastTransactionDate: new Date(), // Would get from profile
        accountAge: moment().diff(moment(user.createdAt), 'days'),
        failedTransactionRate: 0, // Would calculate from profile
        geographicDiversity: profile.historicalBehavior.geographicFootprint.length,
        counterpartyDiversity: profile.historicalBehavior.counterpartyTypes.length
      };
      
      // Call ML service
      const response = await axios.post(
        `${this.mlEndpoint}/score`,
        {
          features,
          historicalFeatures,
          userId: user.id,
          transactionId: transaction.id
        },
        {
          headers: {
            'Authorization': `Bearer ${this.mlApiKey}`,
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );
      
      return {
        score: response.data.riskScore || 50,
        confidence: response.data.confidence || 0.7,
        features: response.data.features || {}
      };
      
    } catch (error) {
      // Fallback to rule-based scoring if ML service unavailable
      return this.performRuleBasedScoring(transaction, user, profile);
    }
  }
  
  /**
   * Fallback rule-based scoring
   */
  private performRuleBasedScoring(
    transaction: Transaction,
    user: User,
    profile: RiskProfile
  ): { score: number; confidence: number; features: Record<string, number> } {
    let score = 50; // Base score
    const features: Record<string, number> = {};
    
    // Amount-based scoring
    const amountRatio = transaction.amount / profile.historicalBehavior.averageTransactionAmount;
    features['amount_ratio'] = amountRatio;
    
    if (amountRatio > 5) score += 30;
    else if (amountRatio > 2) score += 15;
    else if (amountRatio < 0.5) score += 5;
    
    // Time-based scoring
    const hourOfDay = moment(transaction.timestamp).hour();
    if (hourOfDay < 6 || hourOfDay > 22) {
      score += 10;
      features['off_hours'] = 1;
    } else {
      features['off_hours'] = 0;
    }
    
    // Day-based scoring
    const dayOfWeek = moment(transaction.timestamp).day();
    if (dayOfWeek === 0 || dayOfWeek === 6) {
      score += 5;
      features['weekend'] = 1;
    } else {
      features['weekend'] = 0;
    }
    
    // Cap score at 100
    score = Math.min(100, score);
    
    return {
      score,
      confidence: 0.6, // Lower confidence for rule-based scoring
      features
    };
  }
  
  /**
   * Aggregate risk factors
   */
  private aggregateRiskFactors(
    patternAnalysis: TransactionPatternAnalysis[],
    velocityAnalysis: VelocityAnalysis,
    geographicAnalysis: GeographicAnalysis,
    behavioralAnalysis: { riskLevel: RiskLevel; details: string[] },
    mlScore: { score: number; confidence: number; features: Record<string, number> }
  ): RiskFactor[] {
    const riskFactors: RiskFactor[] = [];
    
    // Pattern-based factors
    for (const analysis of patternAnalysis) {
      riskFactors.push({
        type: FactorType.BEHAVIORAL,
        weight: 0.3,
        score: analysis.matchScore,
        details: `${analysis.patternName}: ${analysis.matchScore}% match`,
        trend: TrendDirection.STABLE
      });
    }
    
    // Velocity factor
    riskFactors.push({
      type: FactorType.TRANSACTIONAL,
      weight: 0.25,
      score: velocityAnalysis.velocityScore,
      details: `Transaction velocity: ${velocityAnalysis.velocityScore}`,
      trend: TrendDirection.STABLE
    });
    
    // Geographic factor
    riskFactors.push({
      type: FactorType.GEOGRAPHIC,
      weight: 0.15,
      score: this.riskLevelToScore(geographicAnalysis.riskLevel),
      details: `Geographic risk: ${geographicAnalysis.riskLevel}`,
      trend: TrendDirection.STABLE
    });
    
    // ML factor
    riskFactors.push({
      type: FactorType.HISTORICAL,
      weight: 0.3,
      score: mlScore.score,
      details: `ML risk score: ${mlScore.score}`,
      trend: TrendDirection.STABLE
    });
    
    return riskFactors;
  }
  
  /**
   * Calculate overall risk score
   */
  private calculateOverallRiskScore(riskFactors: RiskFactor[]): number {
    if (riskFactors.length === 0) return 50; // Base score
    
    let totalWeightedScore = 0;
    let totalWeight = 0;
    
    for (const factor of riskFactors) {
      totalWeightedScore += factor.score * factor.weight;
      totalWeight += factor.weight;
    }
    
    return totalWeight > 0 ? totalWeightedScore / totalWeight : 50;
  }
  
  /**
   * Update risk profile with new transaction
   */
  private async updateRiskProfile(
    userId: string,
    transaction: Transaction,
    riskFactors: RiskFactor[]
  ): Promise<void> {
    const profile = this.historicalProfiles.get(userId);
    if (!profile) return;
    
    // Update historical behavior
    profile.historicalBehavior.transactionFrequency += 1;
    profile.historicalBehavior.averageTransactionAmount = 
      (profile.historicalBehavior.averageTransactionAmount * (profile.historicalBehavior.transactionFrequency - 1) + 
       transaction.amount) / profile.historicalBehavior.transactionFrequency;
    
    // Update risk trend
    const currentRiskScore = this.calculateOverallRiskScore(riskFactors);
    profile.riskTrend.direction = currentRiskScore > 60 ? TrendDirection.INCREASING 
                                  : currentRiskScore < 40 ? TrendDirection.DECREASING 
                                  : TrendDirection.STABLE;
    profile.riskTrend.magnitude = Math.abs(currentRiskScore - 50) / 50;
    
    profile.lastUpdate = new Date();
  }
  
  // Helper methods
  private calculatePatternConfidence(
    indicatorsMatched: PatternIndicator[],
    pattern: TransactionPattern
  ): number {
    const matchedWeight = indicatorsMatched.reduce((sum, indicator) => sum + indicator.weight, 0);
    const totalWeight = pattern.indicators.reduce((sum, indicator) => sum + indicator.weight, 0);
    return totalWeight > 0 ? (matchedWeight / totalWeight) * 100 : 0;
  }
  
  private async getTransactionFrequency24h(userId: string): Promise<number> {
    // Would query database for transaction count in last 24 hours
    return 0; // Placeholder
  }
  
  private async getRoundAmountFrequency(userId: string): Promise<number> {
    // Would calculate from historical data
    return 0; // Placeholder
  }
  
  private async calculateVelocityScore(transaction: Transaction): Promise<number> {
    // Would calculate actual velocity score
    return 0; // Placeholder
  }
  
  private calculateVelocityScoreFromData(transactions: number, totalAmount: number): number {
    // Simplified velocity scoring
    let score = 0;
    
    if (transactions > 10) score += 30;
    else if (transactions > 5) score += 20;
    else if (transactions > 3) score += 10;
    
    if (totalAmount > 100000) score += 30;
    else if (totalAmount > 50000) score += 20;
    else if (totalAmount > 10000) score += 10;
    
    return Math.min(100, score);
  }
  
  private async getTransactionCountInWindow(
    userId: string,
    referenceTime: Date,
    windowHours: number
  ): Promise<number> {
    // Would query database
    return 0; // Placeholder
  }
  
  private async getTotalAmountInWindow(
    userId: string,
    referenceTime: Date,
    windowHours: number
  ): Promise<number> {
    // Would query database
    return 0; // Placeholder
  }
  
  private async getRecentTransactions(
    userId: string,
    referenceTime: Date,
    windowHours: number
  ): Promise<Transaction[]> {
    // Would query database
    return []; // Placeholder
  }
  
  private scoreToRiskLevel(score: number): RiskLevel {
    if (score >= this.riskThresholds.high) return RiskLevel.HIGH;
    if (score >= this.riskThresholds.medium) return RiskLevel.MEDIUM;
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
      checkType: 'transaction_monitoring' as any,
      status: ComplianceStatus.FAILED,
      performedAt: new Date(),
      result: {
        passed: false,
        riskLevel: this.mapViolationSeverityToRiskLevel(severity),
        score: 0,
        details: [error],
        violations: [{
          type: ViolationType.REGULATORY_BREACH,
          severity,
          description: error,
          regulation: 'AML/CTF Regulations',
          requiredAction: 'Review and remediate transaction monitoring issues',
          resolved: false
        }],
        recommendations: ['Review transaction monitoring procedures and implement necessary controls']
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
}

export const transactionMonitoringService = new TransactionMonitoringService();
