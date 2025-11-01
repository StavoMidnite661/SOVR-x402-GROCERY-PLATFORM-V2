# Development Environment Deployment Guide

## Overview

This guide provides step-by-step instructions for setting up a local development environment for the SOVR platform.

## Prerequisites

### Required Software
- **Docker**: v20.10+ and Docker Compose v2.0+
- **Node.js**: v18+ (for local service development)
- **Git**: Latest version
- **kubectl**: v1.28+ (for local Kubernetes testing)
- **Helm**: v3.12+
- **Terraform**: v1.5+

### System Requirements
- **RAM**: Minimum 16GB (32GB recommended)
- **CPU**: Minimum 8 cores (16 cores recommended)
- **Storage**: 100GB free space
- **OS**: Linux, macOS, or Windows 10/11 with WSL2

## Quick Start

### 1. Clone Repository

```bash
git clone https://github.com/sovr/sovr-platform.git
cd sovr-platform
```

### 2. Environment Configuration

Create a `.env.development` file:

```bash
# Core Services
NODE_ENV=development
LOG_LEVEL=debug

# Database
POSTGRES_USER=dev_user
POSTGRES_PASSWORD=dev_password
POSTGRES_DB=sovr_dev
POSTGRES_HOST=localhost
POSTGRES_PORT=5432

# Redis
REDIS_PASSWORD=dev_redis_password

# API Gateway
API_GATEWAY_PORT=3000
JWT_SECRET=development_jwt_secret_key
SESSION_SECRET=development_session_secret

# Blockchain Configuration
ETHEREUM_RPC_URL=https://sepolia.infura.io/v3/YOUR_KEY
POLYGON_RPC_URL=https://polygon-mumbai.infura.io/v3/YOUR_KEY
BSC_RPC_URL=https://data-seed-prebsc-1-s1.binance.org:8545/

# Wallet Services
METAMASK_PROJECT_ID=your_metamask_project_id
COINBASE_CLIENT_ID=your_coinbase_client_id
COINBASE_CLIENT_SECRET=your_coinbase_client_secret

# Payment Gateways
STRIPE_SECRET_KEY=sk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
PAYPAL_CLIENT_ID=your_paypal_client_id
PAYPAL_CLIENT_SECRET=your_paypal_client_secret

# Monitoring
PROMETHEUS_URL=http://localhost:9090
GRAFANA_URL=http://localhost:3001

# Security
KMS_PROVIDER=aws
KMS_REGION=us-east-1
KMS_KEY_ID=alias/sovr-dev-key
```

### 3. Local Service Development

#### Start All Services

```bash
# Start infrastructure services
docker-compose -f docker-compose.dev.yml up -d postgres redis

# Wait for services to be ready
sleep 30

# Run database migrations
npm run db:migrate --workspace=@sovr/account-service
npm run db:migrate --workspace=@sovr/wallet-service
npm run db:migrate --workspace=@sovr/transaction-service

# Start all services in development mode
npm run dev
```

#### Individual Service Development

```bash
# Account Service
cd backend/account-service
npm run dev

# Wallet Service (in another terminal)
cd backend/wallet-service
npm run dev

# API Gateway (in another terminal)
cd backend/api-gateway
npm run dev

# Transaction Service (in another terminal)
cd backend/transaction-service
npm run dev

# Compliance Service (in another terminal)
cd backend/compliance-service
npm run dev
```

### 4. Local Kubernetes Development

#### Prerequisites for Local K8s

```bash
# Install Minikube
curl -LO https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64
sudo install minikube-linux-amd64 /usr/local/bin/minikube

# Start Minikube
minikube start --memory=8192 --cpus=4

# Enable required addons
minikube addons enable ingress
minikube addons enable metrics-server
```

#### Deploy to Local Kubernetes

```bash
# Create namespace
kubectl create namespace sovr-dev

# Apply base configurations
kubectl apply -f k8s/base -n sovr-dev

# Deploy with Helm
helm install sovr-dev ./k8s/charts -f ./k8s/overlays/dev/values.yaml -n sovr-dev

# Check deployment status
kubectl get pods -n sovr-dev
kubectl get services -n sovr-dev

# Access services
minikube service api-gateway -n sovr-dev --url
```

## Service-Specific Development

### Backend Services

#### Account Service

```bash
cd backend/account-service

# Install dependencies
npm install

# Run in development mode with hot reload
npm run dev

# Run tests
npm run test
npm run test:watch

# Database operations
npm run db:migrate
npm run db:seed
npm run db:reset
```

**Key Configuration:**
- Port: 3001
- Database: PostgreSQL
- Cache: Redis
- Features: User management, authentication, KYC

