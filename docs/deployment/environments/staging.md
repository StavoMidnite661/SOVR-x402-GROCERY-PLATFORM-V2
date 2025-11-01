# Staging Environment Deployment Guide

## Overview

The staging environment serves as a pre-production testing environment that closely mirrors production infrastructure. It is used for integration testing, performance validation, and final verification before production releases.

## Environment Architecture

### Infrastructure Components

```
┌─────────────────────────────────────────────────────────────┐
│                    Staging Environment                       │
├─────────────────────────────────────────────────────────────┤
│  Load Balancer (ALB)                                        │
│  ├─ API Gateway (Staging)                                   │
│  └─ Web Application (Staging)                               │
├─────────────────────────────────────────────────────────────┤
│  Kubernetes Cluster (EKS)                                   │
│  ├─ Account Service (3 replicas)                           │
│  ├─ Wallet Service (3 replicas)                            │
│  ├─ Transaction Service (2 replicas)                       │
│  ├─ Compliance Service (2 replicas)                        │
│  └─ Background Workers (2 replicas)                        │
├─────────────────────────────────────────────────────────────┤
│  Data Layer                                                 │
│  ├─ PostgreSQL (Primary + 1 Replica)                      │
│  ├─ Redis (Cluster Mode)                                   │
│  └─ RabbitMQ (Cluster)                                     │
├─────────────────────────────────────────────────────────────┤
│  Monitoring & Observability                                │
│  ├─ Prometheus + Grafana                                   │
│  ├─ ELK Stack                                              │
│  └─ Jaeger (Distributed Tracing)                          │
└─────────────────────────────────────────────────────────────┘
```

## Prerequisites

### Access Requirements

- [ ] AWS Account with appropriate IAM permissions
- [ ] Kubernetes cluster access (EKS)
- [ ] Terraform state backend access
- [ ] Database credentials (read/write)
- [ ] SSL certificate access
- [ ] Monitoring dashboard access

### Required Tools

```bash
# Install required CLI tools
brew install awscli kubectl helm terraform

# Verify installations
aws --version
kubectl version --client
helm version
terraform version
```

### AWS Configuration

```bash
# Configure AWS CLI
aws configure set aws_access_key_id YOUR_ACCESS_KEY
aws configure set aws_secret_access_key YOUR_SECRET_KEY
aws configure set default.region us-east-1
aws configure set default.output json

# Verify configuration
aws sts get-caller-identity
```

## Deployment Process

### Phase 1: Infrastructure Provisioning

#### 1.1 Terraform Setup

```bash
cd infrastructure/terraform

# Initialize Terraform
terraform init -backend-config="environments/staging/backend.tfvars"

# Review planned changes
terraform plan -var-file="environments/staging/staging.tfvars"

# Apply infrastructure changes
terraform apply -var-file="environments/staging/staging.tfvars"
```

#### 1.2 Terraform Variables (staging.tfvars)

```hcl
# Environment Configuration
environment = "staging"
region      = "us-east-1"
zone_id     = "Z1234567890"

# VPC Configuration
vpc_cidr           = "10.0.0.0/16"
private_subnet_cidrs = ["10.0.1.0/24", "10.0.2.0/24"]
public_subnet_cidrs  = ["10.0.101.0/24", "10.0.102.0/24"]

# EKS Configuration
cluster_name    = "sovr-staging"
node_group_name = "sovr-staging-workers"
min_size        = 2
max_size        = 10
desired_size    = 3

# RDS Configuration
database_name     = "sovr_staging"
database_username = "staging_admin"
database_password = "your_secure_password"

# ElastiCache Configuration
redis_node_type = "cache.r6g.large"
redis_num_nodes = 2

# Application Configuration
domain_name = "staging.sovr.com"
certificate_arn = "arn:aws:acm:us-east-1:123456789:certificate/xxxxx"

# Monitoring
enable_prometheus    = true
enable_grafana       = true
enable_elk_stack     = true
enable_jaeger        = true

# Security
enable_vpc_flow_logs = true
enable_waf           = true
enable_guardduty     = true
```

### Phase 2: Kubernetes Configuration

#### 2.1 Cluster Access

```bash
# Update kubeconfig
aws eks update-kubeconfig --region us-east-1 --name sovr-staging

# Verify cluster access
kubectl get nodes
kubectl get namespaces
```

#### 2.2 Namespace Setup

```bash
# Create staging namespace
kubectl apply -f k8s/namespaces/sovr-staging.yaml

# Create secrets namespace
kubectl apply -f k8s/namespaces/secrets.yaml

# Verify namespaces
kubectl get namespaces
```

#### 2.3 RBAC Configuration

