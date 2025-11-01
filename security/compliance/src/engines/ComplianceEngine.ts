import { DatabaseManager } from '../database/DatabaseManager';
import { AuditTrailManager } from '../auditing/AuditTrailManager';
import { ComplianceRule } from '../rules/ComplianceRule';
import { RuleEngine } from './RuleEngine';
import { EventEmitter } from 'events';

export interface ComplianceFramework {
  id: string;
  name: string;
  version: string;
  jurisdiction: string;
  description: string;
  rules: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ComplianceEvent {
  id: string;
  type: string;
  source: string;
  timestamp: Date;
  data: any;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  frameworks: string[];
  status: 'PENDING' | 'PROCESSING' | 'COMPLIANT' | 'NON_COMPLIANT' | 'ESCALATED';
  actions: string[];
  auditTrail: string[];
}

export interface ComplianceResult {
  eventId: string;
  frameworkId: string;
  status: 'PASSED' | 'FAILED' | 'WARNING' | 'ERROR';
  score: number;
  rules: {
    ruleId: string;
    status: 'PASSED' | 'FAILED';
    score: number;
    details: any;
  }[];
  recommendations: string[];
  timestamp: Date;
  processingTime: number;
}

export class ComplianceEngine extends EventEmitter {
  private databaseManager: DatabaseManager;
  private auditTrailManager: AuditTrailManager;
  private ruleEngine: RuleEngine;
  private frameworks: Map<string, ComplianceFramework> = new Map();
  private activeEvents: Map<string, ComplianceEvent> = new Map();
  private processingQueue: string[] = [];
  private isProcessing: boolean = false;

  constructor(databaseManager: DatabaseManager, auditTrailManager: AuditTrailManager) {
    super();
    this.databaseManager = databaseManager;
    this.auditTrailManager = auditTrailManager;
    this.ruleEngine = new RuleEngine(databaseManager, auditTrailManager);
  }

  async initialize(): Promise<void> {
    console.log('🔧 Initializing Compliance Engine...');
    
    // Load active frameworks
    await this.loadFrameworks();
    
    // Setup event handlers
    this.setupEventHandlers();
    
    console.log('✅ Compliance Engine initialized');
  }

  private async loadFrameworks(): Promise<void> {
    try {
      const frameworks = await this.databaseManager.getAllFrameworks();
      frameworks.forEach(framework => {
        this.frameworks.set(framework.id, framework);
      });
      
      console.log(`📋 Loaded ${frameworks.length} compliance frameworks`);
    } catch (error) {
      console.error('❌ Failed to load frameworks:', error);
      throw error;
    }
  }

  private setupEventHandlers(): void {
    // Listen to compliance events
    this.ruleEngine.on('ruleExecuted', (result: any) => {
      this.handleRuleExecutionResult(result);
    });

    // Listen to framework updates
    this.on('frameworkUpdated', () => {
      this.loadFrameworks();
    });
  }

  /**
   * Process a compliance event through the rule engine
   */
  async processComplianceEvent(event: Omit<ComplianceEvent, 'id' | 'timestamp' | 'status' | 'auditTrail'>): Promise<ComplianceResult> {
    const eventId = this.generateEventId();
    const fullEvent: ComplianceEvent = {
      ...event,
      id: eventId,
      timestamp: new Date(),
      status: 'PENDING',
      auditTrail: []
    };

    try {
      // Start audit trail
      const auditId = await this.auditTrailManager.createAuditEntry({
        action: 'COMPLIANCE_EVENT_PROCESSING_STARTED',
        entityType: 'COMPLIANCE_EVENT',
        entityId: eventId,
        details: {
          eventType: event.type,
          source: event.source,
          riskLevel: event.riskLevel,
          frameworks: event.frameworks
        },
        timestamp: new Date()
      });

      fullEvent.auditTrail.push(auditId);

      // Add to active events
      this.activeEvents.set(eventId, fullEvent);

      // Add to processing queue
      this.processingQueue.push(eventId);
      this.processQueue();

      return await this.waitForProcessing(eventId);
    } catch (error) {
      console.error('❌ Failed to process compliance event:', error);
      throw error;
    }
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.processingQueue.length === 0) {
      return;
    }

