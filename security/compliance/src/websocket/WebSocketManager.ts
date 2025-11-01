import { Server as SocketIOServer, Socket } from 'socket.io';
import { EventEmitter } from 'events';

export interface WebSocketMessage {
  type: 'COMPLIANCE_EVENT' | 'ALERT' | 'METRIC_UPDATE' | 'DASHBOARD_UPDATE' | 'SYSTEM_STATUS' | 'WORKFLOW_STATUS';
  timestamp: Date;
  data: any;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  framework?: string;
}

export interface Subscription {
  id: string;
  clientId: string;
  type: string;
  filters?: any;
  createdAt: Date;
}

export interface ClientInfo {
  id: string;
  socket: Socket;
  subscriptions: Map<string, Subscription>;
  lastActivity: Date;
  userAgent?: string;
  ipAddress?: string;
  isAuthenticated: boolean;
}

export class WebSocketManager extends EventEmitter {
  private io: SocketIOServer;
  private clients: Map<string, ClientInfo> = new Map();
  private messageQueue: WebSocketMessage[] = [];
  private maxQueueSize = 1000;
  private processingInterval: NodeJS.Timeout | null = null;

  constructor(io: SocketIOServer) {
    super();
    this.io = io;
  }

  /**
   * Initialize WebSocket server
   */
  initialize(): void {
    console.log('🔧 Initializing WebSocket Manager...');

    // Setup connection handling
    this.io.on('connection', (socket: Socket) => {
      this.handleConnection(socket);
    });

    // Start message processing
    this.startMessageProcessor();

    console.log('✅ WebSocket Manager initialized');
  }

  /**
   * Handle new client connection
   */
  private handleConnection(socket: Socket): void {
    const clientId = this.generateClientId();
    const clientInfo: ClientInfo = {
      id: clientId,
      socket,
      subscriptions: new Map(),
      lastActivity: new Date(),
      ipAddress: socket.handshake.address,
      userAgent: socket.handshake.headers['user-agent'],
      isAuthenticated: socket.handshake.auth?.token ? true : false
    };

    this.clients.set(clientId, clientInfo);
    
    console.log(`📡 Client connected: ${clientId} from ${clientInfo.ipAddress}`);

    // Send welcome message
    this.sendMessage(clientId, {
      type: 'SYSTEM_STATUS',
      timestamp: new Date(),
      data: {
        status: 'CONNECTED',
        clientId,
        serverTime: new Date(),
        capabilities: ['real-time-events', 'dashboard-updates', 'alerts', 'metrics']
      }
    });

    // Setup event listeners for this socket
    this.setupSocketEvents(socket, clientId);

    // Cleanup on disconnect
    socket.on('disconnect', () => {
      this.handleDisconnection(clientId);
    });
  }

  /**
   * Setup event listeners for socket
   */
  private setupSocketEvents(socket: Socket, clientId: string): void {
    // Subscribe to events
    socket.on('subscribe', (data: { type: string; filters?: any }) => {
      this.handleSubscription(clientId, data.type, data.filters);
    });

    // Unsubscribe from events
    socket.on('unsubscribe', (data: { subscriptionId: string }) => {
      this.handleUnsubscription(clientId, data.subscriptionId);
    });

    // Request dashboard data
    socket.on('request_dashboard', async () => {
      await this.sendDashboardData(clientId);
    });

    // Request compliance metrics
    socket.on('request_metrics', async (filters?: any) => {
      await this.sendMetrics(clientId, filters);
    });

    // Request alerts
    socket.on('request_alerts', (filters?: any) => {
      this.sendAlerts(clientId, filters);
    });

    // Acknowledge alert
    socket.on('acknowledge_alert', (data: { alertId: string; acknowledgedBy: string }) => {
      this.handleAlertAcknowledgment(clientId, data.alertId, data.acknowledgedBy);
    });

    // Ping/pong for connection health
    socket.on('ping', (callback: (timestamp: number) => void) => {
      callback(Date.now());
      this.updateClientActivity(clientId);
    });

    // Update last activity
    socket.on('*', () => {
      this.updateClientActivity(clientId);
    });
  }

  /**
   * Handle client subscription
   */
  private handleSubscription(clientId: string, type: string, filters?: any): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    const subscriptionId = this.generateSubscriptionId();
    const subscription: Subscription = {
      id: subscriptionId,
      clientId,
      type,
      filters,
      createdAt: new Date()
    };

    client.subscriptions.set(subscriptionId, subscription);

    console.log(`📝 Client ${clientId} subscribed to ${type}`);

