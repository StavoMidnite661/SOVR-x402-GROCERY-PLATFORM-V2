import { DatabaseManager } from '../database/DatabaseManager';
import { AuditTrailManager } from '../auditing/AuditTrailManager';
import { EventEmitter } from 'events';
import * as crypto from 'crypto';

export interface RuleCondition {
  field: string;
  operator: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'nin' | 'contains' | 'regex' | 'exists';
  value: any;
  logicalOperator?: 'AND' | 'OR';
}

export interface RuleAction {
  type: 'ALERT' | 'BLOCK' | 'LOG' | 'ESCALATE' | 'NOTIFY' | 'UPDATE' | 'CREATE_CASE';
  parameters: Record<string, any>;
}

export interface RuleDefinition {
  id: string;
  name: string;
  description: string;
  framework: string;
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  isActive: boolean;
  conditions: RuleCondition[];
  actions: RuleAction[];
  weight: number;
  version: string;
  createdAt: Date;
  updatedAt: Date;
  lastExecuted?: Date;
  executionCount: number;
  successRate: number;
}

export interface RuleEvaluationContext {
  eventId: string;
  eventType: string;
  source: string;
  data: any;
  riskLevel: string;
  timestamp: Date;
  previousEvaluations: any[];
  systemContext: {
    userId?: string;
    sessionId?: string;
    ipAddress?: string;
    userAgent?: string;
    requestId?: string;
  };
}

export interface RuleExecutionResult {
  ruleId: string;
  status: 'PASSED' | 'FAILED' | 'ERROR' | 'SKIPPED';
  score: number;
  details: {
    matchedConditions: number;
    totalConditions: number;
    executedActions: number;
    recommendations: string[];
    warnings: string[];
    processingTime: number;
  };
  context: RuleEvaluationContext;
  timestamp: Date;
  auditTrail: string[];
}

export class RuleEngine extends EventEmitter {
  private databaseManager: DatabaseManager;
  private auditTrailManager: AuditTrailManager;
  private rules: Map<string, RuleDefinition> = new Map();
  private ruleCache: Map<string, { rule: RuleDefinition; expires: number }> = new Map();
  private executionHistory: Map<string, RuleExecutionResult[]> = new Map();
  private readonly CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  constructor(databaseManager: DatabaseManager, auditTrailManager: AuditTrailManager) {
    super();
    this.databaseManager = databaseManager;
    this.auditTrailManager = auditTrailManager;
  }

  async initialize(): Promise<void> {
    console.log('🔧 Initializing Rule Engine...');
    
    // Load all rules from database
    await this.loadRules();
    
    // Setup cache cleanup interval
    setInterval(() => {
      this.cleanupCache();
    }, 60000); // Clean up every minute

    console.log('✅ Rule Engine initialized');
  }

  private async loadRules(): Promise<void> {
    try {
      const rules = await this.databaseManager.getAllRules();
      rules.forEach(rule => {
        this.rules.set(rule.id, rule);
      });
      
      console.log(`📋 Loaded ${rules.length} compliance rules`);
    } catch (error) {
      console.error('❌ Failed to load rules:', error);
      throw error;
    }
  }

