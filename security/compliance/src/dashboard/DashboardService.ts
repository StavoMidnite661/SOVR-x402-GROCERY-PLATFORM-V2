import { ComplianceEngine } from '../engines/ComplianceEngine';
import { ComplianceMonitor } from '../monitoring/ComplianceMonitor';
import { EventEmitter } from 'events';
import * as _ from 'lodash';

export interface DashboardWidget {
  id: string;
  name: string;
  type: 'chart' | 'metric' | 'table' | 'alert' | 'status';
  position: { x: number; y: number; w: number; h: number };
  dataSource: string;
  refreshInterval: number; // in seconds
  config: any;
  isVisible: boolean;
}

export interface DashboardAlert {
  id: string;
  type: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  title: string;
  message: string;
  framework: string;
  timestamp: Date;
  acknowledged: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: Date;
  metadata: any;
}

export interface ComplianceMetrics {
  overallScore: number;
  activeEvents: number;
  compliantEvents: number;
  nonCompliantEvents: number;
  escalatedEvents: number;
  criticalViolations: number;
  highViolations: number;
  frameworkScores: Record<string, {
    score: number;
    trend: 'UP' | 'DOWN' | 'STABLE';
    change: number;
  }>;
  recentActivity: any[];
  topIssues: Array<{
    category: string;
    count: number;
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  }>;
  trendData: Array<{
    date: string;
    score: number;
    compliant: number;
    nonCompliant: number;
  }>;
}

export interface SystemHealth {
  status: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  uptime: number;
  memoryUsage: number;
  cpuUsage: number;
  diskUsage: number;
  networkLatency: number;
  services: Array<{
    name: string;
    status: 'UP' | 'DOWN' | 'DEGRADED';
    responseTime: number;
    lastCheck: Date;
  }>;
}

export class DashboardService extends EventEmitter {
  private complianceEngine: ComplianceEngine;
  private complianceMonitor: ComplianceMonitor;
  private widgets: Map<string, DashboardWidget> = new Map();
  private alerts: DashboardAlert[] = [];
  private metrics: ComplianceMetrics | null = null;
  private systemHealth: SystemHealth | null = null;
  private updateInterval: NodeJS.Timeout | null = null;
  private subscribers: Map<string, any> = new Map();

  constructor(complianceEngine: ComplianceEngine, complianceMonitor: ComplianceMonitor) {
    super();
    this.complianceEngine = complianceEngine;
    this.complianceMonitor = complianceMonitor;
  }

  async initialize(): Promise<void> {
    console.log('🔧 Initializing Dashboard Service...');
    
    // Initialize default widgets
    await this.initializeDefaultWidgets();
    
    // Start metrics collection
    await this.startMetricsCollection();
    
    // Setup event listeners
    this.setupEventListeners();

    console.log('✅ Dashboard Service initialized');
  }

  /**
   * Get current compliance metrics
   */
  async getComplianceMetrics(): Promise<ComplianceMetrics> {
    if (!this.metrics || this.isMetricsStale()) {
      this.metrics = await this.collectComplianceMetrics();
    }
    
    return this.metrics;
  }

  /**
   * Get system health status
   */
  async getSystemHealth(): Promise<SystemHealth> {
    if (!this.systemHealth || this.isHealthStale()) {
      this.systemHealth = await this.collectSystemHealth();
    }
    
    return this.systemHealth;
  }

  /**
   * Get dashboard widgets
   */
  getWidgets(): DashboardWidget[] {
    return Array.from(this.widgets.values()).filter(w => w.isVisible);
  }

  /**
   * Create a new dashboard widget
   */
  async createWidget(widget: Omit<DashboardWidget, 'id'>): Promise<string> {
    const id = this.generateWidgetId();
    const newWidget: DashboardWidget = {
      ...widget,
      id
    };

    this.widgets.set(id, newWidget);
    this.emit('widgetCreated', newWidget);
    
    return id;
  }

  /**
   * Update a widget
   */
  async updateWidget(widgetId: string, updates: Partial<DashboardWidget>): Promise<void> {
    const widget = this.widgets.get(widgetId);
    if (!widget) {
      throw new Error(`Widget ${widgetId} not found`);
    }

    Object.assign(widget, updates, { updatedAt: new Date() });
    this.widgets.set(widgetId, widget);
    
    this.emit('widgetUpdated', widget);
  }

  /**
   * Delete a widget
   */
  async deleteWidget(widgetId: string): Promise<void> {
    this.widgets.delete(widgetId);
    this.emit('widgetDeleted', widgetId);
  }

  /**
   * Get current alerts
   */
  getAlerts(acknowledged?: boolean): DashboardAlert[] {
    if (acknowledged === undefined) {
      return [...this.alerts].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    }
    
    return this.alerts
      .filter(alert => alert.acknowledged === acknowledged)
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }

