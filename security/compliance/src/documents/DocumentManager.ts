import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

export interface DocumentMetadata {
  id: string;
  name: string;
  type: string;
  category: 'evidence' | 'policy' | 'procedure' | 'report' | 'certificate' | 'contract';
  framework?: string;
  version: string;
  size: number;
  hash: string;
  uploadedBy: string;
  uploadedAt: Date;
  modifiedAt: Date;
  tags: string[];
  retentionDate?: Date;
  accessLevel: 'public' | 'internal' | 'confidential' | 'restricted';
  encryptionRequired: boolean;
  complianceRelevant: boolean;
}

export interface EvidenceRecord {
  id: string;
  documentId: string;
  evidenceType: 'manual' | 'automated' | 'imported' | 'generated';
  source: string;
  collectedAt: Date;
  collectedBy: string;
  verificationHash: string;
  integrityVerified: boolean;
  chainOfCustody: CustodyRecord[];
  metadata: Record<string, any>;
}

export interface CustodyRecord {
  timestamp: Date;
  action: 'created' | 'accessed' | 'modified' | 'transferred' | 'verified';
  performedBy: string;
  details: string;
  signature: string;
}

export interface DocumentSearchCriteria {
  framework?: string;
  category?: string;
  type?: string;
  dateFrom?: Date;
  dateTo?: Date;
  tags?: string[];
  uploadedBy?: string;
  accessLevel?: string;
  complianceRelevant?: boolean;
}

export class DocumentManager {
  private documents: Map<string, DocumentMetadata> = new Map();
  private evidenceRecords: Map<string, EvidenceRecord> = new Map();

  async uploadDocument(
    fileBuffer: Buffer,
    metadata: Omit<DocumentMetadata, 'id' | 'hash' | 'uploadedAt' | 'modifiedAt'>
  ): Promise<DocumentMetadata> {
    const id = uuidv4();
    const hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    
    const document: DocumentMetadata = {
      ...metadata,
      id,
      hash,
      uploadedAt: new Date(),
      modifiedAt: new Date(),
    };

    this.documents.set(id, document);
    return document;
  }

  async getDocument(id: string): Promise<DocumentMetadata | null> {
    return this.documents.get(id) || null;
  }

  async updateDocument(
    id: string,
    updates: Partial<Omit<DocumentMetadata, 'id' | 'hash' | 'uploadedAt'>>
  ): Promise<DocumentMetadata | null> {
    const document = this.documents.get(id);
    if (!document) return null;

    const updated = {
      ...document,
      ...updates,
      modifiedAt: new Date(),
    };

    this.documents.set(id, updated);
    return updated;
  }

  async deleteDocument(id: string): Promise<boolean> {
    return this.documents.delete(id);
  }

  async searchDocuments(criteria: DocumentSearchCriteria): Promise<DocumentMetadata[]> {
    let results = Array.from(this.documents.values());

    if (criteria.framework) {
      results = results.filter(doc => doc.framework === criteria.framework);
    }
    if (criteria.category) {
      results = results.filter(doc => doc.category === criteria.category);
    }
    if (criteria.type) {
      results = results.filter(doc => doc.type === criteria.type);
    }
    if (criteria.dateFrom) {
      results = results.filter(doc => doc.uploadedAt >= criteria.dateFrom!);
    }
    if (criteria.dateTo) {
      results = results.filter(doc => doc.uploadedAt <= criteria.dateTo!);
    }
    if (criteria.tags && criteria.tags.length > 0) {
      results = results.filter(doc => 
        criteria.tags!.some(tag => doc.tags.includes(tag))
      );
    }
    if (criteria.uploadedBy) {
      results = results.filter(doc => doc.uploadedBy === criteria.uploadedBy);
    }
    if (criteria.accessLevel) {
      results = results.filter(doc => doc.accessLevel === criteria.accessLevel);
    }
    if (criteria.complianceRelevant !== undefined) {
      results = results.filter(doc => doc.complianceRelevant === criteria.complianceRelevant);
    }

    return results;
  }

