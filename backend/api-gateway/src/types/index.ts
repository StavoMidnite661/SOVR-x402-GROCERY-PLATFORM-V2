import { Request } from 'express';

// Core API Types
export interface SOVRRequest {
  headers: {
    'Content-Type': string;
    'X-Request-ID': string;
    'X-Signature': string;
    'X-Timestamp': string;
    'X-Version': string;
    'X-Client-ID': string;
  };
  body: {
    operation: string;
    parameters: Record<string, any>;
    idempotency_key?: string;
    metadata?: Record<string, any>;
  };
}

export interface SOVRResponse<T = any> {
  status: {
    code: number;
    message: string;
    success: boolean;
  };
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, any>;
  };
  metadata: {
    request_id: string;
    timestamp: string;
    processing_time_ms: number;
    version: string;
  };
}

// JWT Types
export interface JWTPayload {
  // Standard Claims
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  iat: number;
  jti: string;

  // Custom Claims
  email: string;
  roles: string[];
  kyc_level: number;
  risk_score: number;
  permissions: string[];
  session_id: string;
  device_fingerprint: string;
  ip_address: string;
  user_agent: string;

  // Security Claims
  mfa_verified: boolean;
  device_trusted: boolean;
  risk_level: 'low' | 'medium' | 'high';

  // Token Metadata
  token_type: 'access' | 'refresh' | 'api_key';
  scope: string[];
  created_at: number;
}

// Request with User Context
export interface AuthenticatedRequest extends Request {
  user?: JWTPayload;
  requestId?: string;
  idempotencyKey?: string;
  apiKey?: string;
  apiVersion?: string;
  requestedVersion?: string;
}

// Rate Limiting Types
export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  burstLimit?: number;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
  keyGenerator?: (req: Request) => string;
  handler?: (req: Request, res: any) => void;
}

export interface RateLimitInfo {
  limit: number;
  remaining: number;
  reset: number;
  totalHits: number;
}

// Circuit Breaker Types
export interface CircuitBreakerOptions {
  timeout: number;
  errorThresholdPercentage: number;
  resetTimeout: number;
  monitoring: boolean;
}

export interface CircuitBreakerState {
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  failureCount: number;
  nextAttempt: number;
  successCount: number;
}

// WebSocket Types
export interface WebSocketMessage {
  type: 'subscription' | 'data' | 'error' | 'ack' | 'heartbeat';
  channel: string;
  payload: any;
  timestamp: string;
  message_id: string;
}

export interface WSSubscription {
  channel: string;
  filters?: Record<string, any>;
  clientId: string;
  sessionId: string;
  createdAt: Date;
}

// Service Discovery Types
export interface ServiceInstance {
  id: string;
  name: string;
  host: string;
  port: number;
  health: 'healthy' | 'unhealthy' | 'unknown';
  weight: number;
  metadata?: Record<string, any>;
  lastHealthCheck: Date;
}

export interface LoadBalancerStrategy {
  selectInstance(instances: ServiceInstance[]): ServiceInstance | null;
  updateHealth(instanceId: string, health: 'healthy' | 'unhealthy'): void;
}

// Logging Types
export interface LogEntry {
  timestamp: string;
  level: 'error' | 'warn' | 'info' | 'debug';
  message: string;
  requestId?: string;
  userId?: string;
  ip?: string;
  userAgent?: string;
  method?: string;
  url?: string;
  statusCode?: number;
  responseTime?: number;
  metadata?: Record<string, any>;
}

export interface AuditLogEntry extends LogEntry {
  action: string;
  resource: string;
  resourceId?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  sessionId?: string;
}

// Health Check Types
export interface HealthCheck {
  name: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  message?: string;
  data?: Record<string, any>;
  lastCheck: Date;
}

export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  checks: HealthCheck[];
  uptime: number;
  timestamp: string;
}

// Metrics Types
export interface MetricsConfig {
  enabled: boolean;
  port: number;
  endpoint: string;
}

export interface ApiMetrics {
  requestCount: number;
  errorCount: number;
  averageResponseTime: number;
  activeConnections: number;
  rateLimitHits: number;
  circuitBreakerTrips: number;
}

// API Versioning Types
export interface ApiVersion {
  version: string;
  deprecated?: boolean;
  sunsetDate?: string;
  supportLevel: 'active' | 'maintenance' | 'deprecated';
}

// Compliance Types
export interface ComplianceCheck {
  type: 'pci_dss' | 'aml' | 'kyc' | 'travel_rule';
  status: 'pending' | 'passed' | 'failed' | 'review_required';
  score?: number;
  reason?: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

// Error Types
export interface ApiError {
  code: string;
  message: string;
  statusCode: number;
  details?: Record<string, any>;
  timestamp: string;
  requestId?: string;
}

// Route Configuration Types
export interface RouteConfig {
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  version: string;
  authentication?: boolean;
  authorization?: string[];
  rateLimit?: RateLimitOptions;
  validation?: any; // Joi schema
  target?: string;
  circuitBreaker?: CircuitBreakerOptions;
}

// Service Configuration Types
export interface ServiceConfig {
  name: string;
  version: string;
  host: string;
  port: number;
  healthCheck: string;
  loadBalancer: LoadBalancerStrategy;
  circuitBreaker: CircuitBreakerOptions;
  timeout: number;
  retries: number;
}
