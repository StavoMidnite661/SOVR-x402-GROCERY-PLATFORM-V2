import { Server as HTTPServer } from 'http';
import { Server as WebSocketServer } from 'ws';
import jwt from 'jsonwebtoken';
import winston from 'winston';

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { service: 'websocket' },
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'logs/ws.log' })
  ]
});

export interface WebSocketClient {
  id: string;
  ws: any;
  userId?: string;
  subscriptions: Set<string>;
  lastPing: Date;
  isAlive: boolean;
}

export interface WebSocketMessage {
  type: string;
  data: any;
  timestamp: Date;
  clientId?: string;
}

export class WebSocketService {
  private wss: WebSocketServer | null = null;
  private clients: Map<string, WebSocketClient> = new Map();
  private heartbeatInterval: NodeJS.Timeout | null = null;
  
  constructor(
    private server: HTTPServer,
    private jwtSecret: string = process.env.JWT_SECRET || 'default-secret'
  ) {}
  
  initialize(): void {
    this.wss = new WebSocketServer({
      server: this.server,
      path: '/ws',
      perMessageDeflate: {
        zlibDeflateOptions: {
          threshold: 1024,
          chunkSize: 1024,
          memLevel: 7,
          level: 3
        }
      }
    });
    
    this.wss.on('connection', this.handleConnection.bind(this));
    this.startHeartbeat();
    
    logger.info('WebSocket server initialized');
  }
  
  private async handleConnection(ws: any, request: any): Promise<void> {
    try {
      // Parse query parameters
      const url = new URL(request.url, `http://${request.headers.host}`);
      const token = url.searchParams.get('token');
      const userId = url.searchParams.get('userId');
      
      // Authenticate connection
      let authenticatedUserId: string | undefined;
      
      if (token) {
        try {
          const payload = jwt.verify(token, this.jwtSecret) as any;
          authenticatedUserId = payload.userId;
          logger.debug('WebSocket connection authenticated', { userId: authenticatedUserId });
        } catch (error) {
          logger.warn('Invalid token provided for WebSocket connection');
          ws.close(4001, 'Invalid token');
          return;
        }
      } else if (userId) {
        // For development/testing - validate userId format
        if (this.isValidUUID(userId)) {
          authenticatedUserId = userId;
          logger.debug('WebSocket connection using userId parameter', { userId });
        }
      }
      
      if (!authenticatedUserId) {
        ws.close(4001, 'Authentication required');
        return;
      }
      
      const clientId = this.generateClientId();
      const client: WebSocketClient = {
        id: clientId,
        ws,
        userId: authenticatedUserId,
        subscriptions: new Set(),
        lastPing: new Date(),
        isAlive: true
      };
      
      this.clients.set(clientId, client);
      
      // Handle messages from client
      ws.on('message', (data: Buffer) => {
        this.handleMessage(clientId, data);
      });
      
      // Handle client disconnect
      ws.on('close', () => {
        this.handleDisconnect(clientId);
      });
      
      ws.on('error', (error: Error) => {
        logger.error('WebSocket client error', { clientId, error: error.message });
        this.handleDisconnect(clientId);
      });
      
      // Send welcome message
      this.sendToClient(clientId, {
        type: 'connection_established',
        data: {
          clientId,
          timestamp: new Date()
        }
      });
      
      // Subscribe to user's transaction updates by default
      this.subscribe(clientId, `user:${authenticatedUserId}`);
      
      logger.info('WebSocket client connected', {
        clientId,
        userId: authenticatedUserId,
        totalClients: this.clients.size
      });
      
    } catch (error) {
      logger.error('WebSocket connection error', error);
      ws.close(1011, 'Internal server error');
    }
  }
  
  private handleMessage(clientId: string, data: Buffer): void {
    try {
      const message = JSON.parse(data.toString());
      
      switch (message.type) {
        case 'ping':
          this.handlePing(clientId);
          break;
          
        case 'subscribe':
          this.handleSubscribe(clientId, message.data);
          break;
          
        case 'unsubscribe':
          this.handleUnsubscribe(clientId, message.data);
          break;
          
        case 'get_subscriptions':
          this.handleGetSubscriptions(clientId);
          break;
          
        default:
          logger.warn('Unknown message type', { clientId, type: message.type });
          this.sendToClient(clientId, {
            type: 'error',
            data: {
              message: 'Unknown message type',
              code: 'UNKNOWN_MESSAGE_TYPE'
            }
          });
      }
    } catch (error) {
      logger.error('Error parsing WebSocket message', { clientId, error });
      this.sendToClient(clientId, {
        type: 'error',
        data: {
          message: 'Invalid message format',
          code: 'INVALID_MESSAGE'
        }
      });
    }
  }
  
  private handlePing(clientId: string): void {
    const client = this.clients.get(clientId);
    if (client) {
      client.lastPing = new Date();
      this.sendToClient(clientId, {
        type: 'pong',
        data: {
          timestamp: new Date()
        }
      });
    }
  }
  
  private handleSubscribe(clientId: string, data: any): void {
    const { channel } = data;
    
    if (!channel || typeof channel !== 'string') {
      this.sendToClient(clientId, {
        type: 'error',
        data: {
          message: 'Invalid channel specified',
          code: 'INVALID_CHANNEL'
        }
      });
      return;
    }
    
    const client = this.clients.get(clientId);
    if (client) {
      client.subscriptions.add(channel);
      logger.debug('Client subscribed to channel', { clientId, channel });
      
      this.sendToClient(clientId, {
        type: 'subscription_confirmed',
        data: {
          channel,
          timestamp: new Date()
        }
      });
    }
  }
  
