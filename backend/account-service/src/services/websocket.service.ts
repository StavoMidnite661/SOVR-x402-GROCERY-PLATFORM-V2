import { WebSocketServer, WebSocket } from 'ws';
import { EventEmitter } from 'events';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { logger } from '../database/logger';
import { WebSocketMessage, WebSocketMessageType, User } from '../types';
import { CacheManager } from '../database/redis';
import { db } from '../database/connection';
import { v4 as uuidv4 } from 'uuid';

/**
 * WebSocket Service for real-time updates and notifications
 * Handles connection management, authentication, and real-time broadcasting
 */
export class WebSocketService extends EventEmitter {
  private wss: WebSocketServer;
  private connections: Map<string, WebSocketConnection> = new Map();
  private userConnections: Map<string, Set<string>> = new Map(); // userId -> Set of connectionIds
  private heartbeatInterval: NodeJS.Timeout;

  constructor() {
    super();
    this.wss = new WebSocketServer({
      port: config.server.port,
      maxPayload: config.websocket.maxPayloadSize
    });
    this.setupServer();
    this.startHeartbeat();
  }

  private setupServer(): void {
    this.wss.on('connection', (ws: WebSocket, req) => {
      this.handleConnection(ws, req);
    });

    this.wss.on('error', (error) => {
      logger.error('WebSocket server error', {
        error: error.message
      });
    });

    logger.info('WebSocket server initialized', {
      port: config.server.port,
      maxConnections: config.websocket.maxConnections
    });
  }

