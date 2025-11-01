import express, { Request, Response, NextFunction } from 'express';
import { PaymentGatewayService } from '../services/PaymentGatewayService';
import MessageQueueService from '../services/MessageQueueService';
import winston from 'winston';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'webhook-handler' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/webhooks.log' })
  ]
});

export class WebhookHandler {
  private router: express.Router;
  
  constructor(
    private paymentGateway: PaymentGatewayService,
    private mqService: MessageQueueService
  ) {
    this.router = express.Router();
    this.setupRoutes();
  }
  
  private setupRoutes(): void {
    // Stripe webhook endpoint
    this.router.post('/stripe', express.raw({ type: 'application/json' }), this.handleStripeWebhook.bind(this));
    
    // PayPal webhook endpoint (would need proper implementation)
    this.router.post('/paypal', this.handlePayPalWebhook.bind(this));
    
    // Generic webhook endpoint for testing
    this.router.post('/generic', this.handleGenericWebhook.bind(this));
  }
  
  getRouter(): express.Router {
    return this.router;
  }
  
  private async handleStripeWebhook(req: Request, res: Response): Promise<void> {
    try {
      const signature = req.headers['stripe-signature'] as string;
      
      if (!signature) {
        logger.warn('Stripe webhook received without signature');
        res.status(400).json({ error: 'Missing signature' });
        return;
      }
      
      const result = await this.paymentGateway.handleWebhook(req.body, signature);
      
      if (result.processed) {
        // Store webhook event in database
        await this.storeWebhookEvent({
          event_id: `stripe_${Date.now()}`,
          event_type: req.headers['stripe-event'] as string || 'unknown',
          provider: 'stripe',
          data: req.body,
          processed: true
        });
        
        logger.info('Stripe webhook processed successfully', {
          event_type: req.headers['stripe-event'],
          processed: result
        });
        
        res.json({ received: true, processed: result });
      } else {
        logger.warn('Stripe webhook not processed', { event_type: req.headers['stripe-event'] });
        res.json({ received: true, processed: false });
      }
      
    } catch (error) {
      logger.error('Stripe webhook processing failed', {
        error: error instanceof Error ? error.message : error,
        signature: req.headers['stripe-signature']
      });
      
      res.status(400).json({
        error: 'Webhook processing failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  private async handlePayPalWebhook(req: Request, res: Response): Promise<void> {
    try {
      const { event_type, resource } = req.body;
      
      logger.info('PayPal webhook received', { event_type });
      
      // Validate PayPal webhook signature (would need proper validation)
      const isValid = await this.validatePayPalWebhook(req);
      
      if (!isValid) {
        logger.warn('Invalid PayPal webhook signature');
        res.status(400).json({ error: 'Invalid signature' });
        return;
      }
      
      // Process different event types
      let processed = false;
      
      switch (event_type) {
        case 'PAYMENT.CAPTURE.COMPLETED':
          processed = await this.handlePayPalPaymentCompleted(resource);
          break;
        case 'PAYMENT.CAPTURE.DENIED':
          processed = await this.handlePayPalPaymentDenied(resource);
          break;
        case 'REFUND.COMPLETED':
          processed = await this.handlePayPalRefundCompleted(resource);
          break;
        default:
          logger.info('Unhandled PayPal event type', { event_type });
      }
      
      // Store webhook event
      await this.storeWebhookEvent({
        event_id: `paypal_${Date.now()}`,
        event_type,
        provider: 'paypal',
        data: req.body,
        processed
      });
      
      res.json({ received: true, processed });
      
    } catch (error) {
      logger.error('PayPal webhook processing failed', {
        error: error instanceof Error ? error.message : error
      });
      
      res.status(500).json({
        error: 'Webhook processing failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  private async handleGenericWebhook(req: Request, res: Response): Promise<void> {
    try {
      const { provider, event_type, data } = req.body;
      
      if (!provider || !event_type) {
        res.status(400).json({
          error: 'Missing required fields: provider, event_type'
        });
        return;
      }
      
      logger.info('Generic webhook received', { provider, event_type });
      
      // Store webhook event
      await this.storeWebhookEvent({
        event_id: `generic_${Date.now()}`,
        event_type,
        provider,
        data,
        processed: true
      });
      
      // Publish event to message queue
      await this.mqService.publish(
        'webhook.events',
        `webhook.${provider}.${event_type}`,
        this.mqService.createMessage(`webhook.${provider}.${event_type}`, {
          provider,
          event_type,
          data
        })
      );
      
      res.json({ received: true, processed: true });
      
    } catch (error) {
      logger.error('Generic webhook processing failed', {
        error: error instanceof Error ? error.message : error
      });
      
      res.status(500).json({
        error: 'Webhook processing failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
  
  private async handlePayPalPaymentCompleted(resource: any): Promise<boolean> {
    try {
      const transactionId = resource.custom_id || resource.supplementary_data?.related_ids?.order_id;
      
      if (!transactionId) {
        logger.warn('PayPal payment completed without transaction ID', resource);
        return false;
      }
      
      // Update transaction status
      // This would involve database operations and WebSocket notifications
      
      logger.info('PayPal payment completed', {
        transaction_id: transactionId,
        amount: resource.amount?.value,
        currency: resource.amount?.currency_code
      });
      
      // Publish event
      await this.mqService.publish(
        'payment.gateway',
        'payment.completed',
        this.mqService.createMessage('payment.completed', {
          gateway: 'paypal',
          transaction_id: transactionId,
          gateway_transaction_id: resource.id,
          amount: resource.amount?.value,
          currency: resource.amount?.currency_code
        })
      );
      
      return true;
      
    } catch (error) {
      logger.error('Failed to handle PayPal payment completion', {
        error: error instanceof Error ? error.message : error,
        resource
      });
      return false;
    }
  }
  
  private async handlePayPalPaymentDenied(resource: any): Promise<boolean> {
    try {
      const transactionId = resource.custom_id || resource.supplementary_data?.related_ids?.order_id;
      
      if (!transactionId) {
        logger.warn('PayPal payment denied without transaction ID', resource);
        return false;
      }
      
      logger.info('PayPal payment denied', {
        transaction_id: transactionId,
        reason: resource.status_details?.reason
      });
      
      // Update transaction status to failed
      await this.mqService.publish(
        'payment.gateway',
        'payment.failed',
        this.mqService.createMessage('payment.failed', {
          gateway: 'paypal',
          transaction_id: transactionId,
          gateway_transaction_id: resource.id,
          reason: resource.status_details?.reason
        })
      );
      
      return true;
      
    } catch (error) {
      logger.error('Failed to handle PayPal payment denial', {
        error: error instanceof Error ? error.message : error,
        resource
      });
      return false;
    }
  }
  
  private async handlePayPalRefundCompleted(resource: any): Promise<boolean> {
    try {
      const refundId = resource.id;
      
      logger.info('PayPal refund completed', {
        refund_id: refundId,
        amount: resource.amount?.value,
        currency: resource.amount?.currency_code
      });
      
      // Update refund status
      await this.mqService.publish(
        'payment.gateway',
        'refund.completed',
        this.mqService.createMessage('refund.completed', {
          gateway: 'paypal',
          refund_id: refundId,
          gateway_refund_id: resource.id,
          amount: resource.amount?.value,
          currency: resource.amount?.currency_code
        })
      );
      
      return true;
      
    } catch (error) {
      logger.error('Failed to handle PayPal refund completion', {
        error: error instanceof Error ? error.message : error,
        resource
      });
      return false;
    }
  }
  
  private async validatePayPalWebhook(req: Request): Promise<boolean> {
    // In a real implementation, this would validate PayPal webhook signatures
    // using their webhook validation API or cryptographic verification
    
    // For demo purposes, always return true
    logger.debug('PayPal webhook validation (demo mode)');
    return true;
  }
  
  private async storeWebhookEvent(event: {
    event_id: string;
    event_type: string;
    provider: string;
    data: any;
    processed: boolean;
  }): Promise<void> {
    try {
      // Store in database
      // This would be a database operation
      logger.debug('Webhook event stored', {
        event_id: event.event_id,
        provider: event.provider,
        processed: event.processed
      });
      
    } catch (error) {
      logger.error('Failed to store webhook event', {
        event_id: event.event_id,
        error: error instanceof Error ? error.message : error
      });
      throw error;
    }
  }
  
  // Webhook signature validation utilities
  
  validateStripeSignature(body: string, signature: string, secret: string): boolean {
    try {
      const crypto = require('crypto');
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(body, 'utf8')
        .digest('hex');
      
      const providedSignature = signature.replace('v1=', '');
      
      return crypto.timingSafeEqual(
        Buffer.from(expectedSignature),
        Buffer.from(providedSignature)
      );
      
    } catch (error) {
      logger.error('Stripe signature validation error', {
        error: error instanceof Error ? error.message : error
      });
      return false;
    }
  }
  
  async getWebhookEvents(limit: number = 100): Promise<any[]> {
    try {
      // This would retrieve webhook events from the database
      logger.debug('Retrieving webhook events', { limit });
      return [];
    } catch (error) {
      logger.error('Failed to retrieve webhook events', {
        error: error instanceof Error ? error.message : error
      });
      return [];
    }
  }
  
  async retryWebhookEvent(eventId: string): Promise<boolean> {
    try {
      logger.info('Retrying webhook event', { event_id: eventId });
      
      // This would retrieve the stored webhook event and reprocess it
      return true;
    } catch (error) {
      logger.error('Failed to retry webhook event', {
        event_id: eventId,
        error: error instanceof Error ? error.message : error
      });
      return false;
    }
  }
}

export default WebhookHandler;