```bash
# Apply RBAC policies
kubectl apply -f k8s/base/rbac.yaml -n sovr-staging

# Create service accounts
kubectl apply -f k8s/base/serviceaccounts.yaml -n sovr-staging

# Verify RBAC setup
kubectl auth can-i create deployments -n sovr-staging --as system:serviceaccount:sovr-staging:default
```

### Phase 3: Database Setup

#### 3.1 Database Migration

```bash
# Wait for database to be ready
kubectl wait --for=condition=available --timeout=300s deployment/database -n sovr-staging

# Run database migrations
kubectl create job --from=cronjob/db-migrate db-migrate-staging -n sovr-staging

# Verify migration
kubectl logs -l job-name=db-migrate-staging -n sovr-staging
```

#### 3.2 Seed Data Setup

```bash
# Create seed data job
kubectl apply -f k8s/jobs/seed-data-staging.yaml -n sovr-staging

# Verify seed completion
kubectl logs -l job-name=seed-data-staging -n sovr-staging
```

### Phase 4: Application Deployment

#### 4.1 Helm Chart Deployment

```bash
# Add SOVR Helm repository
helm repo add sovr https://charts.sovr.com
helm repo update

# Deploy applications
helm upgrade --install sovr-staging ./k8s/charts \
  --namespace sovr-staging \
  --values ./k8s/overlays/staging/values.yaml \
  --set image.tag=latest \
  --set environment=staging

# Verify deployment
kubectl get pods -n sovr-staging
kubectl get services -n sovr-staging
kubectl get ingress -n sovr-staging
```

#### 4.2 Staging Values Configuration

```yaml
# k8s/overlays/staging/values.yaml

global:
  environment: staging
  imageRegistry: 123456789.dkr.ecr.us-east-1.amazonaws.com
  imagePullPolicy: IfNotPresent

# API Gateway
apiGateway:
  replicas: 2
  resources:
    requests:
      cpu: 250m
      memory: 512Mi
    limits:
      cpu: 500m
      memory: 1Gi
  ingress:
    enabled: true
    className: nginx
    hosts:
      - host: staging-api.sovr.com
        paths:
          - path: /
            pathType: Prefix

# Account Service
accountService:
  replicas: 2
  database:
    host: sovr-staging-db.cluster-xxx.us-east-1.rds.amazonaws.com
  redis:
    host: sovr-staging-redis.xxxxx.cache.amazonaws.com
  environment:
    NODE_ENV: staging
    LOG_LEVEL: info

# Wallet Service
walletService:
  replicas: 2
  blockchain:
    ethereum:
      rpcUrl: https://sepolia.infura.io/v3/your_key
    polygon:
      rpcUrl: https://polygon-mumbai.infura.io/v3/your_key
  wallets:
    enabled:
      - metamask
      - coinbase
      - trust
      - rainbow

# Transaction Service
transactionService:
  replicas: 1
  processor:
    enabled: true
    concurrency: 5
  queues:
    rabbitmq:
      host: sovr-staging-rabbitmq.xxxxx.amazonaws.com

# Compliance Service
complianceService:
  replicas: 1
  rules:
    aml: true
    kyc: true
    gdpr: true
  masking:
    enabled: true
    algorithm: AES-256-GCM

# Monitoring
monitoring:
  prometheus:
    enabled: true
  grafana:
    enabled: true
  alertmanager:
    enabled: true
```

### Phase 5: Monitoring Setup

#### 5.1 Prometheus Configuration

```bash
# Deploy Prometheus
kubectl apply -f monitoring/prometheus/ -n sovr-staging

# Verify Prometheus deployment
kubectl get pods -l app=prometheus -n sovr-staging

# Check Prometheus targets
kubectl port-forward svc/prometheus 9090:9090 -n sovr-staging
```

#### 5.2 Grafana Setup

```bash
# Deploy Grafana
kubectl apply -f monitoring/grafana/ -n sovr-staging

# Access Grafana
kubectl port-forward svc/grafana 3000:3000 -n sovr-staging

# Default credentials:
# User: admin
# Password: admin (change on first login)
```

#### 5.3 Alert Configuration

```bash
# Apply alert rules
kubectl apply -f monitoring/prometheus/alert_rules.yml -n sovr-staging

# Configure AlertManager
kubectl apply -f monitoring/alertmanager/alertmanager.yml -n sovr-staging

# Test alert routing
kubectl create job --from=job/test-alert test-alert -n sovr-staging
```

## Environment Configuration

### Application Configuration

#### Environment Variables