  /**
   * Evaluate a specific rule against an event
   */
  async evaluateRule(ruleId: string, event: any): Promise<RuleExecutionResult> {
    const rule = this.getRule(ruleId);
    if (!rule) {
      throw new Error(`Rule ${ruleId} not found`);
    }

    if (!rule.isActive) {
      return this.createSkippedResult(ruleId, event.id, 'Rule is inactive');
    }

    const context = this.createEvaluationContext(event);
    const startTime = Date.now();

    try {
      // Create audit entry
      const auditId = await this.auditTrailManager.createAuditEntry({
        action: 'RULE_EVALUATION_STARTED',
        entityType: 'RULE',
        entityId: ruleId,
        details: {
          ruleName: rule.name,
          eventId: event.id,
          eventType: event.type
        },
        timestamp: new Date()
      });

      // Evaluate conditions
      const conditionResults = await this.evaluateConditions(rule.conditions, context);
      const conditionsMatched = conditionResults.filter(r => r.matched).length;
      const totalConditions = rule.conditions.length;

      // Determine if rule passes
      const rulePasses = this.determineRulePass(rule.conditions, conditionResults);
      
      // Execute actions if rule passes
      let executedActions = 0;
      const recommendations: string[] = [];
      const warnings: string[] = [];

      if (rulePasses) {
        const actionResults = await this.executeActions(rule.actions, context, rule);
        executedActions = actionResults.filter(r => r.executed).length;
        
        actionResults.forEach(result => {
          if (result.recommendations) {
            recommendations.push(...result.recommendations);
          }
          if (result.warnings) {
            warnings.push(...result.warnings);
          }
        });
      }

      // Calculate score
      const score = this.calculateScore(rule, conditionsMatched, totalConditions, rulePasses);

      const result: RuleExecutionResult = {
        ruleId,
        status: rulePasses ? 'PASSED' : 'FAILED',
        score,
        details: {
          matchedConditions: conditionsMatched,
          totalConditions,
          executedActions,
          recommendations,
          warnings,
          processingTime: Date.now() - startTime
        },
        context,
        timestamp: new Date(),
        auditTrail: [auditId]
      };

      // Update rule execution statistics
      await this.updateRuleStatistics(ruleId, result);

      // Store execution result
      this.addToExecutionHistory(ruleId, result);

      // Emit event
      this.emit('ruleExecuted', result);

      return result;

    } catch (error) {
      console.error(`❌ Rule evaluation error for ${ruleId}:`, error);
      
      return {
        ruleId,
        status: 'ERROR',
        score: 0,
        details: {
          matchedConditions: 0,
          totalConditions: 0,
          executedActions: 0,
          recommendations: [`Rule evaluation failed: ${error.message}`],
          warnings: [],
          processingTime: Date.now() - startTime
        },
        context,
        timestamp: new Date(),
        auditTrail: []
      };
    }
  }

  /**
   * Evaluate multiple rules in parallel
   */
  async evaluateRules(ruleIds: string[], event: any): Promise<RuleExecutionResult[]> {
    const promises = ruleIds.map(ruleId => this.evaluateRule(ruleId, event));
    return Promise.all(promises);
  }

  private async evaluateConditions(conditions: RuleCondition[], context: RuleEvaluationContext): Promise<Array<{ condition: RuleCondition; matched: boolean; value: any }>> {
    const results = [];

    for (let i = 0; i < conditions.length; i++) {
      const condition = conditions[i];
      const value = this.getFieldValue(context, condition.field);
      const matched = await this.evaluateCondition(condition, value);
      
      results.push({ condition, matched, value });
    }

    return results;
  }

  private async evaluateCondition(condition: RuleCondition, fieldValue: any): Promise<boolean> {
    try {
      switch (condition.operator) {
        case 'eq':
          return fieldValue === condition.value;
        
        case 'ne':
          return fieldValue !== condition.value;
        
        case 'gt':
          return fieldValue > condition.value;
        
        case 'gte':
          return fieldValue >= condition.value;
        
        case 'lt':
          return fieldValue < condition.value;
        
        case 'lte':
          return fieldValue <= condition.value;
        
        case 'in':
          return Array.isArray(condition.value) && condition.value.includes(fieldValue);
        
        case 'nin':
          return Array.isArray(condition.value) && !condition.value.includes(fieldValue);
        
        case 'contains':
          if (typeof fieldValue === 'string' && typeof condition.value === 'string') {
            return fieldValue.toLowerCase().includes(condition.value.toLowerCase());
          }
          if (Array.isArray(fieldValue)) {
            return fieldValue.includes(condition.value);
          }
          return false;
        
        case 'regex':
          if (typeof fieldValue !== 'string') return false;
          const regex = new RegExp(condition.value);
          return regex.test(fieldValue);
        
        case 'exists':
          return fieldValue !== undefined && fieldValue !== null;
        
        default:
          console.warn(`⚠️ Unknown operator: ${condition.operator}`);
          return false;
      }
    } catch (error) {
      console.error(`❌ Error evaluating condition:`, error);
      return false;
    }
  }