    // Send confirmation
    this.sendMessage(clientId, {
      type: 'SYSTEM_STATUS',
      timestamp: new Date(),
      data: {
        action: 'SUBSCRIPTION_CREATED',
        subscriptionId,
        type,
        filters
      }
    });
  }

  /**
   * Handle client unsubscription
   */
  private handleUnsubscription(clientId: string, subscriptionId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    if (client.subscriptions.has(subscriptionId)) {
      const subscription = client.subscriptions.get(subscriptionId)!;
      client.subscriptions.delete(subscriptionId);

      console.log(`❌ Client ${clientId} unsubscribed from ${subscription.type}`);

      // Send confirmation
      this.sendMessage(clientId, {
        type: 'SYSTEM_STATUS',
        timestamp: new Date(),
        data: {
          action: 'SUBSCRIPTION_REMOVED',
          subscriptionId
        }
      });
    }
  }

  /**
   * Handle client disconnection
   */
  private handleDisconnection(clientId: string): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    console.log(`📴 Client disconnected: ${clientId}`);

    // Cleanup
    this.clients.delete(clientId);
    
    // Notify other components
    this.emit('clientDisconnected', { clientId });
  }

  /**
   * Broadcast compliance event to subscribed clients
   */
  broadcastComplianceEvent(event: any): void {
    const message: WebSocketMessage = {
      type: 'COMPLIANCE_EVENT',
      timestamp: new Date(),
      data: event,
      priority: this.determineEventPriority(event),
      framework: event.frameworks?.[0]
    };

    this.addToMessageQueue(message);
  }

  /**
   * Broadcast alert to subscribed clients
   */
  broadcastAlert(alert: any): void {
    const message: WebSocketMessage = {
      type: 'ALERT',
      timestamp: new Date(),
      data: alert,
      priority: alert.severity || 'MEDIUM',
      framework: alert.framework
    };

    this.addToMessageQueue(message);
  }

  /**
   * Broadcast metric updates
   */
  broadcastMetrics(metrics: any): void {
    const message: WebSocketMessage = {
      type: 'METRIC_UPDATE',
      timestamp: new Date(),
      data: metrics
    };

    this.addToMessageQueue(message);
  }

  /**
   * Broadcast dashboard updates
   */
  broadcastDashboardUpdate(update: any): void {
    const message: WebSocketMessage = {
      type: 'DASHBOARD_UPDATE',
      timestamp: new Date(),
      data: update
    };

    this.addToMessageQueue(message);
  }

  /**
   * Send message to specific client
   */
  private sendMessage(clientId: string, message: WebSocketMessage): void {
    const client = this.clients.get(clientId);
    if (!client) return;

    try {
      client.socket.emit('message', message);
      this.updateClientActivity(clientId);
    } catch (error) {
      console.error(`❌ Failed to send message to client ${clientId}:`, error);
    }
  }

  /**
   * Send message to multiple clients based on subscriptions
   */
  private broadcastToSubscribers(message: WebSocketMessage, subscriptionType: string): void {
    for (const [clientId, client] of this.clients.entries()) {
      // Check if client has subscription for this type
      const hasSubscription = Array.from(client.subscriptions.values())
        .some(sub => sub.type === subscriptionType || this.matchesFilter(sub, message));

      if (hasSubscription) {
        this.sendMessage(clientId, message);
      }
    }
  }

  /**
   * Check if subscription matches message filter
   */
  private matchesFilter(subscription: Subscription, message: WebSocketMessage): boolean {
    if (!subscription.filters) return true;

    // Check framework filter
    if (subscription.filters.framework && message.framework !== subscription.filters.framework) {
      return false;
    }

    // Check priority filter
    if (subscription.filters.priority && message.priority !== subscription.filters.priority) {
      return false;
    }

    // Check type filter
    if (subscription.filters.type && message.type !== subscription.filters.type) {
      return false;
    }

    return true;
  }

  /**
   * Add message to processing queue
   */
  private addToMessageQueue(message: WebSocketMessage): void {
    this.messageQueue.push(message);

    // Keep queue size under limit
    if (this.messageQueue.length > this.maxQueueSize) {
      this.messageQueue = this.messageQueue.slice(-this.maxQueueSize);
    }

    this.emit('messageQueued', message);
  }

  /**
   * Start message processor
   */
  private startMessageProcessor(): void {
    this.processingInterval = setInterval(async () => {
      await this.processMessageQueue();
    }, 1000); // Process every second
  }

  /**
   * Process queued messages
   */
  private async processMessageQueue(): Promise<void> {
    if (this.messageQueue.length === 0) return;

    const messages = [...this.messageQueue];
    this.messageQueue = [];

    for (const message of messages) {
      await this.processMessage(message);
    }
  }

  /**
   * Process individual message
   */
  private async processMessage(message: WebSocketMessage): Promise<void> {
    try {
      // Route message based on type
      switch (message.type) {
        case 'COMPLIANCE_EVENT':
          this.broadcastToSubscribers(message, 'compliance_events');
          break;
        
        case 'ALERT':
          this.broadcastToSubscribers(message, 'alerts');
          break;
        
        case 'METRIC_UPDATE':
          this.broadcastToSubscribers(message, 'metrics');
          break;
        
        case 'DASHBOARD_UPDATE':
          this.broadcastToSubscribers(message, 'dashboard');
          break;
        
        case 'SYSTEM_STATUS':
          this.broadcastToSubscribers(message, 'system_status');
          break;
        
        case 'WORKFLOW_STATUS':
          this.broadcastToSubscribers(message, 'workflows');
          break;
        
        default:
          console.warn(`⚠️ Unknown message type: ${message.type}`);
      }

      this.emit('messageProcessed', message);

    } catch (error) {
      console.error(`❌ Error processing message:`, error);
    }
  }

  /**
   * Send dashboard data to client
   */
  private async sendDashboardData(clientId: string): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client) return;

    try {
      // In real implementation, would fetch from dashboard service
      const dashboardData = {
        complianceMetrics: {
          overallScore: 87.5,
          activeEvents: 25,
          compliantEvents: 20,
          nonCompliantEvents: 3,
          escalatedEvents: 2
        },
        recentAlerts: [
          {
            id: 'ALERT_001',
            type: 'HIGH',
            title: 'High-Risk Transaction Detected',
            message: 'Transaction amount exceeds threshold',
            timestamp: new Date(Date.now() - 5 * 60 * 1000),
            framework: 'AML'
          }
        ],
        systemHealth: {
          status: 'HEALTHY',
          uptime: 3600,
          services: [
            { name: 'Compliance Engine', status: 'UP', responseTime: 45 },
            { name: 'Audit Trail', status: 'UP', responseTime: 23 }
          ]
        }
      };

      this.sendMessage(clientId, {
        type: 'DASHBOARD_UPDATE',
        timestamp: new Date(),
        data: {
          action: 'DASHBOARD_DATA',
          dashboard: dashboardData
        }
      });

    } catch (error) {
      console.error(`❌ Failed to send dashboard data to client ${clientId}:`, error);
    }
  }

  /**
   * Send metrics to client
   */
  private async sendMetrics(clientId: string, filters?: any): Promise<void> {
    try {
      // Mock metrics data - in real implementation would fetch from metrics service
      const metrics = {
        timestamp: new Date(),
        frameworks: {
          PCI_DSS: { score: 94, trend: 'UP' },
          AML: { score: 89, trend: 'STABLE' },
          SOX: { score: 96, trend: 'UP' },
          MICA: { score: 87, trend: 'DOWN' }
        },
        processingTimes: {
          average: 150,
          p95: 250,
          p99: 450
        },
        throughput: {
          eventsPerSecond: 45,
          peakEventsPerSecond: 120
        }
      };

      this.sendMessage(clientId, {
        type: 'METRIC_UPDATE',
        timestamp: new Date(),
        data: {
          action: 'METRICS_DATA',
          metrics,
          filters
        }
      });

    } catch (error) {
      console.error(`❌ Failed to send metrics to client ${clientId}:`, error);
    }
  }

  /**
   * Send alerts to client
   */
  private sendAlerts(clientId: string, filters?: any): void {
    try {
      // Mock alerts data - in real implementation would fetch from alert service
      const alerts = [
        {
          id: 'ALERT_001',
          type: 'CRITICAL',
          title: 'System Alert',
          message: 'Critical system condition detected',
          timestamp: new Date(Date.now() - 2 * 60 * 1000),
          framework: 'MULTIPLE',
          acknowledged: false
        },
        {
          id: 'ALERT_002',
          type: 'HIGH',
          title: 'Compliance Violation',
          message: 'PCI DSS violation detected',
          timestamp: new Date(Date.now() - 10 * 60 * 1000),
          framework: 'PCI_DSS',
          acknowledged: false
        }
      ];

      // Apply filters
      let filteredAlerts = alerts;
      if (filters?.framework) {
        filteredAlerts = alerts.filter(a => a.framework === filters.framework);
      }
      if (filters?.acknowledged !== undefined) {
        filteredAlerts = filteredAlerts.filter(a => a.acknowledged === filters.acknowledged);
      }

      this.sendMessage(clientId, {
        type: 'ALERT',
        timestamp: new Date(),
        data: {
          action: 'ALERTS_DATA',
          alerts: filteredAlerts,
          filters
        }
      });

    } catch (error) {
      console.error(`❌ Failed to send alerts to client ${clientId}:`, error);
    }
  }

  /**
   * Handle alert acknowledgment
   */
  private handleAlertAcknowledgment(clientId: string, alertId: string, acknowledgedBy: string): void {
    console.log(`📝 Alert ${alertId} acknowledged by ${acknowledgedBy}`);

    // In real implementation, would update alert status in database
    this.emit('alertAcknowledged', { alertId, acknowledgedBy, clientId });

    // Send acknowledgment confirmation
    this.sendMessage(clientId, {
      type: 'SYSTEM_STATUS',
      timestamp: new Date(),
      data: {
        action: 'ALERT_ACKNOWLEDGED',
        alertId,
        acknowledgedBy
      }
    });
  }

  /**
   * Update client last activity
   */
  private updateClientActivity(clientId: string): void {
    const client = this.clients.get(clientId);
    if (client) {
      client.lastActivity = new Date();
    }
  }

  /**
   * Determine event priority based on content
   */
  private determineEventPriority(event: any): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    if (event.riskLevel === 'CRITICAL' || event.status === 'NON_COMPLIANT') {
      return 'CRITICAL';
    }
    
    if (event.riskLevel === 'HIGH' || event.status === 'ESCALATED') {
      return 'HIGH';
    }
    
    if (event.riskLevel === 'MEDIUM') {
      return 'MEDIUM';
    }
    
    return 'LOW';
  }

  /**
   * Get connected clients count
   */
  getConnectedClientsCount(): number {
    return this.clients.size;
  }

  /**
   * Get client information
   */
  getClientInfo(clientId: string): ClientInfo | null {
    return this.clients.get(clientId) || null;
  }

  /**
   * Get all connected clients
   */
  getAllClients(): ClientInfo[] {
    return Array.from(this.clients.values());
  }

  /**
   * Send system-wide broadcast
   */
  broadcastSystemMessage(message: any): void {
    const wsMessage: WebSocketMessage = {
      type: 'SYSTEM_STATUS',
      timestamp: new Date(),
      data: message,
      priority: 'MEDIUM'
    };

    for (const [clientId] of this.clients.entries()) {
      this.sendMessage(clientId, wsMessage);
    }
  }

  /**
   * Disconnect specific client
   */
  disconnectClient(clientId: string, reason?: string): void {
    const client = this.clients.get(clientId);
    if (client) {
      if (reason) {
        client.socket.emit('disconnect', reason);
      } else {
        client.socket.disconnect();
      }
      this.clients.delete(clientId);
    }
  }

  /**
   * Cleanup inactive clients
   */
  cleanupInactiveClients(timeoutMinutes: number = 30): void {
    const cutoffTime = new Date(Date.now() - timeoutMinutes * 60 * 1000);
    
    for (const [clientId, client] of this.clients.entries()) {
      if (client.lastActivity < cutoffTime) {
        console.log(`🧹 Cleaning up inactive client: ${clientId}`);
        this.disconnectClient(clientId, 'Inactivity timeout');
      }
    }
  }

  /**
   * Get statistics
   */
  getStatistics(): any {
    const clients = Array.from(this.clients.values());
    const totalSubscriptions = clients.reduce((sum, client) => sum + client.subscriptions.size, 0);
    
    return {
      connectedClients: clients.length,
      totalSubscriptions,
      messageQueueSize: this.messageQueue.length,
      averageSubscriptionsPerClient: clients.length > 0 ? totalSubscriptions / clients.length : 0,
      clientLocations: clients.reduce((acc, client) => {
        const location = client.ipAddress?.split(':').pop() || 'Unknown';
        acc[location] = (acc[location] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    };
  }

  private generateClientId(): string {
    return `CLIENT_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateSubscriptionId(): string {
    return `SUB_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Shutdown WebSocket manager
   */
  shutdown(): void {
    console.log('🛑 Shutting down WebSocket Manager...');

    // Stop message processor
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
    }

    // Disconnect all clients
    for (const [clientId] of this.clients.entries()) {
      this.disconnectClient(clientId, 'Server shutdown');
    }

    this.removeAllListeners();
    console.log('✅ WebSocket Manager shutdown complete');
  }
}
