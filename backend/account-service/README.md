# Account Management Service

A comprehensive, enterprise-grade account management service built with TypeScript/Node.js, featuring real-time blockchain verification, multi-wallet support, and advanced compliance integration.

## 🚀 Features

### Core Functionality
- **Real-time Blockchain Verification** - Live balance and transaction verification from Ethereum, Polygon, BSC, and other networks
- **Multi-wallet Support** - Manage multiple wallets across different blockchains
- **Account Management** - Create, update, and manage financial accounts with BigNumber precision
- **Transaction Processing** - Secure transaction handling with real-time status updates
- **Event Sourcing** - Complete audit trail with immutable event history
- **WebSocket Integration** - Real-time notifications and updates

### Technical Excellence
- **BigNumber Precision** - Financial-grade arithmetic with 18+ decimal precision
- **High Performance** - Redis caching, connection pooling, and optimized queries
- **Scalable Architecture** - Microservices-ready with event-driven design
- **Comprehensive Logging** - Structured logging with correlation IDs
- **Error Handling** - Robust error handling with detailed error responses

### Security & Compliance
- **AML/KYC Integration** - Automated compliance checks and risk assessment
- **Sanctions Screening** - Real-time sanctions list checking
- **Travel Rule Compliance** - Cross-border transaction compliance
- **Rate Limiting** - API rate limiting and DDoS protection
- **Input Validation** - Comprehensive input sanitization and validation

### Integration Ready
- **RESTful APIs** - Complete API endpoints with OpenAPI/Swagger documentation
- **Database Agnostic** - PostgreSQL with flexible schema design
- **Message Queue Support** - Event-driven architecture ready for message queues
- **Monitoring** - Health checks, metrics, and performance monitoring

## 📋 Prerequisites

- Node.js 18+ 
- PostgreSQL 13+
- Redis 6+
- npm or yarn

## 🛠️ Installation

1. **Clone the repository**
```bash
git clone <repository-url>
cd backend/account-service
```

2. **Install dependencies**
```bash
npm install
```

3. **Set up environment variables**
```bash
cp .env.example .env
# Edit .env with your configuration
```

4. **Set up the database**
```bash
# Create database
createdb account_management

# Run migrations
npm run migrate
```

5. **Start the service**
```bash
# Development
npm run dev

# Production
npm run build
npm start
```

## ⚙️ Configuration

### Environment Variables

The service uses the following environment variables (see `.env.example` for full details):

#### Server Configuration
- `NODE_ENV` - Environment (development, production, test)
- `PORT` - Service port (default: 3000)

#### Database Configuration
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` - PostgreSQL connection
- `DB_POOL_MIN`, `DB_POOL_MAX` - Connection pool settings

#### Redis Configuration
- `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` - Redis connection
- `REDIS_KEY_PREFIX`, `REDIS_TTL_SECONDS` - Cache settings

#### Blockchain Configuration
- `ETH_RPC_URL`, `ETH_WS_URL` - Ethereum RPC and WebSocket endpoints
- `POLYGON_RPC_URL`, `POLYGON_WS_URL` - Polygon endpoints
- `BSC_RPC_URL`, `BSC_WS_URL` - BSC endpoints
- `CHAIN_CONFIRMATIONS` - Block confirmation threshold

#### Security
- `JWT_SECRET` - JWT signing secret
- `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS` - Rate limiting
- `BCRYPT_ROUNDS` - Password hashing rounds

## 📚 API Documentation

### Authentication

All API endpoints require JWT authentication:

```bash
Authorization: Bearer <your-jwt-token>
```

### Core Endpoints

#### Users
- `GET /api/users/{id}` - Get user details
- `GET /api/users/{id}/status` - Get user status summary
- `GET /api/users/{id}/accounts` - Get user accounts
- `GET /api/users/{id}/activity` - Get user activity

#### Accounts
- `POST /api/accounts` - Create new account
- `GET /api/accounts/{id}` - Get account details
- `PUT /api/accounts/{id}` - Update account
- `DELETE /api/accounts/{id}` - Delete account
- `GET /api/accounts/user/{userId}` - Get user accounts
- `POST /api/accounts/{id}/check-limits` - Check account limits

#### Wallets
- `POST /api/wallets` - Create new wallet
- `GET /api/wallets/{id}` - Get wallet details
- `GET /api/wallets/user/{userId}` - Get user wallets
- `POST /api/wallets/{id}/sync` - Sync balance from blockchain
- `POST /api/wallets/{id}/verify-ownership` - Verify wallet ownership
- `GET /api/wallets/{id}/balance-history` - Get balance history
- `POST /api/wallets/{id}/subscribe` - Subscribe to balance updates
- `POST /api/wallets/{id}/unsubscribe` - Unsubscribe from updates

#### Transactions
- `POST /api/transactions` - Create transaction
- `GET /api/transactions/{id}` - Get transaction details
- `GET /api/transactions/account/{accountId}` - Get account transactions
- `POST /api/transactions/{id}/verify` - Verify transaction on blockchain

#### Compliance
- `POST /api/compliance/aml-check` - Perform AML check
- `POST /api/compliance/sanctions-screening` - Perform sanctions screening
- `POST /api/compliance/travel-rule-check` - Check Travel Rule compliance
- `POST /api/compliance/risk-score` - Update user risk score
- `POST /api/compliance/comprehensive-check` - Comprehensive compliance check
- `GET /api/compliance/report/{userId}` - Generate compliance report

#### Health Checks
- `GET /api/health` - Overall health check
- `GET /api/health/ready` - Readiness probe
- `GET /api/health/live` - Liveness probe
- `GET /api/health/metrics` - Service metrics

### WebSocket Events

Connect to WebSocket endpoint for real-time updates:

```
ws://localhost:3000?token=<jwt-token>&connectionId=<unique-id>
```

#### Supported Events

- `BALANCE_UPDATE` - Wallet balance changed
- `TRANSACTION_UPDATE` - Transaction status changed
- `ACCOUNT_STATUS_CHANGE` - Account status updated
- `KYC_UPDATE` - KYC status changed
- `COMPLIANCE_ALERT` - Compliance issue detected

#### WebSocket API

```javascript
// Subscribe to wallet balance updates
{
  "type": "SUBSCRIBE",
  "data": {
    "subscriptionType": "wallet",
    "resourceId": "wallet-id"
  }
}