  async createEvidenceRecord(
    documentId: string,
    evidenceData: Omit<EvidenceRecord, 'id' | 'verificationHash' | 'collectedAt'>
  ): Promise<EvidenceRecord> {
    const id = uuidv4();
    const verificationHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(evidenceData))
      .digest('hex');

    const record: EvidenceRecord = {
      ...evidenceData,
      id,
      verificationHash,
      collectedAt: new Date(),
      integrityVerified: true,
      chainOfCustody: evidenceData.chainOfCustody || [],
    };

    this.evidenceRecords.set(id, record);
    return record;
  }

  async getEvidenceRecord(id: string): Promise<EvidenceRecord | null> {
    return this.evidenceRecords.get(id) || null;
  }

  async verifyEvidenceIntegrity(id: string): Promise<boolean> {
    const record = this.evidenceRecords.get(id);
    if (!record) return false;

    const currentHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({
        documentId: record.documentId,
        evidenceType: record.evidenceType,
        source: record.source,
        collectedBy: record.collectedBy,
        metadata: record.metadata,
      }))
      .digest('hex');

    return currentHash === record.verificationHash;
  }

  async addCustodyRecord(
    evidenceId: string,
    record: Omit<CustodyRecord, 'timestamp' | 'signature'>
  ): Promise<boolean> {
    const evidence = this.evidenceRecords.get(evidenceId);
    if (!evidence) return false;

    const custodyRecord: CustodyRecord = {
      ...record,
      timestamp: new Date(),
      signature: crypto.createHash('sha256').update(JSON.stringify(record)).digest('hex'),
    };

    evidence.chainOfCustody.push(custodyRecord);
    this.evidenceRecords.set(evidenceId, evidence);
    return true;
  }

  async getDocumentsByFramework(framework: string): Promise<DocumentMetadata[]> {
    return Array.from(this.documents.values())
      .filter(doc => doc.framework === framework);
  }

  async getComplianceEvidence(framework: string, controlId: string): Promise<EvidenceRecord[]> {
    return Array.from(this.evidenceRecords.values())
      .filter(record => {
        const doc = this.documents.get(record.documentId);
        return doc?.framework === framework && 
               doc.tags.some(tag => tag.includes(controlId));
      });
  }

  async generateDocumentChain(framework: string): Promise<DocumentMetadata[]> {
    const frameworkDocs = await this.getDocumentsByFramework(framework);
    
    // Sort by upload date and compliance relevance
    return frameworkDocs
      .sort((a, b) => {
        if (a.complianceRelevant && !b.complianceRelevant) return -1;
        if (!a.complianceRelevant && b.complianceRelevant) return 1;
        return a.uploadedAt.getTime() - b.uploadedAt.getTime();
      });
  }

  async getDocumentStatistics(): Promise<{
    totalDocuments: number;
    totalEvidenceRecords: number;
    frameworkBreakdown: Record<string, number>;
    categoryBreakdown: Record<string, number>;
    complianceRelevantCount: number;
  }> {
    const documents = Array.from(this.documents.values());
    const evidenceRecords = Array.from(this.evidenceRecords.values());

    const frameworkBreakdown: Record<string, number> = {};
    const categoryBreakdown: Record<string, number> = {};

    for (const doc of documents) {
      if (doc.framework) {
        frameworkBreakdown[doc.framework] = (frameworkBreakdown[doc.framework] || 0) + 1;
      }
      categoryBreakdown[doc.category] = (categoryBreakdown[doc.category] || 0) + 1;
    }

    return {
      totalDocuments: documents.length,
      totalEvidenceRecords: evidenceRecords.length,
      frameworkBreakdown,
      categoryBreakdown,
      complianceRelevantCount: documents.filter(d => d.complianceRelevant).length,
    };
  }
}