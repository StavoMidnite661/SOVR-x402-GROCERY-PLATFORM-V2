# 🚀 SOVR Financial Platform - Complete Setup Guide

## 📋 Prerequisites

### System Requirements
- **Node.js** 18+ 
- **Docker** & Docker Compose
- **PostgreSQL** 14+
- **Kubernetes** (optional, for production)
- **AWS Account** (for KMS/HSM - optional for development)

### Environment Setup

```bash
# Clone the project
git clone <your-repo>
cd sov financial-platform

# Install global dependencies
npm install -g @nestjs/cli typescript
npm install -g hardhat @nomicfoundation/hardhat-toolbox
npm install -g @openzeppelin/contracts
```

## 🏗️ Backend Setup

### 1. Smart Contracts Deployment (Base Network)

```bash
# Deploy to Base testnet first
cd contracts
npm install
npx hardhat compile
npx hardhat run scripts/deploy.ts --network base-testnet
```

**Contracts Deployed:**
- `SOVRToken.sol` - ERC-20 token with burn mechanisms
- `FixedTimeLock.sol` - Governance with proper operation storage
- `SecureUUPSProxy.sol` - Upgradeable proxy pattern
- `SecureMultiSigWallet.sol` - Fixed MultiSig with validation
- `SettlementOrchestrator.sol` - Event-driven settlement
- `ComplianceValidator.sol` - Real-time regulatory validation
- Cross-chain bridges (LayerZero, Wormhole)

### 2. Backend Microservices

```bash
# API Gateway
cd backend/api-gateway
npm install
npm run build
npm start

# Account Service (Real-time blockchain verification)
cd backend/account-service
npm install
npm run build
npm start

# Transaction Service (Atomic operations)
cd backend/transaction-service
npm install
npm run build
npm start

# Wallet Service (KMS/HSM, multi-chain)
cd backend/wallet-service
npm install
npm run build
npm start

# Compliance Service (PCI DSS, AML/KYC)
cd backend/compliance-service
npm install
npm run build
npm start
```

### 3. Database Setup

```bash
# PostgreSQL setup
sudo -u postgres psql

CREATE DATABASE sov_financial;
CREATE USER sov_user WITH ENCRYPTED PASSWORD 'your_secure_password';
GRANT ALL PRIVILEGES ON DATABASE sov_financial TO sov_user;

# Run migrations
cd backend
npm run migrate
```

### 4. Environment Variables

Create `.env` files for each service:

**API Gateway (.env)**
```bash
NODE_ENV=production
PORT=3001
JWT_SECRET=your-super-secure-jwt-secret
DATABASE_URL=postgresql://sov_user:password@localhost:5432/sov_financial
RATE_LIMIT_WINDOW=15
RATE_LIMIT_MAX=100
```

**Account Service (.env)**
```bash
NODE_ENV=production
PORT=3002
DATABASE_URL=postgresql://sov_user:password@localhost:5432/sov_financial
BASE_RPC_URL=https://base-mainnet.g.alchemy.com/v2/your-key
INFURA_URL=https://base-mainnet.infura.io/v3/your-key
BLOCK_CONFIRMATIONS=3
```

**Wallet Service (.env)**
```bash
NODE_ENV=production
PORT=3003
KMS_REGION=us-east-1
HSM_ENDPOINT=your-cloudhsm-endpoint
ENCRYPTION_KEY_ID=your-kms-key-id
```

**Transaction Service (.env)**
```bash
NODE_ENV=production
PORT=3004
DATABASE_URL=postgresql://sov_user:password@localhost:5432/sov_financial
STRIPE_SECRET_KEY=sk_live_...
PAYPAL_CLIENT_ID=your-paypal-client-id
SQUARE_APPLICATION_ID=your-square-app-id
```

**Compliance Service (.env)**
```bash
NODE_ENV=production
PORT=3005
DATABASE_URL=postgresql://sov_user:password@localhost:5432/sov_financial
OFAC_API_KEY=your-ofac-api-key
FINCEN_API_KEY=your-fincen-api-key
MICA_API_KEY=your-mica-api-key
```

## 🔗 Integration Setup

### 1. E-commerce Platforms
```bash
cd adapters/ecommerce
npm install

# Configure OAuth apps for each platform:
# Shopify: Create private app
# WooCommerce: Generate REST API keys
# Magento: Create integration
# BigCommerce: Create API account
```

### 2. Payment Gateways
```bash
cd adapters/payment-gateways
npm install

# Configure webhooks:
# Stripe: Add webhook endpoints
# PayPal: Configure IPN URLs
# Square: Set up webhook subscriptions
```

### 3. POS Systems
```bash
cd adapters/pos-systems
npm install

# Setup developer accounts:
# Square: Get application credentials
# Toast: Create partner app
# Clover: Register developer account
```

