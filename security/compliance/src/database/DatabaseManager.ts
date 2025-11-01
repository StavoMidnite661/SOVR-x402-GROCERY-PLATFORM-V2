import * as sqlite3 from 'sqlite3';
import { open, Database } from 'sqlite';
import { ComplianceFramework } from '../engines/ComplianceEngine';
import { RuleDefinition } from '../engines/RuleEngine';
import { AuditEntry, AuditTrail } from '../auditing/AuditTrailManager';
import { ComplianceEvent } from '../engines/ComplianceEngine';
import { ComplianceResult } from '../engines/ComplianceEngine';
import { ReportTemplate, Report } from '../reporting/ReportingEngine';

export interface FrameworkStatistics {
  byJurisdiction: Record<string, number>;
  byFramework: Record<string, number>;
  totalRules: number;
  activeRules: number;
}

export interface ComplianceMetrics {
  totalEvents: number;
  compliantEvents: number;
  nonCompliantEvents: number;
  averageProcessingTime: number;
  frameworkScores: Record<string, number>;
}

export class DatabaseManager {
  private db: Database<sqlite3.Database, sqlite3.Statement> | null = null;
  private isInitialized = false;

  constructor() {}

  /**
   * Initialize database connection and create tables
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    console.log('🔧 Initializing database...');

    try {
      this.db = await open({
        filename: './compliance.db',
        driver: sqlite3.Database
      });

      // Enable foreign keys and WAL mode for better performance
      await this.db.exec('PRAGMA foreign_keys = ON');
      await this.db.exec('PRAGMA journal_mode = WAL');

      // Create all tables
      await this.createTables();

      // Create indexes for better performance
      await this.createIndexes();

      this.isInitialized = true;
      console.log('✅ Database initialized successfully');

    } catch (error) {
      console.error('❌ Failed to initialize database:', error);
      throw error;
    }
  }

  /**
   * Create all necessary tables
   */
  private async createTables(): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');

