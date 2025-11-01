import { DatabaseManager } from '../database/DatabaseManager';
import { EventEmitter } from 'events';
import * as crypto from 'crypto';

export interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  userId?: string;
  sessionId?: string;
  ipAddress?: string;
  userAgent?: string;
  timestamp: Date;
  details: any;
  result: 'SUCCESS' | 'FAILURE' | 'PENDING';
  errorMessage?: string;
  previousHash?: string;
  currentHash: string;
  metadata: {
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    category: string;
    tags: string[];
    retentionPeriod?: number; // in days
  };
}

export interface AuditTrail {
  id: string;
  entries: AuditEntry[];
  chainHash: string;
  createdAt: Date;
  lastModified: Date;
  totalEntries: number;
  integrityVerified: boolean;
}

export interface AuditFilter {
  startDate?: Date;
  endDate?: Date;
  entityType?: string;
  entityId?: string;
  userId?: string;
  action?: string;
  severity?: string;
  tags?: string[];
  limit?: number;
  offset?: number;
}

export class AuditTrailManager extends EventEmitter {
  private databaseManager: DatabaseManager;
  private chainCache: Map<string, AuditTrail> = new Map();
  private bufferSize = 1000;
  private flushInterval = 5000; // 5 seconds
  private lastFlushTime = Date.now();
  private pendingEntries: AuditEntry[] = [];
  private isProcessing = false;

  constructor(databaseManager: DatabaseManager) {
    super();
    this.databaseManager = databaseManager;
    
    // Setup periodic flush
    setInterval(() => {
      this.flushBuffer();
    }, this.flushInterval);
  }

  async initialize(): Promise<void> {
    console.log('🔧 Initializing Audit Trail Manager...');
    
    // Verify existing audit chains
    await this.verifyAllChains();
    
    // Load recent chains into cache
    await this.loadRecentChains();

    console.log('✅ Audit Trail Manager initialized');
  }

  /**
   * Create a new audit entry
   */
  async createAuditEntry(entryData: Omit<AuditEntry, 'id' | 'timestamp' | 'currentHash'>): Promise<string> {
    const entry: AuditEntry = {
      ...entryData,
      id: this.generateEntryId(),
      timestamp: new Date(),
      currentHash: '' // Will be calculated
    };

    // Calculate hash
    entry.currentHash = this.calculateEntryHash(entry);

    // Add to buffer
    this.pendingEntries.push(entry);

    // Create audit trail entry
    await this.addToAuditTrail(entry);

    // Emit event
    this.emit('auditEntryCreated', entry);

    return entry.id;
  }

  /**
   * Add entry to audit trail with blockchain-like integrity
   */
  private async addToAuditTrail(entry: AuditEntry): Promise<void> {
    try {
      // Get the latest audit trail or create a new one
      let auditTrail = this.getCurrentAuditTrail();
      
      if (!auditTrail || auditTrail.entries.length >= 10000) {
        // Create new audit trail when current one is full
        auditTrail = await this.createNewAuditTrail();
      }

      // Set previous hash for chain integrity
      const previousEntry = auditTrail.entries[auditTrail.entries.length - 1];
      if (previousEntry) {
        entry.previousHash = previousEntry.currentHash;
      } else {
        entry.previousHash = 'GENESIS';
      }

      // Recalculate hash with previous hash
      entry.currentHash = this.calculateEntryHash(entry);

      // Add to trail
      auditTrail.entries.push(entry);
      auditTrail.lastModified = new Date();
      auditTrail.totalEntries++;

      // Recalculate chain hash
      auditTrail.chainHash = this.calculateChainHash(auditTrail.entries);

      // Update cache
      this.chainCache.set(auditTrail.id, auditTrail);

      // Save to database
      await this.databaseManager.saveAuditTrail(auditTrail);

    } catch (error) {
      console.error('❌ Failed to add entry to audit trail:', error);
      throw error;
    }
  }

  /**
   * Get current audit trail
   */
  private getCurrentAuditTrail(): AuditTrail | null {
    // Find the most recent audit trail in cache
    const trails = Array.from(this.chainCache.values())
      .sort((a, b) => b.lastModified.getTime() - a.lastModified.getTime());
    
    return trails.length > 0 ? trails[0] : null;
  }

  /**
   * Create a new audit trail
   */
  private async createNewAuditTrail(): Promise<AuditTrail> {
    const id = this.generateTrailId();
    const trail: AuditTrail = {
      id,
      entries: [],
      chainHash: 'GENESIS',
      createdAt: new Date(),
      lastModified: new Date(),
      totalEntries: 0,
      integrityVerified: false
    };

    // Save to database
    await this.databaseManager.saveAuditTrail(trail);
    
    // Add to cache
    this.chainCache.set(id, trail);

    this.emit('auditTrailCreated', trail);
    return trail;
  }

