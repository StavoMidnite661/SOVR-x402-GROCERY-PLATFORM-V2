import { Registry, Counter, Histogram, Gauge } from 'prom-client';
import { Logger } from '@/utils/logger';
import { config } from '@/config';

export class MetricsService {
  private registry: Registry;
  
  // HTTP metrics
  public httpRequestsTotal: Counter<string>;
  public httpRequestDuration: Histogram<string>;
  public httpRequestSize: Histogram<string>;
  public httpResponseSize: Histogram<string>;
  
  // Business metrics
  public activeConnections: Gauge<string>;
  public authenticatedUsers: Gauge<string>;
  public rateLimitHits: Counter<string>;
  public circuitBreakerTrips: Counter<string>;
  
  // Error metrics
  public errorsTotal: Counter<string>;
  public validationErrors: Counter<string>;
  public authenticationErrors: Counter<string>;
  public authorizationErrors: Counter<string>;
  
  // Performance metrics
  public dbQueryDuration: Histogram<string>;
  public externalApiDuration: Histogram<string>;
  public websocketConnections: Gauge<string>;
  public websocketMessages: Counter<string>;
  
  // Compliance metrics
  public complianceChecksTotal: Counter<string>;
  public complianceChecksPassed: Counter<string>;
  public complianceChecksFailed: Counter<string>;
  
  constructor() {
    this.registry = new Registry();
    
    this.initializeMetrics();
  }