    // Compliance frameworks table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS frameworks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version TEXT NOT NULL,
        jurisdiction TEXT NOT NULL,
        description TEXT,
        is_active BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        rules TEXT  -- JSON array of rule IDs
      )
    `);

    // Compliance rules table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS rules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        framework TEXT NOT NULL,
        category TEXT,
        severity TEXT CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
        is_active BOOLEAN DEFAULT FALSE,
        conditions TEXT,  -- JSON
        actions TEXT,     -- JSON
        weight REAL DEFAULT 1.0,
        version TEXT DEFAULT '1.0',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_executed DATETIME,
        execution_count INTEGER DEFAULT 0,
        success_rate REAL DEFAULT 100.0,
        FOREIGN KEY (framework) REFERENCES frameworks(id)
      )
    `);

    // Compliance events table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS compliance_events (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        source TEXT NOT NULL,
        timestamp DATETIME NOT NULL,
        data TEXT,  -- JSON
        risk_level TEXT CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')) NOT NULL,
        frameworks TEXT,  -- JSON array
        status TEXT CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLIANT', 'NON_COMPLIANT', 'ESCALATED', 'ERROR')),
        actions TEXT,  -- JSON array
        audit_trail TEXT,  -- JSON array
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Compliance results table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS compliance_results (
        id TEXT PRIMARY KEY,
        event_id TEXT NOT NULL,
        framework_id TEXT NOT NULL,
        status TEXT CHECK (status IN ('PASSED', 'FAILED', 'WARNING', 'ERROR')) NOT NULL,
        score REAL NOT NULL,
        rules TEXT,  -- JSON array
        recommendations TEXT,  -- JSON array
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
        processing_time INTEGER NOT NULL,
        FOREIGN KEY (event_id) REFERENCES compliance_events(id),
        FOREIGN KEY (framework_id) REFERENCES frameworks(id)
      )
    `);

    // Audit trails table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS audit_trails (
        id TEXT PRIMARY KEY,
        entries TEXT,  -- JSON array
        chain_hash TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_modified DATETIME DEFAULT CURRENT_TIMESTAMP,
        total_entries INTEGER DEFAULT 0,
        integrity_verified BOOLEAN DEFAULT FALSE
      )
    `);

    // Audit entries table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS audit_entries (
        id TEXT PRIMARY KEY,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        user_id TEXT,
        session_id TEXT,
        ip_address TEXT,
        user_agent TEXT,
        timestamp DATETIME NOT NULL,
        details TEXT,  -- JSON
        result TEXT CHECK (result IN ('SUCCESS', 'FAILURE', 'PENDING')) NOT NULL,
        error_message TEXT,
        previous_hash TEXT,
        current_hash TEXT NOT NULL,
        metadata TEXT,  -- JSON
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Report templates table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS report_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        framework TEXT NOT NULL,
        regulatory_authority TEXT NOT NULL,
        jurisdiction TEXT NOT NULL,
        frequency TEXT CHECK (frequency IN ('daily', 'weekly', 'monthly', 'quarterly', 'annual', 'ad-hoc')) NOT NULL,
        format TEXT CHECK (format IN ('JSON', 'XML', 'CSV', 'PDF', 'XBRL')) NOT NULL,
        schema TEXT,  -- JSON
        validation_rules TEXT,  -- JSON array
        mappings TEXT,  -- JSON array
        is_active BOOLEAN DEFAULT FALSE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Reports table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        name TEXT NOT NULL,
        status TEXT CHECK (status IN ('DRAFT', 'GENERATING', 'COMPLETED', 'FAILED', 'SUBMITTED')) NOT NULL,
        period_start DATETIME NOT NULL,
        period_end DATETIME NOT NULL,
        data TEXT,  -- JSON
        metadata TEXT,  -- JSON
        files TEXT,  -- JSON array
        audit_trail TEXT,  -- JSON array
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (template_id) REFERENCES report_templates(id)
      )
    `);

    // Document management table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        category TEXT,
        compliance_framework TEXT,
        file_path TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        file_hash TEXT NOT NULL,
        metadata TEXT,  -- JSON
        uploaded_by TEXT,
        uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        expiration_date DATETIME,
        tags TEXT  -- JSON array
      )
    `);

    // Workflows table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS workflows (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        trigger_type TEXT NOT NULL,
        trigger_conditions TEXT,  -- JSON
        steps TEXT NOT NULL,  -- JSON array
        status TEXT CHECK (status IN ('ACTIVE', 'INACTIVE', 'PAUSED')) DEFAULT 'ACTIVE',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        execution_count INTEGER DEFAULT 0,
        success_rate REAL DEFAULT 100.0
      )
    `);

    // Workflow executions table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS workflow_executions (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        status TEXT CHECK (status IN ('RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED')) NOT NULL,
        started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        completed_at DATETIME,
        context TEXT,  -- JSON
        results TEXT,  -- JSON
        error_message TEXT,
        FOREIGN KEY (workflow_id) REFERENCES workflows(id)
      )
    `);

    // Risk assessments table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS risk_assessments (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        framework TEXT NOT NULL,
        assessment_type TEXT CHECK (assessment_type IN ('INITIAL', 'CONTINUOUS', 'TRIGGERED')) NOT NULL,
        scope TEXT NOT NULL,
        methodology TEXT,
        risk_score REAL NOT NULL,
        risk_level TEXT CHECK (risk_level IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')) NOT NULL,
        findings TEXT,  -- JSON array
        recommendations TEXT,  -- JSON array
        assessed_by TEXT,
        assessed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        valid_until DATETIME,
        status TEXT CHECK (status IN ('ACTIVE', 'EXPIRED', 'SUPERSEDED')) DEFAULT 'ACTIVE'
      )
    `);

    // Regulatory integrations table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS regulatory_integrations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        regulatory_authority TEXT NOT NULL,
        api_endpoint TEXT NOT NULL,
        integration_type TEXT CHECK (integration_type IN ('PULL', 'PUSH', 'BIDIRECTIONAL')) NOT NULL,
        configuration TEXT,  -- JSON
        status TEXT CHECK (status IN ('ACTIVE', 'INACTIVE', 'ERROR')) DEFAULT 'ACTIVE',
        last_sync DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Compliance violations table
    await this.db.exec(`
      CREATE TABLE IF NOT EXISTS compliance_violations (
        id TEXT PRIMARY KEY,
        type TEXT CHECK (type IN ('PCI_DSS', 'AML', 'SOX', 'MICA', 'OTHER')) NOT NULL,
        rule_id TEXT NOT NULL,
        rule_name TEXT NOT NULL,
        severity TEXT CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')) NOT NULL,
        description TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        detected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        status TEXT CHECK (status IN ('ACTIVE', 'RESOLVED', 'WAIVED')) DEFAULT 'ACTIVE',
        resolution_date DATETIME,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('✅ Database tables created');
  }

  /**
   * Create database indexes for better performance
   */
  private async createIndexes(): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');

    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_compliance_events_timestamp ON compliance_events(timestamp)',
      'CREATE INDEX IF NOT EXISTS idx_compliance_events_status ON compliance_events(status)',
      'CREATE INDEX IF NOT EXISTS idx_compliance_results_event_id ON compliance_results(event_id)',
      'CREATE INDEX IF NOT EXISTS idx_audit_entries_timestamp ON audit_entries(timestamp)',
      'CREATE INDEX IF NOT EXISTS idx_audit_entries_entity ON audit_entries(entity_type, entity_id)',
      'CREATE INDEX IF NOT EXISTS idx_rules_framework ON rules(framework)',
      'CREATE INDEX IF NOT EXISTS idx_rules_active ON rules(is_active)',
      'CREATE INDEX IF NOT EXISTS idx_reports_template ON reports(template_id)',
      'CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status)',
      'CREATE INDEX IF NOT EXISTS idx_documents_framework ON documents(compliance_framework)',
      'CREATE INDEX IF NOT EXISTS idx_violations_type ON compliance_violations(type)',
      'CREATE INDEX IF NOT EXISTS idx_violations_status ON compliance_violations(status)'
    ];

    for (const indexSql of indexes) {
      await this.db.exec(indexSql);
    }

    console.log('✅ Database indexes created');
  }

  // Framework methods
  async getAllFrameworks(): Promise<ComplianceFramework[]> {
    if (!this.db) throw new Error('Database not initialized');
    
    const rows = await this.db.all('SELECT * FROM frameworks WHERE is_active = 1');
    return rows.map(row => ({
      ...row,
      rules: JSON.parse(row.rules || '[]'),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at)
    }));
  }

  async saveFramework(framework: ComplianceFramework): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');
    
    await this.db.run(`
      INSERT OR REPLACE INTO frameworks 
      (id, name, version, jurisdiction, description, is_active, created_at, updated_at, rules)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      framework.id,
      framework.name,
      framework.version,
      framework.jurisdiction,
      framework.description,
      framework.isActive ? 1 : 0,
      framework.createdAt.toISOString(),
      framework.updatedAt.toISOString(),
      JSON.stringify(framework.rules)
    ]);
  }

  // Rule methods
  async getAllRules(): Promise<RuleDefinition[]> {
    if (!this.db) throw new Error('Database not initialized');
    
    const rows = await this.db.all('SELECT * FROM rules WHERE is_active = 1');
    return rows.map(row => ({
      ...row,
      conditions: JSON.parse(row.conditions || '[]'),
      actions: JSON.parse(row.actions || '[]'),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
      lastExecuted: row.last_executed ? new Date(row.last_executed) : undefined,
      executionCount: row.execution_count,
      successRate: row.success_rate
    }));
  }

  async saveRule(rule: RuleDefinition): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');
    
    await this.db.run(`
      INSERT OR REPLACE INTO rules 
      (id, name, description, framework, category, severity, is_active, conditions, actions, weight, version, created_at, updated_at, last_executed, execution_count, success_rate)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      rule.id,
      rule.name,
      rule.description,
      rule.framework,
      rule.category,
      rule.severity,
      rule.isActive ? 1 : 0,
      JSON.stringify(rule.conditions),
      JSON.stringify(rule.actions),
      rule.weight,
      rule.version,
      rule.createdAt.toISOString(),
      rule.updatedAt.toISOString(),
      rule.lastExecuted?.toISOString(),
      rule.executionCount,
      rule.successRate
    ]);
  }

  async updateRule(rule: RuleDefinition): Promise<void> {
    await this.saveRule(rule);
  }

  // Compliance event methods
  async saveComplianceEvent(event: ComplianceEvent): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');
    
    await this.db.run(`
      INSERT OR REPLACE INTO compliance_events 
      (id, type, source, timestamp, data, risk_level, frameworks, status, actions, audit_trail, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      event.id,
      event.type,
      event.source,
      event.timestamp.toISOString(),
      JSON.stringify(event.data),
      event.riskLevel,
      JSON.stringify(event.frameworks),
      event.status,
      JSON.stringify(event.actions),
      JSON.stringify(event.auditTrail),
      new Date().toISOString(),
      new Date().toISOString()
    ]);
  }

  async updateComplianceEvent(event: ComplianceEvent): Promise<void> {
    await this.saveComplianceEvent(event);
  }

  // Compliance result methods
  async saveComplianceResult(result: ComplianceResult): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');
    
    const resultId = `${result.eventId}_${result.frameworkId}`;
    
    await this.db.run(`
      INSERT OR REPLACE INTO compliance_results 
      (id, event_id, framework_id, status, score, rules, recommendations, timestamp, processing_time)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      resultId,
      result.eventId,
      result.frameworkId,
      result.status,
      result.score,
      JSON.stringify(result.rules),
      JSON.stringify(result.recommendations),
      result.timestamp.toISOString(),
      result.processingTime
    ]);
  }

  async getComplianceResults(eventId: string): Promise<ComplianceResult[]> {
    if (!this.db) throw new Error('Database not initialized');
    
    const rows = await this.db.all('SELECT * FROM compliance_results WHERE event_id = ?', [eventId]);
    return rows.map(row => ({
      eventId: row.event_id,
      frameworkId: row.framework_id,
      status: row.status,
      score: row.score,
      rules: JSON.parse(row.rules || '[]'),
      recommendations: JSON.parse(row.recommendations || '[]'),
      timestamp: new Date(row.timestamp),
      processingTime: row.processing_time
    }));
  }

  // Audit trail methods
  async saveAuditTrail(trail: AuditTrail): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');
    
    await this.db.run(`
      INSERT OR REPLACE INTO audit_trails 
      (id, entries, chain_hash, created_at, last_modified, total_entries, integrity_verified)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [
      trail.id,
      JSON.stringify(trail.entries),
      trail.chainHash,
      trail.createdAt.toISOString(),
      trail.lastModified.toISOString(),
      trail.totalEntries,
      trail.integrityVerified ? 1 : 0
    ]);
  }

  async updateAuditTrail(trail: AuditTrail): Promise<void> {
    await this.saveAuditTrail(trail);
  }

  async getAuditTrail(trailId: string): Promise<AuditTrail | null> {
    if (!this.db) throw new Error('Database not initialized');
    
    const row = await this.db.get('SELECT * FROM audit_trails WHERE id = ?', [trailId]);
    if (!row) return null;
    
    return {
      id: row.id,
      entries: JSON.parse(row.entries || '[]'),
      chainHash: row.chain_hash,
      createdAt: new Date(row.created_at),
      lastModified: new Date(row.last_modified),
      totalEntries: row.total_entries,
      integrityVerified: Boolean(row.integrity_verified)
    };
  }

  async getAllAuditTrails(): Promise<AuditTrail[]> {
    if (!this.db) throw new Error('Database not initialized');
    
    const rows = await this.db.all('SELECT * FROM audit_trails');
    return rows.map(row => ({
      id: row.id,
      entries: JSON.parse(row.entries || '[]'),
      chainHash: row.chain_hash,
      createdAt: new Date(row.created_at),
      lastModified: new Date(row.last_modified),
      totalEntries: row.total_entries,
      integrityVerified: Boolean(row.integrity_verified)
    }));
  }

  async getRecentAuditTrails(limit: number): Promise<AuditTrail[]> {
    if (!this.db) throw new Error('Database not initialized');
    
    const rows = await this.db.all(
      'SELECT * FROM audit_trails ORDER BY last_modified DESC LIMIT ?',
      [limit]
    );
    return rows.map(row => ({
      id: row.id,
      entries: JSON.parse(row.entries || '[]'),
      chainHash: row.chain_hash,
      createdAt: new Date(row.created_at),
      lastModified: new Date(row.last_modified),
      totalEntries: row.total_entries,
      integrityVerified: Boolean(row.integrity_verified)
    }));
  }

  async queryAuditEntries(filter: any): Promise<{ entries: any[]; total: number; hasMore: boolean }> {
    if (!this.db) throw new Error('Database not initialized');
    
    let query = 'SELECT * FROM audit_entries WHERE 1=1';
    const params: any[] = [];
    
    if (filter.startDate) {
      query += ' AND timestamp >= ?';
      params.push(filter.startDate.toISOString());
    }
    
    if (filter.endDate) {
      query += ' AND timestamp <= ?';
      params.push(filter.endDate.toISOString());
    }
    
    if (filter.entityType) {
      query += ' AND entity_type = ?';
      params.push(filter.entityType);
    }
    
    if (filter.entityId) {
      query += ' AND entity_id = ?';
      params.push(filter.entityId);
    }
    
    if (filter.userId) {
      query += ' AND user_id = ?';
      params.push(filter.userId);
    }
    
    if (filter.action) {
      query += ' AND action = ?';
      params.push(filter.action);
    }
    
    query += ' ORDER BY timestamp DESC';
    
    if (filter.limit) {
      query += ' LIMIT ?';
      params.push(filter.limit);
      
      if (filter.offset) {
        query += ' OFFSET ?';
        params.push(filter.offset);
      }
    }
    
    const rows = await this.db.all(query, params);
    
    return {
      entries: rows.map(row => ({
        id: row.id,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        userId: row.user_id,
        sessionId: row.session_id,
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
        timestamp: new Date(row.timestamp),
        details: JSON.parse(row.details || '{}'),
        result: row.result,
        errorMessage: row.error_message,
        previousHash: row.previous_hash,
        currentHash: row.current_hash,
        metadata: JSON.parse(row.metadata || '{}')
      })),
      total: rows.length,
      hasMore: rows.length === filter.limit
    };
  }

  // Report template methods
  async getAllReportTemplates(): Promise<ReportTemplate[]> {
    if (!this.db) throw new Error('Database not initialized');
    
    const rows = await this.db.all('SELECT * FROM report_templates WHERE is_active = 1');
    return rows.map(row => ({
      id: row.id,
      name: row.name,
      description: row.description,
      framework: row.framework,
      regulatoryAuthority: row.regulatory_authority,
      jurisdiction: row.jurisdiction,
      frequency: row.frequency,
      format: row.format,
      schema: JSON.parse(row.schema || '{}'),
      validationRules: JSON.parse(row.validation_rules || '[]'),
      mappings: JSON.parse(row.mappings || '[]'),
      isActive: Boolean(row.is_active),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at)
    }));
  }

  async saveReportTemplate(template: ReportTemplate): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');
    
    await this.db.run(`
      INSERT OR REPLACE INTO report_templates 
      (id, name, description, framework, regulatory_authority, jurisdiction, frequency, format, schema, validation_rules, mappings, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      template.id,
      template.name,
      template.description,
      template.framework,
      template.regulatoryAuthority,
      template.jurisdiction,
      template.frequency,
      template.format,
      JSON.stringify(template.schema),
      JSON.stringify(template.validationRules),
      JSON.stringify(template.mappings),
      template.isActive ? 1 : 0,
      template.createdAt.toISOString(),
      template.updatedAt.toISOString()
    ]);
  }

  // Report methods
  async saveReport(report: Report): Promise<void> {
    if (!this.db) throw new Error('Database not initialized');
    
    await this.db.run(`
      INSERT OR REPLACE INTO reports 
      (id, template_id, name, status, period_start, period_end, data, metadata, files, audit_trail, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      report.id,
      report.templateId,
      report.name,
      report.status,
      report.period.startDate.toISOString(),
      report.period.endDate.toISOString(),
      JSON.stringify(report.data),
      JSON.stringify(report.metadata),
      JSON.stringify(report.files),
      JSON.stringify(report.auditTrail),
      new Date().toISOString(),
      new Date().toISOString()
    ]);
  }

  async getReport(reportId: string): Promise<Report | null> {
    if (!this.db) throw new Error('Database not initialized');
    
    const row = await this.db.get('SELECT * FROM reports WHERE id = ?', [reportId]);
    if (!row) return null;
    
    return {
      id: row.id,
      templateId: row.template_id,
      name: row.name,
      status: row.status,
      period: {
        startDate: new Date(row.period_start),
        endDate: new Date(row.period_end)
      },
      data: JSON.parse(row.data || '{}'),
      metadata: JSON.parse(row.metadata || '{}'),
      files: JSON.parse(row.files || '[]'),
      auditTrail: JSON.parse(row.audit_trail || '[]')
    };
  }

  async listReports(filters?: any): Promise<Report[]> {
    if (!this.db) throw new Error('Database not initialized');
    
    let query = 'SELECT * FROM reports WHERE 1=1';
    const params: any[] = [];
    
    if (filters?.status) {
      query += ' AND status = ?';
      params.push(filters.status);
    }
    
    if (filters?.templateId) {
      query += ' AND template_id = ?';
      params.push(filters.templateId);
    }
    
    query += ' ORDER BY created_at DESC';
    
    const rows = await this.db.all(query, params);
    
    return rows.map(row => ({
      id: row.id,
      templateId: row.template_id,
      name: row.name,
      status: row.status,
      period: {
        startDate: new Date(row.period_start),
        endDate: new Date(row.period_end)
      },
      data: JSON.parse(row.data || '{}'),
      metadata: JSON.parse(row.metadata || '{}'),
      files: JSON.parse(row.files || '[]'),
      auditTrail: JSON.parse(row.audit_trail || '[]')
    }));
  }

  // Statistics and metrics methods
  async getFrameworkStatistics(): Promise<FrameworkStatistics> {
    if (!this.db) throw new Error('Database not initialized');
    
    // Get frameworks by jurisdiction
    const jurisdictionRows = await this.db.all(`
      SELECT jurisdiction, COUNT(*) as count 
      FROM frameworks 
      WHERE is_active = 1 
      GROUP BY jurisdiction
    `);
    
    const byJurisdiction = jurisdictionRows.reduce((acc, row) => {
      acc[row.jurisdiction] = row.count;
      return acc;
    }, {} as Record<string, number>);

    // Get framework distribution
    const frameworkRows = await this.db.all(`
      SELECT framework, COUNT(*) as count 
      FROM rules 
      WHERE is_active = 1 
      GROUP BY framework
    `);
    
    const byFramework = frameworkRows.reduce((acc, row) => {
      acc[row.framework] = row.count;
      return acc;
    }, {} as Record<string, number>);

    // Get rule statistics
    const ruleStats = await this.db.get(`
      SELECT 
        COUNT(*) as total_rules,
        SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active_rules
      FROM rules
    `);

    return {
      byJurisdiction,
      byFramework,
      totalRules: ruleStats.total_rules,
      activeRules: ruleStats.active_rules
    };
  }

  async getRecentComplianceActivity(limit: number = 50): Promise<any[]> {
    if (!this.db) throw new Error('Database not initialized');
    
    const rows = await this.db.all(`
      SELECT * FROM compliance_events 
      ORDER BY timestamp DESC 
      LIMIT ?
    `, [limit]);
    
    return rows.map(row => ({
      id: row.id,
      type: row.type,
      source: row.source,
      timestamp: new Date(row.timestamp),
      riskLevel: row.risk_level,
      status: row.status,
      frameworks: JSON.parse(row.frameworks || '[]')
    }));
  }

  // Mock metric methods for reporting
  async getPCIMetrics(startDate: Date, endDate: Date): Promise<any> {
    // Mock PCI DSS metrics - in real implementation, would query actual data
    return {
      totalSystems: 25,
      systemsInScope: 15,
      cdeSystems: 8,
      lastAssessmentDate: '2024-10-15',
      vulnerabilityScans: {
        critical: 0,
        high: 2,
        medium: 5,
        low: 8
      },
      penetrationTests: 'PASSED',
      cdeComplianceScore: 98.5,
      totalUsers: 450,
      privilegedUsers: 25,
      mfaCompliance: 95,
      failedLogins: 145,
      accountLockouts: 3,
      encryptionAtRest: 95,
      encryptionInTransit: 98,
      keyManagementCompliance: 100,
      lastKeyRotation: '2024-10-15',
      firewallRules: 245,
      idsActive: true,
      networkSegments: 5,
      unauthorizedAccess: 23,
      securityIncidents: 2,
      averageResponseTime: 1.5,
      averageContainmentTime: 4.2,
      lessonsLearned: [
        'Enhanced monitoring on payment pages',
        'Improved incident response procedures'
      ],
      lastFirewallTest: '2024-10-20',
      lastDefaultsTest: '2024-10-18',
      lastDataProtectionTest: '2024-10-22',
      lastEncryptionTest: '2024-10-19',
      lastMFATest: '2024-10-21'
    };
  }

  async getAMLMetrics(startDate: Date, endDate: Date): Promise<any> {
    // Mock AML metrics - in real implementation, would query actual data
    return {
      complianceStatus: 'COMPLIANT',
      totalTransactions: 15420,
      suspiciousTransactions: 145,
      sarReportsFiled: 32,
      flaggedTransactions: 145,
      falsePositives: 98,
      suspiciousPatterns: 12,
      averageProcessingTime: 0.5,
      alertClosureRate: 87,
      totalCustomers: 2450,
      completeKYC: 2256,
      customersRequiringReview: 89,
      enhancedDueDiligence: 45,
      pepCustomers: 23,
      onboardingRejections: 12,
      screeningsPerformed: 8450,
      matchesFound: 67,
      truePositives: 22,
      screeningAccuracy: 98.5,
      sarReportsGenerated: 34,
      overdueFilings: 2,
      averageFilingTime: 1.2,
      lawEnforcementRequests: 8,
      lastExaminationDate: '2024-09-15',
      examinationRating: 'SATISFACTORY',
      findingsCount: 3,
      remediationStatus: 'IN_PROGRESS'
    };
  }

  async getSOXMetrics(startDate: Date, endDate: Date): Promise<any> {
    // Mock SOX metrics - in real implementation, would query actual data
    return {
      complianceStatus: 'COMPLIANT',
      internalControlRating: 'EFFECTIVE',
      materialWeaknesses: 0,
      significantDeficiencies: 2,
      ceoCertification: 'COMPLETED',
      cfoCertification: 'COMPLETED',
      disclosureControls: 'EFFECTIVE',
      internalControlCertification: 'COMPLETED',
      changesInInternalControls: 'NONE',
      financialStatementAccuracy: 99.8,
      offBalanceSheetTransactions: 'DISCLOSED',
      relatedPartyTransactions: 'DISCLOSED',
      subsequentEvents: 'EVALUATED',
      managementAssessment: 'EFFECTIVE',
      auditorAttestation: 'UNQUALIFIED',
      internalControlEffectiveness: 95,
      remediationProgress: 100,
      accessControls: 'EFFECTIVE',
      changeManagement: 'EFFECTIVE',
      backupAndRecovery: 'TESTED',
      incidentManagement: 'EFFECTIVE',
      segregationOfDuties: 'COMPLIANT',
      controlTestsPerformed: 245,
      controlFailures: 12,
      remediationActions: 12,
      testingCoverage: 98
    };
  }

  async getMiCAMetrics(startDate: Date, endDate: Date): Promise<any> {
    // Mock MiCA metrics - in real implementation, would query actual data
    return {
      complianceStatus: 'COMPLIANT',
      authorizationStatus: 'ACTIVE',
      cryptoAssetsCovered: 15,
      whitePapersPublished: 15,
      applicationDate: '2024-08-01',
      approvalDate: '2024-09-15',
      conditionsMet: 100,
      ongoingObligations: 'COMPLIANT',
      servicesAuthorized: 8,
      disclosureRequirements: 'COMPLIANT',
      investorProtection: 'COMPLIANT',
      detectionSystems: 'ACTIVE',
      alertsGenerated: 15,
      investigationsOpened: 3,
      marketAbuseIncidents: 0,
      surveillanceEffectiveness: 92,
      businessContinuity: 'TESTED',
      disasterRecovery: 'TESTED',
      incidentManagement: 'EFFECTIVE',
      systemAvailability: 99.8,
      resilienceTesting: 'PASSED',
      accessControls: 'COMPLIANT',
      dataProtection: 'COMPLIANT',
      cybersecurityMeasures: 'ADVANCED',
      thirdPartyRisk: 'MANAGED'
    };
  }

  /**
   * Close database connection
   */
  async close(): Promise<void> {
    if (this.db) {
      await this.db.close();
      this.db = null;
      this.isInitialized = false;
      console.log('✅ Database connection closed');
    }
  }
}
