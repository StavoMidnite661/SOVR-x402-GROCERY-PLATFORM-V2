import WebSocket, { WebSocketServer } from 'ws';
import { Server } from 'http';
import { WSSubscription, WebSocketMessage } from '@/types';
import { Logger } from '@/utils/logger';
import { config } from '@/config';
import { v4 as uuidv4 } from 'uuid';

export class WebSocketManager {
  private wss: WebSocketServer;
  private subscriptions: Map<string, Map<string, WSSubscription>> = new Map(); // channel -> clientId -> subscription
  private clients: Map<string, WebSocket> = new Map(); // clientId -> WebSocket
  private pingInterval: NodeJS.Timeout | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;

  constructor(server: Server) {
    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      maxPayload: config.websocket.maxPayloadSize,
    });

    this.setupWebSocketServer();
    this.startPingInterval();
    this.startHeartbeat();
  }

  /**
   * Setup WebSocket server event handlers
   */
  private setupWebSocketServer(): void {
    this.wss.on('connection', (ws: WebSocket, req) => {
      const clientId = uuidv4();
      const ip = req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      Logger.info('WebSocket client connected', {
        clientId,
        ip,
        userAgent,
      });

      // Store client
      this.clients.set(clientId, ws);

      // Handle messages
      ws.on('message', (data: WebSocket.RawData) => {
        this.handleMessage(clientId, data);
      });

      // Handle close
      ws.on('close', (code: number, reason: string) => {
        this.handleDisconnect(clientId, code, reason);
      });

      // Handle errors
      ws.on('error', (error: Error) => {
        Logger.error('WebSocket error', error, { clientId });
        this.handleDisconnect(clientId, 1006, 'Error');
      });

      // Send welcome message
      this.sendToClient(clientId, {
        type: 'ack',
        channel: 'system',
        payload: {
          message: 'Connected to SOVR WebSocket',
          clientId,
          timestamp: new Date().toISOString(),
        },
        timestamp: new Date().toISOString(),
        message_id: uuidv4(),
      });
    });

    // Handle server errors
    this.wss.on('error', (error: Error) => {
      Logger.error('WebSocket server error', error);
    });

    Logger.info('WebSocket server initialized', {
      path: '/ws',
      maxPayload: config.websocket.maxPayloadSize,
    });
  }

  /**
   * Handle incoming WebSocket message
   */
  private handleMessage(clientId: string, data: WebSocket.RawData): void {
    try {
      const message: WebSocketMessage = JSON.parse(data.toString());
      Logger.debug('WebSocket message received', {
        clientId,
        type: message.type,
        channel: message.channel,
      });

      switch (message.type) {
        case 'auth':
          this.handleAuthentication(clientId, message.payload);
          break;
        case 'subscribe':
          this.handleSubscription(clientId, message.payload);
          break;
        case 'unsubscribe':
          this.handleUnsubscription(clientId, message.payload);
          break;
        case 'heartbeat':
          this.handleHeartbeat(clientId);
          break;
        default:
          Logger.warn('Unknown WebSocket message type', {
            clientId,
            type: message.type,
          });
          this.sendError(clientId, 'Unknown message type');
      }
    } catch (error) {
      Logger.error('Failed to parse WebSocket message', error as Error, {
        clientId,
        data: data.toString().substring(0, 200),
      });
      this.sendError(clientId, 'Invalid message format');
    }
  }

  /**
   * Handle client authentication
   */
  private handleAuthentication(clientId: string, payload: any): void {
    const { access_token } = payload;

    if (!access_token) {
      this.sendError(clientId, 'Access token required');
      return;
    }

    // In a real implementation, verify the JWT token here
    // For now, we'll accept any non-empty token
    if (access_token.length < 10) {
      this.sendError(clientId, 'Invalid access token');
      return;
    }

    Logger.info('WebSocket client authenticated', {
      clientId,
      tokenLength: access_token.length,
    });

    this.sendToClient(clientId, {
      type: 'ack',
      channel: 'auth',
      payload: {
        authenticated: true,
        timestamp: new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
      message_id: uuidv4(),
    });
  }

  /**
   * Handle subscription request
   */
  private handleSubscription(clientId: string, payload: any): void {
    const { channels, filters } = payload;

    if (!channels || !Array.isArray(channels)) {
      this.sendError(clientId, 'Channels array required');
      return;
    }

    const sessionId = this.getClientSessionId(clientId);

    channels.forEach((channel: string) => {
      const subscription: WSSubscription = {
        channel,
        filters,
        clientId,
        sessionId,
        createdAt: new Date(),
      };

      // Store subscription
      if (!this.subscriptions.has(channel)) {
        this.subscriptions.set(channel, new Map());
      }
      this.subscriptions.get(channel)!.set(clientId, subscription);

      Logger.info('WebSocket subscription added', {
        clientId,
        channel,
        filters,
      });
    });

    this.sendToClient(clientId, {
      type: 'ack',
      channel: 'subscriptions',
      payload: {
        subscribed: channels,
        timestamp: new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
      message_id: uuidv4(),
    });
  }

  /**
   * Handle unsubscription request
   */
  private handleUnsubscription(clientId: string, payload: any): void {
    const { channels } = payload;

    if (!channels || !Array.isArray(channels)) {
      this.sendError(clientId, 'Channels array required');
      return;
    }

    channels.forEach((channel: string) => {
      const channelSubscriptions = this.subscriptions.get(channel);
      if (channelSubscriptions) {
        channelSubscriptions.delete(clientId);
        
        // Remove channel if no subscriptions remain
        if (channelSubscriptions.size === 0) {
          this.subscriptions.delete(channel);
        }

        Logger.info('WebSocket subscription removed', {
          clientId,
          channel,
        });
      }
    });

    this.sendToClient(clientId, {
      type: 'ack',
      channel: 'subscriptions',
      payload: {
        unsubscribed: channels,
        timestamp: new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
      message_id: uuidv4(),
    });
  }

  /**
   * Handle heartbeat
   */
  private handleHeartbeat(clientId: string): void {
    this.sendToClient(clientId, {
      type: 'heartbeat',
      channel: 'system',
      payload: {
        timestamp: new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
      message_id: uuidv4(),
    });
  }

  /**
   * Handle client disconnect
   */
  private handleDisconnect(clientId: string, code: number, reason: string): void {
    Logger.info('WebSocket client disconnected', {
      clientId,
      code,
      reason,
    });

    // Remove from clients map
    this.clients.delete(clientId);

    // Remove from all subscriptions
    for (const [channel, clientSubscriptions] of this.subscriptions) {
      if (clientSubscriptions.has(clientId)) {
        clientSubscriptions.delete(clientId);
        
        // Remove channel if no subscriptions remain
        if (clientSubscriptions.size === 0) {
          this.subscriptions.delete(channel);
        }
      }
    }
  }

  /**
   * Send message to specific client
   */
  private sendToClient(clientId: string, message: WebSocketMessage): boolean {
    const client = this.clients.get(clientId);
    if (!client || client.readyState !== WebSocket.OPEN) {
      return false;
    }

    try {
      client.send(JSON.stringify(message));
      Logger.debug('WebSocket message sent', {
        clientId,
        type: message.type,
        channel: message.channel,
      });
      return true;
    } catch (error) {
      Logger.error('Failed to send WebSocket message', error as Error, {
        clientId,
        type: message.type,
      });
      return false;
    }
  }

  /**
   * Send error message to client
   */
  private sendError(clientId: string, error: string): void {
    this.sendToClient(clientId, {
      type: 'error',
      channel: 'system',
      payload: {
        error,
        timestamp: new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
      message_id: uuidv4(),
    });
  }

  /**
   * Broadcast message to all clients subscribed to a channel
   */
  broadcast(channel: string, data: any): void {
    const channelSubscriptions = this.subscriptions.get(channel);
    if (!channelSubscriptions) {
      return;
    }

    const message: WebSocketMessage = {
      type: 'data',
      channel,
      payload: data,
      timestamp: new Date().toISOString(),
      message_id: uuidv4(),
    };

    let sent = 0;
    let failed = 0;

    for (const [clientId, subscription] of channelSubscriptions) {
      const client = this.clients.get(clientId);
      if (client && client.readyState === WebSocket.OPEN) {
        try {
          client.send(JSON.stringify(message));
          sent++;
        } catch (error) {
          Logger.error('Failed to broadcast to client', error as Error, {
            clientId,
            channel,
          });
          failed++;
        }
      } else {
        failed++;
        // Clean up stale subscription
        channelSubscriptions.delete(clientId);
      }
    }

    Logger.debug('WebSocket broadcast completed', {
      channel,
      sent,
      failed,
      totalSubscribers: channelSubscriptions.size,
    });
  }

  /**
   * Broadcast to multiple channels
   */
  broadcastToChannels(channels: string[], data: any): void {
    channels.forEach(channel => {
      this.broadcast(channel, data);
    });
  }

  /**
   * Get subscription statistics
   */
  getStats(): any {
    const channelStats = new Map<string, number>();
    let totalSubscriptions = 0;
    let totalClients = this.clients.size;

    for (const [channel, subscriptions] of this.subscriptions) {
      const count = subscriptions.size;
      channelStats.set(channel, count);
      totalSubscriptions += count;
    }

    return {
      totalClients,
      totalSubscriptions,
      totalChannels: this.subscriptions.size,
      channels: Object.fromEntries(channelStats),
      uptime: process.uptime(),
    };
  }

  /**
   * Get client session ID
   */
  private getClientSessionId(clientId: string): string {
    // In a real implementation, this would be stored in a session store
    // For now, we'll use the client ID as the session ID
    return clientId;
  }

  /**
   * Start ping interval to keep connections alive
   */
  private startPingInterval(): void {
    this.pingInterval = setInterval(() => {
      for (const [clientId, client] of this.clients) {
        if (client.readyState === WebSocket.OPEN) {
          try {
            client.ping();
          } catch (error) {
            Logger.error('Ping failed', error as Error, { clientId });
          }
        }
      }
    }, 30000); // Ping every 30 seconds
  }

  /**
   * Start heartbeat to monitor client connections
   */
  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      const staleThreshold = 60000; // 1 minute

      for (const [clientId, client] of this.clients) {
        // Remove stale connections (no ping for > 1 minute)
        // In a real implementation, you'd track last ping time
        // For now, we'll just log the count
      }

      const stats = this.getStats();
      Logger.debug('WebSocket heartbeat', {
        ...stats,
        timestamp: new Date().toISOString(),
      });
    }, config.websocket.heartbeatInterval);
  }

  /**
   * Close all WebSocket connections
   */
  close(): void {
    // Clear intervals
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
    }
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }

    // Close all client connections
    for (const [clientId, client] of this.clients) {
      client.close(1001, 'Server shutting down');
    }

    // Close server
    this.wss.close();

    Logger.info('WebSocket manager closed');
  }
}

export default WebSocketManager;