  /**
   * Acknowledge an alert
   */
  async acknowledgeAlert(alertId: string, acknowledgedBy: string): Promise<void> {
    const alert = this.alerts.find(a => a.id === alertId);
    if (!alert) {
      throw new Error(`Alert ${alertId} not found`);
    }

    alert.acknowledged = true;
    alert.acknowledgedBy = acknowledgedBy;
    alert.acknowledgedAt = new Date();
    
    this.emit('alertAcknowledged', alert);
  }

  /**
   * Get real-time dashboard data
   */
  async getRealtimeDashboard(): Promise<{
    metrics: ComplianceMetrics;
    systemHealth: SystemHealth;
    alerts: DashboardAlert[];
    widgets: DashboardWidget[];
  }> {
    return {
      metrics: await this.getComplianceMetrics(),
      systemHealth: await this.getSystemHealth(),
      alerts: this.getAlerts(false),
      widgets: this.getWidgets()
    };
  }

  /**
   * Subscribe to real-time updates
   */
  subscribe(subscriberId: string, callback: (data: any) => void): void {
    this.subscribers.set(subscriberId, callback);
    
    // Send initial data
    this.sendUpdate(subscriberId);
  }

  /**
   * Unsubscribe from updates
   */
  unsubscribe(subscriberId: string): void {
    this.subscribers.delete(subscriberId);
  }

  /**
   * Get compliance trends
   */
  async getComplianceTrends(days: number = 30): Promise<any> {
    const endDate = new Date();
    const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);
    
    // Generate mock trend data - in real implementation, would query database
    const trendData = [];
    for (let i = 0; i < days; i++) {
      const date = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000);
      const score = 85 + Math.random() * 10; // Mock score between 85-95
      const compliant = Math.floor(Math.random() * 100) + 50;
      const nonCompliant = Math.floor(Math.random() * 10);
      
