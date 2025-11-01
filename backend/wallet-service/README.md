# Wallet Management Service

A comprehensive, production-ready Wallet Management Service with KMS/HSM integration supporting custodial and non-custodial wallets across multiple blockchains.

## Features

### 🏦 Wallet Management
- **Custodial Wallets**: Full service control with private key management
- **Non-Custodial Wallers**: User-controlled wallets with hardware wallet support
- **Multi-Chain Support**: Ethereum, Polygon, BSC, Bitcoin
- **Network Support**: Mainnet and testnet environments

### 🔐 Security & Compliance
- **HSM/KMS Integration**: AWS KMS, CloudHSM, and custom HSM support
- **Key Management**: Generation, rotation, backup, and secure storage
- **Encryption**: AES-256-GCM with Argon2 key derivation
- **Audit Logging**: Comprehensive security event tracking
- **Access Control**: Multi-factor authentication and role-based permissions

### 🌐 Blockchain Integration
- **Web3 Providers**: Multi-provider redundancy with failover
- **Gas Management**: Real-time gas price monitoring and estimation
- **Transaction Support**: Send, receive, batch operations
- **Balance Monitoring**: Real-time balance tracking with USD conversion
- **Block Explorer Integration**: Transaction and address verification

### 🏗️ Architecture
- **Microservices**: Modular, scalable architecture
- **Database**: PostgreSQL with Redis caching
- **REST API**: Comprehensive RESTful endpoints
- **WebSocket**: Real-time event streaming
- **Rate Limiting**: Request throttling and DDoS protection

### 📊 Monitoring & Observability
- **Health Checks**: Service and dependency monitoring
- **Metrics**: Performance and usage analytics
- **Alerting**: Security event notifications
- **Compliance**: Audit trail for regulatory requirements

## Quick Start

### Prerequisites
- Node.js 18+ 
- PostgreSQL 13+
- Redis 6+
- Docker (optional)

### Installation

```bash
# Clone the repository
git clone <repository-url>
cd backend/wallet-service

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env
# Edit .env with your configuration

# Initialize database
npm run db:init

# Start the service
npm run dev
```

### Environment Configuration

```bash
# Server Configuration
PORT=3000
NODE_ENV=production

# Database Configuration
DATABASE_URL=postgresql://username:password@localhost:5432/wallet_db
REDIS_URL=redis://localhost:6379

# Encryption Configuration
MASTER_KEY_ENCRYPTION_KEY=your-32-character-secret-key
KEY_DERIVATION_SALT=your-salt-for-key-derivation

# Blockchain Configuration
ETHEREUM_RPC_URL=https://mainnet.infura.io/v3/your-project-id
POLYGON_RPC_URL=https://polygon-rpc.com
BSC_RPC_URL=https://bsc-dataseed.binance.org

# HSM/KMS Configuration
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-aws-access-key
AWS_SECRET_ACCESS_KEY=your-aws-secret-key
AWS_KMS_KEY_ID=your-kms-key-id
```

## API Documentation

### Wallet Management

#### Create Wallet
```http
POST /wallets
Content-Type: application/json

{
  "userId": "user-123",
  "type": "custodial",
  "blockchain": "ethereum",
  "network": "mainnet",
  "metadata": { "description": "Primary wallet" },
  "tags": ["primary", "ethereum"]
}
```

#### Get Wallet
```http
GET /wallets/:id
Authorization: Bearer <token>
```

#### Update Wallet
```http
PUT /wallets/:id
Content-Type: application/json

{
  "metadata": { "updated": true },
  "tags": ["updated-tag"]
}
```

### Address Management

#### Generate Address
```http
POST /wallets/:id/addresses
Content-Type: application/json

{
  "blockchain": "ethereum",
  "network": "mainnet",
  "derivationPath": "m/44'/60'/0'/0/0"
}
```

#### Validate Address
```http
POST /wallets/validate-address
Content-Type: application/json

{
  "address": "0x742d35Cc6634C0532925a3b8D4075d9b8D3b5F9f",
  "blockchain": "ethereum"
}
```