  /**
   * Verify integrity of an audit trail
   */
  async verifyTrailIntegrity(trailId: string): Promise<{ isValid: boolean; verifiedEntries: number; totalEntries: number; errors: string[] }> {
    try {
      const trail = this.chainCache.get(trailId) || await this.databaseManager.getAuditTrail(trailId);
      
      if (!trail) {
        return {
          isValid: false,
          verifiedEntries: 0,
          totalEntries: 0,
          errors: ['Audit trail not found']
        };
      }

      let isValid = true;
      let verifiedEntries = 0;
      const errors: string[] = [];

      for (let i = 0; i < trail.entries.length; i++) {
        const entry = trail.entries[i];
        const calculatedHash = this.calculateEntryHash(entry);

        if (entry.currentHash !== calculatedHash) {
          isValid = false;
          errors.push(`Entry ${i} (${entry.id}): Hash mismatch`);
        }

        // Verify chain integrity
        if (i > 0) {
          const previousEntry = trail.entries[i - 1];
          if (entry.previousHash !== previousEntry.currentHash) {
            isValid = false;
            errors.push(`Entry ${i} (${entry.id}): Chain integrity broken`);
          }
        }

        if (entry.currentHash === calculatedHash) {
          verifiedEntries++;
        }
      }

      // Verify chain hash
      const calculatedChainHash = this.calculateChainHash(trail.entries);
      if (trail.chainHash !== calculatedChainHash) {
        isValid = false;
        errors.push('Chain hash mismatch');
      }

      // Update verification status
      trail.integrityVerified = isValid;
      await this.databaseManager.updateAuditTrail(trail);
      this.chainCache.set(trailId, trail);

      return {
        isValid,
        verifiedEntries,
        totalEntries: trail.entries.length,
        errors
      };

    } catch (error) {
      console.error('❌ Error verifying trail integrity:', error);
      return {
        isValid: false,
        verifiedEntries: 0,
        totalEntries: 0,
        errors: [error.message]
      };
    }
  }

  /**
   * Query audit entries with filters
   */
  async queryAuditEntries(filter: AuditFilter): Promise<{ entries: AuditEntry[]; total: number; hasMore: boolean }> {
    try {
      const results = await this.databaseManager.queryAuditEntries(filter);
      
      // Post-process to calculate hashes for verification
      for (const entry of results.entries) {
        if (!entry.currentHash) {
          entry.currentHash = this.calculateEntryHash(entry);
        }
      }

      return results;
    } catch (error) {
      console.error('❌ Error querying audit entries:', error);
      throw error;
    }
  }

  /**
   * Get audit trail for a specific entity
   */
  async getEntityAuditTrail(entityType: string, entityId: string): Promise<AuditEntry[]> {
    try {
      const filter: AuditFilter = {
        entityType,
        entityId,
        limit: 1000
      };

      const results = await this.queryAuditEntries(filter);
      return results.entries.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    } catch (error) {
      console.error('❌ Error getting entity audit trail:', error);
      throw error;
    }
  }

  /**
   * Export audit trail for compliance reporting
   */
  async exportAuditTrail(filters: AuditFilter & { format: 'JSON' | 'CSV' | 'XML' }): Promise<{ data: string; filename: string; contentType: string }> {
    try {
      const results = await this.queryAuditEntries(filters);
      
      switch (filters.format) {
        case 'JSON':
          return this.exportAsJSON(results.entries);
        
        case 'CSV':
          return this.exportAsCSV(results.entries);
        
        case 'XML':
          return this.exportAsXML(results.entries);
        
        default:
          throw new Error(`Unsupported export format: ${filters.format}`);
      }
    } catch (error) {
      console.error('❌ Error exporting audit trail:', error);
      throw error;
    }
  }

  private exportAsJSON(entries: AuditEntry[]): { data: string; filename: string; contentType: string } {
    const exportData = {
      exportInfo: {
        generatedAt: new Date().toISOString(),
        totalEntries: entries.length,
        format: 'JSON'
      },
      entries: entries.map(entry => ({
        id: entry.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        userId: entry.userId,
        timestamp: entry.timestamp.toISOString(),
        result: entry.result,
        details: entry.details,
        metadata: entry.metadata,
        hash: entry.currentHash
      }))
    };

    return {
      data: JSON.stringify(exportData, null, 2),
      filename: `audit-trail-${new Date().toISOString().split('T')[0]}.json`,
      contentType: 'application/json'
    };
  }

  private exportAsCSV(entries: AuditEntry[]): { data: string; filename: string; contentType: string } {
    const headers = [
      'ID', 'Action', 'Entity Type', 'Entity ID', 'User ID', 'Timestamp', 
      'Result', 'IP Address', 'Severity', 'Hash'
    ];

    const rows = entries.map(entry => [
      entry.id,
      entry.action,
      entry.entityType,
      entry.entityId,
      entry.userId || '',
      entry.timestamp.toISOString(),
      entry.result,
      entry.ipAddress || '',
      entry.metadata.severity,
      entry.currentHash
    ]);

    const csvContent = [headers, ...rows]
      .map(row => row.map(field => `"${field}"`).join(','))
      .join('\n');

    return {
      data: csvContent,
      filename: `audit-trail-${new Date().toISOString().split('T')[0]}.csv`,
      contentType: 'text/csv'
    };
  }

