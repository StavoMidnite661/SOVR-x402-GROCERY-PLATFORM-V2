import axios from 'axios';
import * as natural from 'natural';
import moment from 'moment';
import { auditService } from '@/utils/audit';
import { 
  Transaction, 
  User, 
  SanctionsScreening, 
  SanctionsResult, 
  SanctionsListType, 
  MatchType, 
  ScreeningStatus, 
  SubjectType, 
  RiskLevel,
  ComplianceCheck,
  ComplianceStatus,
  ComplianceViolation,
  ViolationType,
  ViolationSeverity
} from '@/types';
import * as crypto from 'crypto';

interface SanctionsList {
  id: string;
  name: string;
  type: SanctionsListType;
  source: string;
  lastUpdated: Date;
  entryCount: number;
  jurisdiction: string;
  description: string;
}

interface SanctionsEntry {
  id: string;
  name: string;
  aliases: string[];
  type: 'individual' | 'entity' | 'vessel' | 'aircraft';
  nationality?: string;
  dates?: {
    birth?: Date;
    death?: Date;
    incorporation?: Date;
  };
  addresses?: string[];
  identifiers?: {
    type: string;
    value: string;
  }[];
  sanctionsListId: string;
  remarks?: string;
  lastUpdated: Date;
}

interface ScreeningRequest {
  subjectType: SubjectType;
  name: string;
  dateOfBirth?: Date;
  nationality?: string;
  country?: string;
  additionalData?: Record<string, any>;
}

interface ScreeningResult {
  matches: SanctionsMatch[];
  overallStatus: ScreeningStatus;
  riskLevel: RiskLevel;
  confidenceScore: number;
  details: string[];
  nextScreeningDate: Date;
  requiredActions: string[];
}

interface SanctionsMatch {
  entry: SanctionsEntry;
  list: SanctionsList;
  matchScore: number;
  matchType: MatchType;
  matchedFields: {
    name: boolean;
    dateOfBirth: boolean;
    nationality: boolean;
    address: boolean;
    identifiers: boolean;
  };
  confidence: number;
  verified: boolean;
}

interface SanctionsConfig {
  apiEndpoint: string;
  apiKey: string;
  lists: {
    ofac: { enabled: boolean; updateFrequency: string };
    un: { enabled: boolean; updateFrequency: string };
    eu: { enabled: boolean; updateFrequency: string };
    uk: { enabled: boolean; updateFrequency: string };
    other: { enabled: boolean; updateFrequency: string };
  };
  thresholds: {
    exactMatch: number;
    highSimilarity: number;
    mediumSimilarity: number;
    lowSimilarity: number;
  };
  screeningFrequency: {
    high: number; // days
    medium: number;
    low: number;
  };
}

export class SanctionsScreeningService {
  private config: SanctionsConfig;
  private tokenizer: natural.WordTokenizer;
  private tfidf: natural.TfIdf;
  private sanctionsLists: Map<string, SanctionsList> = new Map();
  private sanctionsEntries: Map<string, SanctionsEntry[]> = new Map();
  
  constructor() {
    this.config = {
      apiEndpoint: process.env.SANCTIONS_API_ENDPOINT || 'https://api.sanctions-service.com',
      apiKey: process.env.SANCTIONS_API_KEY || '',
      lists: {
        ofac: {
          enabled: true,
          updateFrequency: 'daily'
        },
        un: {
          enabled: true,
          updateFrequency: 'daily'
        },
        eu: {
          enabled: true,
          updateFrequency: 'weekly'
        },
        uk: {
          enabled: true,
          updateFrequency: 'weekly'
        },
        other: {
          enabled: false,
          updateFrequency: 'monthly'
        }
      },
      thresholds: {
        exactMatch: 95,
        highSimilarity: 85,
        mediumSimilarity: 70,
        lowSimilarity: 50
      },
      screeningFrequency: {
        high: 1,
        medium: 7,
        low: 30
      }
    };
    
    this.tokenizer = new natural.WordTokenizer();
    this.tfidf = new natural.TfIdf();
    
    this.initializeSanctionsLists();
  }
  
