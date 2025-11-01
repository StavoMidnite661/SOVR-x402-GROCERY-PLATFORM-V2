/**
 * Core type definitions for the Compliance Service
 */

// Core User and Identity Types
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  dateOfBirth?: Date;
  nationality: string;
  phoneNumber?: string;
  address?: Address;
  occupation?: string;
  employer?: string;
  status: UserStatus;
  kycStatus: KYCStatus;
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt?: Date;
}

export interface Address {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface CompanyInfo {
  name: string;
  registrationNumber: string;
  countryOfIncorporation: string;
  businessType: string;
  directors: Director[];
  beneficialOwners: BeneficialOwner[];
  status: UserStatus;
}

// Transaction Types
export interface Transaction {
  id: string;
  userId: string;
  amount: number;
  currency: string;
  type: TransactionType;
  status: TransactionStatus;
  timestamp: Date;
  description?: string;
  merchantId?: string;
  merchantCategoryCode?: string;
  location?: Location;
  ipAddress?: string;
  deviceId?: string;
  metadata: Record<string, any>;
  riskScore: number;
  complianceChecks: ComplianceCheckResult[];
  flags: TransactionFlag[];
  isCrossBorder: boolean;
  beneficiaryCountry?: string;
  beneficiaryDetails?: BeneficiaryDetails;
}

export interface BeneficiaryDetails {
  name: string;
  accountNumber: string;
  bankName: string;
  bankCode?: string;
  swiftCode?: string;
  country: string;
  purpose: string;
}

export interface Location {
  latitude?: number;
  longitude?: number;
  city?: string;
  country?: string;
}

// Compliance Framework Types
export interface ComplianceCheck {
  id: string;
  transactionId: string;
  checkType: ComplianceCheckType;
  status: ComplianceStatus;
  performedAt: Date;
  result: ComplianceCheckResult;
  nextAction?: string;
}

export interface ComplianceCheckResult {
  passed: boolean;
  riskLevel: RiskLevel;
  score: number;
  details: string[];
  violations: ComplianceViolation[];
  recommendations: string[];
  nextReviewDate?: Date;
}

export interface ComplianceViolation {
  type: ViolationType;
  severity: ViolationSeverity;
  description: string;
  regulation: string;
  requiredAction: string;
  deadline?: Date;
  resolved: boolean;
  resolvedAt?: Date;
}

// AML/KYC Types
export interface KYCDocument {
  id: string;
  userId: string;
  documentType: DocumentType;
  documentNumber: string;
  issueDate?: Date;
  expiryDate?: Date;
  issuingCountry: string;
  filePath: string;
  status: DocumentStatus;
  verifiedAt?: Date;
  verifiedBy?: string;
  rejectionReason?: string;
}

export interface AMLCheck {
  id: string;
  userId: string;
  checkType: AMLCheckType;
  status: AMLCheckStatus;
  performedAt: Date;
  source: string;
  findings: AMLFinding[];
  riskRating: RiskLevel;
  nextReviewDate: Date;
}

export interface AMLFinding {
  type: FindingType;
  description: string;
  source: string;
  confidence: number;
  verified: boolean;
}

// Sanctions Types
export interface SanctionsScreening {
  id: string;
  subjectType: SubjectType;
  subjectId: string;
  status: ScreeningStatus;
  screenedAt: Date;
  results: SanctionsResult[];
  riskLevel: RiskLevel;
  nextScreeningDate: Date;
}

export interface SanctionsResult {
  listType: SanctionsListType;
  listName: string;
  matchType: MatchType;
  matchScore: number;
  details: Record<string, any>;
  active: boolean;
}

// FinCEN Types
export interface FinCENReport {
  id: string;
  type: FinCENReportType;
  status: ReportStatus;
  filedAt?: Date;
  submittedBy: string;
  reviewedBy?: string;
  reviewCompletedAt?: Date;
  data: FinCENReportData;
  xmlContent: string;
  confirmationNumber?: string;
}

// FCA Types
export interface FCAReport {
  id: string;
  type: FCAReportType;
  reportingPeriod: DateRange;
  status: ReportStatus;
  data: FCAReportData;
  submittedAt?: Date;
  confirmationNumber?: string;
  amendments?: FCAAmendment[];
}

export interface FCAAmendment {
  field: string;
  originalValue: string;
  newValue: string;
  reason: string;
  changedAt: Date;
}

// Audit Trail Types
export interface AuditLog {
  id: string;
  timestamp: Date;
  userId?: string;
  action: AuditAction;
  resource: string;
  resourceId?: string;
  details: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  result: AuditResult;
  complianceImpact: ComplianceImpact;
}

export interface ComplianceImpact {
  frameworks: ComplianceFramework[];
  severity: ViolationSeverity;
  remediation: string[];
  relatedViolations: string[];
}

// Risk Scoring Types
export interface RiskScore {
  entityId: string;
  entityType: EntityType;
  score: number;
  level: RiskLevel;
  factors: RiskFactor[];
  calculatedAt: Date;
  confidence: number;
  historicalTrend: RiskTrend[];
  nextAssessmentDate: Date;
}

export interface RiskFactor {
  type: FactorType;
  weight: number;
  score: number;
  details: string;
  trend: TrendDirection;
}

export interface RiskTrend {
  date: Date;
  score: number;
  events: string[];
}

// Cross-Border Compliance Types
export interface CrossBorderTransaction {
  id: string;
  transactionId: string;
  originCountry: string;
  destinationCountry: string;
  currency: string;
  amount: number;
  exchangeRate?: number;
  complianceChecks: CrossBorderComplianceCheck[];
  regulatoryApprovals: RegulatoryApproval[];
  documentation: CrossBorderDocument[];
}

// Enums
export enum UserStatus {
  ACTIVE = 'active',
  SUSPENDED = 'suspended',
  CLOSED = 'closed',
  PENDING_VERIFICATION = 'pending_verification'
}

export enum KYCStatus {
  NOT_STARTED = 'not_started',
  IN_PROGRESS = 'in_progress',
  PENDING_REVIEW = 'pending_review',
  VERIFIED = 'verified',
  REJECTED = 'rejected',
  EXPIRED = 'expired'
}

export enum TransactionType {
  DEPOSIT = 'deposit',
  WITHDRAWAL = 'withdrawal',
  TRANSFER = 'transfer',
  PAYMENT = 'payment',
  EXCHANGE = 'exchange'
}

export enum TransactionStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  BLOCKED = 'blocked'
}

