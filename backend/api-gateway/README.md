# SOVR API Gateway

A comprehensive, production-ready API Gateway for the SOVR Financial Platform, built with TypeScript, Node.js, and Express.js. This gateway implements enterprise-grade security, authentication, authorization, rate limiting, circuit breakers, WebSocket management, and compliance features.

## 🚀 Features

### Core Features
- **Authentication & Authorization**: JWT tokens, OAuth2, API keys, role-based access control
- **Rate Limiting & Throttling**: Distributed rate limiting with Redis, per-tenant limits
- **TLS/SSL Termination**: HTTPS support with automatic certificate management
- **Input Validation & Sanitization**: Joi schema validation with XSS protection
- **API Versioning**: Semantic versioning with deprecation support
- **Load Balancing**: Round-robin, least-connections, IP-hash strategies
- **Circuit Breaker Patterns**: Service resilience with automatic failover
- **Request/Response Logging**: Comprehensive audit trails for compliance
- **Health Checks**: Distributed health monitoring with multiple endpoints
- **WebSocket Manager**: Real-time communication with subscription management

### Security Features
- **PCI DSS Compliance**: Built-in compliance controls for financial services
- **Security Headers**: Helmet.js integration with CSP, HSTS, and XSS protection
- **Input Sanitization**: XSS, injection attack prevention
- **Audit Logging**: Tamper-evident logs for regulatory compliance
- **Risk-based Authentication**: MFA verification and risk scoring
- **Brute Force Protection**: Rate limiting and monitoring

### Performance & Monitoring
- **Prometheus Metrics**: Built-in metrics collection and monitoring
- **Request Tracing**: Correlation IDs and distributed tracing support
- **Performance Monitoring**: Response time tracking and alerting
- **Circuit Breaker Monitoring**: Service health and failure tracking
- **WebSocket Metrics**: Connection and message statistics

## 📋 Prerequisites

- Node.js 18.0.0 or higher
- Redis 6.0 or higher (for rate limiting and caching)
- PostgreSQL 13+ (for application data)
- SSL certificates (for HTTPS in production)

## 🛠️ Installation

1. **Clone the repository**
   ```bash
   cd backend/api-gateway
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Environment setup**
   ```bash
   cp .env.example .env
   ```

4. **Configure environment variables**
   Edit `.env` file with your configuration:

   ```env
   # Server Configuration
   NODE_ENV=development
   PORT=8080
   HOST=localhost

   # JWT Configuration
   JWT_SECRET=your-super-secret-jwt-key-change-in-production
   JWT_EXPIRES_IN=24h
   JWT_REFRESH_EXPIRES_IN=7d

   # Redis Configuration
   REDIS_URL=redis://localhost:6379

   # Database Configuration
   DATABASE_URL=postgresql://username:password@localhost:5432/sovrdb

   # Security Configuration
   SESSION_SECRET=your-session-secret
   COOKIE_SECRET=your-cookie-secret
   ENCRYPTION_KEY=your-encryption-key-32-chars

   # SSL Configuration
   SSL_ENABLED=true
   SSL_KEY_PATH=./certs/private.key
   SSL_CERT_PATH=./certs/certificate.crt

   # Compliance Configuration
   PCI_DSS_MODE=true
   AUDIT_LOG_RETENTION_DAYS=2555
   ```

5. **Build the application**
   ```bash
   npm run build
   ```

6. **Start the server**
   ```bash
   # Development
   npm run dev

   # Production
   npm start
   ```

## 🏗️ Architecture

### Core Components

```
┌─────────────────────────────────────────────────────────────┐
│                    API Gateway                              │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │ Auth Service │  │ Rate Limiter │  │  Circuit     │    │
│  │              │  │              │  │  Breaker     │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │ Load         │  │ WebSocket    │  │  Metrics     │    │
│  │ Balancer     │  │ Manager      │  │  Collector   │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │ Health       │  │ Audit        │  │  Validation  │    │
│  │ Checker      │  │ Logger       │  │  Service     │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
└─────────────────────────────────────────────────────────────┘
           │                  │                    │
    ┌──────▼──────┐    ┌──────▼──────┐    ┌──────▼──────┐
    │ Microservice│    │   Redis     │    │   Database  │
    │    Layer    │    │   Cache     │    │             │
    └─────────────┘    └─────────────┘    └─────────────┘
