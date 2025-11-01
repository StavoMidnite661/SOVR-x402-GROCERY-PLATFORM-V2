import { DatabaseManager } from '../database/DatabaseManager';
import { AuditTrailManager } from '../auditing/AuditTrailManager';
import { EventEmitter } from 'events';
import * as cron from 'node-cron';

export interface WorkflowStep {
  id: string;
  name: string;
  type: 'approval' | 'notification' | 'validation' | 'escalation' | 'automation' | 'integration';
  config: any;
  conditions?: WorkflowCondition[];
  timeout?: number; // in minutes
  retryCount: number;
  maxRetries: number;
  onSuccess?: string; // next step id
  onFailure?: string; // next step id
  onTimeout?: string; // next step id
  position: { x: number; y: number };
}

export interface WorkflowCondition {
  field: string;
  operator: 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'contains' | 'exists';
  value: any;
  logicalOperator?: 'AND' | 'OR';
}

export interface WorkflowTrigger {
  type: 'manual' | 'event' | 'schedule' | 'threshold';
  conditions: WorkflowCondition[];
  config: any;
}

export interface WorkflowExecution {
  id: string;
  workflowId: string;
  status: 'PENDING' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'TIMEOUT';
  startedAt: Date;
  completedAt?: Date;
  currentStepId?: string;
  context: any;
  results: any;
  errorMessage?: string;
  steps: Array<{
    stepId: string;
    status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED';
    startedAt?: Date;
    completedAt?: Date;
    result?: any;
    errorMessage?: string;
    retryCount: number;
  }>;
  auditTrail: string[];
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  version: string;
  trigger: WorkflowTrigger;
  steps: WorkflowStep[];
  variables: Record<string, any>;
  settings: {
    autoStart: boolean;
    allowManualTrigger: boolean;
    timeout: number; // in minutes
    retryOnFailure: boolean;
    maxRetries: number;
    parallelExecution: boolean;
    requireAllConditions: boolean;
  };
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export class WorkflowEngine extends EventEmitter {
  private databaseManager: DatabaseManager;
  private auditTrailManager: AuditTrailManager;
  private workflows: Map<string, WorkflowDefinition> = new Map();
  private executions: Map<string, WorkflowExecution> = new Map();
  private activeExecutions: Set<string> = new Set();
  private cronJobs: Map<string, cron.ScheduledTask> = new Map();

  constructor(databaseManager: DatabaseManager, auditTrailManager: AuditTrailManager) {
    super();
    this.databaseManager = databaseManager;
    this.auditTrailManager = auditTrailManager;
  }

  async initialize(): Promise<void> {
    console.log('🔧 Initializing Workflow Engine...');
    
    // Load workflows from database
    await this.loadWorkflows();
    
    // Initialize scheduled workflows
    await this.initializeScheduledWorkflows();
    
    // Setup event listeners
    this.setupEventListeners();

    console.log('✅ Workflow Engine initialized');
  }

  /**
   * Execute a workflow
   */
  async executeWorkflow(workflowId: string, context?: any): Promise<string> {
    const workflow = this.workflows.get(workflowId);
    if (!workflow) {
      throw new Error(`Workflow ${workflowId} not found`);
    }

    if (!workflow.isActive) {
      throw new Error(`Workflow ${workflowId} is not active`);
    }

    // Create execution record
    const executionId = this.generateExecutionId();
    const execution: WorkflowExecution = {
      id: executionId,
      workflowId,
      status: 'PENDING',
      startedAt: new Date(),
      context: context || {},
      results: {},
      steps: workflow.steps.map(step => ({
        stepId: step.id,
        status: 'PENDING',
        retryCount: 0
      })),
      auditTrail: []
    };

    // Create audit entry
    const auditId = await this.auditTrailManager.createAuditEntry({
      action: 'WORKFLOW_EXECUTION_STARTED',
      entityType: 'WORKFLOW_EXECUTION',
      entityId: executionId,
      details: {
        workflowId,
        workflowName: workflow.name,
        triggerType: workflow.trigger.type,
        context
      },
      timestamp: new Date()
    });

    execution.auditTrail.push(auditId);

    // Store execution
    this.executions.set(executionId, execution);
    this.activeExecutions.add(executionId);

    try {
      // Start execution asynchronously
      this.processExecution(executionId);
      
      this.emit('workflowStarted', { executionId, workflowId, workflowName: workflow.name });
      
      return executionId;
    } catch (error) {
      console.error(`❌ Failed to start workflow execution ${executionId}:`, error);
      throw error;
    }
  }

  /**
   * Process workflow execution
   */
  private async processExecution(executionId: string): Promise<void> {
    const execution = this.executions.get(executionId);
    if (!execution) return;

    const workflow = this.workflows.get(execution.workflowId);
    if (!workflow) return;

    try {
      execution.status = 'RUNNING';
      
      // Evaluate trigger conditions
      if (!await this.evaluateTriggerConditions(workflow.trigger, execution.context)) {
        throw new Error('Trigger conditions not met');
      }

      // Execute steps sequentially or in parallel
      if (workflow.settings.parallelExecution) {
        await this.executeStepsInParallel(execution, workflow);
      } else {
        await this.executeStepsSequentially(execution, workflow);
      }

      // Mark execution as completed
      execution.status = 'COMPLETED';
      execution.completedAt = new Date();
      
      this.emit('workflowCompleted', { executionId, workflowId, results: execution.results });

    } catch (error) {
      console.error(`❌ Workflow execution failed ${executionId}:`, error);
      
      execution.status = 'FAILED';
      execution.completedAt = new Date();
      execution.errorMessage = error.message;
      
      this.emit('workflowFailed', { executionId, workflowId, error: error.message });
    } finally {
      this.activeExecutions.delete(executionId);
      await this.saveExecution(execution);
    }
  }

  /**
   * Execute workflow steps sequentially
   */
  private async executeStepsSequentially(execution: WorkflowExecution, workflow: WorkflowDefinition): Promise<void> {
    for (const step of workflow.steps) {
      // Check if step should be skipped based on conditions
      if (step.conditions && !await this.evaluateStepConditions(step.conditions, execution.context)) {
        await this.updateStepStatus(execution, step.id, 'SKIPPED');
        continue;
      }

      try {
        await this.executeStep(execution, workflow, step);
      } catch (error) {
        console.error(`❌ Step execution failed ${step.id}:`, error);
        
        // Handle retries
        if (workflow.settings.retryOnFailure && execution.steps.find(s => s.stepId === step.id)!.retryCount < workflow.settings.maxRetries) {
          execution.steps.find(s => s.stepId === step.id)!.retryCount++;
          
          // Wait before retry
          await this.sleep(1000 * execution.steps.find(s => s.stepId === step.id)!.retryCount);
          
          // Retry the step
          await this.executeStep(execution, workflow, step);
        } else {
          // Mark as failed and handle failure path
          await this.updateStepStatus(execution, step.id, 'FAILED', error.message);
          
          if (step.onFailure) {
            // Continue to failure handling step
            const failureStep = workflow.steps.find(s => s.id === step.onFailure);
            if (failureStep) {
              await this.executeStep(execution, workflow, failureStep);
            }
          } else {
            throw error;
          }
        }
      }
    }
  }

  /**
   * Execute workflow steps in parallel
   */
  private async executeStepsInParallel(execution: WorkflowExecution, workflow: WorkflowDefinition): Promise<void> {
    const stepPromises = workflow.steps.map(async (step) => {
      if (step.conditions && !await this.evaluateStepConditions(step.conditions, execution.context)) {
        await this.updateStepStatus(execution, step.id, 'SKIPPED');
        return;
      }

      return this.executeStep(execution, workflow, step);
    });

    await Promise.allSettled(stepPromises);
  }

  /**
   * Execute a single workflow step
   */
  private async executeStep(execution: WorkflowExecution, workflow: WorkflowDefinition, step: WorkflowStep): Promise<void> {
    await this.updateStepStatus(execution, step.id, 'RUNNING');

    let result: any;

    try {
      switch (step.type) {
        case 'approval':
          result = await this.executeApprovalStep(step, execution);
          break;
        case 'notification':
          result = await this.executeNotificationStep(step, execution);
          break;
        case 'validation':
          result = await this.executeValidationStep(step, execution);
          break;
        case 'escalation':
          result = await this.executeEscalationStep(step, execution);
          break;
        case 'automation':
          result = await this.executeAutomationStep(step, execution);
          break;
        case 'integration':
          result = await this.executeIntegrationStep(step, execution);
          break;
        default:
          throw new Error(`Unknown step type: ${step.type}`);
      }

      await this.updateStepStatus(execution, step.id, 'COMPLETED', undefined, result);
      
      // Store result in execution context
      execution.results[step.id] = result;

    } catch (error) {
      await this.updateStepStatus(execution, step.id, 'FAILED', error.message);
      throw error;
    }
  }

  /**
   * Execute approval step
   */
  private async executeApprovalStep(step: WorkflowStep, execution: WorkflowExecution): Promise<any> {
    const config = step.config;
    
    // Create approval request
    const approvalRequest = {
      id: this.generateApprovalId(),
      workflowExecutionId: execution.id,
      stepId: step.id,
      title: config.title || `Approval required for ${step.name}`,
      description: config.description || '',
      requestedBy: config.requestedBy || 'system',
      approvers: config.approvers || [],
      requiredApprovals: config.requiredApprovals || 1,
      timeoutMinutes: step.timeout || 60,
      status: 'PENDING',
      createdAt: new Date(),
      context: execution.context
    };

    // Store approval request (in real implementation, would save to database)
    console.log(`📝 Created approval request: ${approvalRequest.title}`);

    // Wait for approval or timeout
    const timeout = step.timeout ? step.timeout * 60 * 1000 : 60 * 60 * 1000; // Convert to milliseconds
    
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Approval request timed out'));
      }, timeout);