```bash
# Core Application Settings
NODE_ENV=staging
LOG_LEVEL=info
API_VERSION=v1

# Database Configuration
DATABASE_URL=postgresql://staging_admin:password@sovr-staging-db:5432/sovr_staging
DATABASE_POOL_MIN=5
DATABASE_POOL_MAX=20

# Redis Configuration
REDIS_URL=redis://sovr-staging-redis:6379
REDIS_CLUSTER_NODES=sovr-staging-redis-001:6379,sovr-staging-redis-002:6379

# Security Configuration
JWT_SECRET=your-staging-jwt-secret
SESSION_SECRET=your-staging-session-secret
ENCRYPTION_KEY=your-staging-encryption-key

# External Services
STRIPE_SECRET_KEY=sk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
PAYPAL_CLIENT_ID=your-staging-client-id
PAYPAL_CLIENT_SECRET=your-staging-client-secret

# Blockchain Configuration
ETHEREUM_RPC_URL=https://sepolia.infura.io/v3/your_key
POLYGON_RPC_URL=https://polygon-mumbai.infura.io/v3/your_key
BSC_RPC_URL=https://data-seed-prebsc-1-s1.binance.org:8545/
SOLANA_RPC_URL=https://api.devnet.solana.com

# KMS Configuration
KMS_PROVIDER=aws
KMS_REGION=us-east-1
KMS_KEY_ID=alias/sovr-staging-key
```

#### ConfigMap Configuration

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
  namespace: sovr-staging
data:
  NODE_ENV: "staging"
  LOG_LEVEL: "info"
  API_VERSION: "v1"
  FEATURE_FLAGS: |
    {
      "feature_new_ui": true,
      "feature_advanced_trading": true,
      "feature_compliance_reports": true,
      "feature_api_v2": false
    }
```

### Secret Management

#### Kubernetes Secrets

```bash
# Create secrets
kubectl create secret generic app-secrets \
  --from-literal=database-url="postgresql://..." \
  --from-literal=jwt-secret="..." \
  --from-literal=stripe-secret-key="..." \
  --namespace sovr-staging

# Create secrets from file
kubectl create secret generic blockchain-config \
  --from-file=ethereum-rpc-url=/path/to/config.json \
  --namespace sovr-staging
```

#### AWS Secrets Manager Integration

```bash
# Create secret in AWS Secrets Manager
aws secretsmanager create-secret \
  --name sovr/staging/database \
  --secret-string '{"username":"staging_admin","password":"password","host":"..."}'

# Configure Kubernetes to use AWS Secrets
kubectl apply -f k8s/aws-secrets-manager.yaml -n sovr-staging
```

## Testing Procedures

### Smoke Testing

```bash
#!/bin/bash
# smoke-tests.sh

API_GATEWAY_URL="https://staging-api.sovr.com"

echo "Running Staging Environment Smoke Tests..."

# Health check
echo "Testing API Gateway health..."
response=$(curl -s -o /dev/null -w "%{http_code}" $API_GATEWAY_URL/health)
if [ $response -eq 200 ]; then
  echo "✓ API Gateway health check passed"
else
  echo "✗ API Gateway health check failed (HTTP $response)"
  exit 1
fi

# Test each service
services=("account" "wallet" "transaction" "compliance")
for service in "${services[@]}"; do
  echo "Testing $service service..."
  response=$(curl -s -o /dev/null -w "%{http_code}" $API_GATEWAY_URL/$service/health)
  if [ $response -eq 200 ]; then
    echo "✓ $service service health check passed"
  else
    echo "✗ $service service health check failed (HTTP $response)"
    exit 1
  fi
done

echo "All smoke tests passed!"
```

### Integration Testing

```bash
# Run integration test suite
npm run test:integration --workspace=@sovr/api-gateway

# Run blockchain integration tests
npm run test:blockchain:integration

# Run payment gateway integration tests
npm run test:payment:integration

# Run end-to-end tests
npm run test:e2e:staging
```

### Performance Testing

```bash
# Install k6 for performance testing
brew install k6

# Run load tests
k6 run tests/performance/load-test-staging.js

# Run stress tests
k6 run tests/performance/stress-test-staging.js

# Run endurance tests
k6 run tests/performance/endurance-test-staging.js
```

### Security Testing

```bash
# Run OWASP ZAP security scan
docker run -t owasp/zap2docker-stable zap-baseline.py \
  -t https://staging-api.sovr.com

# Run dependency vulnerability scan
npm audit --audit-level=high

# Run container security scan
trivy image 123456789.dkr.ecr.us-east-1.amazonaws.com/sovr-api-gateway:staging