#### Wallet Service

```bash
cd backend/wallet-service

# Install dependencies
npm install

# Run in development mode
npm run dev

# Test wallet connections
npm run test:wallets

# Run compliance checks
npm run test:compliance
```

**Key Configuration:**
- Port: 3002
- Supported wallets: MetaMask, Coinbase, Trust Wallet, Rainbow
- Blockchain networks: Ethereum, Polygon, BSC, Solana

#### Transaction Service

```bash
cd backend/transaction-service

# Install dependencies
npm install

# Run in development mode
npm run dev

# Start with transaction processing
npm run dev:processor

# Run integration tests
npm run test:integration
```

**Key Configuration:**
- Port: 3003
- Message queue: RabbitMQ
- Database: PostgreSQL
- Blockchain monitoring: Enabled

#### API Gateway

```bash
cd backend/api-gateway

# Install dependencies
npm install

# Run in development mode
npm run dev

# Test routes
curl http://localhost:3000/health

# Enable debug logging
DEBUG=sovr:* npm run dev
```

**Key Configuration:**
- Port: 3000
- Rate limiting: 1000 requests/minute
- CORS: Enabled for localhost
- Authentication: JWT tokens

#### Compliance Service

```bash
cd backend/compliance-service

# Install dependencies
npm install

# Run in development mode
npm run dev

# Test compliance rules
npm run test:rules

# Run data masking tests
npm run test:masking
```

**Key Configuration:**
- Port: 3004
- Compliance frameworks: GDPR, CCPA, AML, KYC
- Data retention: Configurable
- Audit logging: Enabled

### Frontend Components

#### Browser Extension

```bash
cd browser/browser_extension

# Install dependencies
npm install

# Build in development mode
npm run dev

# Load extension in Chrome
# 1. Open chrome://extensions/
# 2. Enable Developer mode
# 3. Click "Load unpacked"
# 4. Select dist folder
```

#### Web Application (Future)

```bash
# When web app is available
cd frontend/web

npm install
npm run dev
```

### Blockchain Components

#### Smart Contracts

```bash
cd contracts

# Install dependencies
npm install

# Compile contracts
npx hardhat compile

# Run tests
npx hardhat test

# Deploy to local testnet
npx hardhat node
npx hardhat run scripts/deploy.ts --network localhost

# Deploy to testnet
npx hardhat run scripts/deploy.ts --network sepolia
```

#### Blockchain Adapters

```bash
cd adapters/blockchain

# Install dependencies
npm install

# Test individual adapters
npm run test:bitcoin
npm run test:ethereum
npm run test:polygon
npm run test:bsc
npm run test:solana

# Run all adapter tests
npm test
```

## Database Development

### PostgreSQL Setup

```bash
# Start PostgreSQL via Docker
docker run --name sovr-postgres-dev \
  -e POSTGRES_USER=dev_user \
  -e POSTGRES_PASSWORD=dev_password \
  -e POSTGRES_DB=sovr_dev \
  -p 5432:5432 \
  -d postgres:15

# Connect to database
psql -h localhost -U dev_user -d sovr_dev

# Run migrations
npm run db:migrate --workspace=@sovr/account-service
```

### Database Schema Updates

```bash
# Generate new migration
npm run db:generate --workspace=@sovr/account-service -- --name "add_new_table"

# Review migration file
cat backend/account-service/prisma/migrations/$(date +%Y%m%d%H%M%S)_add_new_table/migration.sql

# Apply migration
npm run db:migrate --workspace=@sovr/account-service

# Reset database (development only)
npm run db:reset --workspace=@sovr/account-service
```

## Testing

### Unit Testing

```bash
# Run all unit tests
npm run test

# Run tests for specific service
npm run test --workspace=@sovr/account-service

# Run tests with coverage
npm run test:coverage

# Run tests in watch mode
npm run test:watch
```

### Integration Testing

```bash
# Run integration tests
npm run test:integration

# Test API endpoints
npm run test:api

# Test blockchain integration
npm run test:blockchain

# Test payment gateways
npm run test:payment
```

### End-to-End Testing

```bash
# Run E2E tests
npm run test:e2e

# Run specific E2E suite
npm run test:e2e:wallet
npm run test:e2e:transaction
npm run test:e2e:compliance
```

## Debugging

### Application Debugging

```bash
# Enable debug logging
DEBUG=sovr:* npm run dev

# Debug specific service
DEBUG=sovr:account-service npm run dev

# Profile application performance
npm run profile
```

### Database Debugging

