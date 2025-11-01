# Transaction Processing Service

A comprehensive transaction processing service built with TypeScript/Node.js featuring atomic operations, payment processing, compliance validation, blockchain integration, and real-time updates.

## 🚀 Features

- **Atomic Transaction Operations** - Database transactions with rollback capabilities
- **Transaction Lifecycle Management** - Complete state management from creation to completion
- **Payment Initiation & Authorization** - Multi-gateway payment processing (Stripe, PayPal)
- **Settlement & Reconciliation** - Automated settlement processing with reconciliation
- **Refund & Chargeback Handling** - Automated refund processing with gateway integration
- **Idempotency for Duplicate Prevention** - Request deduplication with expiration
- **Real-time Status Updates** - WebSocket-based live transaction updates
- **Payment Gateway Integration** - Support for multiple payment providers
- **Cross-chain Transaction Support** - Blockchain transactions (Ethereum, Polygon, BSC)
- **Compliance Validation Hooks** - KYC, AML, fraud detection, sanctions screening
- **Event-driven Architecture** - RabbitMQ message queue integration
- **Comprehensive Error Handling** - Retry logic with exponential backoff
- **API Rate Limiting** - Protection against abuse and DDoS

## 🏗️ Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   REST API      │    │   WebSocket     │    │   Webhook       │
│   Endpoints     │    │   Service       │    │   Handler       │
└─────────┬───────┘    └─────────┬───────┘    └─────────┬───────┘
          │                      │                      │
          └──────────────┬───────┴──────────────────────┘
                         │
          ┌──────────────▼──────────────────────┐
          │        Transaction Service         │
          │     (Core Business Logic)          │
          └──────────────┬──────────────────────┘
                         │
    ┌────────────────────┼────────────────────┐
    ▼                    ▼                    ▼
┌──────────┐  ┌──────────────┐  ┌─────────────────┐
│ Database │  │   Message    │  │  Compliance     │
│  (PostgreSQL) │   Queue      │  │  Service        │
└──────────┘  │  (RabbitMQ)   │  └─────────────────┘
              └──────────────┘           │
                                        │
                       ┌────────────────┼────────────────┐
                       ▼                ▼                ▼
              ┌─────────────────┐  ┌──────────────┐  ┌─────────────────┐
              │ Payment Gateway │  │ Blockchain   │  │   Settlement    │
              │   Service       │  │   Service    │  │    Service      │
              └─────────────────┘  └──────────────┘  └─────────────────┘
```

## 📦 Installation

### Prerequisites

- Node.js 18+
- PostgreSQL 13+
- Redis 6+
- RabbitMQ 3.8+
- Stripe Account (for payment processing)

### Setup

1. **Clone the repository**
```bash
git clone <repository-url>
cd backend/transaction-service
```

2. **Install dependencies**
```bash
npm install
```

3. **Environment Configuration**
```bash
cp .env.example .env
```

Edit `.env` with your configuration:
```env
# Database
DATABASE_URL=postgresql://postgres:password@localhost:5432/transaction_db

# Redis
REDIS_URL=redis://localhost:6379

# RabbitMQ
RABBITMQ_URL=amqp://localhost:5672

# Payment Gateways
STRIPE_SECRET_KEY=sk_test_your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret

# Blockchain
ETHEREUM_RPC_URL=https://mainnet.infura.io/v3/your_project_id
POLYGON_RPC_URL=https://polygon-rpc.com
BSC_RPC_URL=https://bsc-dataseed.binance.org
```

4. **Database Setup**
```bash
# Create database
createdb transaction_db

# Run migrations
psql transaction_db < src/database/migrations/001_initial_schema.sql
```

5. **Start Services**
```bash
# Development
npm run dev

# Production
npm run build
npm start
```

## 🔌 API Endpoints

### Transactions

#### Create Transaction
```http
POST /api/v1/transactions
Content-Type: application/json

{
  "user_id": "uuid",
  "payment_method_id": "uuid",
  "amount": "100.00",
  "currency": "USD",
  "description": "Payment for services",
  "metadata": {
    "order_id": "order123"
  },
  "idempotency_key": "unique-key-123"
}
```

#### Get Transaction
```http
GET /api/v1/transactions/{id}
```

#### Process Payment
```http
POST /api/v1/transactions/{id}/pay
Content-Type: application/json

{
  "payment_source": "card",
  "payment_details": {
    "payment_method_id": "pm_1234567890"
  }
}
```

#### Cancel Transaction
```http
POST /api/v1/transactions/{id}/cancel
Content-Type: application/json

{
  "reason": "Customer request"
}
```

### Refunds

#### Create Refund
```http
POST /api/v1/refunds
Content-Type: application/json

{
  "transaction_id": "uuid",
  "amount": "50.00",
  "reason": "Service not delivered",
  "metadata": {
    "refund_reason": "customer_complaint"
  }
}
```

### Compliance

#### Run Compliance Check
```http
POST /api/v1/compliance/check
Content-Type: application/json

{
  "transaction_id": "uuid",
  "check_type": "fraud",
  "data": {
    "amount": "100.00",
    "currency": "USD",
    "user_id": "uuid"
  }
}
```

#### Get Compliance Report
```http
GET /api/v1/compliance/report/{userId}?start_date=2024-01-01&end_date=2024-01-31
```

### Webhooks

#### Stripe Webhook
```http
POST /webhooks/stripe
Stripe-Signature: v1=signature
```

#### PayPal Webhook
```http
POST /webhooks/paypal
```

#### Generic Webhook
```http
POST /webhooks/generic
Content-Type: application/json

