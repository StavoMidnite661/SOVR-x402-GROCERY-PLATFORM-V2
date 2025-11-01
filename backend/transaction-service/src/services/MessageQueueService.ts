import amqplib, { Connection, Channel, ConsumeMessage } from 'amqplib';
import winston from 'winston';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'message-queue' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/mq.log' })
  ]
});

export interface Message {
  id: string;
  type: string;
  data: any;
  timestamp: Date;
  retryCount?: number;
  maxRetries?: number;
  correlationId?: string;
  replyTo?: string;
}

export interface QueueConfig {
  name: string;
  durable?: boolean;
  autoDelete?: boolean;
  arguments?: Record<string, any>;
}

export interface ExchangeConfig {
  name: string;
  type: 'direct' | 'topic' | 'fanout' | 'headers';
  durable?: boolean;
  autoDelete?: boolean;
  arguments?: Record<string, any>;
}

export class MessageQueueService {
  private connection: Connection | null = null;
  private channels: Map<string, Channel> = new Map();
  private consumers: Map<string, any> = new Map();
  
  constructor(
    private url: string = process.env.RABBITMQ_URL || 'amqp://localhost:5672',
    private username: string = process.env.RABBITMQ_USERNAME || 'guest',
    private password: string = process.env.RABBITMQ_PASSWORD || 'guest'
  ) {}
  
  async connect(): Promise<void> {
    try {
      this.connection = await amqplib.connect({
        hostname: this.url,
        username: this.username,
        password: this.password
      });
      
      this.connection.on('error', (err) => {
        logger.error('RabbitMQ connection error', err);
      });
      
      this.connection.on('close', () => {
        logger.warn('RabbitMQ connection closed');
      });
      
      logger.info('Connected to RabbitMQ');
    } catch (error) {
      logger.error('Failed to connect to RabbitMQ', error);
      throw error;
    }
  }
  
  async createChannel(channelId: string): Promise<Channel> {
    if (!this.connection) {
      await this.connect();
    }
    
    if (this.channels.has(channelId)) {
      return this.channels.get(channelId)!;
    }
    
    const channel = await this.connection!.createChannel();
    
    channel.on('error', (err) => {
      logger.error(`Channel ${channelId} error`, err);
    });
    
    this.channels.set(channelId, channel);
    logger.info(`Created channel: ${channelId}`);
    
    return channel;
  }
  
  async assertExchange(config: ExchangeConfig): Promise<Channel> {
    const channel = await this.createChannel(config.name);
    
    await channel.assertExchange(config.name, config.type, {
      durable: config.durable ?? true,
      autoDelete: config.autoDelete ?? false,
      arguments: config.arguments
    });
    
    logger.info(`Asserted exchange: ${config.name} (${config.type})`);
    return channel;
  }
  
  async assertQueue(queueConfig: QueueConfig): Promise<{ channel: Channel; queue: string }> {
    const channel = await this.createChannel(queueConfig.name);
    
    const queue = await channel.assertQueue(queueConfig.name, {
      durable: queueConfig.durable ?? true,
      autoDelete: queueConfig.autoDelete ?? false,
      arguments: queueConfig.arguments
    });
    
    logger.info(`Asserted queue: ${queueConfig.name}`);
    return { channel, queue: queue.queue };
  }
  
  async publish(
    exchange: string,
    routingKey: string,
    message: Message,
    options: any = {}
  ): Promise<boolean> {
    const channel = await this.createChannel(exchange);
    
    const messageOptions = {
      persistent: true,
      messageId: message.id,
      correlationId: message.correlationId,
      replyTo: message.replyTo,
      timestamp: message.timestamp.getTime(),
      ...options
    };
    
    const result = channel.publish(
      exchange,
      routingKey,
      Buffer.from(JSON.stringify(message)),
      messageOptions
    );
    
    if (result) {
      logger.debug('Message published', {
        exchange,
        routingKey,
        messageId: message.id,
        type: message.type
      });
    } else {
      logger.warn('Message not published - queue might be full', {
        exchange,
        routingKey,
        messageId: message.id
      });
    }
    
    return result;
  }
  
  async sendToQueue(
    queue: string,
    message: Message,
    options: any = {}
  ): Promise<boolean> {
    const channel = await this.createChannel(queue);
    
    const messageOptions = {
      persistent: true,
      messageId: message.id,
      correlationId: message.correlationId,
      replyTo: message.replyTo,
      timestamp: message.timestamp.getTime(),
      ...options
    };
    
    const result = channel.sendToQueue(
      queue,
      Buffer.from(JSON.stringify(message)),
      messageOptions
    );
    
    if (result) {
      logger.debug('Message sent to queue', {
        queue,
        messageId: message.id,
        type: message.type
      });
    }
    
    return result;
  }
  