  private determineRulePass(conditions: RuleCondition[], results: Array<{ condition: RuleCondition; matched: boolean }>): boolean {
    if (conditions.length === 0) return true;

    let hasOrCondition = false;
    let allAndConditionsPass = true;
    let anyOrConditionPass = false;

    for (const result of results) {
      const isMatched = result.matched;
      
      if (result.condition.logicalOperator === 'OR') {
        hasOrCondition = true;
        if (isMatched) {
          anyOrConditionPass = true;
        }
      } else {
        if (!isMatched) {
          allAndConditionsPass = false;
        }
      }
    }

    // If there are OR conditions, at least one OR condition must pass AND all AND conditions must pass
    if (hasOrCondition) {
      return allAndConditionsPass && anyOrConditionPass;
    }
    
    // If all conditions are AND conditions, all must pass
    return allAndConditionsPass;
  }

  private async executeActions(actions: RuleAction[], context: RuleEvaluationContext, rule: RuleDefinition): Promise<Array<{ executed: boolean; recommendations?: string[]; warnings?: string[] }>> {
    const results = [];

    for (const action of actions) {
      try {
        const result = await this.executeAction(action, context, rule);
        results.push(result);
      } catch (error) {
        console.error(`❌ Failed to execute action ${action.type}:`, error);
        results.push({
          executed: false,
          warnings: [`Action execution failed: ${error.message}`]
        });
      }
    }

    return results;
  }

  private async executeAction(action: RuleAction, context: RuleEvaluationContext, rule: RuleDefinition): Promise<{ executed: boolean; recommendations?: string[]; warnings?: string[] }> {
    switch (action.type) {
      case 'ALERT':
        await this.createAlert(action.parameters, context);
        break;
      
      case 'BLOCK':
        await this.blockOperation(action.parameters, context);
        break;
      
      case 'LOG':
        await this.logAction(action.parameters, context);
        break;
      
      case 'ESCALATE':
        await this.escalateAction(action.parameters, context);
        break;
      
      case 'NOTIFY':
        await this.sendNotification(action.parameters, context);
        break;
      
      case 'UPDATE':
        await this.updateRecord(action.parameters, context);
        break;
      
      case 'CREATE_CASE':
        await this.createCase(action.parameters, context);
        break;
      
      default:
        console.warn(`⚠️ Unknown action type: ${action.type}`);
    }

    return { executed: true };
  }

  private async createAlert(params: any, context: RuleEvaluationContext): Promise<void> {
    console.log(`🚨 Creating alert: ${params.title} for event ${context.eventId}`);
    // Implementation for creating alerts
  }

  private async blockOperation(params: any, context: RuleEvaluationContext): Promise<void> {
    console.log(`🚫 Blocking operation: ${params.reason} for event ${context.eventId}`);
    // Implementation for blocking operations
  }

  private async logAction(params: any, context: RuleEvaluationContext): Promise<void> {
    console.log(`📝 Logging action: ${params.message} for event ${context.eventId}`);
    // Implementation for logging actions
  }

  private async escalateAction(params: any, context: RuleEvaluationContext): Promise<void> {
    console.log(`⬆️ Escalating: ${params.reason} for event ${context.eventId}`);
    // Implementation for escalation
  }

  private async sendNotification(params: any, context: RuleEvaluationContext): Promise<void> {
    console.log(`📧 Sending notification: ${params.recipient} for event ${context.eventId}`);
    // Implementation for notifications
  }

  private async updateRecord(params: any, context: RuleEvaluationContext): Promise<void> {
    console.log(`🔄 Updating record: ${params.field} for event ${context.eventId}`);
    // Implementation for record updates
  }

  private async createCase(params: any, context: RuleEvaluationContext): Promise<void> {
    console.log(`📁 Creating case: ${params.title} for event ${context.eventId}`);
    // Implementation for case creation
  }

  private calculateScore(rule: RuleDefinition, matchedConditions: number, totalConditions: number, rulePasses: boolean): number {
    if (totalConditions === 0) return 100;

    const conditionScore = (matchedConditions / totalConditions) * 100;
    
    if (rulePasses) {
      return Math.round(conditionScore);
    } else {
      return Math.round(conditionScore * 0.3); // Partial credit for failed rules
    }
  }

  private getFieldValue(context: RuleEvaluationContext, field: string): any {
    const fieldParts = field.split('.');
    let value: any = context;

    for (const part of fieldParts) {
      if (value && typeof value === 'object' && part in value) {
        value = value[part];
      } else {
        return undefined;
      }
    }

    return value;
  }