    this.isProcessing = true;

    while (this.processingQueue.length > 0) {
      const eventId = this.processingQueue.shift()!;
      const event = this.activeEvents.get(eventId);
      
      if (!event) continue;

      try {
        await this.processEvent(event);
      } catch (error) {
        console.error(`❌ Failed to process event ${eventId}:`, error);
        await this.handleProcessingError(eventId, error);
      }
    }

    this.isProcessing = false;
  }

  private async processEvent(event: ComplianceEvent): Promise<void> {
    event.status = 'PROCESSING';
    
    const startTime = Date.now();
    
    try {
      const frameworkResults: ComplianceResult[] = [];
      
      // Process each applicable framework
      for (const frameworkId of event.frameworks) {
        const framework = this.frameworks.get(frameworkId);
        
        if (!framework || !framework.isActive) {
          console.warn(`⚠️ Framework ${frameworkId} not found or inactive`);
          continue;
        }

        const result = await this.evaluateFramework(event, framework);
        frameworkResults.push(result);

        // Store result in database
        await this.databaseManager.saveComplianceResult(result);
      }

      // Update event status based on results
      await this.updateEventStatus(event, frameworkResults);

      // Emit event completion
      this.emit('eventProcessed', {
        eventId: event.id,
        results: frameworkResults,
        processingTime: Date.now() - startTime
      });

    } catch (error) {
      console.error(`❌ Failed to process event ${event.id}:`, error);
      throw error;
    }
  }

  private async evaluateFramework(event: ComplianceEvent, framework: ComplianceFramework): Promise<ComplianceResult> {
    const startTime = Date.now();
    const result: ComplianceResult = {
      eventId: event.id,
      frameworkId: framework.id,
      status: 'PASSED',
      score: 100,
      rules: [],
      recommendations: [],
      timestamp: new Date(),
      processingTime: 0
    };

    let totalScore = 0;
    let passedRules = 0;
    let totalRules = 0;

    // Evaluate each rule in the framework
    for (const ruleId of framework.rules) {
      const ruleResult = await this.ruleEngine.evaluateRule(ruleId, event);
      result.rules.push(ruleResult);
      totalRules++;

      if (ruleResult.status === 'PASSED') {
        passedRules++;
        totalScore += ruleResult.score;
      } else {
        totalScore += (ruleResult.score * 0.5); // Partial credit for failed rules
      }

      // Add recommendations
      if (ruleResult.details && ruleResult.details.recommendations) {
        result.recommendations.push(...ruleResult.details.recommendations);
      }
    }

    // Calculate overall framework score and status
    if (totalRules > 0) {
      result.score = Math.round(totalScore / totalRules);
    }

    // Determine status based on score and failed rules
    const failureRate = (totalRules - passedRules) / totalRules;
    
    if (failureRate > 0.5) {
      result.status = 'FAILED';
    } else if (failureRate > 0.2 || result.score < 80) {
      result.status = 'WARNING';
    } else {
      result.status = 'PASSED';
    }

    result.processingTime = Date.now() - startTime;
    return result;
  }

  private async updateEventStatus(event: ComplianceEvent, results: ComplianceResult[]): Promise<void> {
    const criticalFailures = results.filter(r => r.status === 'FAILED' && 
      this.frameworks.get(r.frameworkId)?.rules.length > 0);
    
    const warnings = results.filter(r => r.status === 'WARNING');

    if (criticalFailures.length > 0) {
      event.status = 'NON_COMPLIANT';
      event.actions.push('ESCALATE_TO_COMPLIANCE_OFFICER');
      event.actions.push('BLOCK_TRANSACTION');
      event.actions.push('GENERATE_ALERT');
    } else if (warnings.length > 0) {
      event.status = 'ESCALATED';
      event.actions.push('REVIEW_REQUIRED');
      event.actions.push('DOCUMENT_EXCEPTION');
    } else {
      event.status = 'COMPLIANT';
    }

    // Update in database and cache
    await this.databaseManager.updateComplianceEvent(event);
    this.activeEvents.set(event.id, event);
  }

