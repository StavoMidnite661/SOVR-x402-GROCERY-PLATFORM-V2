/**
 * Core types and interfaces for POS system adapters
 */

export interface PosAdapter {
  initialize(config: PosConfig): Promise<void>;
  processPayment(paymentRequest: PaymentRequest): Promise<PaymentResponse>;
  refundTransaction(transactionId: string, amount: number): Promise<RefundResponse>;
  getTransactionStatus(transactionId: string): Promise<TransactionStatus>;
  handleHardwareEvent(event: HardwareEvent): Promise<void>;
  isOnline(): boolean;
  getSupportedPaymentMethods(): PaymentMethod[];
  validateCompliance(transaction: Transaction): ComplianceResult;
}

export interface PosConfig {
  systemType: 'square' | 'toast' | 'clover' | 'traditional';
  apiKey: string;
  apiSecret: string;
  merchantId: string;
  locationId?: string;
  environment: 'sandbox' | 'production';
  webhookUrl?: string;
  hardwareConfig?: HardwareConfig;
  complianceSettings?: ComplianceSettings;
}

export interface HardwareConfig {
  cardReader: CardReaderConfig;
  receiptPrinter?: ReceiptPrinterConfig;
  cashDrawer?: CashDrawerConfig;
  barcodeScanner?: BarcodeScannerConfig;
}

export interface CardReaderConfig {
  type: 'contactless' | 'chip' | 'swipe' | 'all';
  protocol: 'EMV' | 'NFC' | 'magstripe';
  deviceId: string;
  baudRate?: number;
  timeout: number;
}

export interface ReceiptPrinterConfig {
  type: 'thermal' | 'impact' | 'digital';
  width: number;
  devicePath: string;
  charactersPerLine: number;
}

export interface CashDrawerConfig {
  devicePath: string;
  triggerOnSale: boolean;
}

export interface BarcodeScannerConfig {
  devicePath: string;
  autoFocus: boolean;
}

export interface PaymentRequest {
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  transactionId: string;
  customerInfo?: CustomerInfo;
  metadata?: Record<string, any>;
  tipAmount?: number;
  taxAmount?: number;
  items?: OrderItem[];
  offlineTransaction?: boolean;
  forceOnline?: boolean;
}

export interface PaymentResponse {
  success: boolean;
  transactionId: string;
  paymentId: string;
  status: TransactionStatus;
  amount: number;
  fees: number;
  netAmount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  timestamp: Date;
  receipt?: Receipt;
  error?: PaymentError;
  verificationCode?: string;
  settlementDate?: Date;
}

export interface RefundRequest {
  originalTransactionId: string;
  refundAmount: number;
  reason: string;
  refundId: string;
}

export interface RefundResponse {
  success: boolean;
  refundId: string;
  originalTransactionId: string;
  refundAmount: number;
  status: 'pending' | 'completed' | 'failed' | 'cancelled';
  timestamp: Date;
  error?: PaymentError;
}

export interface TransactionStatus {
  transactionId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled' | 'refunded';
  amount: number;
  currency: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface PaymentMethod {
  type: 'card' | 'cash' | 'digital_wallet' | 'mobile_payment' | 'gift_card';
  subtype?: string;
  card?: CardInfo;
  digitalWallet?: DigitalWalletInfo;
  giftCard?: GiftCardInfo;
}

export interface CardInfo {
  lastFourDigits: string;
  cardType: 'visa' | 'mastercard' | 'amex' | 'discover' | 'other';
  expiryMonth?: number;
  expiryYear?: number;
  cardholderName?: string;
  avsResult?: AVSResult;
  cvvResult?: CVVResult;
}

export interface DigitalWalletInfo {
  provider: 'apple_pay' | 'google_pay' | 'samsung_pay' | 'other';
  token: string;
  expirationMonth?: number;
  expirationYear?: number;
}

export interface GiftCardInfo {
  cardNumber: string;
  balance?: number;
  currency: string;
}

export interface CustomerInfo {
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  address?: Address;
  loyaltyId?: string;
}

export interface Address {
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
}

export interface OrderItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  taxRate?: number;
  modifiers?: OrderModifier[];
}

export interface OrderModifier {
  id: string;
  name: string;
  price: number;
}

export interface Receipt {
  receiptId: string;
  transactionId: string;
  merchantInfo: MerchantInfo;
  customerInfo?: CustomerInfo;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  tip: number;
  total: number;
  paymentMethod: PaymentMethod;
  timestamp: Date;
  digitalSignature?: string;
}

export interface MerchantInfo {
  name: string;
  address: Address;
  phone: string;
  taxId: string;
  merchantId: string;
  locationId?: string;
}

export interface HardwareEvent {
  type: 'card_inserted' | 'card_removed' | 'payment_completed' | 'error' | 'offline_mode';
  deviceId: string;
  timestamp: Date;
  data?: any;
}

export interface PaymentError {
  code: string;
  message: string;
  details?: Record<string, any>;
  retryable: boolean;
  suggestedAction?: string;
}

export interface ComplianceSettings {
  enablePCICompliance: boolean;
  enableFraudDetection: boolean;
  enableAMLChecks: boolean;
  enableAVSValidation: boolean;
  maxTransactionAmount?: number;
  allowedCardTypes?: string[];
  restrictedCountries?: string[];
}

export interface ComplianceResult {
  passed: boolean;
  checks: ComplianceCheck[];
  riskScore: number;
  recommendations?: string[];
}

export interface ComplianceCheck {
  name: string;
  passed: boolean;
  message: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
}

export interface Transaction {
  id: string;
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  customerInfo?: CustomerInfo;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface AVSResult {
  streetMatch: 'match' | 'no_match' | 'unsupported';
  zipMatch: 'match' | 'no_match' | 'unsupported';
}

export interface CVVResult {
  match: boolean;
  present: boolean;
}

// Webhook types
export interface WebhookEvent {
  id: string;
  type: WebhookEventType;
  merchantId: string;
  locationId?: string;
  timestamp: Date;
  data: any;
}

export type WebhookEventType = 
  | 'payment.created'
  | 'payment.updated'
  | 'payment.refunded'
  | 'payment.cancelled'
  | 'order.created'
  | 'order.updated'
  | 'order.completed'
  | 'device.status'
  | 'inventory.updated'
  | 'customer.created'
  | 'customer.updated';

// Settlement types
export interface SettlementInfo {
  batchId: string;
  merchantId: string;
  locationId?: string;
  transactions: string[];
  totalAmount: number;
  totalFees: number;
  netAmount: number;
  currency: string;
  submittedAt: Date;
  expectedSettlementDate: Date;
  status: 'pending' | 'submitted' | 'settled' | 'failed';
}

// Offline transaction types
export interface OfflineTransaction extends Transaction {
  offlineId: string;
  syncStatus: 'pending' | 'synced' | 'failed';
  retryCount: number;
  lastRetryAt?: Date;
  isHighRisk: boolean;
}

// Configuration validation
export interface ConfigValidation {
  valid: boolean;
  errors: ConfigValidationError[];
  warnings: ConfigValidationWarning[];
}

export interface ConfigValidationError {
  field: string;
  message: string;
  code: string;
}

export interface ConfigValidationWarning {
  field: string;
  message: string;
  suggestion?: string;
}