  private initializeSanctionsLists(): void {
    // Initialize sanctions lists (in production, these would be loaded from APIs)
    const lists: SanctionsList[] = [
      {
        id: 'ofac_sdn',
        name: 'OFAC Specially Designated Nationals',
        type: SanctionsListType.OFAC,
        source: 'https://www.treasury.gov/ofac',
        lastUpdated: new Date(),
        entryCount: 0, // Would be populated from API
        jurisdiction: 'United States',
        description: 'OFAC SDN List - Individuals and entities with whom US persons are generally prohibited from doing business'
      },
      {
        id: 'ofac_consolidated',
        name: 'OFAC Consolidated Sanctions List',
        type: SanctionsListType.OFAC,
        source: 'https://www.treasury.gov/ofac',
        lastUpdated: new Date(),
        entryCount: 0,
        jurisdiction: 'United States',
        description: 'Comprehensive OFAC sanctions list including SDN, SSI, and other lists'
      },
      {
        id: 'un_consolidated',
        name: 'UN Consolidated List',
        type: SanctionsListType.UN,
        source: 'https://www.un.org/securitycouncil/sanctions/consolidated',
        lastUpdated: new Date(),
        entryCount: 0,
        jurisdiction: 'International',
        description: 'UN Security Council consolidated sanctions list'
      },
      {
        id: 'eu_consolidated',
        name: 'EU Consolidated Sanctions List',
        type: SanctionsListType.EU,
        source: 'https://eeas.europa.eu/topics/sanctions-policy/overview',
        lastUpdated: new Date(),
        entryCount: 0,
        jurisdiction: 'European Union',
        description: 'EU consolidated sanctions list'
      },
      {
        id: 'uk_consolidated',
        name: 'UK Consolidated Sanctions List',
        type: SanctionsListType.UK,
        source: 'https://www.gov.uk/government/publications/the-uk-sanctions-list',
        lastUpdated: new Date(),
        entryCount: 0,
        jurisdiction: 'United Kingdom',
        description: 'UK consolidated sanctions list'
      }
    ];
    
    lists.forEach(list => {
      this.sanctionsLists.set(list.id, list);
      this.sanctionsEntries.set(list.id, []); // Initialize empty entries array
    });
  }
  
  /**
   * Screen subject against sanctions lists
   */
  public async screenSubject(request: ScreeningRequest): Promise<ScreeningResult> {
    try {
      // 1. Load sanctions lists if not already loaded
      await this.loadSanctionsLists();
      
      // 2. Perform name matching across all lists
      const nameMatches = await this.performNameMatching(request);
      
      // 3. Perform date of birth matching
      const dobMatches = await this.performDateOfBirthMatching(request, nameMatches);
      
      // 4. Perform nationality/country matching
      const nationalityMatches = await this.performNationalityMatching(request, dobMatches);
      
      // 5. Perform identifier matching
      const identifierMatches = await this.performIdentifierMatching(request, nationalityMatches);
      
      // 6. Aggregate matches
      const allMatches = this.aggregateMatches(identifierMatches);
      
      // 7. Calculate overall status and risk level
      const { status, riskLevel, confidenceScore } = this.calculateOverallStatus(allMatches);
      
      // 8. Determine required actions
      const requiredActions = this.determineRequiredActions(status, allMatches);
      
      // 9. Set next screening date
      const nextScreeningDate = this.calculateNextScreeningDate(riskLevel);
      
      // 10. Generate result
      const result: ScreeningResult = {
        matches: allMatches,
        overallStatus: status,
        riskLevel,
        confidenceScore,
        details: this.generateDetails(allMatches),
        nextScreeningDate,
        requiredActions
      };
      
      await auditService.logComplianceEvent(
        'SANCTIONS_SCREENING_COMPLETED',
        request.additionalData?.userId,
        'aml' as any,
        {
          subjectType: request.subjectType,
          subjectName: request.name,
          matchesFound: allMatches.length,
          status,
          riskLevel,
          timestamp: new Date().toISOString()
        },
        status === ScreeningStatus.MATCH ? ViolationSeverity.CRITICAL 
          : status === ScreeningStatus.POTENTIAL_MATCH 
            ? ViolationSeverity.HIGH 
            : ViolationSeverity.LOW,
        request.additionalData?.userId
      );
      
      return result;
      
    } catch (error) {
      await auditService.logComplianceEvent(
        'SANCTIONS_SCREENING_ERROR',
        request.additionalData?.userId,
        'aml' as any,
        {
          subjectName: request.name,
          error: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString()
        },
        ViolationSeverity.HIGH,
        request.additionalData?.userId
      );
      
      throw error;
    }
  }
  