      trendData.push({
        date: date.toISOString().split('T')[0],
        score: Math.round(score * 100) / 100,
        compliant,
        nonCompliant
      });
    }

    return {
      period: { startDate, endDate },
      data: trendData,
      summary: {
        averageScore: _.meanBy(trendData, 'score'),
        totalEvents: _.sumBy(trendData, d => d.compliant + d.nonCompliant),
        complianceRate: (_.sumBy(trendData, 'compliant') / _.sumBy(trendData, d => d.compliant + d.nonCompliant)) * 100
      }
    };
  }

  /**
   * Get framework comparison
   */
  async getFrameworkComparison(): Promise<any> {
    const frameworks = ['PCI_DSS', 'AML', 'SOX', 'MICA'];
    const comparison = frameworks.map(framework => ({
      framework,
      score: Math.random() * 20 + 80, // Mock score 80-100
      violations: Math.floor(Math.random() * 10),
      trend: ['UP', 'DOWN', 'STABLE'][Math.floor(Math.random() * 3)] as 'UP' | 'DOWN' | 'STABLE',
      lastAssessment: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000).toISOString(),
      requirements: {
        total: Math.floor(Math.random() * 20) + 50,
        compliant: Math.floor(Math.random() * 15) + 45,
        nonCompliant: Math.floor(Math.random() * 5)
      }
    }));

    return comparison;
  }

  /**
   * Get performance analytics
   */
  async getPerformanceAnalytics(): Promise<any> {
    return {
      processingTime: {
        average: 150, // ms
        p95: 250,
        p99: 450,
        trend: 'IMPROVING'
      },
      throughput: {
        eventsPerSecond: 45,
        peakEventsPerSecond: 120,
        trend: 'STABLE'
      },
      accuracy: {
        ruleAccuracy: 98.5,
        falsePositiveRate: 2.1,
        falseNegativeRate: 0.8,
        trend: 'IMPROVING'
      },
      availability: {
        uptime: 99.95,
        mttr: 15, // minutes
        mtbf: 43200, // minutes
        trend: 'STABLE'
      }
    };
  }

  /**
   * Get risk heat map data
   */
  async getRiskHeatMap(): Promise<any> {
    const riskCategories = [
      'Access Control', 'Data Protection', 'Network Security', 
      'Transaction Monitoring', 'Customer Due Diligence', 'Financial Reporting'
    ];
    
    const severityLevels = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
    
    const heatMapData = riskCategories.map(category => ({
      category,
      risks: severityLevels.map(severity => ({
        severity,
        count: Math.floor(Math.random() * 20),
        trend: Math.random() > 0.5 ? 'INCREASING' : 'DECREASING'
      }))
    }));

    return {
      categories: riskCategories,
      severityLevels,
      data: heatMapData,
      lastUpdated: new Date().toISOString()
    };
  }

  private async collectComplianceMetrics(): Promise<ComplianceMetrics> {
    try {
      // Get base metrics from compliance engine
      const complianceStatus = await this.complianceEngine.getComplianceStatus();
      
      // Calculate overall score
      const activeEvents = complianceStatus.activeEvents;
      const totalEvents = activeEvents.total;
      const compliantEvents = activeEvents.compliant;
      const nonCompliantEvents = activeEvents.nonCompliant;
      const escalatedEvents = activeEvents.escalated;

      const overallScore = totalEvents > 0 
        ? Math.round((compliantEvents / totalEvents) * 100) 
        : 100;

      // Mock framework scores with trends
      const frameworkScores = {
        PCI_DSS: { score: 94, trend: 'UP' as const, change: 2 },
        AML: { score: 89, trend: 'STABLE' as const, change: 0 },
        SOX: { score: 96, trend: 'UP' as const, change: 3 },
        MICA: { score: 87, trend: 'DOWN' as const, change: -1 }
      };

      // Mock recent activity
      const recentActivity = [
        {
          type: 'COMPLIANCE_EVENT',
          description: 'Transaction flagged for enhanced due diligence',
          severity: 'MEDIUM',
          timestamp: new Date(Date.now() - 5 * 60 * 1000)
        },
        {
          type: 'VIOLATION_DETECTED',
          description: 'PCI DSS access control violation',
          severity: 'HIGH',
          timestamp: new Date(Date.now() - 15 * 60 * 1000)
        },
        {
          type: 'ASSESSMENT_COMPLETED',
          description: 'SOX control testing completed',
          severity: 'LOW',
          timestamp: new Date(Date.now() - 30 * 60 * 1000)
        }
      ];

      // Mock top issues
      const topIssues = [
        { category: 'Access Control', count: 8, severity: 'HIGH' as const },
        { category: 'Data Encryption', count: 5, severity: 'MEDIUM' as const },
        { category: 'Transaction Monitoring', count: 12, severity: 'HIGH' as const },
        { category: 'Customer Due Diligence', count: 3, severity: 'LOW' as const }
      ];

      // Generate trend data for last 30 days
      const trendData = [];
      for (let i = 29; i >= 0; i--) {
        const date = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
        const score = overallScore + Math.random() * 10 - 5;
        const compliant = Math.floor(totalEvents / 30 * (0.8 + Math.random() * 0.4));
        const nonCompliant = Math.floor(Math.random() * 5);
        
        trendData.push({
          date: date.toISOString().split('T')[0],
          score: Math.round(score * 100) / 100,
          compliant,
          nonCompliant
        });
      }

      return {
        overallScore,
        activeEvents: totalEvents,
        compliantEvents,
        nonCompliantEvents,
        escalatedEvents,
        criticalViolations: 3,
        highViolations: 12,
        frameworkScores,
        recentActivity,
        topIssues,
        trendData
      };

    } catch (error) {
      console.error('❌ Error collecting compliance metrics:', error);
      
      // Return fallback metrics
      return {
        overallScore: 0,
        activeEvents: 0,
        compliantEvents: 0,
        nonCompliantEvents: 0,
        escalatedEvents: 0,
        criticalViolations: 0,
        highViolations: 0,
        frameworkScores: {},
        recentActivity: [],
        topIssues: [],
        trendData: []
      };
    }
  }

  private async collectSystemHealth(): Promise<SystemHealth> {
    // Mock system health data
    return {
      status: 'HEALTHY',
      uptime: process.uptime(),
      memoryUsage: (process.memoryUsage().heapUsed / 1024 / 1024),
      cpuUsage: Math.random() * 100,
      diskUsage: Math.random() * 80,
      networkLatency: Math.random() * 10,
      services: [
        {
          name: 'Compliance Engine',
          status: 'UP',
          responseTime: 45,
          lastCheck: new Date()
        },
        {
          name: 'Audit Trail Manager',
          status: 'UP',
          responseTime: 23,
          lastCheck: new Date()
        },
        {
          name: 'Compliance Monitor',
          status: 'UP',
          responseTime: 67,
          lastCheck: new Date()
        },
        {
          name: 'Reporting Engine',
          status: 'UP',
          responseTime: 156,
          lastCheck: new Date()
        }
      ]
    };
  }

  private async initializeDefaultWidgets(): Promise<void> {
    const defaultWidgets = [
      {
        name: 'Overall Compliance Score',
        type: 'metric' as const,
        position: { x: 0, y: 0, w: 3, h: 2 },
        dataSource: 'compliance_metrics',
        refreshInterval: 30,
        config: { showTrend: true, threshold: 80 },
        isVisible: true
      },
      {
        name: 'Active Events',
        type: 'metric' as const,
        position: { x: 3, y: 0, w: 3, h: 2 },
        dataSource: 'active_events',
        refreshInterval: 10,
        config: { breakdown: true },
        isVisible: true
      },
      {
        name: 'Framework Scores',
        type: 'chart' as const,
        position: { x: 0, y: 2, w: 6, h: 4 },
        dataSource: 'framework_scores',
        refreshInterval: 60,
        config: { chartType: 'bar', showTrend: true },
        isVisible: true
      },
      {
        name: 'Recent Alerts',
        type: 'alert' as const,
        position: { x: 6, y: 0, w: 6, h: 6 },
        dataSource: 'alerts',
        refreshInterval: 5,
        config: { maxItems: 10, showAcknowledge: true },
        isVisible: true
      },
      {
        name: 'Compliance Trend',
        type: 'chart' as const,
        position: { x: 0, y: 6, w: 8, h: 4 },
        dataSource: 'compliance_trends',
        refreshInterval: 300,
        config: { chartType: 'line', period: '30d' },
        isVisible: true
      },
      {
        name: 'Top Issues',
        type: 'table' as const,
        position: { x: 8, y: 6, w: 4, h: 4 },
        dataSource: 'top_issues',
        refreshInterval: 120,
        config: { sortable: true, filterable: true },
        isVisible: true
      }
    ];

    for (const widgetData of defaultWidgets) {
      await this.createWidget(widgetData);
    }

    console.log(`📊 Initialized ${defaultWidgets.length} default dashboard widgets`);
  }

  private setupEventListeners(): void {
    // Listen to compliance events
    this.complianceEngine.on('eventProcessed', (event: any) => {
      this.handleComplianceEvent(event);
    });

    // Listen to compliance monitor events
    this.complianceMonitor.on('checkExecuted', (check: any) => {
      this.handleComplianceCheck(check);
    });

    this.complianceMonitor.on('criticalComplianceIssue', (issue: any) => {
      this.createAlert('CRITICAL', 'Critical Compliance Issue', issue.details.message, 'MULTIPLE');
    });
  }

  private async startMetricsCollection(): Promise<void> {
    // Update metrics every 30 seconds
    this.updateInterval = setInterval(async () => {
      try {
        // Refresh metrics
        this.metrics = await this.collectComplianceMetrics();
        
        // Refresh system health
        this.systemHealth = await this.collectSystemHealth();
        
        // Broadcast updates to subscribers
        this.broadcastUpdate();
        
      } catch (error) {
        console.error('❌ Error updating metrics:', error);
      }
    }, 30000);
  }

  private handleComplianceEvent(event: any): void {
    // Create alerts for non-compliant events
    if (event.status === 'NON_COMPLIANT') {
      this.createAlert('HIGH', 'Non-Compliant Event Detected', 
        `${event.type} event failed compliance checks`, event.frameworks[0]);
    }
  }

  private handleComplianceCheck(check: any): void {
    // Create alerts for failed checks
    if (check.status === 'FAILED') {
      this.createAlert('MEDIUM', 'Compliance Check Failed', 
        `${check.name} failed with score ${check.score}`, check.framework);
    }
  }

  private createAlert(type: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW', title: string, message: string, framework: string): void {
    const alert: DashboardAlert = {
      id: this.generateAlertId(),
      type,
      title,
      message,
      framework,
      timestamp: new Date(),
      acknowledged: false,
      metadata: {}
    };

    this.alerts.unshift(alert);
    
    // Keep only last 1000 alerts
    if (this.alerts.length > 1000) {
      this.alerts = this.alerts.slice(0, 1000);
    }

    this.emit('alertCreated', alert);
  }

  private broadcastUpdate(): void {
    for (const [subscriberId, callback] of this.subscribers.entries()) {
      this.sendUpdate(subscriberId);
    }
  }

  private async sendUpdate(subscriberId: string): Promise<void> {
    const callback = this.subscribers.get(subscriberId);
    if (callback) {
      const data = await this.getRealtimeDashboard();
      callback(data);
    }
  }

  private isMetricsStale(): boolean {
    return !this.metrics || 
      (Date.now() - this.metrics.recentActivity[0]?.timestamp?.getTime() || 0) > 30000;
  }

  private isHealthStale(): boolean {
    return !this.systemHealth ||
      (Date.now() - this.systemHealth.services[0]?.lastCheck?.getTime() || 0) > 30000;
  }

  private generateWidgetId(): string {
    return `WIDGET_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateAlertId(): string {
    return `ALERT_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
    }
    
    this.subscribers.clear();
    this.removeAllListeners();
  }
}