  private exportAsXML(entries: AuditEntry[]): { data: string; filename: string; contentType: string } {
    const xmlEntries = entries.map(entry => `
      <entry>
        <id>${entry.id}</id>
        <action>${entry.action}</action>
        <entityType>${entry.entityType}</entityType>
        <entityId>${entry.entityId}</entityId>
        <userId>${entry.userId || ''}</userId>
        <timestamp>${entry.timestamp.toISOString()}</timestamp>
        <result>${entry.result}</result>
        <ipAddress>${entry.ipAddress || ''}</ipAddress>
        <severity>${entry.metadata.severity}</severity>
        <hash>${entry.currentHash}</hash>
        <details>${JSON.stringify(entry.details)}</details>
      </entry>
    `).join('\n');

    const xmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<audit-trail>
  <exportInfo>
    <generatedAt>${new Date().toISOString()}</generatedAt>
    <totalEntries>${entries.length}</totalEntries>
    <format>XML</format>
  </exportInfo>
  ${xmlEntries}
</audit-trail>`;

    return {
      data: xmlContent,
      filename: `audit-trail-${new Date().toISOString().split('T')[0]}.xml`,
      contentType: 'application/xml'
    };
  }

  /**
   * Flush pending entries to database
   */
  private async flushBuffer(): Promise<void> {
    if (this.isProcessing || this.pendingEntries.length === 0) {
      return;
    }

    // Check if flush is due
    const now = Date.now();
    if (now - this.lastFlushTime < this.flushInterval && this.pendingEntries.length < this.bufferSize) {
      return;
    }

    this.isProcessing = true;

    try {
      const entriesToFlush = [...this.pendingEntries];
      this.pendingEntries = [];

      for (const entry of entriesToFlush) {
        await this.addToAuditTrail(entry);
      }

      this.lastFlushTime = now;
      console.log(`✅ Flushed ${entriesToFlush.length} audit entries`);
    } catch (error) {
      console.error('❌ Error flushing audit buffer:', error);
      // Re-add failed entries to buffer for retry
      this.pendingEntries.unshift(...entriesToFlush);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Verify all audit trail chains
   */
  private async verifyAllChains(): Promise<void> {
    try {
      const trails = await this.databaseManager.getAllAuditTrails();
      
      for (const trail of trails) {
        if (!trail.integrityVerified) {
          const result = await this.verifyTrailIntegrity(trail.id);
          if (!result.isValid) {
            console.error(`❌ Audit trail ${trail.id} integrity check failed:`, result.errors);
          }
        }
      }
    } catch (error) {
      console.error('❌ Error verifying audit chains:', error);
    }
  }

  /**
   * Load recent audit trails into cache
   */
  private async loadRecentChains(): Promise<void> {
    try {
      const trails = await this.databaseManager.getRecentAuditTrails(10);
      
      for (const trail of trails) {
        this.chainCache.set(trail.id, trail);
      }
    } catch (error) {
      console.error('❌ Error loading recent audit trails:', error);
    }
  }

  /**
   * Calculate hash for audit entry
   */
  private calculateEntryHash(entry: AuditEntry): string {
    const data = {
      id: entry.id,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      userId: entry.userId,
      timestamp: entry.timestamp.toISOString(),
      details: JSON.stringify(entry.details),
      result: entry.result,
      previousHash: entry.previousHash,
      metadata: JSON.stringify(entry.metadata)
    };

    return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
  }

  /**
   * Calculate chain hash for audit trail
   */
  private calculateChainHash(entries: AuditEntry[]): string {
    if (entries.length === 0) return 'GENESIS';

    const hashes = entries.map(entry => entry.currentHash).join('');
    return crypto.createHash('sha256').update(hashes).digest('hex');
  }

  private generateEntryId(): string {
    return `AUD_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  }

  private generateTrailId(): string {
    return `TRL_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  }

  /**
   * Get audit statistics
   */
  async getAuditStatistics(period: 'day' | 'week' | 'month' | 'year' = 'day'): Promise<any> {
    const now = new Date();
    const startDate = new Date();

    switch (period) {
      case 'day':
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'week':
        startDate.setDate(now.getDate() - now.getDay());
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'month':
        startDate.setDate(1);
        startDate.setHours(0, 0, 0, 0);
        break;
      case 'year':
        startDate.setMonth(0, 1);
        startDate.setHours(0, 0, 0, 0);
        break;
    }

    const filter: AuditFilter = {
      startDate,
      endDate: now,
      limit: 10000
    };

    const results = await this.queryAuditEntries(filter);

    // Group by severity
    const bySeverity = results.entries.reduce((acc, entry) => {
      const severity = entry.metadata.severity;
      acc[severity] = (acc[severity] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    // Group by action
    const byAction = results.entries.reduce((acc, entry) => {
      const action = entry.action;
      acc[action] = (acc[action] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    return {
      period,
      startDate: startDate.toISOString(),
      endDate: now.toISOString(),
      totalEntries: results.total,
      bySeverity,
      byAction,
      resultsByEntity: results.entries.reduce((acc, entry) => {
        const key = `${entry.entityType}:${entry.entityId}`;
        acc[key] = (acc[key] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    };
  }
}