  private async handleConnection(ws: WebSocket, req: any): Promise<void> {
    try {
      // Extract and validate connection parameters
      const url = new URL(req.url, `http://${req.headers.host}`);
      const token = url.searchParams.get('token');
      const connectionId = url.searchParams.get('connectionId') || uuidv4();

      if (!token) {
        this.sendError(ws, 'Authentication token required', 4001);
        ws.close(4001, 'Authentication token required');
        return;
      }

      // Validate JWT token
      const user = await this.validateToken(token);
      if (!user) {
        this.sendError(ws, 'Invalid authentication token', 4002);
        ws.close(4002, 'Invalid authentication token');
        return;
      }

      // Create connection
      const connection = new WebSocketConnection(connectionId, ws, user.id);
      this.connections.set(connectionId, connection);

      // Add to user connections
      if (!this.userConnections.has(user.id)) {
        this.userConnections.set(user.id, new Set());
      }
      this.userConnections.get(user.id)!.add(connectionId);

      // Set up connection event handlers
      this.setupConnectionHandlers(connection);

      // Send welcome message
      this.sendMessage(connectionId, {
        type: 'CONNECTION_ESTABLISHED',
        data: {
          connectionId,
          userId: user.id,
          timestamp: new Date()
        }
      });

      // Load user's active subscriptions
      await this.loadUserSubscriptions(connectionId, user.id);

      logger.info('WebSocket connection established', {
        connectionId,
        userId: user.id,
        ip: req.socket.remoteAddress
      });

    } catch (error) {
      logger.error('Error handling WebSocket connection', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      ws.close(1011, 'Internal server error');
    }
  }

  private setupConnectionHandlers(connection: WebSocketConnection): void {
    const { ws, id } = connection;

    ws.on('message', async (data: Buffer) => {
      try {
        const message = JSON.parse(data.toString());
        await this.handleMessage(connection, message);
      } catch (error) {
        logger.error('Error parsing WebSocket message', {
          connectionId: id,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
        this.sendError(ws, 'Invalid message format', 4003);
      }
    });

    ws.on('close', () => {
      this.handleDisconnection(id);
    });

    ws.on('error', (error) => {
      logger.error('WebSocket connection error', {
        connectionId: id,
        error: error.message
      });
      this.handleDisconnection(id);
    });

    ws.on('pong', () => {
      connection.lastPong = Date.now();
    });
  }

  private async handleMessage(connection: WebSocketConnection, message: any): Promise<void> {
    const { id, userId } = connection;

    switch (message.type) {
      case 'PING':
        connection.ws.send(JSON.stringify({ type: 'PONG', timestamp: new Date() }));
        break;

      case 'SUBSCRIBE':
        await this.handleSubscribe(connection, message.data);
        break;

      case 'UNSUBSCRIBE':
        await this.handleUnsubscribe(connection, message.data);
        break;

      case 'GET_STATUS':
        this.sendMessage(id, {
          type: 'STATUS',
          data: {
            subscriptions: connection.subscriptions,
            connectedAt: connection.connectedAt
          }
        });
        break;

      default:
        this.sendError(connection.ws, 'Unknown message type', 4004);
    }

    logger.debug('WebSocket message handled', {
      connectionId: id,
      userId,
      messageType: message.type
    });
  }

  private async handleSubscribe(connection: WebSocketConnection, data: any): Promise<void> {
    const { subscriptionType, resourceId, filters } = data;
    const subscriptionId = `${subscriptionType}:${resourceId}`;

    // Add subscription
    connection.subscriptions.set(subscriptionId, {
      type: subscriptionType,
      resourceId,
      filters: filters || {}
    });

    // Store subscription in database
    await this.storeSubscription(connection.id, subscriptionType, resourceId, filters);

    // Send confirmation
    this.sendMessage(connection.id, {
      type: 'SUBSCRIPTION_CONFIRMED',
      data: { subscriptionId }
    });

    logger.info('Subscription added', {
      connectionId: connection.id,
      userId: connection.userId,
      subscriptionId
    });
  }

  private async handleUnsubscribe(connection: WebSocketConnection, data: any): Promise<void> {
    const { subscriptionId } = data;

    // Remove subscription
    if (connection.subscriptions.has(subscriptionId)) {
      connection.subscriptions.delete(subscriptionId);
      
      // Remove from database
      await this.removeSubscription(connection.id, subscriptionId);

      this.sendMessage(connection.id, {
        type: 'UNSUBSCRIPTION_CONFIRMED',
        data: { subscriptionId }
      });

      logger.info('Subscription removed', {
        connectionId: connection.id,
        userId: connection.userId,
        subscriptionId
      });
    }
  }

  private handleDisconnection(connectionId: string): void {
    const connection = this.connections.get(connectionId);
    if (!connection) return;

    const { userId, subscriptions } = connection;

    // Remove from connections
    this.connections.delete(connectionId);

    // Remove from user connections
    if (this.userConnections.has(userId)) {
      this.userConnections.get(userId)!.delete(connectionId);
      
      // Clean up empty user sets
      if (this.userConnections.get(userId)!.size === 0) {
        this.userConnections.delete(userId);
      }
    }

    // Clean up subscriptions
    subscriptions.clear();

    logger.info('WebSocket connection closed', {
      connectionId,
      userId
    });
  }

  /**
   * Broadcast message to specific user
   */
  async broadcastToUser(userId: string, message: WebSocketMessage): Promise<void> {
    const userConnectionIds = this.userConnections.get(userId);
    if (!userConnectionIds) return;

    for (const connectionId of userConnectionIds) {
      this.sendMessage(connectionId, message);
    }

    logger.debug('Broadcasted message to user', {
      userId,
      messageType: message.type
    });
  }

  /**
   * Broadcast message to specific subscription
   */
  async broadcastToSubscription(subscriptionId: string, message: WebSocketMessage): Promise<void> {
    for (const connection of this.connections.values()) {
      if (connection.subscriptions.has(subscriptionId)) {
        this.sendMessage(connection.id, message);
      }
    }

    logger.debug('Broadcasted message to subscription', {
      subscriptionId,
      messageType: message.type
    });
  }

  /**
   * Send balance update to user's connected clients
   */
  async sendBalanceUpdate(userId: string, walletId: string, balance: any): Promise<void> {
    const message: WebSocketMessage = {
      type: WebSocketMessageType.BALANCE_UPDATE,
      data: {
        walletId,
        balance,
        timestamp: new Date()
      },
      userId,
      correlationId: uuidv4()
    };

    await this.broadcastToUser(userId, message);

    logger.balanceUpdate(walletId, 'cached', balance.amount?.toString() || '0', {
      userId,
      method: 'websocket'
    });
  }

  /**
   * Send transaction update to user's connected clients
   */
  async sendTransactionUpdate(userId: string, transactionId: string, transaction: any): Promise<void> {
    const message: WebSocketMessage = {
      type: WebSocketMessageType.TRANSACTION_UPDATE,
      data: {
        transactionId,
        transaction,
        timestamp: new Date()
      },
      userId,
      correlationId: uuidv4()
    };

    await this.broadcastToUser(userId, message);

    logger.transactionProcessed(transaction.transactionHash || 'pending', transaction.status, {
      userId,
      method: 'websocket'
    });
  }

  /**
   * Send account status change notification
   */
  async sendAccountStatusChange(userId: string, accountId: string, status: string, previousStatus: string): Promise<void> {
    const message: WebSocketMessage = {
      type: WebSocketMessageType.ACCOUNT_STATUS_CHANGE,
      data: {
        accountId,
        status,
        previousStatus,
        timestamp: new Date()
      },
      userId,
      correlationId: uuidv4()
    };

    await this.broadcastToUser(userId, message);

    logger.info('Account status change notification sent', {
      userId,
      accountId,
      status,
      previousStatus
    });
  }

  /**
   * Send KYC update notification
   */
  async sendKYCUpdate(userId: string, status: string, details?: any): Promise<void> {
    const message: WebSocketMessage = {
      type: WebSocketMessageType.KYC_UPDATE,
      data: {
        status,
        details,
        timestamp: new Date()
      },
      userId,
      correlationId: uuidv4()
    };

    await this.broadcastToUser(userId, message);

    logger.complianceCheck(userId, status, {
      method: 'websocket',
      details
    });
  }

  /**
   * Send compliance alert
   */
  async sendComplianceAlert(userId: string, alert: any): Promise<void> {
    const message: WebSocketMessage = {
      type: WebSocketMessageType.COMPLIANCE_ALERT,
      data: {
        alert,
        timestamp: new Date()
      },
      userId,
      correlationId: uuidv4()
    };

    await this.broadcastToUser(userId, message);

    logger.complianceCheck(userId, 'alert_generated', {
      method: 'websocket',
      alertType: alert.type
    });
  }

  // Private helper methods

  private async validateToken(token: string): Promise<User | null> {
    try {
      const decoded = jwt.verify(token, config.jwt.secret) as any;
      
      // Get user from database to ensure they still exist and are active
      const query = 'SELECT * FROM users WHERE id = $1 AND status = $2';
      const result = await db.query(query, [decoded.userId, 'ACTIVE']);
      
      if (result.rows.length === 0) {
        return null;
      }

      const user = result.rows[0];
      return {
        id: user.id,
        email: user.email,
        // Map other user fields...
      } as User;
    } catch (error) {
      logger.debug('Token validation failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      return null;
    }
  }

  private async loadUserSubscriptions(connectionId: string, userId: string): Promise<void> {
    try {
      const query = `
        SELECT wallet_ids FROM websocket_connections 
        WHERE connection_id = $1 AND is_active = true
      `;
      
      const result = await db.query(query, [connectionId]);
      
      if (result.rows.length > 0 && result.rows[0].wallet_ids) {
        const walletIds = result.rows[0].wallet_ids as string[];
        const connection = this.connections.get(connectionId);
        
        if (connection) {
          for (const walletId of walletIds) {
            connection.subscriptions.set(`wallet:${walletId}`, {
              type: 'wallet',
              resourceId: walletId,
              filters: {}
            });
          }
        }
      }
    } catch (error) {
      logger.warn('Failed to load user subscriptions', {
        connectionId,
        userId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  private async storeSubscription(connectionId: string, type: string, resourceId: string, filters: any): Promise<void> {
    try {
      // Store in database for persistence
      const query = `
        UPDATE websocket_connections 
        SET wallet_ids = array_append(wallet_ids, $1),
            last_heartbeat = CURRENT_TIMESTAMP
        WHERE connection_id = $2
      `;

      if (type === 'wallet') {
        await db.query(query, [resourceId, connectionId]);
      }
    } catch (error) {
      logger.warn('Failed to store subscription', {
        connectionId,
        type,
        resourceId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  private async removeSubscription(connectionId: string, subscriptionId: string): Promise<void> {
    try {
      const [type, resourceId] = subscriptionId.split(':');
      
      if (type === 'wallet') {
        const query = `
          UPDATE websocket_connections 
          SET wallet_ids = array_remove(wallet_ids, $1),
              last_heartbeat = CURRENT_TIMESTAMP
          WHERE connection_id = $2
        `;

        await db.query(query, [resourceId, connectionId]);
      }
    } catch (error) {
      logger.warn('Failed to remove subscription', {
        connectionId,
        subscriptionId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  private sendMessage(connectionId: string, message: WebSocketMessage): void {
    const connection = this.connections.get(connectionId);
    if (!connection || connection.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    try {
      connection.ws.send(JSON.stringify(message));
    } catch (error) {
      logger.error('Failed to send WebSocket message', {
        connectionId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  private sendError(ws: WebSocket, message: string, code: number): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'ERROR',
        data: { message, code },
        timestamp: new Date()
      }));
    }
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      const timeout = config.websocket.heartbeatTimeout;

      for (const connection of this.connections.values()) {
        if (connection.ws.readyState === WebSocket.OPEN) {
          if (now - connection.lastPong > timeout) {
            logger.warn('WebSocket connection timeout', {
              connectionId: connection.id,
              userId: connection.userId
            });
            connection.ws.terminate();
          } else {
            connection.ws.ping();
          }
        }
      }
    }, config.websocket.heartbeatInterval);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
  }

  public async close(): Promise<void> {
    this.stopHeartbeat();
    
    // Close all connections
    for (const connection of this.connections.values()) {
      connection.ws.close(1001, 'Server shutting down');
    }
    
    this.connections.clear();
    this.userConnections.clear();
    
    await new Promise((resolve) => {
      this.wss.close(() => resolve(true));
    });

    logger.info('WebSocket server closed');
  }

  public getStats() {
    return {
      totalConnections: this.connections.size,
      userConnections: this.userConnections.size,
      activeConnections: Array.from(this.connections.values()).filter(
        conn => conn.ws.readyState === WebSocket.OPEN
      ).length
    };
  }
}

// WebSocket Connection class
class WebSocketConnection {
  public subscriptions: Map<string, any> = new Map();
  public lastPong: number = Date.now();
  public connectedAt: Date = new Date();

  constructor(
    public id: string,
    public ws: WebSocket,
    public userId: string
  ) {}
}

// Singleton instance
export const webSocketService = new WebSocketService();