      // In real implementation, would listen for approval events
      // For now, simulate approval after a short delay
      setTimeout(() => {
        clearTimeout(timer);
        resolve({
          status: 'APPROVED',
          approvedBy: config.approvers?.[0] || 'system',
          approvedAt: new Date(),
          comments: 'Auto-approved for demo'
        });
      }, 2000);
    });
  }

  /**
   * Execute notification step
   */
  private async executeNotificationStep(step: WorkflowStep, execution: WorkflowExecution): Promise<any> {
    const config = step.config;
    
    const notification = {
      id: this.generateNotificationId(),
      type: config.type || 'EMAIL',
      recipients: config.recipients || [],
      subject: this.resolveVariables(config.subject, execution.context),
      message: this.resolveVariables(config.message, execution.context),
      priority: config.priority || 'NORMAL',
      timestamp: new Date()
    };

    // Send notification (simulate)
    console.log(`📧 Sending notification: ${notification.subject} to ${notification.recipients.join(', ')}`);

    return {
      status: 'SENT',
      recipientCount: notification.recipients.length,
      timestamp: notification.timestamp
    };
  }

  /**
   * Execute validation step
   */
  private async executeValidationStep(step: WorkflowStep, execution: WorkflowExecution): Promise<any> {
    const config = step.config;
    
    // Perform validation
    const validationResult = {
      valid: true,
      errors: [],
      warnings: [],
      checkedAt: new Date()
    };

    // Apply validation rules
    for (const rule of config.rules || []) {
      const value = this.resolveVariables(rule.field, execution.context);
      const expected = rule.value;

      switch (rule.operator) {
        case 'required':
          if (!value) {
            validationResult.valid = false;
            validationResult.errors.push(`${rule.field} is required`);
          }
          break;
        case 'equals':
          if (value !== expected) {
            validationResult.valid = false;
            validationResult.errors.push(`${rule.field} must equal ${expected}`);
          }
          break;
        case 'greater_than':
          if (typeof value !== 'number' || value <= expected) {
            validationResult.valid = false;
            validationResult.errors.push(`${rule.field} must be greater than ${expected}`);
          }
          break;
        // Add more validation operators as needed
      }
    }

    if (!validationResult.valid) {
      throw new Error(`Validation failed: ${validationResult.errors.join(', ')}`);
    }

    return validationResult;
  }

  /**
   * Execute escalation step
   */
  private async executeEscalationStep(step: WorkflowStep, execution: WorkflowExecution): Promise<any> {
    const config = step.config;
    
    const escalation = {
      id: this.generateEscalationId(),
      level: config.level || 1,
      target: config.target || 'MANAGER',
      reason: config.reason || 'Automatic escalation',
      timestamp: new Date(),
      context: execution.context
    };

    console.log(`⬆️ Escalating to ${escalation.target}: ${escalation.reason}`);

    return {
      status: 'ESCALATED',
      escalation
    };
  }

  /**
   * Execute automation step
   */
  private async executeAutomationStep(step: WorkflowStep, execution: WorkflowExecution): Promise<any> {
    const config = step.config;
    
    // Execute automation logic
    const automationResult = {
      success: false,
      output: null,
      executedAt: new Date()
    };

    switch (config.action) {
      case 'BLOCK_TRANSACTION':
        console.log(`🚫 Blocking transaction: ${execution.context.transactionId}`);
        automationResult.success = true;
        automationResult.output = { blocked: true, reason: config.reason };
        break;
      
      case 'FREEZE_ACCOUNT':
        console.log(`❄️ Freezing account: ${execution.context.accountId}`);
        automationResult.success = true;
        automationResult.output = { frozen: true, reason: config.reason };
        break;
      
      case 'GENERATE_REPORT':
        console.log(`📊 Generating report: ${config.reportType}`);
        automationResult.success = true;
        automationResult.output = { reportId: this.generateReportId(), type: config.reportType };
        break;
      
      default:
        console.log(`🤖 Executing automation: ${config.action}`);
        automationResult.success = true;
        automationResult.output = { action: config.action, result: 'SUCCESS' };
    }

    return automationResult;
  }

  /**
   * Execute integration step
   */
  private async executeIntegrationStep(step: WorkflowStep, execution: WorkflowExecution): Promise<any> {
    const config = step.config;
    
    // Execute integration call
    const integrationResult = {
      success: false,
      response: null,
      error: null,
      executedAt: new Date()
    };

    try {
      // Simulate API call or integration
      console.log(`🔗 Calling integration: ${config.endpoint}`);
      
      // Mock response
      integrationResult.success = true;
      integrationResult.response = {
        status: 'SUCCESS',
        data: { result: 'Integration completed successfully' },
        timestamp: new Date()
      };
      
    } catch (error) {
      integrationResult.error = error.message;
      throw error;
    }

    return integrationResult;
  }

  /**
   * Evaluate trigger conditions
   */
  private async evaluateTriggerConditions(trigger: WorkflowTrigger, context: any): Promise<boolean> {
    if (trigger.conditions.length === 0) return true;

    for (const condition of trigger.conditions) {
      const value = this.resolveVariables(condition.field, context);
      const meetsCondition = this.evaluateCondition(condition, value);
      
      if (!meetsCondition && condition.logicalOperator !== 'OR') {
        return false;
      }
      if (meetsCondition && condition.logicalOperator === 'OR') {
        return true;
      }
    }

    return trigger.config?.requireAllConditions !== false; // Default to true
  }

  /**
   * Evaluate step conditions
   */
  private async evaluateStepConditions(conditions: WorkflowCondition[], context: any): Promise<boolean> {
    for (const condition of conditions) {
      const value = this.resolveVariables(condition.field, context);
      const meetsCondition = this.evaluateCondition(condition, value);
      
      if (!meetsCondition) {
        return false;
      }
    }

    return true;
  }

  /**
   * Evaluate a single condition
   */
  private evaluateCondition(condition: WorkflowCondition, value: any): boolean {
    switch (condition.operator) {
      case 'equals':
        return value === condition.value;
      case 'not_equals':
        return value !== condition.value;
      case 'greater_than':
        return value > condition.value;
      case 'less_than':
        return value < condition.value;
      case 'contains':
        return String(value).includes(String(condition.value));
      case 'exists':
        return value !== undefined && value !== null;
      default:
        return false;
    }
  }

  /**
   * Resolve variables in string
   */
  private resolveVariables(template: string, context: any): string {
    return template.replace(/\${([^}]+)}/g, (match, key) => {
      const keys = key.split('.');
      let value = context;
      for (const k of keys) {
        value = value?.[k];
      }
      return String(value || '');
    });
  }

  /**
   * Update step status in execution
   */
  private async updateStepStatus(
    execution: WorkflowExecution, 
    stepId: string, 
    status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'SKIPPED',
    errorMessage?: string,
    result?: any
  ): Promise<void> {
    const step = execution.steps.find(s => s.stepId === stepId);
    if (!step) return;

    step.status = status;
    step.startedAt = step.startedAt || new Date();
    
    if (status === 'COMPLETED' || status === 'FAILED' || status === 'SKIPPED') {
      step.completedAt = new Date();
      step.errorMessage = errorMessage;
      step.result = result;
    }

    execution.currentStepId = stepId;

    // Create audit entry
    const auditId = await this.auditTrailManager.createAuditEntry({
      action: `WORKFLOW_STEP_${status}`,
      entityType: 'WORKFLOW_EXECUTION',
      entityId: execution.id,
      details: {
        stepId,
        stepStatus: status,
        errorMessage,
        result
      },
      timestamp: new Date()
    });

    execution.auditTrail.push(auditId);
  }

  /**
   * Load workflows from database
   */
  private async loadWorkflows(): Promise<void> {
    // In real implementation, would load from database
    // For demo, create some sample workflows
    const sampleWorkflows = await this.createSampleWorkflows();
    
    for (const workflow of sampleWorkflows) {
      this.workflows.set(workflow.id, workflow);
    }

    console.log(`📋 Loaded ${sampleWorkflows.length} workflows`);
  }

  /**
   * Create sample workflows
   */
  private async createSampleWorkflows(): Promise<WorkflowDefinition[]> {
    // High-risk transaction workflow
    const highRiskTransactionWorkflow: WorkflowDefinition = {
      id: 'WF_HIGH_RISK_TRANSACTION',
      name: 'High-Risk Transaction Processing',
      description: 'Process transactions flagged as high-risk',
      version: '1.0',
      trigger: {
        type: 'event',
        conditions: [
          { field: 'context.riskLevel', operator: 'equals', value: 'HIGH' }
        ],
        config: {}
      },
      steps: [
        {
          id: 'STEP_1',
          name: 'Freeze Transaction',
          type: 'automation',
          config: { action: 'BLOCK_TRANSACTION', reason: 'High-risk transaction' },
          retryCount: 0,
          maxRetries: 2,
          position: { x: 0, y: 0 }
        },
        {
          id: 'STEP_2',
          name: 'AML Investigation',
          type: 'validation',
          config: {
            rules: [
              { field: 'context.customerRiskScore', operator: 'greater_than', value: 7 }
            ]
          },
          retryCount: 0,
          maxRetries: 1,
          position: { x: 1, y: 0 }
        },
        {
          id: 'STEP_3',
          name: 'Compliance Approval',
          type: 'approval',
          config: {
            title: 'High-Risk Transaction Approval',
            approvers: ['compliance.officer@bank.com'],
            requiredApprovals: 1
          },
          timeout: 120,
          retryCount: 0,
          maxRetries: 1,
          position: { x: 2, y: 0 }
        }
      ],
      variables: {},
      settings: {
        autoStart: true,
        allowManualTrigger: true,
        timeout: 180,
        retryOnFailure: true,
        maxRetries: 2,
        parallelExecution: false,
        requireAllConditions: true
      },
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // PCI DSS violation workflow
    const pciViolationWorkflow: WorkflowDefinition = {
      id: 'WF_PCI_VIOLATION',
      name: 'PCI DSS Violation Handling',
      description: 'Handle PCI DSS compliance violations',
      version: '1.0',
      trigger: {
        type: 'event',
        conditions: [
          { field: 'context.framework', operator: 'equals', value: 'PCI_DSS' },
          { field: 'context.severity', operator: 'equals', value: 'HIGH' }
        ],
        config: {}
      },
      steps: [
        {
          id: 'STEP_1',
          name: 'Immediate Notification',
          type: 'notification',
          config: {
            type: 'EMAIL',
            recipients: ['security@bank.com', 'compliance@bank.com'],
            subject: 'PCI DSS Violation Detected',
            message: 'A high-severity PCI DSS violation has been detected'
          },
          retryCount: 0,
          maxRetries: 2,
          position: { x: 0, y: 0 }
        },
        {
          id: 'STEP_2',
          name: 'Escalate to Security Team',
          type: 'escalation',
          config: {
            level: 2,
            target: 'SECURITY_TEAM',
            reason: 'PCI DSS violation requires immediate attention'
          },
          retryCount: 0,
          maxRetries: 1,
          position: { x: 1, y: 0 }
        },
        {
          id: 'STEP_3',
          name: 'Generate Incident Report',
          type: 'automation',
          config: {
            action: 'GENERATE_REPORT',
            reportType: 'PCI_VIOLATION'
          },
          retryCount: 0,
          maxRetries: 2,
          position: { x: 2, y: 0 }
        }
      ],
      variables: {},
      settings: {
        autoStart: true,
        allowManualTrigger: true,
        timeout: 60,
        retryOnFailure: true,
        maxRetries: 1,
        parallelExecution: true,
        requireAllConditions: true
      },
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    return [highRiskTransactionWorkflow, pciViolationWorkflow];
  }

  /**
   * Initialize scheduled workflows
   */
  private async initializeScheduledWorkflows(): Promise<void> {
    // Find workflows with schedule triggers
    for (const workflow of this.workflows.values()) {
      if (workflow.trigger.type === 'schedule') {
        const schedule = workflow.trigger.config.schedule;
        if (schedule) {
          const job = cron.schedule(schedule, async () => {
            console.log(`⏰ Triggering scheduled workflow: ${workflow.name}`);
            await this.executeWorkflow(workflow.id, { triggeredBy: 'schedule' });
          });

          this.cronJobs.set(workflow.id, job);
          console.log(`📅 Scheduled workflow: ${workflow.name} with cron: ${schedule}`);
        }
      }
    }
  }

  /**
   * Setup event listeners
   */
  private setupEventListeners(): void {
    // Listen to compliance events
    this.on('triggerWorkflow', async (event: any) => {
      const workflows = Array.from(this.workflows.values())
        .filter(w => w.trigger.type === 'event' && w.isActive);

      for (const workflow of workflows) {
        if (await this.evaluateTriggerConditions(workflow.trigger, event)) {
          await this.executeWorkflow(workflow.id, event);
        }
      }
    });
  }

  /**
   * Get workflow execution status
   */
  async getExecution(executionId: string): Promise<WorkflowExecution | null> {
    return this.executions.get(executionId) || null;
  }

  /**
   * Get all workflow executions
   */
  async listExecutions(filters?: any): Promise<WorkflowExecution[]> {
    let executions = Array.from(this.executions.values());

    if (filters?.status) {
      executions = executions.filter(e => e.status === filters.status);
    }

    if (filters?.workflowId) {
      executions = executions.filter(e => e.workflowId === filters.workflowId);
    }

    return executions.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  }

  /**
   * Cancel workflow execution
   */
  async cancelExecution(executionId: string): Promise<void> {
    const execution = this.executions.get(executionId);
    if (!execution) {
      throw new Error(`Execution ${executionId} not found`);
    }

    if (execution.status === 'RUNNING') {
      execution.status = 'CANCELLED';
      execution.completedAt = new Date();
      
      this.activeExecutions.delete(executionId);
      await this.saveExecution(execution);
      
      this.emit('workflowCancelled', { executionId });
    }
  }

  /**
   * Save execution to database
   */
  private async saveExecution(execution: WorkflowExecution): Promise<void> {
    // In real implementation, would save to database
    console.log(`💾 Saving workflow execution: ${execution.id} (${execution.status})`);
  }

  /**
   * Get workflow statistics
   */
  async getWorkflowStatistics(): Promise<any> {
    const executions = Array.from(this.executions.values());
    
    const statistics = {
      totalExecutions: executions.length,
      activeExecutions: this.activeExecutions.size,
      completedExecutions: executions.filter(e => e.status === 'COMPLETED').length,
      failedExecutions: executions.filter(e => e.status === 'FAILED').length,
      averageExecutionTime: this.calculateAverageExecutionTime(executions),
      successRate: executions.length > 0 ? 
        (executions.filter(e => e.status === 'COMPLETED').length / executions.length) * 100 : 0,
      workflows: Array.from(this.workflows.values()).map(workflow => ({
        id: workflow.id,
        name: workflow.name,
        executions: executions.filter(e => e.workflowId === workflow.id).length,
        successRate: this.calculateWorkflowSuccessRate(workflow.id, executions)
      }))
    };

    return statistics;
  }

  private calculateAverageExecutionTime(executions: WorkflowExecution[]): number {
    const completed = executions.filter(e => e.completedAt && e.startedAt);
    if (completed.length === 0) return 0;

    const totalTime = completed.reduce((sum, e) => 
      sum + (e.completedAt!.getTime() - e.startedAt.getTime()), 0);

    return Math.round(totalTime / completed.length / 1000); // Return in seconds
  }

  private calculateWorkflowSuccessRate(workflowId: string, executions: WorkflowExecution[]): number {
    const workflowExecutions = executions.filter(e => e.workflowId === workflowId);
    if (workflowExecutions.length === 0) return 0;

    const successful = workflowExecutions.filter(e => e.status === 'COMPLETED').length;
    return Math.round((successful / workflowExecutions.length) * 100);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  private generateExecutionId(): string {
    return `EXEC_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateApprovalId(): string {
    return `APPR_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateNotificationId(): string {
    return `NOTIF_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateEscalationId(): string {
    return `ESCAL_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateReportId(): string {
    return `REPORT_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
