import { DocumentManager } from './DocumentManager';
import { ComplianceEngine } from '../engines/ComplianceEngine';
import { AuditTrailManager } from '../auditing/AuditTrailManager';

export interface DocumentComplianceCheck {
  documentId: string;
  framework: string;
  requiredControls: string[];
  satisfiedControls: string[];
  missingControls: string[];
  complianceScore: number;
  recommendations: string[];
  lastCheck: Date;
  nextCheck: Date;
}

export interface ComplianceGap {
  framework: string;
  controlId: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  evidenceRequired: boolean;
  missingDocuments: string[];
  remediationSteps: string[];
  dueDate?: Date;
  owner?: string;
  status: 'open' | 'in_progress' | 'resolved' | 'accepted_risk';
}

export interface RemediationPlan {
  id: string;
  gapId: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  estimatedEffort: string;
  requiredResources: string[];
  milestones: RemediationMilestone[];
  owner: string;
  createdAt: Date;
  dueDate: Date;
  status: 'draft' | 'active' | 'completed' | 'cancelled';
  progress: number; // 0-100
}

export interface RemediationMilestone {
  id: string;
  title: string;
  description: string;
  dueDate: Date;
  status: 'pending' | 'in_progress' | 'completed' | 'overdue';
  evidence?: string[];
  completedAt?: Date;
}

export class EvidenceCollectionService {
  private documentManager: DocumentManager;
  private complianceEngine: ComplianceEngine;
  private auditTrail: AuditTrailManager;

  constructor() {
    this.documentManager = new DocumentManager();
    this.complianceEngine = new ComplianceEngine();
    this.auditTrail = new AuditTrailManager();
  }

  async collectAutomatedEvidence(
    framework: string,
    entityId: string,
    controlIds: string[]
  ): Promise<EvidenceRecord[]> {
    const evidence: EvidenceRecord[] = [];

    for (const controlId of controlIds) {
      try {
        // Generate automated evidence based on control requirements
        const evidenceData = await this.generateAutomatedEvidence(framework, controlId, entityId);
        const record = await this.documentManager.createEvidenceRecord(
          evidenceData.documentId,
          evidenceData
        );
        evidence.push(record);

        // Log evidence collection
        await this.auditTrail.logEvent({
          type: 'evidence_collected',
          entityId,
          userId: 'system',
          details: {
            framework,
            controlId,
            evidenceType: 'automated',
            recordId: record.id,
          },
          timestamp: new Date(),
          riskLevel: 'low',
        });
      } catch (error) {
        console.error(`Failed to collect evidence for control ${controlId}:`, error);
      }
    }

    return evidence;
  }

  async validateComplianceGaps(framework: string): Promise<ComplianceGap[]> {
    const gaps: ComplianceGap[] = [];
    
    // Get framework configuration
    const frameworkConfig = this.getFrameworkConfig(framework);
    if (!frameworkConfig) return gaps;

    // Check each control
    for (const control of frameworkConfig.controls) {
      const evidence = await this.documentManager.getComplianceEvidence(framework, control.id);
      
      if (evidence.length === 0 && control.required) {
        const gap: ComplianceGap = {
          framework,
          controlId: control.id,
          description: control.description,
          severity: control.severity,
          evidenceRequired: true,
          missingDocuments: ['No evidence found for this control'],
          remediationSteps: this.generateRemediationSteps(control),
          status: 'open',
        };
        gaps.push(gap);
      }
    }

    return gaps;
  }

  async createRemediationPlan(gap: ComplianceGap, owner: string, dueDate: Date): Promise<RemediationPlan> {
    const plan: RemediationPlan = {
      id: this.generateId(),
      gapId: this.generateId(),
      title: `Remediate ${gap.controlId}: ${gap.description}`,
      description: `Comprehensive remediation plan for compliance gap ${gap.controlId}`,
      priority: gap.severity,
      estimatedEffort: this.estimateEffort(gap),
      requiredResources: this.identifyRequiredResources(gap),
      milestones: this.createMilestones(gap),
      owner,
      createdAt: new Date(),
      dueDate,
      status: 'draft',
      progress: 0,
    };

    return plan;
  }

  async updateRemediationProgress(planId: string, milestoneId: string, status: RemediationMilestone['status']): Promise<boolean> {
    // Implementation would update the plan in a database
    // For now, this is a placeholder
    return true;
  }