  private handleRuleExecutionResult(result: any): void {
    // Handle individual rule execution results
    this.emit('ruleExecuted', result);
  }

  private async handleProcessingError(eventId: string, error: any): Promise<void> {
    const event = this.activeEvents.get(eventId);
    if (event) {
      event.status = 'ERROR';
      event.actions.push('ERROR_HANDLING');
      await this.databaseManager.updateComplianceEvent(event);
    }
  }

  private async waitForProcessing(eventId: string): Promise<ComplianceResult> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`Processing timeout for event ${eventId}`));
      }, 30000); // 30 second timeout

      const checkComplete = () => {
        const event = this.activeEvents.get(eventId);
        if (event && (event.status === 'COMPLIANT' || event.status === 'NON_COMPLIANT' || event.status === 'ESCALATED')) {
          clearTimeout(timeout);
          this.databaseManager.getComplianceResults(eventId)
            .then(results => {
              const frameworkResult = results.find(r => r.eventId === eventId);
              resolve(frameworkResult!);
            })
            .catch(reject);
        } else {
          setTimeout(checkComplete, 100);
        }
      };

      checkComplete();
    });
  }

  /**
   * Register a new compliance framework
   */
  async registerFramework(framework: Omit<ComplianceFramework, 'id' | 'createdAt' | 'updatedAt'>): Promise<ComplianceFramework> {
    const id = this.generateFrameworkId();
    const newFramework: ComplianceFramework = {
      ...framework,
      id,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    await this.databaseManager.saveFramework(newFramework);
    this.frameworks.set(id, newFramework);
    
    this.emit('frameworkRegistered', newFramework);
    return newFramework;
  }

  /**
   * Update an existing compliance framework
   */
  async updateFramework(frameworkId: string, updates: Partial<ComplianceFramework>): Promise<ComplianceFramework> {
    const framework = this.frameworks.get(frameworkId);
    if (!framework) {
      throw new Error(`Framework ${frameworkId} not found`);
    }

    const updatedFramework = {
      ...framework,
      ...updates,
      updatedAt: new Date()
    };

    await this.databaseManager.saveFramework(updatedFramework);
    this.frameworks.set(frameworkId, updatedFramework);
    
    this.emit('frameworkUpdated', updatedFramework);
    return updatedFramework;
  }

  /**
   * Get current compliance status
   */
  async getComplianceStatus(): Promise<any> {
    const activeEvents = Array.from(this.activeEvents.values());
    const frameworkStats = await this.databaseManager.getFrameworkStatistics();
    
    return {
      timestamp: new Date(),
      activeEvents: {
        total: activeEvents.length,
        pending: activeEvents.filter(e => e.status === 'PENDING').length,
        processing: activeEvents.filter(e => e.status === 'PROCESSING').length,
        compliant: activeEvents.filter(e => e.status === 'COMPLIANT').length,
        nonCompliant: activeEvents.filter(e => e.status === 'NON_COMPLIANT').length,
        escalated: activeEvents.filter(e => e.status === 'ESCALATED').length
      },
      frameworks: {
        total: this.frameworks.size,
        active: Array.from(this.frameworks.values()).filter(f => f.isActive).length,
        byJurisdiction: frameworkStats.byJurisdiction
      },
      recentActivity: await this.databaseManager.getRecentComplianceActivity()
    };
  }

  private generateEventId(): string {
    return `CE_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateFrameworkId(): string {
    return `CF_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    this.ruleEngine.removeAllListeners();
    this.removeAllListeners();
    this.activeEvents.clear();
    this.processingQueue.length = 0;
  }
}