```bash
# Connect to PostgreSQL
psql -h localhost -U dev_user -d sovr_dev

# View active connections
SELECT * FROM pg_stat_activity;

# Check slow queries
SELECT query, mean_time, calls 
FROM pg_stat_statements 
ORDER BY mean_time DESC 
LIMIT 10;

# Monitor database performance
SELECT * FROM pg_stat_database;
```

### Kubernetes Debugging

```bash
# Check pod status
kubectl get pods -n sovr-dev

# View pod logs
kubectl logs -f deployment/account-service -n sovr-dev

# Execute commands in pod
kubectl exec -it <pod-name> -n sovr-dev -- /bin/bash

# Port forward for debugging
kubectl port-forward svc/account-service 3001:3001 -n sovr-dev
```

## Common Development Issues

### Issue: Database Connection Failed

**Symptoms:**
```
Error: connect ECONNREFUSED 127.0.0.1:5432
```

**Solutions:**
1. Check if PostgreSQL is running:
   ```bash
   docker ps | grep postgres
   ```
2. Restart PostgreSQL container:
   ```bash
   docker-compose -f docker-compose.dev.yml restart postgres
   ```
3. Check connection settings in .env.development

### Issue: Port Already in Use

**Symptoms:**
```
Error: listen EADDRINUSE: address already in use :::3000
```

**Solutions:**
1. Find process using port:
   ```bash
   lsof -ti:3000
   ```
2. Kill process:
   ```bash
   kill -9 $(lsof -ti:3000)
   ```
3. Use different port:
   ```bash
   API_GATEWAY_PORT=3001 npm run dev
   ```

### Issue: Blockchain Connection Failed

**Symptoms:**
```
Error: Failed to connect to Ethereum node
```

**Solutions:**
1. Check RPC URL configuration
2. Verify network connectivity
3. Use alternative RPC provider
4. Check rate limits

### Issue: Kubernetes Pod CrashLoopBackOff

**Symptoms:**
```
CrashLoopBackOff error in pod status
```

**Solutions:**
1. Check pod logs:
   ```bash
   kubectl logs <pod-name> -n sovr-dev --previous
   ```
2. Check resource limits
3. Verify environment variables
4. Test configuration locally

## Development Tools

### Recommended VSCode Extensions

```json
{
  "recommendations": [
    "ms-vscode.vscode-typescript-next",
    "bradlc.vscode-tailwindcss",
    "ms-vscode.vscode-json",
    "esbenp.prettier-vscode",
    "ms-vscode.vscode-eslint",
    "ms-vscode.vscode-kubernetes-tools",
    "ms-azuretools.vscode-docker",
    "ms-vscode.test-adapter-converter"
  ]
}
```

### Git Hooks Setup

```bash
# Install Husky
npm install --save-dev husky

# Set up Git hooks
npx husky install

# Add pre-commit hook
npx husky add .husky/pre-commit "npm run lint && npm run test"

# Add commit message hook
npx husky add .husky/commit-msg "npx commitlint --edit $1"
```

## Best Practices

### Code Quality

1. **Linting**: Run `npm run lint` before commits
2. **Formatting**: Use Prettier for consistent formatting
3. **Type Safety**: Enable strict TypeScript checks
4. **Testing**: Maintain >80% test coverage

### Environment Management

1. **Separation**: Keep development, staging, and production environments separate
2. **Documentation**: Document all environment-specific configurations
3. **Security**: Never commit secrets to version control
4. **Cleanup**: Clean up unused resources regularly

### Database Management

1. **Migrations**: Always use migrations for schema changes
2. **Backup**: Create backups before major changes
3. **Seeding**: Use seed data for development
4. **Performance**: Monitor query performance during development

## Performance Optimization

### Development Performance

1. **Hot Reload**: Enable for faster development iterations
2. **Caching**: Use Redis for caching frequently accessed data
3. **Database**: Use connection pooling for database connections
4. **Monitoring**: Enable development-specific monitoring

### Resource Usage

```bash
# Monitor resource usage
docker stats

# Monitor Kubernetes resources
kubectl top pods -n sovr-dev
kubectl top nodes

# Profile application
npm run profile:cpu
npm run profile:memory
```

## Next Steps

After setting up the development environment:

1. Review [Staging Environment](./staging.md) for pre-production testing
2. Study [Security Best Practices](../security/security-practices.md) for secure development
3. Understand [Database Migrations](../database/migrations.md) for schema management
4. Learn [Monitoring Setup](../monitoring/monitoring-setup.md) for debugging

## Support

For development environment issues:

- **Documentation**: Check this guide and related documentation
- **Logs**: Review application and service logs
- **Community**: Ask questions in team Slack channels
- **Issues**: Create GitHub issues for bugs or feature requests

---

*Last Updated: October 30, 2025*
*Version: 1.0.0*