  /**
   * Screen transaction for sanctions compliance
   */
  public async screenTransaction(
    transaction: Transaction,
    user: User
  ): Promise<ComplianceCheck> {
    const startTime = Date.now();
    
    try {
      // 1. Screen the user
      const userScreening = await this.screenSubject({
        subjectType: SubjectType.INDIVIDUAL,
        name: `${user.firstName} ${user.lastName}`,
        dateOfBirth: user.dateOfBirth,
        nationality: user.nationality,
        country: user.address?.country,
        additionalData: {
          userId: user.id,
          transactionId: transaction.id
        }
      });
      
      // 2. Screen beneficiary if applicable
      let beneficiaryScreening: ScreeningResult | undefined;
      if (transaction.beneficiaryDetails) {
        beneficiaryScreening = await this.screenSubject({
          subjectType: SubjectType.INDIVIDUAL,
          name: transaction.beneficiaryDetails.name,
          country: transaction.beneficiaryDetails.country,
          additionalData: {
            userId: user.id,
            transactionId: transaction.id
          }
        });
      }
      
      // 3. Screen merchant if applicable
      let merchantScreening: ScreeningResult | undefined;
      if (transaction.merchantId) {
        merchantScreening = await this.screenSubject({
          subjectType: SubjectType.ENTITY,
          name: `Merchant ${transaction.merchantId}`,
          additionalData: {
            userId: user.id,
            transactionId: transaction.id
          }
        });
      }
      
      // 4. Aggregate screening results
      const allScreenings = [userScreening];
      if (beneficiaryScreening) allScreenings.push(beneficiaryScreening);
      if (merchantScreening) allScreenings.push(merchantScreening);
      
      // 5. Determine overall compliance status
      const overallStatus = this.determineOverallSanctionsStatus(allScreenings);
      const overallRiskLevel = this.determineOverallSanctionsRisk(allScreenings);
      
      // 6. Generate violations if any
      const violations: ComplianceViolation[] = [];
      if (overallStatus === ScreeningStatus.MATCH || overallStatus === ScreeningStatus.REVIEW_REQUIRED) {
        violations.push({
          type: ViolationType.SANCTIONS_VIOLATION,
          severity: overallStatus === ScreeningStatus.MATCH ? ViolationSeverity.CRITICAL : ViolationSeverity.HIGH,
          description: `Sanctions list match detected: ${overallStatus}`,
          regulation: 'International Sanctions Regulations',
          requiredAction: 'Block transaction and report to authorities',
          resolved: false
        });
      }
      
      // 7. Generate compliance check
      const complianceCheck: ComplianceCheck = {
        id: this.generateUUID(),
        transactionId: transaction.id,
        checkType: 'sanctions' as any,
        status: violations.length > 0 ? ComplianceStatus.FAILED : ComplianceStatus.PASSED,
        performedAt: new Date(),
        result: {
          passed: violations.length === 0,
          riskLevel: overallRiskLevel,
          score: this.calculateSanctionsComplianceScore(violations, overallRiskLevel),
          details: this.generateSanctionsDetails(allScreenings),
          violations,
          recommendations: this.generateSanctionsRecommendations(allScreenings),
          nextReviewDate: this.calculateNextReviewDate(overallRiskLevel)
        }
      };
      
      // 8. Log sanctions check
      await auditService.logComplianceEvent(
        'SANCTIONS_CHECK_COMPLETED',
        user.id,
        'aml' as any,
        {
          transactionId: transaction.id,
          checkId: complianceCheck.id,
          userMatches: userScreening.matches.length,
          beneficiaryMatches: beneficiaryScreening?.matches.length || 0,
          merchantMatches: merchantScreening?.matches.length || 0,
          overallStatus,
          processingTime: Date.now() - startTime,
          timestamp: new Date().toISOString()
        },
        violations.some(v => v.severity === ViolationSeverity.CRITICAL) 
          ? ViolationSeverity.CRITICAL 
          : violations.length > 0 
            ? ViolationSeverity.HIGH 
            : ViolationSeverity.LOW,
        transaction.id
      );
      
      return complianceCheck;
      
    } catch (error) {
      await auditService.logComplianceEvent(
        'SANCTIONS_CHECK_ERROR',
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
        `Sanctions check failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        ViolationSeverity.HIGH
      );
    }
  }
  
  /**
   * Load sanctions lists from external sources
   */
  private async loadSanctionsLists(): Promise<void> {
    for (const [listId, list] of this.sanctionsLists) {
      if (!this.config.lists[list.type].enabled) {
        continue;
      }
      
      try {
        // In production, this would load from actual APIs
        // For now, we'll simulate loading entries
        const entries = await this.loadListEntries(listId);
        this.sanctionsEntries.set(listId, entries);
        
      } catch (error) {
        console.error(`Failed to load sanctions list ${listId}:`, error);
        // Continue with other lists
      }
    }
  }
  
  /**
   * Load entries for a specific sanctions list
   */
  private async loadListEntries(listId: string): Promise<SanctionsEntry[]> {
    // This would make API call to load actual sanctions entries
    // For demonstration, returning empty array
    return [];
  }
  
  /**
   * Perform name matching against sanctions lists
   */
  private async performNameMatching(request: ScreeningRequest): Promise<SanctionsMatch[]> {
    const matches: SanctionsMatch[] = [];
    const searchName = this.normalizeName(request.name);
    
    for (const [listId, entries] of this.sanctionsEntries) {
      const list = this.sanctionsLists.get(listId)!;
      
      for (const entry of entries) {
        // Exact name match
        if (this.exactNameMatch(searchName, entry.name)) {
          matches.push({
            entry,
            list,
            matchScore: this.config.thresholds.exactMatch,
            matchType: MatchType.EXACT,
            matchedFields: { name: true, dateOfBirth: false, nationality: false, address: false, identifiers: false },
            confidence: 1.0,
            verified: true
          });
          continue;
        }
        
        // Fuzzy name matching
        const similarityScore = this.calculateNameSimilarity(searchName, entry.name);
        if (similarityScore >= this.config.thresholds.lowSimilarity) {
          const matchType = this.determineMatchType(similarityScore);
          
          matches.push({
            entry,
            list,
            matchScore: similarityScore,
            matchType,
            matchedFields: { name: true, dateOfBirth: false, nationality: false, address: false, identifiers: false },
            confidence: similarityScore / 100,
            verified: false
          });
        }
        
        // Check aliases
        for (const alias of entry.aliases || []) {
          const aliasSimilarity = this.calculateNameSimilarity(searchName, this.normalizeName(alias));
          if (aliasSimilarity >= this.config.thresholds.lowSimilarity) {
            matches.push({
              entry,
              list,
              matchScore: aliasSimilarity,
              matchType: this.determineMatchType(aliasSimilarity),
              matchedFields: { name: true, dateOfBirth: false, nationality: false, address: false, identifiers: false },
              confidence: aliasSimilarity / 100,
              verified: false
            });
          }
        }
      }
    }
    
    return matches;
  }
  
  /**
   * Perform date of birth matching
   */
  private async performDateOfBirthMatching(
    request: ScreeningRequest,
    existingMatches: SanctionsMatch[]
  ): Promise<SanctionsMatch[]> {
    if (!request.dateOfBirth) {
      return existingMatches;
    }
    
    const updatedMatches: SanctionsMatch[] = [];
    
    for (const match of existingMatches) {
      let updatedMatch = { ...match };
      
      if (match.entry.dates?.birth) {
        const dateMatch = this.calculateDateSimilarity(request.dateOfBirth, match.entry.dates.birth);
        
        if (dateMatch > 0.8) {
          updatedMatch.matchScore = Math.min(100, match.matchScore + (dateMatch * 10));
          updatedMatch.matchedFields.dateOfBirth = true;
          updatedMatch.confidence = updatedMatch.matchScore / 100;
          
          if (updatedMatch.matchScore >= this.config.thresholds.exactMatch) {
            updatedMatch.matchType = MatchType.EXACT;
          } else if (updatedMatch.matchScore >= this.config.thresholds.highSimilarity) {
            updatedMatch.matchType = MatchType.HIGH_SIMILARITY;
          }
        }
      }
      
      updatedMatches.push(updatedMatch);
    }
    
    return updatedMatches;
  }
  
  /**
   * Perform nationality/country matching
   */
  private async performNationalityMatching(
    request: ScreeningRequest,
    existingMatches: SanctionsMatch[]
  ): Promise<SanctionsMatch[]> {
    if (!request.nationality && !request.country) {
      return existingMatches;
    }
    
    const updatedMatches: SanctionsMatch[] = [];
    
    for (const match of existingMatches) {
      let updatedMatch = { ...match };
      
      let nationalityMatch = false;
      
      // Check entry nationality
      if (match.entry.nationality) {
        nationalityMatch = this.countryMatch(
          request.nationality || request.country || '',
          match.entry.nationality
        );
      }
      
      // Check list jurisdiction
      if (!nationalityMatch && match.list.jurisdiction) {
        nationalityMatch = this.countryMatch(
          request.nationality || request.country || '',
          match.list.jurisdiction
        );
      }
      
      if (nationalityMatch) {
        updatedMatch.matchScore = Math.min(100, match.matchScore + 5);
        updatedMatch.matchedFields.nationality = true;
        updatedMatch.confidence = updatedMatch.matchScore / 100;
      }
      
      updatedMatches.push(updatedMatch);
    }
    
    return updatedMatches;
  }
  
  /**
   * Perform identifier matching
   */
  private async performIdentifierMatching(
    request: ScreeningRequest,
    existingMatches: SanctionsMatch[]
  ): Promise<SanctionsMatch[]> {
    const updatedMatches: SanctionsMatch[] = [];
    
    for (const match of existingMatches) {
      let updatedMatch = { ...match };
      let identifiersMatched = false;
      
      // Check various identifiers (passport, SSN, etc.)
      if (match.entry.identifiers) {
        for (const identifier of match.entry.identifiers) {
          if (request.additionalData?.[identifier.type] === identifier.value) {
            identifiersMatched = true;
            updatedMatch.matchScore = Math.min(100, match.matchScore + 15);
            updatedMatch.matchedFields.identifiers = true;
          }
        }
      }
      
      if (identifiersMatched) {
        updatedMatch.confidence = updatedMatch.matchScore / 100;
        
        if (updatedMatch.matchScore >= this.config.thresholds.exactMatch) {
          updatedMatch.matchType = MatchType.EXACT;
        }
      }
      
      updatedMatches.push(updatedMatch);
    }
    
    return updatedMatches;
  }
  
  /**
   * Aggregate and deduplicate matches
   */
  private aggregateMatches(matches: SanctionsMatch[]): SanctionsMatch[] {
    // Remove duplicate matches and keep the highest score
    const aggregated = new Map<string, SanctionsMatch>();
    
    for (const match of matches) {
      const key = `${match.entry.id}-${match.list.id}`;
      
      if (!aggregated.has(key) || match.matchScore > aggregated.get(key)!.matchScore) {
        aggregated.set(key, match);
      }
    }
    
    // Sort by match score (descending)
    return Array.from(aggregated.values()).sort((a, b) => b.matchScore - a.matchScore);
  }
  
  /**
   * Helper methods for name processing and matching
   */
  private normalizeName(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  
  private exactNameMatch(searchName: string, entryName: string): boolean {
    const normalizedEntry = this.normalizeName(entryName);
    return searchName === normalizedEntry ||
           searchName.includes(normalizedEntry) ||
           normalizedEntry.includes(searchName);
  }
  
  private calculateNameSimilarity(name1: string, name2: string): number {
    // Use natural library for fuzzy matching
    const tfidf = new natural.TfIdf();
    
    tfidf.addDocument(name1);
    tfidf.addDocument(name2);
    
    const similarity = natural.JaroWinklerDistance(name1, name2);
    return Math.round(similarity * 100);
  }
  
  private determineMatchType(score: number): MatchType {
    if (score >= this.config.thresholds.exactMatch) return MatchType.EXACT;
    if (score >= this.config.thresholds.highSimilarity) return MatchType.HIGH_SIMILARITY;
    if (score >= this.config.thresholds.mediumSimilarity) return MatchType.MEDIUM_SIMILARITY;
    return MatchType.LOW_SIMILARITY;
  }
  
  private calculateDateSimilarity(date1: Date, date2: Date): number {
    const diffDays = Math.abs(moment(date1).diff(moment(date2), 'days'));
    if (diffDays === 0) return 1.0;
    if (diffDays <= 30) return 0.9;
    if (diffDays <= 365) return 0.7;
    if (diffDays <= 1825) return 0.5; // 5 years
    return 0.0;
  }
  
  private countryMatch(country1: string, country2: string): boolean {
    const norm1 = country1.toUpperCase().trim();
    const norm2 = country2.toUpperCase().trim();
    
    // Exact match
    if (norm1 === norm2) return true;
    
    // Common country name variations
    const variations: Record<string, string[]> = {
      'US': ['USA', 'UNITED STATES', 'UNITED STATES OF AMERICA'],
      'UK': ['GB', 'GBR', 'GREAT BRITAIN', 'UNITED KINGDOM'],
      'RU': ['RUS', 'RUSSIA', 'RUSSIAN FEDERATION'],
      'CN': ['CHN', 'CHINA', 'PEOPLES REPUBLIC OF CHINA']
    };
    
    const list1 = [norm1, ...(variations[norm1] || [])];
    const list2 = [norm2, ...(variations[norm2] || [])];
    
    return list1.some(c1 => list2.includes(c1));
  }
  
  private calculateOverallStatus(matches: SanctionsMatch[]): {
    status: ScreeningStatus;
    riskLevel: RiskLevel;
    confidenceScore: number;
  } {
    if (matches.length === 0) {
      return {
        status: ScreeningStatus.CLEAN,
        riskLevel: RiskLevel.LOW,
        confidenceScore: 1.0
      };
    }
    
    const exactMatches = matches.filter(m => m.matchType === MatchType.EXACT);
    const highSimilarityMatches = matches.filter(m => m.matchType === MatchType.HIGH_SIMILARITY);
    const mediumSimilarityMatches = matches.filter(m => m.matchType === MatchType.MEDIUM_SIMILARITY);
    
    if (exactMatches.length > 0) {
      return {
        status: ScreeningStatus.MATCH,
        riskLevel: RiskLevel.CRITICAL,
        confidenceScore: exactMatches.reduce((sum, m) => sum + m.confidence, 0) / exactMatches.length
      };
    }
    
    if (highSimilarityMatches.length > 0) {
      return {
        status: ScreeningStatus.POTENTIAL_MATCH,
        riskLevel: RiskLevel.HIGH,
        confidenceScore: highSimilarityMatches.reduce((sum, m) => sum + m.confidence, 0) / highSimilarityMatches.length
      };
    }
    
    if (mediumSimilarityMatches.length > 0) {
      return {
        status: ScreeningStatus.REVIEW_REQUIRED,
        riskLevel: RiskLevel.MEDIUM,
        confidenceScore: mediumSimilarityMatches.reduce((sum, m) => sum + m.confidence, 0) / mediumSimilarityMatches.length
      };
    }
    
    return {
      status: ScreeningStatus.CLEAN,
      riskLevel: RiskLevel.LOW,
      confidenceScore: 0.8
    };
  }
  
  private determineRequiredActions(status: ScreeningStatus, matches: SanctionsMatch[]): string[] {
    switch (status) {
      case ScreeningStatus.MATCH:
        return [
          'BLOCK TRANSACTION IMMEDIATELY',
          'Report to relevant authorities within 24 hours',
          'Freeze associated accounts',
          'Review all historical transactions'
        ];
      case ScreeningStatus.POTENTIAL_MATCH:
        return [
          'Enhanced due diligence required',
          'Request additional documentation',
          'Manual review by compliance officer',
          'Consider transaction delay pending investigation'
        ];
      case ScreeningStatus.REVIEW_REQUIRED:
        return [
          'Review by compliance team',
          'Verify customer identity',
          'Document screening rationale',
          'Consider additional risk measures'
        ];
      case ScreeningStatus.CLEAN:
        return [
          'No action required',
          'Standard monitoring continues'
        ];
      default:
        return ['Review required'];
    }
  }
  
  private generateDetails(matches: SanctionsMatch[]): string[] {
    if (matches.length === 0) {
      return ['No sanctions list matches found'];
    }
    
    return matches.map(match => 
      `Match: ${match.entry.name} (${match.list.name}) - Score: ${match.matchScore}% - Type: ${match.matchType}`
    );
  }
  
  private generateSanctionsDetails(screenings: ScreeningResult[]): string[] {
    const details: string[] = [];
    
    screenings.forEach((screening, index) => {
      details.push(`Subject ${index + 1}: ${screening.overallStatus} - ${screening.matches.length} matches`);
      if (screening.matches.length > 0) {
        screening.matches.slice(0, 3).forEach(match => {
          details.push(`  - ${match.entry.name}: ${match.matchScore}% match`);
        });
      }
    });
    
    return details;
  }
  
  private generateSanctionsRecommendations(screenings: ScreeningResult[]): string[] {
    const recommendations: string[] = [];
    
    for (const screening of screenings) {
      recommendations.push(...screening.requiredActions);
    }
    
    return [...new Set(recommendations)]; // Remove duplicates
  }
  
  private determineOverallSanctionsStatus(screenings: ScreeningResult[]): ScreeningStatus {
    // If any screening shows MATCH, overall is MATCH
    if (screenings.some(s => s.overallStatus === ScreeningStatus.MATCH)) {
      return ScreeningStatus.MATCH;
    }
    
    // If any screening shows POTENTIAL_MATCH, overall is POTENTIAL_MATCH
    if (screenings.some(s => s.overallStatus === ScreeningStatus.POTENTIAL_MATCH)) {
      return ScreeningStatus.POTENTIAL_MATCH;
    }
    
    // If any screening shows REVIEW_REQUIRED, overall is REVIEW_REQUIRED
    if (screenings.some(s => s.overallStatus === ScreeningStatus.REVIEW_REQUIRED)) {
      return ScreeningStatus.REVIEW_REQUIRED;
    }
    
    return ScreeningStatus.CLEAN;
  }
  
  private determineOverallSanctionsRisk(screenings: ScreeningResult[]): RiskLevel {
    const riskLevels = screenings.map(s => s.riskLevel);
    
    if (riskLevels.includes(RiskLevel.CRITICAL)) return RiskLevel.CRITICAL;
    if (riskLevels.includes(RiskLevel.HIGH)) return RiskLevel.HIGH;
    if (riskLevels.includes(RiskLevel.MEDIUM)) return RiskLevel.MEDIUM;
    return RiskLevel.LOW;
  }
  
  private calculateSanctionsComplianceScore(
    violations: ComplianceViolation[],
    riskLevel: RiskLevel
  ): number {
    let score = 100;
    
    score -= violations.length * 30;
    
    switch (riskLevel) {
      case RiskLevel.CRITICAL:
        score = Math.min(score, 10);
        break;
      case RiskLevel.HIGH:
        score = Math.min(score, 30);
        break;
      case RiskLevel.MEDIUM:
        score = Math.min(score, 60);
        break;
      case RiskLevel.LOW:
        score = Math.min(score, 95);
        break;
    }
    
    return Math.max(0, score);
  }
  
  private calculateNextScreeningDate(riskLevel: RiskLevel): Date {
    const nextReview = new Date();
    nextReview.setDate(nextReview.getDate() + this.config.screeningFrequency[riskLevel]);
    return nextReview;
  }
  
  private calculateNextReviewDate(riskLevel: RiskLevel): Date {
    return this.calculateNextScreeningDate(riskLevel);
  }
  
  private createFailedCheck(
    transactionId: string,
    error: string,
    severity: ViolationSeverity
  ): ComplianceCheck {
    return {
      id: this.generateUUID(),
      transactionId,
      checkType: 'sanctions' as any,
      status: ComplianceStatus.FAILED,
      performedAt: new Date(),
      result: {
        passed: false,
        riskLevel: this.mapViolationSeverityToRiskLevel(severity),
        score: 0,
        details: [error],
        violations: [{
          type: ViolationType.SANCTIONS_VIOLATION,
          severity,
          description: error,
          regulation: 'International Sanctions Regulations',
          requiredAction: 'Review and remediate sanctions compliance issues',
          resolved: false
        }],
        recommendations: ['Review sanctions screening procedures and implement necessary controls']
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

export const sanctionsScreeningService = new SanctionsScreeningService();