### Transaction Management

#### Send Transaction
```http
POST /transactions
Content-Type: application/json

{
  "from": "0x742d35Cc6634C0532925a3b8D4075d9b8D3b5F9f",
  "to": "0x0987654321098765432109876543210987654321",
  "value": "1.0",
  "gasLimit": "21000",
  "gasPrice": "20",
  "blockchain": "ethereum",
  "network": "mainnet"
}
```

#### Get Transaction
```http
GET /transactions/:hash?blockchain=ethereum&network=mainnet
```

#### Get Transaction History
```http
GET /wallets/:id/transactions?limit=20&offset=0
```

### Balance Management

#### Get Balances
```http
GET /wallets/:id/balances?blockchain=ethereum
```

#### Refresh Balances
```http
POST /wallets/:id/balances/refresh
```

### Network Information

#### Get Gas Price
```http
GET /gas-price/:blockchain/:network
```

#### Get Network Info
```http
GET /network/:blockchain/:network
```

### Security & Audit

#### Get Audit Logs
```http
GET /audit?userId=user-123&limit=20&page=1
```

#### Get Security Events
```http
GET /security/events?severity=high&resolved=false
```

#### Resolve Security Event
```http
PATCH /security/events/:id/resolve
Content-Type: application/json

{
  "resolvedBy": "admin-123",
  "notes": "Investigated and resolved"
}
```

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    Wallet Management Service                │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │   REST API   │  │  WebSocket   │  │   Rate       │    │
│  │   Endpoints  │  │     API      │  │  Limiter     │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │   Wallet     │  │  Transaction │  │   Balance    │    │
│  │  Management  │  │  Management  │  │  Management  │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │ Blockchain   │  │    HSM/      │  │  Secure      │    │
│  │  Providers   │  │     KMS      │  │  Storage     │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │ PostgreSQL   │  │    Redis     │  │    Audit     │    │
│  │  Database    │  │    Cache     │  │   Logging    │    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
└─────────────────────────────────────────────────────────────┘
```

## Security Features

### Key Management
- **HSM Integration**: AWS KMS, CloudHSM support
- **Key Rotation**: Automatic and manual key rotation
- **Backup & Recovery**: Secure key backup and restore
- **Access Control**: Role-based key access

### Encryption
- **Data Encryption**: AES-256-GCM for sensitive data
- **Key Derivation**: Argon2 for password-based keys
- **Transport Security**: TLS 1.3 for all communications
- **At Rest Encryption**: Database and storage encryption

### Audit & Compliance
- **Comprehensive Logging**: All operations logged
- **Security Events**: Automatic threat detection
- **Compliance Reports**: Regulatory compliance support
- **Retention Policies**: Configurable log retention

### Authentication & Authorization
- **Multi-Factor Authentication**: TOTP and SMS support
- **JWT Tokens**: Secure session management
- **Role-Based Access**: Granular permission system
- **API Rate Limiting**: DDoS protection

## Deployment

### Docker Deployment

```bash
# Build the image
docker build -t wallet-service .

# Run with docker-compose
docker-compose up -d
```

### Kubernetes Deployment

```bash
# Apply Kubernetes manifests
kubectl apply -f k8s/

# Check deployment status
kubectl get pods -l app=wallet-service
```

### Manual Deployment

```bash
# Build the application
npm run build

# Run database migrations
npm run db:migrate

# Start the service
npm start
```

## Configuration

### Database Configuration

```sql
-- Create database
CREATE DATABASE wallet_db;

-- Create user
CREATE USER wallet_user WITH PASSWORD 'secure_password';

-- Grant permissions
GRANT ALL PRIVILEGES ON DATABASE wallet_db TO wallet_user;
```

### Redis Configuration

```bash
# redis.conf
bind 0.0.0.0
port 6379
requirepass your_redis_password
```

### HSM/KMS Configuration

```javascript
// HSM Configuration
const hsmConfig = {
  type: 'aws_kms',
  region: 'us-east-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  keyId: process.env.AWS_KMS_KEY_ID
};
```

## Testing

```bash
# Run unit tests
npm test