export enum ComplianceCheckType {
  PCI_DSS = 'pci_dss',
  AML = 'aml',
  KYC = 'kyc',
  SANCTIONS = 'sanctions',
  TRANSACTION_MONITORING = 'transaction_monitoring',
  CROSS_BORDER = 'cross_border',
  TRAVEL_RULE = 'travel_rule',
  FCA = 'fca'
}

export enum ComplianceStatus {
  PASSED = 'passed',
  FAILED = 'failed',
  PENDING = 'pending',
  REQUIRES_REVIEW = 'requires_review',
  BLOCKED = 'blocked'
}

export enum RiskLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

export enum ViolationType {
  PCI_VIOLATION = 'pci_violation',
  AML_VIOLATION = 'aml_violation',
  KYC_VIOLATION = 'kyc_violation',
  SANCTIONS_VIOLATION = 'sanctions_violation',
  REGULATORY_BREACH = 'regulatory_breach'
}

export enum ViolationSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

export enum DocumentType {
  PASSPORT = 'passport',
  DRIVERS_LICENSE = 'drivers_license',
  NATIONAL_ID = 'national_id',
  PROOF_OF_ADDRESS = 'proof_of_address',
  BANK_STATEMENT = 'bank_statement',
  COMPANY_REGISTRATION = 'company_registration'
}

export enum DocumentStatus {
  UPLOADED = 'uploaded',
  PROCESSING = 'processing',
  VERIFIED = 'verified',
  REJECTED = 'rejected',
  EXPIRED = 'expired'
}

export enum AMLCheckType {
  PEP = 'pep',
  SANCTIONS = 'sanctions',
  ADVERSE_MEDIA = 'adverse_media',
  WATCHLIST = 'watchlist',
  NEGATIVE_NEWS = 'negative_news'
}

export enum AMLCheckStatus {
  COMPLETED = 'completed',
  IN_PROGRESS = 'in_progress',
  FAILED = 'failed',
  REQUIRES_REVIEW = 'requires_review'
}

export enum FindingType {
  MATCH = 'match',
  POTENTIAL_MATCH = 'potential_match',
  FALSE_POSITIVE = 'false_positive',
  REVIEW_REQUIRED = 'review_required'
}

export enum SubjectType {
  INDIVIDUAL = 'individual',
  COMPANY = 'company',
  ACCOUNT = 'account',
  TRANSACTION = 'transaction'
}

export enum ScreeningStatus {
  CLEAN = 'clean',
  MATCH = 'match',
  POTENTIAL_MATCH = 'potential_match',
  REVIEW_REQUIRED = 'review_required'
}

export enum SanctionsListType {
  OFAC = 'ofac',
  UN = 'un',
  EU = 'eu',
  UK = 'uk',
  OTHER = 'other'
}

export enum MatchType {
  EXACT = 'exact',
  HIGH_SIMILARITY = 'high_similarity',
  MEDIUM_SIMILARITY = 'medium_similarity',
  LOW_SIMILARITY = 'low_similarity'
}

export enum FinCENReportType {
  CTR = 'ctr',
  SAR = 'sar',
  DOEP = 'doep',
  FBAR = 'fbar'
}