```

### Service Registry

The gateway maintains a service registry with health checking:

- **Account Service**: User management and authentication
- **Transaction Service**: Financial transaction processing
- **Wallet Service**: Digital wallet management
- **Blockchain Service**: Cryptocurrency operations
- **Compliance Service**: Regulatory compliance checks

## 🔧 Configuration

### Rate Limiting

Configure per-endpoint rate limits:

```typescript
// Example rate limiting configuration
const rateLimitConfig = {
  public_endpoints: { windowMs: 60000, maxRequests: 20 },
  authenticated_endpoints: { windowMs: 60000, maxRequests: 500 },
  trading_endpoints: { windowMs: 60000, maxRequests: 100 },
};
```

### Circuit Breaker

Service-level circuit breaker configuration:

```typescript
const circuitBreakerConfig = {
  timeout: 30000,
  errorThresholdPercentage: 10,
  resetTimeout: 60000,
};
```

### Load Balancing

Choose from multiple strategies:

- **Round Robin**: Distribute requests evenly
- **Least Connections**: Route to least busy service
- **IP Hash**: Consistent routing based on client IP

## 📡 API Documentation

### Authentication Endpoints

#### POST `/api/v1/auth/login`
User authentication endpoint.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "securePassword123",
  "device_fingerprint": "device-fingerprint-hash"
}
```

**Response:**
```json
{
  "status": {
    "code": 200,
    "message": "Login successful",
    "success": true
  },
  "data": {
    "access_token": "jwt-access-token",
    "refresh_token": "jwt-refresh-token",
    "expires_in": 86400,
    "token_type": "Bearer",
    "user": {
      "id": "user-123",
      "email": "user@example.com",
      "roles": ["user"],
      "kyc_level": 2
    }
  }
}
```

#### POST `/api/v1/auth/refresh`
Refresh access token using refresh token.

**Request:**
```json
{
  "refresh_token": "jwt-refresh-token"
}
```

### Protected Endpoints

All protected endpoints require a Bearer token in the Authorization header:

```
Authorization: Bearer <access_token>
```

#### GET `/api/v1/users/profile`
Get authenticated user profile.

**Response:**
```json
{
  "status": { "code": 200, "message": "Profile retrieved", "success": true },
  "data": {
    "id": "user-123",
    "email": "user@example.com",
    "roles": ["user"],
    "kyc_level": 2,
    "risk_score": 0.3
  }
}
```

#### GET `/api/v1/wallets`
Get user wallets.

**Response:**
```json
{
  "status": { "code": 200, "message": "Wallets retrieved", "success": true },
  "data": {
    "wallets": [
      {
        "id": "wallet-1",
        "name": "Main Wallet",
        "type": "multi_currency",
        "currencies": ["USD", "BTC", "ETH"],
        "balance": {
          "USD": 1000.00,
          "BTC": 0.1,
          "ETH": 1.5
        },
        "status": "active"
      }
    ]
  }
}
```

## 🔌 WebSocket API

### Connection

Connect to WebSocket endpoint:

```javascript
const ws = new WebSocket('wss://your-domain.com/ws');

ws.onopen = () => {
  // Authenticate
  ws.send(JSON.stringify({
    type: 'auth',
    payload: { access_token: 'your-jwt-token' }
  }));
};
```

### Subscription

Subscribe to real-time events:

```javascript
ws.send(JSON.stringify({
  type: 'subscribe',
  payload: {
    channels: ['wallet.balance', 'transaction.status'],
    filters: { wallet_id: 'wallet-1' }
  }
}));
```

### Available Channels

- `wallet.balance`: Balance updates
- `wallet.transactions`: Transaction notifications
- `blockchain.events`: Blockchain events
- `market.data`: Price updates
- `compliance.alerts`: Compliance notifications

## 🏥 Health Checks

### Standard Endpoints

- `GET /health` - Overall health status
- `GET /health/ready` - Readiness check
- `GET /health/live` - Liveness probe