# Run integration tests
npm run test:integration

# Run security tests
npm run test:security

# Run all tests with coverage
npm run test:coverage
```

## Monitoring

### Health Checks

```bash
# Check service health
curl http://localhost:3000/health

# Check specific components
curl http://localhost:3000/health/database
curl http://localhost:3000/health/redis
curl http://localhost:3000/health/kms
```

### Metrics

The service exposes Prometheus metrics at `/metrics`:

- `wallet_operations_total`: Total wallet operations
- `transaction_volume`: Transaction volume metrics
- `error_rate`: Error rate monitoring
- `response_time`: API response times

### Logging

Logs are structured and can be integrated with ELK stack:

```json
{
  "timestamp": "2024-01-01T00:00:00.000Z",
  "level": "info",
  "service": "wallet-service",
  "event": "wallet_created",
  "userId": "user-123",
  "walletId": "wallet-456",
  "ip": "192.168.1.1"
}
```

## Performance

### Optimization Features
- **Connection Pooling**: Database and Redis connection pools
- **Caching**: Multi-level caching with Redis
- **Rate Limiting**: Request throttling per IP/user
- **Async Operations**: Non-blocking blockchain operations
- **Load Balancing**: Horizontal scaling support

### Scalability
- **Horizontal Scaling**: Stateless service design
- **Database Sharding**: User-based sharding strategy
- **CDN Integration**: Static asset delivery
- **Message Queues**: Async task processing

## Troubleshooting

### Common Issues

#### Database Connection Issues
```bash
# Check database connectivity
psql -h localhost -U wallet_user -d wallet_db

# Check database logs
tail -f /var/log/postgresql/postgresql.log
```

#### Redis Connection Issues
```bash
# Check Redis status
redis-cli ping

# Check Redis logs
tail -f /var/log/redis/redis.log
```

#### HSM Connection Issues
```bash
# Test HSM connectivity
aws kms describe-key --key-id your-key-id

# Check CloudHSM status
aws cloudhsm describe-clusters
```

### Debug Mode

```bash
# Enable debug logging
export LOG_LEVEL=debug

# Enable SQL logging
export DATABASE_LOGGING=true

# Enable Redis debugging
export REDIS_LOGGING=true
```

## Contributing

### Development Setup

```bash
# Clone repository
git clone <repository-url>
cd backend/wallet-service

# Install dependencies
npm install

# Set up development environment
cp .env.example .env.development
# Edit .env.development

# Start development services
docker-compose -f docker-compose.dev.yml up -d

# Run tests
npm test

# Run linting
npm run lint

# Start development server
npm run dev
```

### Code Standards
- **TypeScript**: Strict mode enabled
- **ESLint**: Airbnb configuration
- **Prettier**: Code formatting
- **Husky**: Pre-commit hooks
- **Jest**: Unit testing framework

### Security Guidelines
- **No hardcoded secrets**: Use environment variables
- **Input validation**: All inputs validated
- **SQL injection protection**: Parameterized queries
- **XSS protection**: Input sanitization
- **CSRF protection**: Token validation

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Support

For support and questions:
- **Documentation**: [docs.wallet-service.com](https://docs.wallet-service.com)
- **Issues**: [GitHub Issues](https://github.com/your-org/wallet-service/issues)
- **Security**: security@wallet-service.com
- **Commercial**: enterprise@wallet-service.com

## Changelog

### v1.0.0 (Current)
- Initial release
- Custodial and non-custodial wallet support
- Multi-chain integration (Ethereum, Polygon, BSC)
- HSM/KMS integration
- Comprehensive audit logging
- REST API and WebSocket support
- Production-ready deployment options

### Roadmap
- **v1.1.0**: Hardware wallet integration
- **v1.2.0**: Multi-signature wallet support
- **v1.3.0**: DeFi protocol integration
- **v1.4.0**: Advanced analytics dashboard
- **v2.0.0**: Cross-chain bridge support

---

Built with ❤️ by the Wallet Management Service Team