  private createEvaluationContext(event: any): RuleEvaluationContext {
    return {
      eventId: event.id,
      eventType: event.type,
      source: event.source,
      data: event.data,
      riskLevel: event.riskLevel,
      timestamp: event.timestamp,
      previousEvaluations: [],
      systemContext: {
        requestId: event.requestId,
        ipAddress: event.ipAddress,
        userAgent: event.userAgent
      }
    };
  }

  private createSkippedResult(ruleId: string, eventId: string, reason: string): RuleExecutionResult {
    return {
      ruleId,
      status: 'SKIPPED',
      score: 0,
      details: {
        matchedConditions: 0,
        totalConditions: 0,
        executedActions: 0,
        recommendations: [reason],
        warnings: [],
        processingTime: 0
      },
      context: {} as RuleEvaluationContext,
      timestamp: new Date(),
      auditTrail: []
    };
  }

  private getRule(ruleId: string): RuleDefinition | undefined {
    // Check cache first
    const cached = this.ruleCache.get(ruleId);
    if (cached && cached.expires > Date.now()) {
      return cached.rule;
    }

    // Return from main rules map
    const rule = this.rules.get(ruleId);
    if (rule) {
      // Cache the rule
      this.ruleCache.set(ruleId, {
        rule,
        expires: Date.now() + this.CACHE_TTL
      });
    }

    return rule;
  }

  private async updateRuleStatistics(ruleId: string, result: RuleExecutionResult): Promise<void> {
    const rule = this.rules.get(ruleId);
    if (!rule) return;

    // Update execution count and last executed
    rule.executionCount++;
    rule.lastExecuted = new Date();

    // Calculate success rate
    const history = this.executionHistory.get(ruleId) || [];
    const totalExecutions = history.length + 1;
    const successfulExecutions = history.filter(h => h.status === 'PASSED').length + (result.status === 'PASSED' ? 1 : 0);
    
    rule.successRate = (successfulExecutions / totalExecutions) * 100;

    // Save to database
    await this.databaseManager.updateRule(rule);

    // Update cache
    this.ruleCache.set(ruleId, {
      rule,
      expires: Date.now() + this.CACHE_TTL
    });
  }

  private addToExecutionHistory(ruleId: string, result: RuleExecutionResult): void {
    const history = this.executionHistory.get(ruleId) || [];
    history.unshift(result);
    
    // Keep only last 100 results
    if (history.length > 100) {
      history.splice(100);
    }
    
    this.executionHistory.set(ruleId, history);
  }

  private cleanupCache(): void {
    const now = Date.now();
    for (const [key, value] of this.ruleCache.entries()) {
      if (value.expires <= now) {
        this.ruleCache.delete(key);
      }
    }
  }

  /**
   * Register a new rule
   */
  async registerRule(rule: Omit<RuleDefinition, 'id' | 'createdAt' | 'updatedAt' | 'executionCount' | 'successRate'>): Promise<RuleDefinition> {
    const id = this.generateRuleId();
    const newRule: RuleDefinition = {
      ...rule,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
      executionCount: 0,
      successRate: 100
    };

    await this.databaseManager.saveRule(newRule);
    this.rules.set(id, newRule);
    
    this.emit('ruleRegistered', newRule);
    return newRule;
  }

  /**
   * Get rule execution statistics
   */
  async getRuleStatistics(ruleId?: string): Promise<any> {
    if (ruleId) {
      const history = this.executionHistory.get(ruleId) || [];
      const rule = this.rules.get(ruleId);
      
      return {
        ruleId,
        ruleName: rule?.name,
        executionCount: rule?.executionCount || 0,
        successRate: rule?.successRate || 0,
        lastExecuted: rule?.lastExecuted,
        recentExecutions: history.slice(0, 10),
        averageProcessingTime: history.length > 0 ? 
          history.reduce((sum, h) => sum + h.details.processingTime, 0) / history.length : 0
      };
    } else {
      // Return statistics for all rules
      const allStats = [];
      for (const [id, rule] of this.rules.entries()) {
        const history = this.executionHistory.get(id) || [];
        allStats.push({
          ruleId: id,
          ruleName: rule.name,
          executionCount: rule.executionCount,
          successRate: rule.successRate,
          lastExecuted: rule.lastExecuted,
          isActive: rule.isActive
        });
      }
      
      return allStats;
    }
  }

  private generateRuleId(): string {
    return `RULE_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  }
}