# Run infrastructure security scan
terraform plan -detailed-exitcode
```

## Validation Checklist

### Pre-Deployment Validation

- [ ] Infrastructure provisioned successfully
- [ ] All required services are running
- [ ] Database migrations completed
- [ ] Secrets properly configured
- [ ] SSL certificates installed
- [ ] Monitoring dashboards accessible
- [ ] Alert rules configured
- [ ] Backup procedures tested

### Post-Deployment Validation

- [ ] All health checks passing
- [ ] API endpoints responding correctly
- [ ] Database connections working
- [ ] External service integrations functional
- [ ] Blockchain network connections active
- [ ] Payment gateway test transactions successful
- [ ] Compliance rules functioning
- [ ] Monitoring and alerting operational

### Performance Validation

- [ ] API response times < 200ms (95th percentile)
- [ ] Database query times < 100ms (average)
- [ ] Load balancer health checks passing
- [ ] Auto-scaling triggers configured
- [ ] Resource utilization within limits
- [ ] No memory leaks detected

## Monitoring and Alerting

### Key Metrics to Monitor

#### Application Metrics
- Request rate and response times
- Error rates and status codes
- Active user sessions
- Transaction throughput
- Database connection pool utilization

#### Infrastructure Metrics
- CPU and memory utilization
- Network I/O and bandwidth
- Disk usage and I/O
- Kubernetes pod health
- Load balancer health

#### Business Metrics
- New user registrations
- Transaction volume and value
- Compliance check success rate
- Wallet connection success rate
- Payment processing success rate

### Alert Configuration

```yaml
# alerts.yml
groups:
- name: staging-alerts
  rules:
  - alert: HighErrorRate
    expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.1
    for: 2m
    labels:
      severity: critical
    annotations:
      summary: "High error rate in staging environment"

  - alert: DatabaseConnectionsHigh
    expr: database_connections_active / database_connections_max > 0.8
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "Database connection pool usage high"

  - alert: ServiceDown
    expr: up == 0
    for: 1m
    labels:
      severity: critical
    annotations:
      summary: "Service is down"
```

## Rollback Procedures

### Application Rollback

```bash
# Rollback Helm release
helm rollback sovr-staging 1 -n sovr-staging

# Verify rollback
helm history sovr-staging -n sovr-staging

# Check application status
kubectl rollout status deployment/api-gateway -n sovr-staging
```

### Database Rollback

```bash
# Create database backup before rollback
kubectl create job --from=cronjob/database-backup database-backup-before-rollback -n sovr-staging

# Run rollback migration
kubectl create job --from=cronjob/db-migrate-rollback db-migrate-rollback -n sovr-staging

# Verify rollback
kubectl logs -l job-name=db-migrate-rollback -n sovr-staging
```

### Infrastructure Rollback

```bash
# Rollback Terraform changes
terraform plan -destroy -var-file="environments/staging/staging.tfvars"
terraform apply -destroy -var-file="environments/staging/staging.tfvars"
```

## Maintenance

### Regular Maintenance Tasks

#### Weekly Tasks
- [ ] Review error logs and alerts
- [ ] Check resource utilization trends
- [ ] Update dependency versions
- [ ] Review security scan results
- [ ] Test backup and restore procedures

#### Monthly Tasks
- [ ] Performance review and optimization
- [ ] Security patch updates
- [ ] Cost analysis and optimization
- [ ] Disaster recovery testing
- [ ] Documentation updates

### Database Maintenance

```bash
# Weekly database maintenance
kubectl create job --from=cronjob/db-maintenance db-maintenance-weekly -n sovr-staging

# Monitor maintenance tasks
kubectl logs -l job-name=db-maintenance-weekly -n sovr-staging
```

## Troubleshooting

### Common Issues

#### Pod CrashLoopBackOff

```bash
# Diagnose pod issues
kubectl describe pod <pod-name> -n sovr-staging
kubectl logs <pod-name> -n sovr-staging --previous

# Check resource limits
kubectl describe resourcequota -n sovr-staging

# Verify environment variables
kubectl exec -it <pod-name> -n sovr-staging -- env | grep -E "(DATABASE|REDIS|JWT)"
```

#### Database Connection Issues

```bash
# Test database connectivity
kubectl exec -it <pod-name> -n sovr-staging -- nc -zv database-host 5432

# Check connection pool
kubectl exec -it <pod-name> -n sovr-staging -- psql -h $DATABASE_HOST -U $DATABASE_USER -d $DATABASE_NAME -c "SELECT 1;"
```

#### External Service Integration Issues

```bash
# Test external API connectivity
kubectl exec -it <pod-name> -n sovr-staging -- curl -I https://api.stripe.com/v1/charges

# Check certificate validation
kubectl exec -it <pod-name> -n sovr-staging -- openssl s_client -connect api.stripe.com:443
```

## Support and Contacts

### Team Contacts

- **DevOps Team**: devops-staging@sovr.com
- **Engineering Team**: engineering@sovr.com
- **Security Team**: security@sovr.com
- **Database Team**: dba@sovr.com

### Escalation Procedures

1. **Level 1**: Application team lead
2. **Level 2**: DevOps on-call engineer
3. **Level 3**: Senior engineering manager
4. **Level 4**: CTO and executive team

### Communication Channels

- **Slack**: #sovr-staging-ops
- **PagerDuty**: staging-incidents
- **JIRA**: SOVR-STAGING project

---

*Last Updated: October 30, 2025*
*Version: 1.0.0*