### Health Check Response

```json
{
  "status": "healthy",
  "checks": [
    {
      "name": "database",
      "status": "healthy",
      "message": "Database connection healthy",
      "lastCheck": "2025-10-30T10:47:37.000Z"
    },
    {
      "name": "redis",
      "status": "healthy",
      "message": "Redis connection healthy",
      "lastCheck": "2025-10-30T10:47:37.000Z"
    }
  ],
  "uptime": 3600,
  "timestamp": "2025-10-30T10:47:37.000Z"
}
```

## 📊 Monitoring & Metrics

### Prometheus Metrics

Access metrics at `GET /metrics`:

```text
# HELP http_requests_total Total number of HTTP requests
# TYPE http_requests_total counter
http_requests_total{method="GET",route="/health",status_code="200",version="v1"} 42

# HELP http_request_duration_seconds Duration of HTTP requests in seconds
# TYPE http_request_duration_seconds histogram
http_request_duration_seconds_bucket{method="GET",route="/health",status_code="200",version="v1",le="0.01"} 0
```

### Custom Metrics

- `active_connections` - Number of active connections
- `rate_limit_hits_total` - Rate limit violations
- `circuit_breaker_trips_total` - Circuit breaker activations
- `compliance_checks_total` - Compliance check results

## 🔒 Security

### Authentication

Supports multiple authentication methods:

1. **JWT Tokens**: Bearer token authentication
2. **API Keys**: Header-based API key authentication  
3. **OAuth2**: Third-party OAuth providers

### Authorization

Role-based access control with permissions:

- `admin`: Full system access
- `user`: Standard user access
- `moderator`: Content moderation access

### Compliance

Built-in compliance features:

- **PCI DSS**: Payment card industry standards
- **SOX**: Financial reporting controls
- **AML**: Anti-money laundering checks
- **KYC**: Know your customer verification

## 🧪 Testing

### Unit Tests
```bash
npm test
```

### Integration Tests
```bash
npm run test:integration
```

### Load Testing
```bash
npm run test:load
```

## 🚀 Deployment

### Docker Deployment

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY dist/ ./dist/
EXPOSE 8080
CMD ["node", "dist/index.js"]
```

### Kubernetes Deployment

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-gateway
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api-gateway
  template:
    metadata:
      labels:
        app: api-gateway
    spec:
      containers:
      - name: api-gateway
        image: sovr/api-gateway:latest
        ports:
        - containerPort: 8080
        env:
        - name: NODE_ENV
          value: "production"
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
```

### Environment-Specific Configurations

#### Development
```env
NODE_ENV=development
LOG_LEVEL=debug
METRICS_ENABLED=true
```

#### Production
```env
NODE_ENV=production
LOG_LEVEL=info
SSL_ENABLED=true
METRICS_ENABLED=true
```

## 🔧 Troubleshooting

### Common Issues

1. **Rate Limit Exceeded**
   - Check rate limit configuration
   - Verify Redis connectivity
   - Review client IP identification

2. **Authentication Failures**
   - Verify JWT secret configuration
   - Check token expiration times
   - Validate token format

3. **Circuit Breaker Trips**
   - Check downstream service health
   - Review circuit breaker thresholds
   - Monitor error rates

### Logs

Check application logs:

```bash
# View logs
tail -f logs/api-gateway-$(date +%Y-%m-%d).log

# Search for errors
grep ERROR logs/api-gateway-*.log

# Performance metrics
grep "Slow request" logs/api-gateway-*.log
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

### Development Guidelines

- Follow TypeScript best practices
- Write comprehensive tests
- Document all public APIs
- Maintain backward compatibility
- Follow security guidelines

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 📞 Support

For support and questions:

- 📧 Email: support@sovr.finance
- 📚 Documentation: [docs.sovr.finance](https://docs.sovr.finance)
- 🐛 Issues: [GitHub Issues](https://github.com/sovr-finance/api-gateway/issues)

## 🙏 Acknowledgments

- Express.js community
- Node.js ecosystem
- Security research community
- Open source contributors

---

**SOVR API Gateway v1.0.0** - Enterprise-grade API management for financial services.
