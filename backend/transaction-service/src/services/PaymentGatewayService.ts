import Stripe from 'stripe';
import axios from 'axios';
import winston from 'winston';
import { Transaction, Refund } from '../models/interfaces';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'payment-gateway' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/payment-gateway.log' })
  ]
});

export interface PaymentGatewayResponse {
  success: boolean;
  gateway: string;
  gateway_transaction_id?: string;
  response?: any;
  error?: string;
  net_amount?: string;
  fees?: string;
  confirmation_count?: number;
}

export interface PaymentDetails {
  amount: string;
  currency: string;
  description?: string;
  metadata?: any;
  source_details?: any; // card details, bank account, etc.
}

export class PaymentGatewayService {
  private stripe: Stripe;
  
  constructor() {
    this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: '2023-10-16'
    });
  }
  
  async processPayment(transactionId: string, paymentData: any): Promise<PaymentGatewayResponse> {
    try {
      // Get transaction details from database or payment data
      const transaction = await this.getTransactionDetails(transactionId);
      if (!transaction) {
        throw new Error('Transaction not found');
      }
      
      switch (paymentData.payment_source) {
        case 'card':
          return await this.processCardPayment(transaction, paymentData);
        case 'bank':
          return await this.processBankTransfer(transaction, paymentData);
        default:
          throw new Error(`Unsupported payment source: ${paymentData.payment_source}`);
      }
    } catch (error) {
      logger.error('Payment processing error', {
        transaction_id: transactionId,
        error: error instanceof Error ? error.message : error
      });
      
      return {
        success: false,
        gateway: 'unknown',
        error: error instanceof Error ? error.message : 'Payment processing failed'
      };
    }
  }
  
  private async processCardPayment(transaction: any, paymentData: any): Promise<PaymentGatewayResponse> {
    try {
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(parseFloat(transaction.amount) * 100), // Convert to cents
        currency: transaction.currency.toLowerCase(),
        payment_method: paymentData.payment_details.payment_method_id,
        confirmation_method: 'manual',
        confirm: true,
        description: transaction.description || `Transaction ${transaction.id}`,
        metadata: {
          transaction_id: transaction.id,
          user_id: transaction.user_id,
          ...transaction.metadata
        }
      });
      
      if (paymentIntent.status === 'succeeded') {
        return {
          success: true,
          gateway: 'stripe',
          gateway_transaction_id: paymentIntent.id,
          response: paymentIntent,
          net_amount: transaction.amount, // Stripe doesn't provide this in the response
          fees: this.calculateStripeFees(paymentIntent.amount, transaction.currency),
          confirmation_count: 1
        };
      } else if (paymentIntent.status === 'requires_action') {
        return {
          success: false,
          gateway: 'stripe',
          response: paymentIntent,
          error: 'requires_action'
        };
      } else {
        return {
          success: false,
          gateway: 'stripe',
          response: paymentIntent,
          error: paymentIntent.last_payment_error?.message || 'Payment failed'
        };
      }
    } catch (error) {
      logger.error('Stripe payment error', {
        transaction_id: transaction.id,
        error: error instanceof Error ? error.message : error
      });
      
      return {
        success: false,
        gateway: 'stripe',
        error: error instanceof Error ? error.message : 'Stripe payment failed'
      };
    }
  }
  
  private async processBankTransfer(transaction: any, paymentData: any): Promise<PaymentGatewayResponse> {
    try {
      // For bank transfers, we typically use Stripe's ACH or similar
      const paymentIntent = await this.stripe.paymentIntents.create({
        amount: Math.round(parseFloat(transaction.amount) * 100),
        currency: transaction.currency.toLowerCase(),
        payment_method_types: ['ach_debit', 'ach_credit'],
        description: transaction.description || `Transaction ${transaction.id}`,
        metadata: {
          transaction_id: transaction.id,
          user_id: transaction.user_id
        }
      });
      
      return {
        success: true,
        gateway: 'stripe',
        gateway_transaction_id: paymentIntent.id,
        response: paymentIntent,
        confirmation_count: 0 // Bank transfers require manual verification
      };
    } catch (error) {
      logger.error('Bank transfer error', {
        transaction_id: transaction.id,
        error: error instanceof Error ? error.message : error
      });
      
      return {
        success: false,
        gateway: 'stripe',
        error: error instanceof Error ? error.message : 'Bank transfer failed'
      };
    }
  }
  
  async processRefund(transaction: Transaction, refund: Refund): Promise<PaymentGatewayResponse> {
    try {
      if (!transaction.gateway_transaction_id) {
        throw new Error('No gateway transaction ID found');
      }
      
      const refundRequest = await this.stripe.refunds.create({
        payment_intent: transaction.gateway_transaction_id,
        amount: Math.round(parseFloat(refund.amount) * 100), // Convert to cents
        reason: 'requested_by_customer',
        metadata: {
          refund_id: refund.id,
          transaction_id: transaction.id
        }
      });
      
      if (refundRequest.status === 'succeeded') {
        return {
          success: true,
          gateway: 'stripe',
          gateway_refund_id: refundRequest.id,
          response: refundRequest
        };
      } else {
        return {
          success: false,
          gateway: 'stripe',
          response: refundRequest,
          error: refundRequest.failure_reason || 'Refund failed'
        };
      }
    } catch (error) {
      logger.error('Refund processing error', {
        transaction_id: transaction.id,
        refund_id: refund.id,
        error: error instanceof Error ? error.message : error
      });
      
      return {
        success: false,
        gateway: 'stripe',
        error: error instanceof Error ? error.message : 'Refund processing failed'
      };
    }
  }
  
  async handleWebhook(rawBody: string, signature: string): Promise<any> {
    try {
      const event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        process.env.STRIPE_WEBHOOK_SECRET!
      );
      
      logger.info('Stripe webhook received', {
        event_type: event.type,
        event_id: event.id
      });
      
      // Handle different event types
      switch (event.type) {
        case 'payment_intent.succeeded':
          return await this.handlePaymentIntentSucceeded(event.data.object);
        case 'payment_intent.payment_failed':
          return await this.handlePaymentIntentFailed(event.data.object);
        case 'charge.dispute.created':
          return await this.handleChargebackCreated(event.data.object);
        case 'refund.created':
          return await this.handleRefundCreated(event.data.object);
        default:
          logger.info('Unhandled webhook event type', { type: event.type });
          return { processed: false };
      }
    } catch (error) {
      logger.error('Webhook processing error', {
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  private async handlePaymentIntentSucceeded(paymentIntent: any): Promise<any> {
    // Update transaction status in database
    const transactionId = paymentIntent.metadata.transaction_id;
    if (transactionId) {
      // This would typically involve updating the database and sending notifications
      logger.info('Payment succeeded', {
        transaction_id: transactionId,
        payment_intent_id: paymentIntent.id
      });
    }
    
    return { processed: true };
  }
  
  private async handlePaymentIntentFailed(paymentIntent: any): Promise<any> {
    const transactionId = paymentIntent.metadata.transaction_id;
    if (transactionId) {
      logger.info('Payment failed', {
        transaction_id: transactionId,
        payment_intent_id: paymentIntent.id,
        error: paymentIntent.last_payment_error
      });
    }
    
    return { processed: true };
  }
  
  private async handleChargebackCreated(charge: any): Promise<any> {
    const transactionId = charge.metadata?.transaction_id;
    if (transactionId) {
      logger.info('Chargeback created', {
        transaction_id: transactionId,
        charge_id: charge.id,
        amount: charge.amount
      });
      
      // Create chargeback record in database
      // Send notifications to relevant parties
      // Potentially pause further processing
    }
    
    return { processed: true };
  }
  
  private async handleRefundCreated(refund: any): Promise<any> {
    const refundId = refund.metadata?.refund_id;
    const transactionId = refund.metadata?.transaction_id;
    
    logger.info('Refund created', {
      refund_id: refundId,
      transaction_id: transactionId,
      amount: refund.amount
    });
    
    return { processed: true };
  }
  
  async validatePaymentMethod(paymentMethodId: string): Promise<boolean> {
    try {
      const paymentMethod = await this.stripe.paymentMethods.retrieve(paymentMethodId);
      return paymentMethod.customer !== null;
    } catch (error) {
      logger.error('Payment method validation error', {
        payment_method_id: paymentMethodId,
        error: error instanceof Error ? error.message : error
      });
      return false;
    }
  }
  
  async getPaymentMethodDetails(paymentMethodId: string): Promise<any> {
    try {
      return await this.stripe.paymentMethods.retrieve(paymentMethodId);
    } catch (error) {
      logger.error('Error retrieving payment method details', {
        payment_method_id: paymentMethodId,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async createSetupIntent(customerId: string): Promise<any> {
    try {
      return await this.stripe.setupIntents.create({
        customer: customerId,
        payment_method_types: ['card'],
        usage: 'off_session'
      });
    } catch (error) {
      logger.error('Error creating setup intent', {
        customer_id: customerId,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async createCustomer(email: string, name?: string): Promise<any> {
    try {
      return await this.stripe.customers.create({
        email,
        name
      });
    } catch (error) {
      logger.error('Error creating customer', {
        email,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async getCustomer(customerId: string): Promise<any> {
    try {
      return await this.stripe.customers.retrieve(customerId);
    } catch (error) {
      logger.error('Error retrieving customer', {
        customer_id: customerId,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async listCustomerPaymentMethods(customerId: string): Promise<any> {
    try {
      return await this.stripe.paymentMethods.list({
        customer: customerId,
        type: 'card'
      });
    } catch (error) {
      logger.error('Error listing customer payment methods', {
        customer_id: customerId,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async detachPaymentMethod(paymentMethodId: string): Promise<any> {
    try {
      return await this.stripe.paymentMethods.detach(paymentMethodId);
    } catch (error) {
      logger.error('Error detaching payment method', {
        payment_method_id: paymentMethodId,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async getBalance(): Promise<any> {
    try {
      return await this.stripe.balance.retrieve();
    } catch (error) {
      logger.error('Error retrieving balance', {
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  async createTransfer(amount: number, currency: string, destination: string): Promise<any> {
    try {
      return await this.stripe.transfers.create({
        amount,
        currency,
        destination
      });
    } catch (error) {
      logger.error('Error creating transfer', {
        amount,
        currency,
        destination,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  private calculateStripeFees(amount: number, currency: string): string {
    // Simplified fee calculation - in reality, this would be more complex
    // and depend on the payment method and region
    const feePercentage = 0.029; // 2.9%
    const fixedFee = 30; // 30 cents
    
    const fees = Math.round((amount * feePercentage) + fixedFee);
    return (fees / 100).toString(); // Convert back to dollars
  }
  
  private async getTransactionDetails(transactionId: string): Promise<any> {
    // This would typically fetch from your database
    // For now, return mock data structure
    return {
      id: transactionId,
      amount: '100.00',
      currency: 'USD',
      description: 'Test transaction',
      user_id: 'user123',
      metadata: {}
    };
  }
  
  // PayPal integration (placeholder - would need proper PayPal SDK)
  async processPayPalPayment(paymentData: any): Promise<PaymentGatewayResponse> {
    try {
      // PayPal API integration would go here
      logger.info('PayPal payment processing not implemented', paymentData);
      
      return {
        success: false,
        gateway: 'paypal',
        error: 'PayPal integration not implemented'
      };
    } catch (error) {
      logger.error('PayPal payment error', error);
      
      return {
        success: false,
        gateway: 'paypal',
        error: error instanceof Error ? error.message : 'PayPal payment failed'
      };
    }
  }
  
  async healthCheck(): Promise<boolean> {
    try {
      await this.stripe.balance.retrieve();
      return true;
    } catch (error) {
      logger.error('Payment gateway health check failed', error);
      return false;
    }
  }
}

export default new PaymentGatewayService();