  /**
   * Initialize all metrics
   */
  private initializeMetrics(): void {
    // HTTP request metrics
    this.httpRequestsTotal = new Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'route', 'status_code', 'version'],
      registers: [this.registry],
    });

    this.httpRequestDuration = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status_code', 'version'],
      buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5],
      registers: [this.registry],
    });

    this.httpRequestSize = new Histogram({
      name: 'http_request_size_bytes',
      help: 'Size of HTTP requests in bytes',
      labelNames: ['method', 'route', 'version'],
      buckets: [100, 1000, 10000, 100000, 1000000],
      registers: [this.registry],
    });

    this.httpResponseSize = new Histogram({
      name: 'http_response_size_bytes',
      help: 'Size of HTTP responses in bytes',
      labelNames: ['method', 'route', 'status_code', 'version'],
      buckets: [100, 1000, 10000, 100000, 1000000],
      registers: [this.registry],
    });

    // Business metrics
    this.activeConnections = new Gauge({
      name: 'active_connections',
      help: 'Number of active connections',
      labelNames: ['type'],
      registers: [this.registry],
    });

    this.authenticatedUsers = new Gauge({
      name: 'authenticated_users_total',
      help: 'Total number of authenticated users',
      registers: [this.registry],
    });

    this.rateLimitHits = new Counter({
      name: 'rate_limit_hits_total',
      help: 'Total number of rate limit hits',
      labelNames: ['client_type', 'endpoint'],
      registers: [this.registry],
    });

    this.circuitBreakerTrips = new Counter({
      name: 'circuit_breaker_trips_total',
      help: 'Total number of circuit breaker trips',
      labelNames: ['service_name', 'state'],
      registers: [this.registry],
    });

    // Error metrics
    this.errorsTotal = new Counter({
      name: 'errors_total',
      help: 'Total number of errors',
      labelNames: ['error_type', 'endpoint'],
      registers: [this.registry],
    });

    this.validationErrors = new Counter({
      name: 'validation_errors_total',
      help: 'Total number of validation errors',
      labelNames: ['field', 'validation_type'],
      registers: [this.registry],
    });

    this.authenticationErrors = new Counter({
      name: 'authentication_errors_total',
      help: 'Total number of authentication errors',
      labelNames: ['reason'],
      registers: [this.registry],
    });

    this.authorizationErrors = new Counter({
      name: 'authorization_errors_total',
      help: 'Total number of authorization errors',
      labelNames: ['permission', 'resource'],
      registers: [this.registry],
    });

    // Performance metrics
    this.dbQueryDuration = new Histogram({
      name: 'db_query_duration_seconds',
      help: 'Duration of database queries in seconds',
      labelNames: ['query_type', 'table'],
      buckets: [0.001, 0.01, 0.1, 0.5, 1, 2],
      registers: [this.registry],
    });

    this.externalApiDuration = new Histogram({
      name: 'external_api_duration_seconds',
      help: 'Duration of external API calls in seconds',
      labelNames: ['service_name', 'endpoint'],
      buckets: [0.1, 0.5, 1, 2, 5, 10],
      registers: [this.registry],
    });

    this.websocketConnections = new Gauge({
      name: 'websocket_connections_active',
      help: 'Number of active WebSocket connections',
      registers: [this.registry],
    });

    this.websocketMessages = new Counter({
      name: 'websocket_messages_total',
      help: 'Total number of WebSocket messages',
      labelNames: ['type', 'direction'],
      registers: [this.registry],
    });

    // Compliance metrics
    this.complianceChecksTotal = new Counter({
      name: 'compliance_checks_total',
      help: 'Total number of compliance checks',
      labelNames: ['check_type', 'status'],
      registers: [this.registry],
    });

    this.complianceChecksPassed = new Counter({
      name: 'compliance_checks_passed_total',
      help: 'Total number of compliance checks passed',
      labelNames: ['check_type'],
      registers: [this.registry],
    });

    this.complianceChecksFailed = new Counter({
      name: 'compliance_checks_failed_total',
      help: 'Total number of compliance checks failed',
      labelNames: ['check_type', 'reason'],
      registers: [this.registry],
    });

    Logger.info('Metrics initialized');
  }

  /**
   * Record HTTP request
   */
  recordHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    duration: number,
    version: string,
    requestSize?: number,
    responseSize?: number
  ): void {
    this.httpRequestsTotal.inc({ method, route, status_code: statusCode.toString(), version });
    this.httpRequestDuration.observe({ method, route, status_code: statusCode.toString(), version }, duration / 1000);
    
    if (requestSize) {
      this.httpRequestSize.observe({ method, route, version }, requestSize);
    }
    
    if (responseSize) {
      this.httpResponseSize.observe({ method, route, status_code: statusCode.toString(), version }, responseSize);
    }
  }

  /**
   * Record error
   */
  recordError(errorType: string, endpoint: string): void {
    this.errorsTotal.inc({ error_type: errorType, endpoint });
  }

  /**
   * Record validation error
   */
  recordValidationError(field: string, validationType: string): void {
    this.validationErrors.inc({ field, validation_type: validationType });
  }

  /**
   * Record authentication error
   */
  recordAuthError(reason: string): void {
    this.authenticationErrors.inc({ reason });
  }

  /**
   * Record authorization error
   */
  recordAuthzError(permission: string, resource: string): void {
    this.authorizationErrors.inc({ permission, resource });
  }

  /**
   * Record rate limit hit
   */
  recordRateLimitHit(clientType: string, endpoint: string): void {
    this.rateLimitHits.inc({ client_type: clientType, endpoint });
  }

  /**
   * Record circuit breaker trip
   */
  recordCircuitBreakerTrip(serviceName: string, state: string): void {
    this.circuitBreakerTrips.inc({ service_name: serviceName, state });
  }

  /**
   * Update active connections
   */
  updateActiveConnections(type: string, count: number): void {
    this.activeConnections.set({ type }, count);
  }

  /**
   * Update authenticated users count
   */
  updateAuthenticatedUsers(count: number): void {
    this.authenticatedUsers.set(count);
  }

  /**
   * Record database query duration
   */
  recordDbQuery(queryType: string, table: string, duration: number): void {
    this.dbQueryDuration.observe({ query_type: queryType, table }, duration / 1000);
  }

  /**
   * Record external API call duration
   */
  recordExternalApiCall(serviceName: string, endpoint: string, duration: number): void {
    this.externalApiDuration.observe({ service_name: serviceName, endpoint }, duration / 1000);
  }

  /**
   * Update WebSocket connections
   */
  updateWebSocketConnections(count: number): void {
    this.websocketConnections.set(count);
  }

  /**
   * Record WebSocket message
   */
  recordWebSocketMessage(type: string, direction: 'inbound' | 'outbound'): void {
    this.websocketMessages.inc({ type, direction });
  }

  /**
   * Record compliance check
   */
  recordComplianceCheck(checkType: string, status: 'passed' | 'failed' | 'pending', reason?: string): void {
    this.complianceChecksTotal.inc({ check_type: checkType, status });
    
    if (status === 'passed') {
      this.complianceChecksPassed.inc({ check_type: checkType });
    } else if (status === 'failed' && reason) {
      this.complianceChecksFailed.inc({ check_type: checkType, reason });
    }
  }

  /**
   * Get metrics registry
   */
  getRegistry(): Registry {
    return this.registry;
  }

  /**
   * Generate metrics text
   */
  async generateMetrics(): Promise<string> {
    try {
      return await this.registry.metrics();
    } catch (error) {
      Logger.error('Failed to generate metrics', error as Error);
      return '# Failed to generate metrics\n';
    }
  }

  /**
   * Clear all metrics
   */
  clear(): void {
    this.registry.clear();
    Logger.info('Metrics cleared');
  }
}

// Metrics middleware for Express
export const metricsMiddleware = (metricsService: MetricsService) => {
  return (req: any, res: any, next: any) => {
    const startTime = Date.now();
    
    // Override res.json to capture response
    const originalJson = res.json;
    let responseLogged = false;
    
    res.json = function(body: any) {
      if (!responseLogged) {
        responseLogged = true;
        const duration = Date.now() - startTime;
        const statusCode = res.statusCode;
        const version = req.apiVersion || 'unknown';
        
        metricsService.recordHttpRequest(
          req.method,
          req.route?.path || req.path,
          statusCode,
          duration,
          version,
          req.headers['content-length'] ? parseInt(req.headers['content-length']) : undefined,
          body ? JSON.stringify(body).length : undefined
        );
      }
      
      return originalJson.call(this, body);
    };

    next();
  };
};

// Global metrics service instance
let globalMetricsService: MetricsService | null = null;

export const getMetricsService = (): MetricsService => {
  if (!globalMetricsService) {
    globalMetricsService = new MetricsService();
  }
  return globalMetricsService;
};

export default MetricsService;