// Send heartbeat
{
  "type": "PING"
}
```

## 🏗️ Architecture

### Service Layers

1. **API Layer** - Express.js routes and middleware
2. **Service Layer** - Business logic and domain services
3. **Data Layer** - Database and Redis abstractions
4. **Integration Layer** - Blockchain and external service integration
5. **Infrastructure Layer** - Logging, monitoring, and utilities

### Key Components

#### Account Service
- Account lifecycle management
- Balance tracking with BigNumber precision
- Limit checking and validation
- Real-time blockchain verification

#### Wallet Service
- Multi-blockchain wallet management
- Real-time balance synchronization
- Ownership verification
- Subscription management

#### Blockchain Service
- Real-time blockchain integration
- Transaction verification
- Event streaming
- Multi-chain support

#### Event Sourcing Service
- Immutable event history
- Aggregate reconstruction
- Audit trail compliance
- Performance optimization

#### Compliance Service
- AML/KYC integration
- Sanctions screening
- Travel Rule compliance
- Risk assessment

#### WebSocket Service
- Real-time notifications
- Connection management
- Event broadcasting
- Subscription handling

## 📊 Database Schema

The service uses PostgreSQL with the following main tables:

- `users` - User accounts with KYC/AML status
- `wallets` - Blockchain wallets
- `accounts` - Financial accounts
- `transactions` - Transaction history
- `balance_snapshots` - Balance audit trail
- `blockchain_events` - Real-time blockchain events
- `event_store` - Event sourcing store
- `compliance_checks` - Compliance check results

See `src/database/schema.sql` for complete schema definition.

## 🔐 Security Features

### Authentication & Authorization
- JWT-based authentication
- Role-based access control
- API rate limiting
- Request validation and sanitization

### Data Protection
- Input sanitization
- SQL injection prevention
- XSS protection
- CSRF protection

### Compliance
- Audit logging
- GDPR compliance
- PCI DSS ready
- SOX compliant event sourcing

## 📈 Monitoring & Observability

### Health Checks
- Database connectivity
- Redis connectivity
- Blockchain service health
- WebSocket service status

### Metrics
- Request latency
- Error rates
- Database query performance
- Memory and CPU usage

### Logging
- Structured JSON logging
- Correlation ID tracking
- Performance logging
- Security event logging

## 🧪 Testing

```bash
# Run unit tests
npm test

# Run with coverage
npm run test:coverage

# Run integration tests
npm run test:integration
```

## 🚀 Deployment

### Development
```bash
npm run dev
```

### Production
```bash
npm run build
npm start
```

### Docker
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY dist/ ./dist/
EXPOSE 3000
CMD ["node", "dist/server.js"]
```

## 📝 API Examples

### Create Account
```bash
curl -X POST http://localhost:3000/api/accounts \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "uuid-user-id",
    "walletId": "uuid-wallet-id", 
    "accountType": "CHECKING",
    "currency": "USD",
    "dailyLimit": "10000.00"
  }'
```

### Get Balance
```bash
curl -X GET http://localhost:3000/api/wallets/uuid-wallet-id \
  -H "Authorization: Bearer <token>"
```

### Create Transaction
```bash
curl -X POST http://localhost:3000/api/transactions \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "fromAccountId": "uuid-account-id",
    "toAddress": "0x1234567890123456789012345678901234567890",
    "amount": "100.50",
    "currency": "USD",
    "chain": "ethereum",
    "description": "Payment for services"
  }'
```

## 🔧 Development

### Project Structure
```
src/
├── config/          # Configuration files
├── controllers/     # API controllers
├── database/        # Database connections and schema
├── middleware/      # Express middleware
├── routes/          # API routes
├── services/        # Business logic services
├── types/           # TypeScript type definitions
├── utils/           # Utility functions
├── blockchain/      # Blockchain integration
└── scripts/         # Database migrations and scripts
```

### Development Commands
```bash
npm run dev          # Start development server
npm run build        # Build for production
npm run lint         # Run ESLint
npm run lint:fix     # Fix ESLint issues
npm run migrate      # Run database migrations
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License.

## 📞 Support

For support and questions:
- Create an issue in the repository
- Contact the development team
- Check the API documentation

## 🔄 Changelog

### v1.0.0
- Initial release
- Real-time blockchain verification
- Multi-wallet support
- Event sourcing implementation
- Compliance integration
- WebSocket real-time updates
- Comprehensive API endpoints

---

**Built with ❤️ for enterprise-grade blockchain financial services**
