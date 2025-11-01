/**
 * Webhook Handler Utilities
 * Common webhook processing and validation
 */

import { SecurityUtils } from './security';
import {
  WebhookEvent,
  WebhookEventType,
  PaymentResponse,
  RefundResponse,
  ChargebackInfo,
  AccountInfo
} from '../types';

export interface WebhookHandlerConfig {
  secretKey: string;
  algorithm: string;
  timeout: number;
  maxRetries: number;
  replayWindow: number; // seconds
}

export class WebhookValidator {
  private config: WebhookHandlerConfig;

  constructor(config: WebhookHandlerConfig) {
    this.config = config;
  }

  /**
   * Validate webhook signature
   */
  validateSignature(payload: string, signature: string): boolean {
    try {
      return SecurityUtils.verifyHMAC(payload, signature, this.config.secretKey, this.config.algorithm);
    } catch (error) {
      console.error('Webhook signature validation failed:', error);
      return false;
    }
  }

  /**
   * Validate webhook timestamp
   */
  validateTimestamp(timestamp: string): boolean {
    const now = Math.floor(Date.now() / 1000);
    const webhookTime = parseInt(timestamp, 10);
    
    // Check if timestamp is within the replay window
    return Math.abs(now - webhookTime) <= this.config.replayWindow;
  }

  /**
   * Validate webhook structure
   */
  validateStructure(payload: any): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!payload.id) {
      errors.push('Missing webhook ID');
    }

    if (!payload.type) {
      errors.push('Missing webhook type');
    }

    if (!payload.data) {
      errors.push('Missing webhook data');
    }

    if (payload.type && !this.isValidEventType(payload.type)) {
      errors.push(`Invalid webhook type: ${payload.type}`);
    }

    if (!payload.created) {
      errors.push('Missing webhook creation timestamp');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  private isValidEventType(type: string): boolean {
    const validTypes = Object.values(WebhookEventType);
    return validTypes.includes(type as WebhookEventType);
  }
}

export class WebhookEventBuilder {
  /**
   * Build standardized webhook event
   */
  static buildEvent(rawEvent: any, gatewayName: string): WebhookEvent {
    return {
      id: rawEvent.id || this.generateEventId(),
      type: this.mapEventType(rawEvent.type, gatewayName),
      data: rawEvent.data,
      createdAt: new Date(rawEvent.created),
      processed: false
    };
  }

  /**
   * Build payment succeeded event
   */
  static buildPaymentSucceeded(paymentData: any, gatewayName: string): WebhookEvent {
    return {
      id: this.generateEventId(),
      type: WebhookEventType.PAYMENT_SUCCEEDED,
      data: {
        paymentId: paymentData.id,
        amount: paymentData.amount,
        currency: paymentData.currency,
        customerId: paymentData.customerId,
        metadata: paymentData.metadata,
        gateway: gatewayName
      },
      createdAt: new Date(),
      processed: false
    };
  }

  /**
   * Build payment failed event
   */
  static buildPaymentFailed(paymentData: any, error: any, gatewayName: string): WebhookEvent {
    return {
      id: this.generateEventId(),
      type: WebhookEventType.PAYMENT_FAILED,
      data: {
        paymentId: paymentData.id,
        amount: paymentData.amount,
        currency: paymentData.currency,
        customerId: paymentData.customerId,
        error: {
          code: error.code,
          message: error.message,
          details: error.details
        },
        gateway: gatewayName
      },
      createdAt: new Date(),
      processed: false
    };
  }

  /**
   * Build refund succeeded event
   */
  static buildRefundSucceeded(refundData: any, originalPayment: any, gatewayName: string): WebhookEvent {
    return {
      id: this.generateEventId(),
      type: WebhookEventType.REFUND_SUCCEEDED,
      data: {
        refundId: refundData.id,
        paymentId: refundData.paymentId,
        originalPaymentId: originalPayment.id,
        amount: refundData.amount,
        currency: refundData.currency,
        gateway: gatewayName
      },
      createdAt: new Date(),
      processed: false
    };
  }

