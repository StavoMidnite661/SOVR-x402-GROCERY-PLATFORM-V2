export interface ComplianceRule {
  id: string;
  name: string;
  description: string;
  framework: string;
  category: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  enabled: boolean;
  conditions: RuleCondition[];
  actions: RuleAction[];
  metadata: RuleMetadata;
}

export interface RuleCondition {
  field: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'not_contains' | 'greater_than' | 'less_than' | 'in' | 'not_in' | 'regex' | 'exists' | 'not_exists';
  value: any;
  logicOperator?: 'AND' | 'OR';
}

export interface RuleAction {
  type: 'alert' | 'block' | 'log' | 'notify' | 'escalate' | 'quarantine';
  parameters: Record<string, any>;
}

export interface RuleMetadata {
  version: string;
  createdBy: string;
  createdAt: Date;
  lastModified: Date;
  tags: string[];
  documentation?: string;
  examples?: any[];
}

export const PREDEFINED_RULES: ComplianceRule[] = [
  // PCI DSS Rules
  {
    id: 'PCI-DSS-001',
    name: 'Unencrypted Card Data Detection',
    description: 'Detects storage of unencrypted payment card data',
    framework: 'PCI_DSS',
    category: 'Data Protection',
    severity: 'critical',
    enabled: true,
    conditions: [
      {
        field: 'data',
        operator: 'regex',
        value: '\\b(?:\\d[ -]*?){13,19}\\b',
        logicOperator: 'AND'
      },
      {
        field: 'encrypted',
        operator: 'equals',
        value: false
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'critical',
          message: 'Unencrypted payment card data detected'
        }
      },
      {
        type: 'block',
        parameters: {
          reason: 'PCI DSS violation: unencrypted card data'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['PCI_DSS', 'data_protection', 'encryption'],
      documentation: 'PCI DSS Requirement 3: Protect stored cardholder data'
    }
  },
  {
    id: 'PCI-DSS-002',
    name: 'Firewall Rule Validation',
    description: 'Validates firewall configuration against PCI DSS requirements',
    framework: 'PCI_DSS',
    category: 'Network Security',
    severity: 'high',
    enabled: true,
    conditions: [
      {
        field: 'firewallRules',
        operator: 'contains',
        value: 'any'
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'high',
          message: 'Firewall rule allows unrestricted access'
        }
      },
      {
        type: 'log',
        parameters: {
          eventType: 'firewall_violation'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['PCI_DSS', 'network_security', 'firewall']
    }
  },

  // AML Rules
  {
    id: 'AML-001',
    name: 'High-Value Transaction Alert',
    description: 'Flags transactions exceeding $10,000 for AML review',
    framework: 'AML',
    category: 'Transaction Monitoring',
    severity: 'high',
    enabled: true,
    conditions: [
      {
        field: 'amount',
        operator: 'greater_than',
        value: 10000
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'high',
          message: 'High-value transaction requires AML review'
        }
      },
      {
        type: 'escalate',
        parameters: {
          department: 'compliance',
          priority: 'high'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['AML', 'transaction_monitoring', ' BSA'],
      documentation: 'BSA: Transactions over $10,000 require reporting'
    }
  },
  {
    id: 'AML-002',
    name: 'Suspicious Pattern Detection',
    description: 'Detects patterns that may indicate money laundering',
    framework: 'AML',
    category: 'Pattern Analysis',
    severity: 'critical',
    enabled: true,
    conditions: [
      {
        field: 'transactionCount',
        operator: 'greater_than',
        value: 10,
        logicOperator: 'AND'
      },
      {
        field: 'timeWindow',
        operator: 'less_than',
        value: 3600000 // 1 hour in milliseconds
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'critical',
          message: 'Suspicious transaction pattern detected'
        }
      },
      {
        type: 'quarantine',
        parameters: {
          duration: '24h'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['AML', 'pattern_detection', 'money_laundering']
    }
  },

  // SOX Rules
  {
    id: 'SOX-001',
    name: 'Unauthorized Financial Changes',
    description: 'Flags unauthorized modifications to financial records',
    framework: 'SOX',
    category: 'Financial Controls',
    severity: 'critical',
    enabled: true,
    conditions: [
      {
        field: 'recordType',
        operator: 'equals',
        value: 'financial'
      },
      {
        field: 'authorized',
        operator: 'equals',
        value: false
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'critical',
          message: 'Unauthorized financial record modification detected'
        }
      },
      {
        type: 'block',
        parameters: {
          reason: 'SOX violation: unauthorized financial change'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['SOX', 'financial_controls', 'access_control']
    }
  },
  {
    id: 'SOX-002',
    name: 'Segregation of Duties Violation',
    description: 'Detects violations of segregation of duties',
    framework: 'SOX',
    category: 'Internal Controls',
    severity: 'high',
    enabled: true,
    conditions: [
      {
        field: 'userRoles',
        operator: 'contains',
        value: 'financial_authorizer'
      },
      {
        field: 'userRoles',
        operator: 'contains',
        value: 'financial_processor'
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'high',
          message: 'Segregation of duties violation detected'
        }
      },
      {
        type: 'log',
        parameters: {
          eventType: 'sod_violation'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['SOX', 'internal_controls', 'segregation_of_duties']
    }
  },

  // MiCA Rules
  {
    id: 'MICA-001',
    name: 'Unlicensed Crypto Activity',
    description: 'Detects crypto activities without proper MiCA authorization',
    framework: 'MICA',
    category: 'Regulatory Compliance',
    severity: 'critical',
    enabled: true,
    conditions: [
      {
        field: 'activityType',
        operator: 'in',
        value: ['trading', 'custody', 'issuance']
      },
      {
        field: 'authorized',
        operator: 'equals',
        value: false
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'critical',
          message: 'Unlicensed crypto activity detected'
        }
      },
      {
        type: 'block',
        parameters: {
          reason: 'MiCA violation: unlicensed activity'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['MICA', 'regulatory_compliance', 'authorization']
    }
  },
  {
    id: 'MICA-002',
    name: 'Inadequate Asset Safeguarding',
    description: 'Flags inadequate safeguarding of crypto assets',
    framework: 'MICA',
    category: 'Asset Protection',
    severity: 'high',
    enabled: true,
    conditions: [
      {
        field: 'custodyMethod',
        operator: 'equals',
        value: 'hot_wallet'
      },
      {
        field: 'insuranceCoverage',
        operator: 'less_than',
        value: 100
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'high',
          message: 'Inadequate asset safeguarding detected'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['MICA', 'asset_protection', 'custody']
    }
  },

  // GDPR Rules
  {
    id: 'GDPR-001',
    name: 'Personal Data Breach',
    description: 'Detects unauthorized access to personal data',
    framework: 'GDPR',
    category: 'Data Protection',
    severity: 'critical',
    enabled: true,
    conditions: [
      {
        field: 'dataType',
        operator: 'contains',
        value: 'personal_data'
      },
      {
        field: 'authorized',
        operator: 'equals',
        value: false
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'critical',
          message: 'Personal data breach detected'
        }
      },
      {
        type: 'escalate',
        parameters: {
          department: 'legal',
          timeframe: '72h'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['GDPR', 'data_protection', 'breach_notification']
    }
  },
  {
    id: 'GDPR-002',
    name: 'Missing Consent',
    description: 'Flags processing of personal data without valid consent',
    framework: 'GDPR',
    category: 'Consent Management',
    severity: 'high',
    enabled: true,
    conditions: [
      {
        field: 'processingActivity',
        operator: 'exists',
        logicOperator: 'AND'
      },
      {
        field: 'consentGiven',
        operator: 'equals',
        value: false
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'high',
          message: 'Personal data processed without valid consent'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['GDPR', 'consent', 'data_processing']
    }
  },

  // DORA Rules
  {
    id: 'DORA-001',
    name: 'ICT Incident Detection',
    description: 'Detects significant ICT incidents requiring DORA reporting',
    framework: 'DORA',
    category: 'Incident Management',
    severity: 'high',
    enabled: true,
    conditions: [
      {
        field: 'incidentType',
        operator: 'in',
        value: ['cyber_attack', 'system_failure', 'data_breach']
      },
      {
        field: 'impactLevel',
        operator: 'greater_than',
        value: 3
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'high',
          message: 'Significant ICT incident detected'
        }
      },
      {
        type: 'escalate',
        parameters: {
          department: 'incident_response',
          timeframe: '4h'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['DORA', 'ict_incident', 'incident_response']
    }
  },
  {
    id: 'DORA-002',
    name: 'Third-Party Risk Alert',
    description: 'Flags high-risk third-party ICT providers',
    framework: 'DORA',
    category: 'Third-Party Risk',
    severity: 'medium',
    enabled: true,
    conditions: [
      {
        field: 'providerRiskLevel',
        operator: 'greater_than',
        value: 4
      }
    ],
    actions: [
      {
        type: 'alert',
        parameters: {
          severity: 'medium',
          message: 'High-risk third-party ICT provider identified'
        }
      }
    ],
    metadata: {
      version: '1.0',
      createdBy: 'system',
      createdAt: new Date(),
      lastModified: new Date(),
      tags: ['DORA', 'third_party_risk', 'ict_provider']
    }
  }
];

export class RulesRepository {
  private rules: Map<string, ComplianceRule> = new Map();

  constructor() {
    // Initialize with predefined rules
    for (const rule of PREDEFINED_RULES) {
      this.rules.set(rule.id, rule);
    }
  }

  getRule(id: string): ComplianceRule | undefined {
    return this.rules.get(id);
  }

  getAllRules(): ComplianceRule[] {
    return Array.from(this.rules.values());
  }

  getRulesByFramework(framework: string): ComplianceRule[] {
    return this.getAllRules().filter(rule => rule.framework === framework);
  }

  getEnabledRules(): ComplianceRule[] {
    return this.getAllRules().filter(rule => rule.enabled);
  }

  addRule(rule: ComplianceRule): void {
    this.rules.set(rule.id, rule);
  }

  updateRule(id: string, updates: Partial<ComplianceRule>): boolean {
    const rule = this.rules.get(id);
    if (!rule) return false;

    const updated = {
      ...rule,
      ...updates,
      metadata: {
        ...rule.metadata,
        lastModified: new Date(),
      },
    };

    this.rules.set(id, updated);
    return true;
  }

  deleteRule(id: string): boolean {
    return this.rules.delete(id);
  }

  searchRules(criteria: {
    framework?: string;
    category?: string;
    severity?: string;
    enabled?: boolean;
    tags?: string[];
  }): ComplianceRule[] {
    let results = this.getAllRules();

    if (criteria.framework) {
      results = results.filter(rule => rule.framework === criteria.framework);
    }
    if (criteria.category) {
      results = results.filter(rule => rule.category === criteria.category);
    }
    if (criteria.severity) {
      results = results.filter(rule => rule.severity === criteria.severity);
    }
    if (criteria.enabled !== undefined) {
      results = results.filter(rule => rule.enabled === criteria.enabled);
    }
    if (criteria.tags && criteria.tags.length > 0) {
      results = results.filter(rule =>
        criteria.tags!.some(tag => rule.metadata.tags.includes(tag))
      );
    }

    return results;
  }
}