  private handleUnsubscribe(clientId: string, data: any): void {
    const { channel } = data;
    
    if (!channel) {
      this.sendToClient(clientId, {
        type: 'error',
        data: {
          message: 'Channel not specified',
          code: 'CHANNEL_REQUIRED'
        }
      });
      return;
    }
    
    const client = this.clients.get(clientId);
    if (client) {
      client.subscriptions.delete(channel);
      logger.debug('Client unsubscribed from channel', { clientId, channel });
      
      this.sendToClient(clientId, {
        type: 'unsubscription_confirmed',
        data: {
          channel,
          timestamp: new Date()
        }
      });
    }
  }
  
  private handleGetSubscriptions(clientId: string): void {
    const client = this.clients.get(clientId);
    if (client) {
      this.sendToClient(clientId, {
        type: 'subscriptions',
        data: {
          channels: Array.from(client.subscriptions),
          timestamp: new Date()
        }
      });
    }
  }
  
  private handleDisconnect(clientId: string): void {
    const client = this.clients.get(clientId);
    if (client) {
      this.clients.delete(clientId);
      logger.info('WebSocket client disconnected', {
        clientId,
        userId: client.userId,
        totalClients: this.clients.size
      });
    }
  }
  
  private startHeartbeat(): void {
    const interval = parseInt(process.env.WS_HEARTBEAT_INTERVAL || '30000');
    
    this.heartbeatInterval = setInterval(() => {
      this.clients.forEach((client, clientId) => {
        if (!client.isAlive) {
          logger.warn('Terminating inactive WebSocket client', { clientId });
          client.ws.terminate();
          this.clients.delete(clientId);
          return;
        }
        
        client.isAlive = false;
        client.ws.ping();
      });
    }, interval);
  }
  
  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }
  
  public sendToClient(clientId: string, message: WebSocketMessage): boolean {
    const client = this.clients.get(clientId);
    if (!client || client.ws.readyState !== 1) {
      return false;
    }
    
    message.clientId = clientId;
    message.timestamp = new Date();
    
    try {
      const serialized = JSON.stringify(message);
      const result = client.ws.send(serialized);
      
      logger.debug('Message sent to client', {
        clientId,
        type: message.type
      });
      
      return result !== false;
    } catch (error) {
      logger.error('Error sending message to client', {
        clientId,
        error: error instanceof Error ? error.message : error
      });
      return false;
    }
  }
  
  public sendToUser(userId: string, message: WebSocketMessage): number {
    let sentCount = 0;
    
    this.clients.forEach((client, clientId) => {
      if (client.userId === userId) {
        if (this.sendToClient(clientId, message)) {
          sentCount++;
        }
      }
    });
    
    return sentCount;
  }
  
  public broadcastToChannel(channel: string, message: WebSocketMessage): number {
    let sentCount = 0;
    
    this.clients.forEach((client, clientId) => {
      if (client.subscriptions.has(channel)) {
        if (this.sendToClient(clientId, message)) {
          sentCount++;
        }
      }
    });
    
    return sentCount;
  }
  
  public broadcast(message: WebSocketMessage): number {
    let sentCount = 0;
    
    this.clients.forEach((client, clientId) => {
      if (this.sendToClient(clientId, message)) {
        sentCount++;
      }
    });
    
    return sentCount;
  }
  
  public sendTransactionUpdate(userId: string, transactionId: string, status: string, data: any = {}): void {
    this.sendToUser(userId, {
      type: 'transaction_update',
      data: {
        transaction_id: transactionId,
        status,
        ...data
      }
    });
  }
  
  public sendSettlementUpdate(userId: string, batchId: string, status: string, data: any = {}): void {
    this.sendToUser(userId, {
      type: 'settlement_update',
      data: {
        batch_id: batchId,
        status,
        ...data
      }
    });
  }
  
  public sendComplianceResult(userId: string, transactionId: string, status: string, details: any = {}): void {
    this.sendToUser(userId, {
      type: 'compliance_result',
      data: {
        transaction_id: transactionId,
        status,
        details
      }
    });
  }
  
  public getConnectedClientsCount(): number {
    return this.clients.size;
  }
  
  public getClientInfo(clientId: string): WebSocketClient | null {
    return this.clients.get(clientId) || null;
  }
  
  public isClientConnected(userId: string): boolean {
    for (const client of this.clients.values()) {
      if (client.userId === userId) {
        return true;
      }
    }
    return false;
  }
  
  public getStatistics(): any {
    const stats = {
      totalClients: this.clients.size,
      clientsByUser: {} as Record<string, number>,
      channels: {} as Record<string, number>
    };
    
    this.clients.forEach(client => {
      if (client.userId) {
        stats.clientsByUser[client.userId] = (stats.clientsByUser[client.userId] || 0) + 1;
      }
      
      client.subscriptions.forEach(channel => {
        stats.channels[channel] = (stats.channels[channel] || 0) + 1;
      });
    });
    
    return stats;
  }
  
  public shutdown(): void {
    this.stopHeartbeat();
    
    this.clients.forEach((client) => {
      client.ws.close(1001, 'Server shutting down');
    });
    
    this.clients.clear();
    
    if (this.wss) {
      this.wss.close();
    }
    
    logger.info('WebSocket service shutdown complete');
  }
  
  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
  
  private isValidUUID(str: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(str);
  }
}

export default WebSocketService;