  async consume(
    queue: string,
    handler: (message: Message) => Promise<void>,
    options: any = {}
  ): Promise<void> {
    const channel = await this.createChannel(queue);
    
    // Set up prefetch for better throughput
    if (options.prefetch) {
      await channel.prefetch(options.prefetch);
    }
    
    await channel.consume(queue, async (msg: ConsumeMessage | null) => {
      if (!msg) return;
      
      try {
        const message: Message = JSON.parse(msg.content.toString());
        logger.debug('Message received', {
          queue,
          messageId: message.id,
          type: message.type
        });
        
        await handler(message);
        
        // Acknowledge message after successful processing
        channel.ack(msg);
        
      } catch (error) {
        logger.error('Message processing error', {
          queue,
          messageId: msg.properties.messageId,
          error: error instanceof Error ? error.message : error
        });
        
        // Nack message - will be requeued or sent to dead letter queue
        channel.nack(msg, false, false);
      }
    }, {
      noAck: false,
      ...options
    });
    
    logger.info(`Started consuming from queue: ${queue}`);
  }
  
  async bindQueue(
    queue: string,
    exchange: string,
    routingKey: string,
    arguments?: Record<string, any>
  ): Promise<void> {
    const channel = await this.createChannel(exchange);
    await channel.bindQueue(queue, exchange, routingKey, arguments);
    
    logger.info(`Bound queue ${queue} to exchange ${exchange} with routing key ${routingKey}`);
  }
  
  async createDeadLetterQueue(queueName: string): Promise<string> {
    const dlqName = `${queueName}.dlq`;
    
    const channel = await this.createChannel(dlqName);
    
    await channel.assertQueue(dlqName, {
      durable: true,
      deadLetterExchange: '',
      deadLetterRoutingKey: queueName
    });
    
    logger.info(`Created dead letter queue: ${dlqName}`);
    return dlqName;
  }
  
  async purgeQueue(queueName: string): Promise<number> {
    const channel = await this.createChannel(queueName);
    const result = await channel.purgeQueue(queueName);
    
    logger.info(`Purged queue: ${queueName}, messages: ${result.messageCount}`);
    return result.messageCount;
  }
  
  async getQueueStats(queueName: string): Promise<any> {
    const channel = await this.createChannel(queueName);
    const result = await channel.checkQueue(queueName);
    
    return {
      queue: queueName,
      messageCount: result.messageCount,
      consumerCount: result.consumerCount
    };
  }
  
  async close(): Promise<void> {
    try {
      // Close all channels
      for (const [channelId, channel] of this.channels) {
        await channel.close();
        logger.debug(`Closed channel: ${channelId}`);
      }
      
      this.channels.clear();
      
      // Close connection
      if (this.connection) {
        await this.connection.close();
        this.connection = null;
        logger.info('Disconnected from RabbitMQ');
      }
    } catch (error) {
      logger.error('Error closing message queue connections', error);
      throw error;
    }
  }
  
  // Utility methods for creating standardized messages
  createMessage(type: string, data: any, options: any = {}): Message {
    return {
      id: options.id || this.generateMessageId(),
      type,
      data,
      timestamp: new Date(),
      retryCount: 0,
      maxRetries: options.maxRetries || 3,
      correlationId: options.correlationId,
      replyTo: options.replyTo
    };
  }
  
  private generateMessageId(): string {
    return `msg_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
  
  // Health check
  async healthCheck(): Promise<boolean> {
    try {
      if (!this.connection || this.connection.connectionReadyState !== 1) {
        return false;
      }
      
      const channel = await this.createChannel('health-check');
      await channel.assertQueue('health-check-queue', { durable: false });
      
      return true;
    } catch (error) {
      logger.error('Message queue health check failed', error);
      return false;
    }
  }
}

// Predefined exchanges and queues for transaction service
export const Exchanges = {
  TRANSACTION_EVENTS: 'transaction.events',
  PAYMENT_GATEWAY: 'payment.gateway',
  SETTLEMENT: 'settlement.events',
  COMPLIANCE: 'compliance.events',
  BLOCKCHAIN: 'blockchain.events',
  WEBHOOK: 'webhook.events'
};

export const Queues = {
  TRANSACTION_PROCESSING: 'transaction.processing',
  PAYMENT_AUTHORIZATION: 'payment.authorization',
  SETTLEMENT_PROCESSING: 'settlement.processing',
  REFUND_PROCESSING: 'refund.processing',
  COMPLIANCE_CHECK: 'compliance.check',
  BLOCKCHAIN_TRANSACTION: 'blockchain.transaction',
  WEBHOOK_PROCESSING: 'webhook.processing',
  NOTIFICATIONS: 'notifications',
  AUDIT_LOG: 'audit.log'
};

export default new MessageQueueService();