## 🔐 Security Configuration

### 1. KMS/HSM Setup (Production)

**AWS KMS:**
```bash
aws kms create-key --description "SOVR Financial Platform Keys"
aws kms create-alias --alias-name alias/sov-financial-keys --target-key-id <key-id>
```

**Azure HSM:**
```bash
az keyvault hsm create --hsm-name sov-financial-hsm --resource-group sov-rg --location eastus
```

### 2. SSL/TLS Configuration

```bash
# Let's Encrypt (for production)
sudo certbot --nginx -d yourdomain.com -d api.yourdomain.com

# Self-signed (for development)
openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem -days 365
```

## 🚀 Production Deployment

### Option 1: Docker Compose

```bash
# Production stack
docker-compose -f docker-compose.prod.yml up -d
```

### Option 2: Kubernetes

```bash
# Deploy to Kubernetes
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/secrets.yaml
kubectl apply -f k8s/configmaps.yaml
kubectl apply -f k8s/backend/
kubectl apply -f k8s/frontend/
kubectl apply -f k8s/monitoring/
```

### Option 3: Cloud Platforms

**AWS ECS:**
```bash
aws ecs create-cluster --cluster-name sov-financial
aws ecs create-service --cluster sov-financial --service-name api-gateway
```

**Google Cloud Run:**
```bash
gcloud run deploy sov-api-gateway --source . --region us-central1
```

## 🔍 Monitoring & Observability

### 1. Metrics & Alerts
```bash
# Prometheus + Grafana
docker-compose -f monitoring/docker-compose.yml up -d

# Access dashboards:
# Grafana: http://localhost:3000 (admin/admin)
# Prometheus: http://localhost:9090
```

### 2. Logging
```bash
# ELK Stack
docker-compose -f logging/docker-compose.yml up -d

# Access Kibana: http://localhost:5601
```

### 3. Distributed Tracing
```bash
# Jaeger
docker-compose -f tracing/docker-compose.yml up -d

# Access UI: http://localhost:16686
```

## 🧪 Testing

### 1. Run Test Suite
```bash
# Backend tests
cd backend
npm test

# Smart contract tests
cd contracts
npx hardhat test

# Integration tests
npm run test:integration

# Load tests
npm run test:load
```

### 2. Compliance Testing
```bash
# PCI DSS validation
npm run test:pci

# AML/KYC testing
npm run test:aml

# FinCEN compliance
npm run test:fincen
```

## 📊 API Documentation

### 1. Swagger/OpenAPI
```bash
# Start API Gateway
cd backend/api-gateway
npm start

# Access Swagger UI: http://localhost:3001/api-docs
```

### 2. Postman Collections
- Import `docs/api/sov-financial.postman_collection.json`
- Configure environment variables
- Run test collections

## 🔧 Configuration Management

### 1. Environment-Specific Configs
```bash
# Development
npm run dev

# Staging
npm run staging

# Production
npm run production
```

### 2. Feature Flags
```bash
# Enable/disable features via config
FEATURE_FLAGS={\"cross_chain\":true,\"compliance_mode\":\"strict\",\"kms_hardware\":true}
```

## 🚨 Troubleshooting

### Common Issues:

**Database Connection:**
```bash
# Check PostgreSQL status
sudo systemctl status postgresql

# Test connection
psql -h localhost -U sov_user -d sov_financial
```

**Blockchain Connectivity:**
```bash
# Test Base RPC
curl -X POST -H "Content-Type: application/json" \
  --data '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}' \
  https://base-mainnet.g.alchemy.com/v2/your-key
```

**Service Health Checks:**
```bash
# Check all services
curl http://localhost:3001/health
curl http://localhost:3002/health
curl http://localhost:3003/health
curl http://localhost:3004/health
curl http://localhost:3005/health
```

## 🎯 Success Criteria

✅ **All services running**
✅ **Smart contracts deployed**
✅ **Database connected**
✅ **APIs responding**
✅ **WebSocket connections active**
✅ **Compliance checks passing**
✅ **Integration tests green**

## 🔄 Next Steps

1. **Deploy Smart Contracts** → Base network
2. **Start Backend Services** → All 5 microservices
3. **Configure Integrations** → E-commerce, payments, POS
4. **Setup Monitoring** → Prometheus, Grafana, ELK
5. **Deploy Frontend** → React app with Web3 wallet integration
6. **Production Deployment** → Kubernetes or cloud platform

---

## 🆘 Support

- **Documentation**: `docs/` directory
- **API Docs**: `http://localhost:3001/api-docs`
- **Monitoring**: `http://localhost:3000` (Grafana)
- **Logs**: `http://localhost:5601` (Kibana)
- **Tracing**: `http://localhost:16686` (Jaeger)

**Your SOVR Financial Platform is ready for the real world! 🚀**