export enum FCAReportType {
  CONFIRMATION = 'confirmation',
  AUDIT = 'audit',
  MONITORING = 'monitoring',
  THREAT_INTELLIGENCE = 'threat_intelligence'
}

export enum ReportStatus {
  DRAFT = 'draft',
  SUBMITTED = 'submitted',
  UNDER_REVIEW = 'under_review',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  AMENDED = 'amended'
}

export enum AuditAction {
  CREATE = 'create',
  READ = 'read',
  UPDATE = 'update',
  DELETE = 'delete',
  LOGIN = 'login',
  LOGOUT = 'logout',
  TRANSFER = 'transfer',
  BLOCK = 'block',
  UNBLOCK = 'unblock',
  EXPORT = 'export',
  IMPORT = 'import'
}

export enum AuditResult {
  SUCCESS = 'success',
  FAILURE = 'failure',
  PARTIAL = 'partial',
  BLOCKED = 'blocked'
}

export enum ComplianceFramework {
  PCI_DSS = 'pci_dss',
  AML = 'aml',
  KYC = 'kyc',
  FINCEN = 'fincen',
  FCA = 'fca',
  SOX = 'sox',
  GDPR = 'gdpr',
  PSD2 = 'psd2'
}

export enum EntityType {
  USER = 'user',
  COMPANY = 'company',
  TRANSACTION = 'transaction',
  ACCOUNT = 'account'
}

export enum FactorType {
  BEHAVIORAL = 'behavioral',
  GEOGRAPHIC = 'geographic',
  TRANSACTIONAL = 'transactional',
  HISTORICAL = 'historical',
  EXTERNAL = 'external'
}

export enum TrendDirection {
  INCREASING = 'increasing',
  DECREASING = 'decreasing',
  STABLE = 'stable',
  VOLATILE = 'volatile'
}

export interface DateRange {
  startDate: Date;
  endDate: Date;
}

export interface Director {
  firstName: string;
  lastName: string;
  dateOfBirth: Date;
  nationality: string;
  position: string;
  ownershipPercentage: number;
}

export interface BeneficialOwner {
  firstName: string;
  lastName: string;
  dateOfBirth: Date;
  nationality: string;
  ownershipPercentage: number;
  controlPercentage: number;
}

export interface TransactionFlag {
  type: string;
  description: string;
  severity: ViolationSeverity;
  timestamp: Date;
}

export interface CrossBorderComplianceCheck {
  jurisdiction: string;
  checkType: string;
  status: ComplianceStatus;
  requirements: string[];
  status: ComplianceStatus;
}

export interface RegulatoryApproval {
  authority: string;
  reference: string;
  status: string;
  approvedAt: Date;
  expiryDate?: Date;
}

export interface CrossBorderDocument {
  type: string;
  filePath: string;
  uploadedAt: Date;
  validated: boolean;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiError;
  metadata: ResponseMetadata;
}

export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, any>;
  timestamp: Date;
}

export interface ResponseMetadata {
  timestamp: Date;
  requestId: string;
  processingTime: number;
  version: string;
}

// Configuration Types
export interface ComplianceConfig {
  thresholds: ThresholdConfig;
  frameworks: FrameworkConfig[];
  integrations: IntegrationConfig;
  audit: AuditConfig;
}

export interface ThresholdConfig {
  highRisk: number;
  mediumRisk: number;
  dailyLimit: number;
  weeklyLimit: number;
  monthlyLimit: number;
  transactionLimit: number;
}

export interface FrameworkConfig {
  name: ComplianceFramework;
  enabled: boolean;
  version: string;
  lastUpdated: Date;
  requirements: string[];
}

export interface IntegrationConfig {
  aml: AMLIntegrationConfig;
  sanctions: SanctionsIntegrationConfig;
  reporting: ReportingIntegrationConfig;
}

export interface AMLIntegrationConfig {
  apiUrl: string;
  apiKey: string;
  timeout: number;
  retries: number;
}

export interface SanctionsIntegrationConfig {
  apiUrl: string;
  apiKey: string;
  lists: string[];
  updateFrequency: string;
}

export interface ReportingIntegrationConfig {
  fincen: FINTECHReportingConfig;
  fca: FCAReportingConfig;
  other: string[];
}

export interface FINTECHReportingConfig {
  endpoint: string;
  apiKey: string;
  format: string;
}

export interface FCAReportingConfig {
  endpoint: string;
  apiKey: string;
  submissionFrequency: string;
}

export interface AuditConfig {
  enabled: boolean;
  level: string;
  retention: number;
  encryption: boolean;
  storage: StorageConfig;
}

export interface StorageConfig {
  type: 'local' | 'cloud' | 'database';
  path?: string;
  connectionString?: string;
}