  /**
   * Build chargeback opened event
   */
  static buildChargebackOpened(chargebackData: any, gatewayName: string): WebhookEvent {
    return {
      id: this.generateEventId(),
      type: WebhookEventType.CHARGEBACK_OPENED,
      data: {
        chargebackId: chargebackData.id,
        paymentId: chargebackData.paymentId,
        amount: chargebackData.amount,
        currency: chargebackData.currency,
        reason: chargebackData.reason,
        status: chargebackData.status,
        gateway: gatewayName
      },
      createdAt: new Date(),
      processed: false
    };
  }

  /**
   * Build account updated event
   */
  static buildAccountUpdated(accountData: any, gatewayName: string): WebhookEvent {
    return {
      id: this.generateEventId(),
      type: WebhookEventType.ACCOUNT_UPDATED,
      data: {
        accountId: accountData.id,
        status: accountData.status,
        capabilities: accountData.capabilities,
        requirements: accountData.requirements,
        gateway: gatewayName
      },
      createdAt: new Date(),
      processed: false
    };
  }

  private static generateEventId(): string {
    return `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private static mapEventType(gatewayType: string, gatewayName: string): WebhookEventType {
    // Map gateway-specific event types to standardized types
    const typeMap: Record<string, WebhookEventType> = {
      'payment_intent.succeeded': WebhookEventType.PAYMENT_SUCCEEDED,
      'payment_intent.payment_failed': WebhookEventType.PAYMENT_FAILED,
      'charge.dispute.created': WebhookEventType.CHARGEBACK_OPENED,
      'account.updated': WebhookEventType.ACCOUNT_UPDATED,
      'PAYMENT.CAPTURE.COMPLETED': WebhookEventType.PAYMENT_SUCCEEDED,
      'PAYMENT.CAPTURE.DENIED': WebhookEventType.PAYMENT_FAILED,
      'DISPUTE.CREATED': WebhookEventType.CHARGEBACK_OPENED
    };

    return typeMap[gatewayType] || WebhookEventType.PAYMENT_SUCCEEDED;
  }
}

export class WebhookProcessor {
  private validator: WebhookValidator;
  private eventStore: Map<string, WebhookEvent> = new Map();
  private processedEvents: Set<string> = new Set();
  private maxEventRetention: number = 30 * 24 * 60 * 60 * 1000; // 30 days

  constructor(config: WebhookHandlerConfig) {
    this.validator = new WebhookValidator(config);
  }

  /**
   * Process incoming webhook
   */
  async processWebhook(
    payload: string,
    signature: string,
    timestamp: string,
    gatewayName: string
  ): Promise<WebhookEvent[]> {
    try {
      // Validate webhook
      const validation = this.validateIncomingWebhook(payload, signature, timestamp);
      if (!validation.valid) {
        throw new Error(`Webhook validation failed: ${validation.errors.join(', ')}`);
      }

      // Parse payload
      const parsedPayload = JSON.parse(payload);

      // Build standardized events
      const events: WebhookEvent[] = [];
      
      if (Array.isArray(parsedPayload)) {
        // Multiple events
        for (const event of parsedPayload) {
          const standardizedEvent = WebhookEventBuilder.buildEvent(event, gatewayName);
          events.push(await this.storeAndValidateEvent(standardizedEvent));
        }
      } else {
        // Single event
        const standardizedEvent = WebhookEventBuilder.buildEvent(parsedPayload, gatewayName);
        events.push(await this.storeAndValidateEvent(standardizedEvent));
      }

      return events;
    } catch (error) {
      console.error('Webhook processing failed:', error);
      throw error;
    }
  }

  /**
   * Process specific webhook event type
   */
  async processEvent(event: WebhookEvent): Promise<void> {
    if (this.processedEvents.has(event.id)) {
      console.log(`Event ${event.id} already processed`);
      return;
    }

    try {
      switch (event.type) {
        case WebhookEventType.PAYMENT_SUCCEEDED:
          await this.handlePaymentSucceeded(event);
          break;
        case WebhookEventType.PAYMENT_FAILED:
          await this.handlePaymentFailed(event);
          break;
        case WebhookEventType.REFUND_SUCCEEDED:
          await this.handleRefundSucceeded(event);
          break;
        case WebhookEventType.CHARGEBACK_OPENED:
          await this.handleChargebackOpened(event);
          break;
        case WebhookEventType.ACCOUNT_UPDATED:
          await this.handleAccountUpdated(event);
          break;
        default:
          console.log(`Unknown event type: ${event.type}`);
      }

      // Mark event as processed
      this.markEventProcessed(event.id);
    } catch (error) {
      console.error(`Failed to process event ${event.id}:`, error);
      throw error;
    }
  }

  /**
   * Retry failed webhook processing
   */
  async retryEvent(eventId: string): Promise<void> {
    const event = this.eventStore.get(eventId);
    if (!event) {
      throw new Error(`Event ${eventId} not found`);
    }

    if (!this.processedEvents.has(eventId)) {
      await this.processEvent(event);
    }
  }

  /**
   * Get event status
   */
  getEventStatus(eventId: string): { processed: boolean; processedAt?: Date } {
    const event = this.eventStore.get(eventId);
    if (!event) {
      return { processed: false };
    }

    return {
      processed: this.processedEvents.has(eventId),
      processedAt: event.processedAt
    };
  }

  /**
   * Clean up old events
   */
  cleanupOldEvents(): void {
    const now = Date.now();
    const cutoff = now - this.maxEventRetention;

    for (const [eventId, event] of this.eventStore.entries()) {
      if (event.createdAt.getTime() < cutoff) {
        this.eventStore.delete(eventId);
        this.processedEvents.delete(eventId);
      }
    }
  }

  private validateIncomingWebhook(payload: string, signature: string, timestamp: string): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Validate signature
    if (!this.validator.validateSignature(payload, signature)) {
      errors.push('Invalid signature');
    }

    // Validate timestamp
    if (!this.validator.validateTimestamp(timestamp)) {
      errors.push('Timestamp outside replay window');
    }

    // Validate structure
    try {
      const parsed = JSON.parse(payload);
      const structureValidation = this.validator.validateStructure(parsed);
      if (!structureValidation.valid) {
        errors.push(...structureValidation.errors);
      }
    } catch (error) {
      errors.push('Invalid JSON payload');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  private async storeAndValidateEvent(event: WebhookEvent): Promise<WebhookEvent> {
    // Check for duplicate events
    if (this.eventStore.has(event.id)) {
      console.log(`Duplicate event detected: ${event.id}`);
      return this.eventStore.get(event.id)!;
    }

    // Store event
    this.eventStore.set(event.id, event);

    // Security validation
    const vulnerabilities = SecurityUtils.detectVulnerabilities(event.data);
    if (vulnerabilities.length > 0) {
      console.warn(`Security vulnerabilities detected in event ${event.id}:`, vulnerabilities);
      throw new Error(`Security validation failed: ${vulnerabilities.join(', ')}`);
    }

    return event;
  }

  private markEventProcessed(eventId: string): void {
    this.processedEvents.add(eventId);
    
    const event = this.eventStore.get(eventId);
    if (event) {
      event.processed = true;
      event.processedAt = new Date();
    }
  }

  // Event-specific handlers
  private async handlePaymentSucceeded(event: WebhookEvent): Promise<void> {
    console.log(`Payment succeeded: ${event.data.paymentId}`);
    // Trigger settlement, send confirmation, etc.
  }

  private async handlePaymentFailed(event: WebhookEvent): Promise<void> {
    console.log(`Payment failed: ${event.data.paymentId}`);
    // Trigger retry logic, notify customer, etc.
  }

  private async handleRefundSucceeded(event: WebhookEvent): Promise<void> {
    console.log(`Refund succeeded: ${event.data.refundId}`);
    // Update balance, send confirmation, etc.
  }

  private async handleChargebackOpened(event: WebhookEvent): Promise<void> {
    console.log(`Chargeback opened: ${event.data.chargebackId}`);
    // Trigger dispute process, notify merchant, etc.
  }

  private async handleAccountUpdated(event: WebhookEvent): Promise<void> {
    console.log(`Account updated: ${event.data.accountId}`);
    // Update account status, validate capabilities, etc.
  }
}