  async generateComplianceReport(
    framework: string,
    startDate: Date,
    endDate: Date
  ): Promise<{
    summary: {
      totalControls: number;
      compliantControls: number;
      nonCompliantControls: number;
      complianceRate: number;
    };
    gaps: ComplianceGap[];
    evidence: EvidenceRecord[];
    remediationPlans: RemediationPlan[];
    recommendations: string[];
  }> {
    const frameworkConfig = this.getFrameworkConfig(framework);
    if (!frameworkConfig) {
      throw new Error(`Framework ${framework} not found`);
    }

    // Get all evidence for the framework
    const evidence = await this.documentManager.getDocumentsByFramework(framework);
    
    // Validate compliance gaps
    const gaps = await this.validateComplianceGaps(framework);
    
    // Calculate compliance metrics
    const totalControls = frameworkConfig.controls.length;
    const compliantControls = frameworkConfig.controls.length - gaps.length;
    const complianceRate = (compliantControls / totalControls) * 100;

    const summary = {
      totalControls,
      compliantControls,
      nonCompliantControls: gaps.length,
      complianceRate,
    };

    // Generate recommendations
    const recommendations = this.generateRecommendations(gaps);

    return {
      summary,
      gaps,
      evidence: evidence.map(doc => ({ id: doc.id, documentId: doc.id } as any)), // Simplified for demo
      remediationPlans: [], // Would fetch from database
      recommendations,
    };
  }

  private async generateAutomatedEvidence(
    framework: string,
    controlId: string,
    entityId: string
  ): Promise<any> {
    // This would implement framework-specific evidence generation
    // For demonstration, returning sample evidence
    return {
      documentId: this.generateId(),
      evidenceType: 'automated' as const,
      source: `compliance-engine-${framework}`,
      collectedBy: 'system',
      verificationHash: this.generateHash(),
      integrityVerified: true,
      chainOfCustody: [],
      metadata: {
        framework,
        controlId,
        entityId,
        collectionMethod: 'automated_scan',
        toolVersion: '1.0.0',
      },
    };
  }

  private generateRemediationSteps(control: any): string[] {
    return [
      `Review control requirements: ${control.description}`,
      'Identify gaps in current implementation',
      'Develop remediation plan',
      'Implement necessary changes',
      'Collect evidence of remediation',
      'Validate compliance',
      'Document lessons learned',
    ];
  }

  private estimateEffort(gap: ComplianceGap): string {
    const effortMap = {
      low: '1-2 days',
      medium: '1-2 weeks',
      high: '1 month',
      critical: '2-3 months',
    };
    return effortMap[gap.severity] || 'unknown';
  }

  private identifyRequiredResources(gap: ComplianceGap): string[] {
    const baseResources = ['Compliance Officer', 'Technical Resources'];
    
    if (gap.severity === 'critical') {
      baseResources.push('Senior Management', 'External Consultants');
    }
    
    if (gap.framework === 'SOX' || gap.framework === 'PCI_DSS') {
      baseResources.push('Audit Team', 'Legal Counsel');
    }
    
    return baseResources;
  }

  private createMilestones(gap: ComplianceGap): RemediationMilestone[] {
    const milestones = [
      {
        id: this.generateId(),
        title: 'Gap Analysis Complete',
        description: 'Complete analysis of compliance gap',
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
        status: 'pending' as const,
        evidence: [],
      },
      {
        id: this.generateId(),
        title: 'Remediation Plan Approved',
        description: 'Get management approval for remediation plan',
        dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000), // 14 days
        status: 'pending' as const,
        evidence: [],
      },
    ];

    if (gap.severity === 'high' || gap.severity === 'critical') {
      milestones.push({
        id: this.generateId(),
        title: 'Implementation Complete',
        description: 'Complete implementation of remediation',
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
        status: 'pending' as const,
        evidence: [],
      });
    }

    return milestones;
  }

  private generateRecommendations(gaps: ComplianceGap[]): string[] {
    const recommendations: string[] = [];
    
    const criticalGaps = gaps.filter(g => g.severity === 'critical');
    if (criticalGaps.length > 0) {
      recommendations.push(`Address ${criticalGaps.length} critical compliance gaps immediately`);
    }
    
    const highGaps = gaps.filter(g => g.severity === 'high');
    if (highGaps.length > 0) {
      recommendations.push(`Prioritize remediation of ${highGaps.length} high-severity gaps`);
    }
    
    recommendations.push('Implement automated monitoring for continuous compliance');
    recommendations.push('Establish regular compliance review cycles');
    recommendations.push('Provide additional training on compliance requirements');
    
    return recommendations;
  }

  private getFrameworkConfig(framework: string): any {
    // This would integrate with the compliance.config.ts framework configurations
    // For demonstration, returning a basic config
    return {
      controls: [],
    };
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2, 15);
  }

  private generateHash(): string {
    return crypto.createHash('sha256').update(Math.random().toString()).digest('hex');
  }
}