{
  "provider": "custom_provider",
  "event_type": "payment.completed",
  "data": {
    "transaction_id": "uuid",
    "status": "completed"
  }
}
```

## 🔌 WebSocket Connection

Connect to WebSocket for real-time updates:

```javascript
const ws = new WebSocket('ws://localhost:3001/ws?token=your-jwt-token');

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  
  switch (message.type) {
    case 'transaction_update':
      console.log('Transaction updated:', message.data);
      break;
    case 'settlement_update':
      console.log('Settlement updated:', message.data);
      break;
    case 'compliance_result':
      console.log('Compliance result:', message.data);
      break;
  }
};

// Subscribe to user-specific updates
ws.send(JSON.stringify({
  type: 'subscribe',
  data: {
    channel: 'user:user-uuid'
  }
}));
```

## 📊 Message Queue Events

### Transaction Events
- `transaction.created` - New transaction created
- `transaction.completed` - Transaction completed successfully
- `transaction.failed` - Transaction failed
- `transaction.cancelled` - Transaction cancelled

### Payment Gateway Events
- `payment.processing` - Payment processing started
- `payment.completed` - Payment completed
- `payment.failed` - Payment failed
- `refund.completed` - Refund processed

### Compliance Events
- `compliance.check.requested` - Compliance check initiated
- `compliance.check.completed` - Compliance check finished

### Settlement Events
- `settlement.processing` - Settlement batch processing
- `settlement.completed` - Settlement completed
- `settlement.reconciliation_discrepancy` - Reconciliation issues found

## 🔧 Configuration

### Rate Limiting
```env
RATE_LIMIT_WINDOW=15      # Time window in minutes
RATE_LIMIT_MAX=100        # Max requests per window
```

### Retry Configuration
```env
MAX_RETRY_ATTEMPTS=3      # Maximum retry attempts
RETRY_DELAY=5000          # Base delay in milliseconds
EXPONENTIAL_BACKOFF=true  # Use exponential backoff
```

### Idempotency
```env
IDEMPOTENCY_KEY_EXPIRY=3600000  # Key expiration in milliseconds
```

## 🛡️ Security Features

- **Helmet.js** - Security headers
- **CORS** - Cross-origin resource sharing
- **Rate Limiting** - Request throttling
- **Input Validation** - Joi schema validation
- **SQL Injection Protection** - Parameterized queries
- **JWT Authentication** - Secure token-based auth
- **Webhook Signature Validation** - Verified webhook sources

## 📈 Monitoring & Observability

### Health Checks
```http
GET /health
GET /ping
```

### Logging
- Structured JSON logging
- Multiple log levels (error, warn, info, debug)
- File and console output
- Service-specific log files

### Metrics
- Transaction processing times
- Payment gateway response times
- Database query performance
- WebSocket connection counts
- Message queue depth

## 🧪 Testing

```bash
# Run unit tests
npm test

# Run tests with coverage
npm run test:coverage

# Run integration tests
npm run test:integration
```

## 🚀 Deployment

### Docker

```dockerfile
FROM node:18-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

COPY dist/ ./dist/
EXPOSE 3001

CMD ["node", "dist/server.js"]
```

### Docker Compose

```yaml
version: '3.8'
services:
  app:
    build: .
    ports:
      - "3001:3001"
    environment:
      - DATABASE_URL=postgresql://postgres:password@db:5432/transaction_db
      - RABBITMQ_URL=amqp://rabbitmq:5672
    depends_on:
      - db
      - redis
      - rabbitmq
  
  db:
    image: postgres:13
    environment:
      POSTGRES_DB: transaction_db
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: password
  
  redis:
    image: redis:6
  
  rabbitmq:
    image: rabbitmq:3.8-management
```

### Kubernetes

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: transaction-service
spec:
  replicas: 3
  selector:
    matchLabels:
      app: transaction-service
  template:
    metadata:
      labels:
        app: transaction-service
    spec:
      containers:
      - name: transaction-service
        image: transaction-service:latest
        ports:
        - containerPort: 3001
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: db-secret
              key: url
```

## 📝 Development Guidelines

### Code Style
- ESLint + Prettier configuration
- TypeScript strict mode
- Comprehensive JSDoc comments

### Database Migrations
- All schema changes via migration files
- Versioned migrations
- Rollback scripts for critical changes

### Error Handling
- Consistent error response format
- Structured logging
- Graceful degradation

### Testing Strategy
- Unit tests for business logic
- Integration tests for API endpoints
- Mock external services
- Test coverage > 80%

## 🤝 Contributing

1. Fork the repository
2. Create feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

For support and questions:
- Create an issue on GitHub
- Check the [documentation](https://docs.example.com)
- Contact the development team

## 🔮 Roadmap

- [ ] Advanced fraud detection ML models
- [ ] Multi-currency support expansion
- [ ] Real-time settlement notifications
- [ ] Enhanced compliance reporting
- [ ] Mobile SDK integration
- [ ] GraphQL API endpoint
- [ ] Enhanced monitoring dashboard
- [ ] Performance optimization
- [ ] Additional blockchain integrations
- [ ] Automated reconciliation improvements
