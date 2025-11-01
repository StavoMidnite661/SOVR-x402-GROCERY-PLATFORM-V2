export interface ComplianceFrameworkConfig {
  name: string;
  version: string;
  description: string;
  requirements: string[];
  controls: ComplianceControl[];
  reportingTemplates: string[];
}

export interface ComplianceControl {
  id: string;
  name: string;
  description: string;
  category: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  automated: boolean;
  required: boolean;
  validationRules: ValidationRule[];
}

export interface ValidationRule {
  field: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'not_contains' | 'greater_than' | 'less_than' | 'regex';
  value: any;
  message: string;
}

export const COMPLIANCE_FRAMEWORKS: Record<string, ComplianceFrameworkConfig> = {
  PCI_DSS: {
    name: 'Payment Card Industry Data Security Standard',
    version: '4.0.1',
    description: 'Information security standard for organizations that handle branded credit cards',
    requirements: [
      'Install and maintain a firewall configuration to protect cardholder data',
      'Do not use vendor-supplied defaults for system passwords and other security parameters',
      'Protect stored cardholder data',
      'Encrypt transmission of cardholder data across open, public networks',
      'Protect all systems against malware and regularly update anti-virus software',
      'Develop and maintain secure systems and applications',
      'Restrict access to cardholder data by business need to know',
      'Identify and authenticate access to system components',
      'Restrict physical access to cardholder data',
      'Track and monitor all access to network resources and cardholder data',
      'Regularly test security systems and processes',
      'Maintain a policy that addresses information security for all personnel'
    ],
    controls: [
      {
        id: 'PCI-DSS-1.1',
        name: 'Firewall Configuration',
        description: 'Establish firewall configuration standards',
        category: 'Network Security',
        severity: 'high',
        automated: true,
        required: true,
        validationRules: [
          {
            field: 'firewallRules',
            operator: 'not_contains',
            value: 'any',
            message: 'Firewall rules must not allow any access by default'
          }
        ]
      }
    ],
    reportingTemplates: ['PCI_SAQ_A.xml', 'PCI_SAQ_D.xml']
  },
  
  AML: {
    name: 'Anti-Money Laundering',
    version: '2024',
    description: 'Regulations to prevent money laundering and terrorist financing',
    requirements: [
      'Customer Due Diligence (CDD)',
      'Know Your Customer (KYC)',
      'Suspicious Activity Reporting',
      'Transaction Monitoring',
      'Record Keeping',
      'Staff Training'
    ],
    controls: [
      {
        id: 'AML-001',
        name: 'Customer Verification',
        description: 'Verify customer identity before establishing relationship',
        category: 'Customer Due Diligence',
        severity: 'critical',
        automated: false,
        required: true,
        validationRules: [
          {
            field: 'customerVerification',
            operator: 'equals',
            value: true,
            message: 'Customer identity must be verified'
          }
        ]
      }
    ],
    reportingTemplates: ['SAR.xml', 'CTR.xml', 'Annual_AML_Report.json']
  },

  SOX: {
    name: 'Sarbanes-Oxley Act',
    version: '2002',
    description: 'Federal law that established strict reforms to improve financial disclosures',
    requirements: [
      'Internal Control Assessment',
      'Financial Reporting Controls',
      'Audit Committee Requirements',
      'CEO/CFO Certification',
      ' Whistleblower Protection',
      'Document Retention'
    ],
    controls: [
      {
        id: 'SOX-404',
        name: 'Internal Control Assessment',
        description: 'Assess internal control over financial reporting',
        category: 'Internal Controls',
        severity: 'critical',
        automated: true,
        required: true,
        validationRules: [
          {
            field: 'internalControls',
            operator: 'not_equals',
            value: null,
            message: 'Internal controls must be documented and assessed'
          }
        ]
      }
    ],
    reportingTemplates: ['SOX_404_Assessment.xml', 'Management_Assertion.json']
  },

  MICA: {
    name: 'Markets in Crypto-Assets Regulation',
    version: '2023',
    description: 'EU regulation for crypto-assets and related services',
    requirements: [
      'Authorization and Registration',
      'Operational Resilience',
      'Safeguarding of Client Assets',
      'Transparency and Disclosure',
      'AML/CFT Compliance',
      'Risk Management'
    ],
    controls: [
      {
        id: 'MICA-001',
        name: 'Authorization Compliance',
        description: 'Maintain proper authorization to operate',
        category: 'Regulatory Compliance',
        severity: 'critical',
        automated: false,
        required: true,
        validationRules: [
          {
            field: 'authorization',
            operator: 'not_equals',
            value: null,
            message: 'Valid authorization must be maintained'
          }
        ]
      }
    ],
    reportingTemplates: ['Authorization_Report.xml', 'AML_Report.json']
  },

  GDPR: {
    name: 'General Data Protection Regulation',
    version: '2018',
    description: 'EU regulation on data protection and privacy',
    requirements: [
      'Data Protection by Design',
      'Consent Management',
      'Data Subject Rights',
      'Privacy Impact Assessments',
      'Data Breach Notification',
      'Data Protection Officer'
    ],
    controls: [
      {
        id: 'GDPR-001',
        name: 'Consent Management',
        description: 'Obtain and manage valid consent for data processing',
        category: 'Consent Management',
        severity: 'high',
        automated: true,
        required: true,
        validationRules: [
          {
            field: 'consentGiven',
            operator: 'equals',
            value: true,
            message: 'Valid consent must be obtained before data processing'
          }
        ]
      }
    ],
    reportingTemplates: ['DPA_Report.xml', 'Breach_Notification.json']
  },

  DORA: {
    name: 'Digital Operational Resilience Act',
    version: '2025',
    description: 'EU regulation on digital operational resilience for financial sector',
    requirements: [
      'ICT Risk Management',
      'Incident Reporting',
      'Digital Resilience Testing',
      'Third-Party Risk Management',
      'Business Continuity',
      'Cyber Threat Intelligence'
    ],
    controls: [
      {
        id: 'DORA-001',
        name: 'ICT Risk Framework',
        description: 'Establish comprehensive ICT risk management framework',
        category: 'Risk Management',
        severity: 'critical',
        automated: true,
        required: true,
        validationRules: [
          {
            field: 'ictRiskFramework',
            operator: 'not_equals',
            value: null,
            message: 'ICT risk management framework must be established'
          }
        ]
      }
    ],
    reportingTemplates: ['ICT_Risk_Report.xml', 'Incident_Report.json']
  }
};