# Production Environment Deployment Guide

## Overview

This guide provides comprehensive instructions for deploying the SOVR platform to production environments. Production deployments require careful planning, rigorous testing, and robust monitoring to ensure high availability, security, and performance.

## Production Architecture

### High-Availability Infrastructure

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Production Environment                        │
├─────────────────────────────────────────────────────────────────────┤
│  Multi-AZ Deployment (us-east-1a, us-east-1b, us-east-1c)          │
├─────────────────────────────────────────────────────────────────────┤
│  Global Load Balancer (Route53 + CloudFront)                       │
│  ├─ Staging Subdomain (staging.sovr.com)                          │
│  ├─ Production API (api.sovr.com)                                 │
│  └─ Web Application (app.sovr.com)                                │
├─────────────────────────────────────────────────────────────────────┤
│  Application Load Balancer (Multi-AZ)                              │
│  ├─ API Gateway (6 replicas across 3 AZs)                         │
│  ├─ Web Application (6 replicas across 3 AZs)                     │
│  └─ Admin Interface (2 replicas)                                  │
├─────────────────────────────────────────────────────────────────────┤
│  EKS Cluster (3 AZs, 6 nodes per AZ)                               │
│  ┌─ Frontend Tier                                                  │
│  │  ├─ API Gateway (6 replicas)                                   │
│  │  └─ Web Frontend (6 replicas)                                  │
│  ├─ Application Tier                                               │
│  │  ├─ Account Service (6 replicas)                              │
│  │  ├─ Wallet Service (6 replicas)                               │
│  │  ├─ Transaction Service (4 replicas)                          │
│  │  ├─ Compliance Service (3 replicas)                           │
│  │  └─ Background Workers (8 replicas)                           │
│  └─ Data Tier                                                      │
│     ├─ Database Proxy (3 replicas)                                │
│     └─ Cache Layer (Redis Cluster)                                │
├─────────────────────────────────────────────────────────────────────┤
│  Data Layer (Multi-AZ, Encrypted)                                  │
│  ├─ RDS PostgreSQL (Multi-AZ, Read Replicas)                      │
│  ├─ ElastiCache Redis (Cluster Mode Enabled)                      │
│  ├─ S3 (Versioning + Cross-Region Replication)                    │
│  └─ DocumentDB (Metadata Storage)                                 │
├─────────────────────────────────────────────────────────────────────┤
│  Security Layer                                                    │
│  ├─ AWS WAF + Shield                                              │
│  ├─ AWS Secrets Manager                                           │
│  ├─ AWS KMS (HSM Integration)                                     │
│  ├─ Certificate Manager (SSL/TLS)                                 │
│  └─ VPC Security Groups + NACLs                                   │
├─────────────────────────────────────────────────────────────────────┤
│  Monitoring & Observability                                        │
│  ├─ CloudWatch (Metrics + Logs + Alarms)                         │
│  ├─ Prometheus + Grafana (Custom Metrics)                        │
│  ├─ ELK Stack (Centralized Logging)                              │
│  ├─ Jaeger (Distributed Tracing)                                 │
│  └─ DataDog/New Relic (APM)                                      │
├─────────────────────────────────────────────────────────────────────┤
│  Backup & DR                                                       │
│  ├─ Automated Database Snapshots                                  │
│  ├─ Cross-Region Backup Replication                               │
│  ├─ S3 Cross-Region Replication                                   │
│  └─ Infrastructure as Code (Terraform)                           │
└─────────────────────────────────────────────────────────────────────┘
```

## Prerequisites

### Access Requirements

- [ ] Production AWS account with admin privileges
- [ ] Multi-factor authentication (MFA) enabled
- [ ] Production Kubernetes cluster access
- [ ] Terraform remote state access
- [ ] Production database credentials
- [ ] SSL certificate access and management
- [ ] PagerDuty/Slack integration access
- [ ] Monitoring dashboard access
- [ ] Change management approval

### Security Requirements

- [ ] All team members have completed security training
- [ ] Production access is logged and audited
- [ ] VPN or DirectConnect access configured
- [ ] SSH keys managed through AWS Systems Manager
- [ ] Secrets are stored in AWS Secrets Manager
- [ ] KMS keys are properly configured
- [ ] Network security groups are locked down
- [ ] WAF rules are configured and tested

### Pre-Deployment Checklist

- [ ] All staging tests passed successfully
- [ ] Performance benchmarks meet SLA requirements
- [ ] Security scan completed with no critical issues
- [ ] Backup and restore procedures tested
- [ ] Monitoring and alerting configured
- [ ] Load balancer health checks configured
- [ ] Auto-scaling policies tested
- [ ] Incident response plan updated
- [ ] Rollback procedures documented
- [ ] Change management approval obtained

## Deployment Strategy

### Blue-Green Deployment

We use a blue-green deployment strategy to minimize downtime and risk:

1. **Blue Environment**: Current production environment
2. **Green Environment**: New version deployment target
3. **Switch Traffic**: DNS or load balancer configuration change
4. **Validation**: Health checks and monitoring validation
5. **Cleanup**: Remove old environment after successful validation

### Canary Releases

For sensitive changes, we use canary releases:

1. **Traffic Splitting**: Start with 5% of traffic
2. **Monitoring**: Enhanced monitoring during canary phase
3. **Gradual Rollout**: Increase traffic based on metrics
4. **Auto-Rollback**: Automatic rollback on error threshold breach

## Deployment Process

### Phase 1: Pre-Deployment Preparation

#### 1.1 Change Management

```bash
# Create JIRA ticket for production deployment
# Required fields:
# - Ticket Type: Production Change
# - Priority: High/Critical
# - Components: Multiple services
# - Labels: deployment, production
# - Assignee: Deployment engineer
# - Reviewers: DevOps lead, Engineering manager
```

#### 1.2 Environment Validation

```bash
#!/bin/bash
# pre-deployment-checks.sh

set -e

echo "Running Production Pre-Deployment Checks..."

# Check AWS connectivity
aws sts get-caller-identity
if [ $? -ne 0 ]; then
  echo "❌ AWS authentication failed"
  exit 1
fi

# Check Kubernetes cluster access
kubectl cluster-info
if [ $? -ne 0 ]; then
  echo "❌ Kubernetes cluster access failed"
  exit 1
fi

# Verify production namespace
kubectl get namespace sovr-prod
if [ $? -ne 0 ]; then
  echo "❌ Production namespace not found"
  exit 1
fi

# Check Terraform state
cd infrastructure/terraform
terraform plan -detailed-exitcode
if [ $? -eq 2 ]; then
  echo "❌ Terraform plan indicates changes required"
  exit 1
fi

echo "✅ Pre-deployment checks passed"
```

#### 1.3 Backup Current Environment

```bash
#!/bin/bash
# backup-production.sh

# Database backup
echo "Creating production database backup..."
kubectl create job --from=cronjob/database-backup \
  backup-prod-$(date +%Y%m%d-%H%M%S) -n sovr-prod

# S3 backup
echo "Creating S3 configuration backup..."
aws s3 sync s3://sovr-prod-config s3://sovr-prod-backup/config/$(date +%Y%m%d)/

# Kubernetes resources backup
echo "Backing up Kubernetes configurations..."
kubectl get all,configmaps,secrets,pvc,ingress \
  -n sovr-prod -o yaml > backup/k8s-resources-$(date +%Y%m%d).yaml

echo "✅ Backup completed"
```

### Phase 2: Infrastructure Deployment

#### 2.1 Terraform Infrastructure

```bash
cd infrastructure/terraform

# Initialize Terraform with remote state
terraform init \
  -backend-config="environments/production/backend.tfvars" \
  -backend-config="key=sovr-prod/terraform.tfstate"

# Review planned infrastructure changes
terraform plan \
  -var-file="environments/production/production.tfvars" \
  -out=tfplan-production

# Apply infrastructure changes
terraform apply tfplan-production

# Verify infrastructure
terraform show
aws ec2 describe-instances --filters "Name=tag:Environment,Values=production"
```

#### 2.2 Production Terraform Variables

```hcl
# environments/production/production.tfvars

# Environment Configuration
environment = "production"
region      = "us-east-1"
zone_id     = "Z1234567890"

# VPC Configuration
vpc_cidr           = "10.0.0.0/16"
private_subnet_cidrs = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
public_subnet_cidrs  = ["10.0.101.0/24", "10.0.102.0/24", "10.0.103.0/24"]
database_subnet_cidrs = ["10.0.201.0/24", "10.0.202.0/24", "10.0.203.0/24"]

# EKS Configuration
cluster_name    = "sovr-prod"
node_group_name = "sovr-prod-workers"
min_size        = 6
max_size        = 24
desired_size    = 12
instance_types  = ["m5.xlarge", "m5.2xlarge"]

# RDS Configuration
database_name     = "sovr_prod"
database_username = "prod_admin"
database_password = "your_super_secure_password"
database_allocated_storage = 1000
database_max_allocated_storage = 2000
database_backup_retention_period = 30
database_multi_az = true
database_storage_encrypted = true

# ElastiCache Configuration
redis_node_type = "cache.r6g.large"
redis_num_nodes = 3
redis_parameter_group = "default.redis7.cluster.on"
redis_at_rest_encryption = true
redis_transit_encryption = true

# S3 Configuration
s3_bucket_name = "sovr-prod-data"
s3_versioning = true
s3_replication = true
s3_encryption = true

# Load Balancer Configuration
load_balancer_type = "application"
load_balancer_scheme = "internet-facing"
load_balancer_deletion_protection = true

# Application Configuration
domain_name = "sovr.com"
certificate_arn = "arn:aws:acm:us-east-1:123456789:certificate/xxxxx"
api_domain = "api.sovr.com"
web_domain = "app.sovr.com"

# Auto Scaling Configuration
enable_auto_scaling = true
cpu_target_percentage = 70
memory_target_percentage = 80

# Monitoring Configuration
enable_prometheus = true
enable_grafana = true
enable_elk_stack = true
enable_jaeger = true
enable_datadog = true

# Security Configuration
enable_vpc_flow_logs = true
enable_waf = true
enable_guardduty = true
enable_inspector = true
enable_security_hub = true

# Backup Configuration
enable_automatic_backup = true
backup_retention_days = 30
cross_region_backup = true
backup_window = "03:00-04:00"
```

### Phase 3: Kubernetes Deployment

#### 3.1 Cluster Setup

```bash
# Update kubeconfig for production cluster
aws eks update-kubeconfig --region us-east-1 --name sovr-prod

# Verify cluster access
kubectl get nodes
kubectl top nodes

# Create production namespaces
kubectl apply -f k8s/namespaces/sovr-prod.yaml
kubectl apply -f k8s/namespaces/secrets-prod.yaml

# Verify namespaces
kubectl get namespaces
```

#### 3.2 RBAC and Security

```bash
# Apply RBAC policies
kubectl apply -f k8s/base/rbac-prod.yaml -n sovr-prod

# Create service accounts with least privilege
kubectl apply -f k8s/base/serviceaccounts-prod.yaml -n sovr-prod

# Apply Pod Security Standards
kubectl apply -f k8s/base/pod-security-standards.yaml -n sovr-prod

# Configure network policies
kubectl apply -f k8s/base/network-policies-prod.yaml -n sovr-prod
```

#### 3.3 Secrets Management

```bash
# Apply AWS Secrets Manager configuration
kubectl apply -f k8s/aws-secrets-manager-prod.yaml -n sovr-prod

# Configure KMS encryption for secrets
kubectl apply -f k8s/kms-encryption-prod.yaml -n sovr-prod

# Set up external secrets
kubectl apply -f k8s/external-secrets-prod.yaml -n sovr-prod

# Verify secrets are available
kubectl get secrets -n sovr-prod
kubectl describe secret app-secrets -n sovr-prod
```

### Phase 4: Database Preparation

#### 4.1 Database Migration

```bash
# Wait for database to be ready
kubectl wait --for=condition=available --timeout=600s \
  deployment/database -n sovr-prod

# Run database migrations with validation
kubectl create job --from=cronjob/db-migrate \
  db-migrate-prod-$(date +%Y%m%d-%H%M%S) \
  -n sovr-prod

# Monitor migration progress
kubectl logs -f -l job-name=db-migrate-prod -n sovr-prod

# Validate migration
kubectl exec -it deployment/api-gateway -n sovr-prod -- \
  npm run db:validate
```

#### 4.2 Data Seeding

```bash
# Create initial admin user
kubectl create job --from=cronjob/create-admin-user \
  create-admin-prod -n sovr-prod

# Set up compliance rules
kubectl create job --from=cronjob/setup-compliance-rules \
  setup-compliance-prod -n sovr-prod

# Configure system parameters
kubectl create job --from=cronjob/setup-system-config \
  setup-config-prod -n sovr-prod
```

### Phase 5: Application Deployment (Blue-Green)

#### 5.1 Deploy Green Environment

```bash
# Create green deployment
helm upgrade --install sovr-green ./k8s/charts \
  --namespace sovr-prod \
  --values ./k8s/overlays/production/values-green.yaml \
  --set environment=production \
  --set color=green \
  --set image.tag=latest-prod \
  --set replicas=3

# Monitor green deployment
kubectl get pods -l environment=green -n sovr-prod
kubectl get services -l environment=green -n sovr-prod
```

#### 5.2 Green Environment Configuration

```yaml
# k8s/overlays/production/values-green.yaml

global:
  environment: production
  color: green
  imageRegistry: 123456789.dkr.ecr.us-east-1.amazonaws.com
  imagePullPolicy: Always

# Global Resource Limits
resources:
  requests:
    cpu: 500m
    memory: 1Gi
  limits:
    cpu: 1000m
    memory: 2Gi

# API Gateway (Green)
apiGateway:
  replicas: 3
  service:
    type: LoadBalancer
    annotations:
      service.beta.kubernetes.io/aws-load-balancer-type: "nlb"
      service.beta.kubernetes.io/aws-load-balancer-scheme: "internet-facing"
      service.beta.kubernetes.io/aws-load-balancer-healthcheck-healthy-threshold: "2"
      service.beta.kubernetes.io/aws-load-balancer-healthcheck-unhealthy-threshold: "2"
  ingress:
    enabled: true
    className: nginx
    hosts:
      - host: api-green.sovr.com
        paths:
          - path: /
            pathType: Prefix
    tls:
      - secretName: api-tls-green
        hosts:
          - api-green.sovr.com

# Account Service (Green)
accountService:
  replicas: 3
  database:
    host: sovr-prod-db.cluster-xxx.us-east-1.rds.amazonaws.com
  redis:
    host: sovr-prod-redis.xxxxx.cache.amazonaws.com
  environment:
    NODE_ENV: production
    LOG_LEVEL: info
    FEATURE_FLAGS: |
      {
        "feature_new_ui": true,
        "feature_advanced_trading": true,
        "feature_compliance_reports": true,
        "feature_api_v2": true
      }

# Security Configuration
security:
  podSecurityPolicy:
    enabled: true
  networkPolicy:
    enabled: true
    ingress:
      - from:
        - namespaceSelector:
            matchLabels:
              name: nginx-ingress
    egress:
      - to:
        - namespaceSelector:
            matchLabels:
              name: sovr-prod
  podDisruptionBudget:
    minAvailable: 2
    selector:
      matchLabels:
        app: account-service
        environment: green

# Monitoring
monitoring:
  enabled: true
  serviceMonitor:
    enabled: true
    interval: 30s
  prometheusRule:
    enabled: true
    rules:
      highErrorRate: true
      highLatency: true
      serviceDown: true

# Health Checks
livenessProbe:
  httpGet:
    path: /health
    port: 3000
  initialDelaySeconds: 60
  periodSeconds: 30
  timeoutSeconds: 5
  failureThreshold: 3

readinessProbe:
  httpGet:
    path: /ready
    port: 3000
  initialDelaySeconds: 30
  periodSeconds: 10
  timeoutSeconds: 3
  failureThreshold: 3
```

#### 5.3 Traffic Routing

```bash
# Configure traffic routing to green environment
kubectl apply -f k8s/traffic-routing/green-routing.yaml -n sovr-prod

# Test green environment health
API_GREEN_URL=$(kubectl get service api-gateway-green -n sovr-prod -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

# Health check
curl -f http://$API_GREEN_URL/health

# Functional tests
curl -f http://$API_GREEN_URL/account/health
curl -f http://$API_GREEN_URL/wallet/health
curl -f http://$API_GREEN_URL/transaction/health
```

#### 5.4 Canary Deployment (Optional)

```bash
# Start with 5% traffic to green
kubectl apply -f k8s/traffic-routing/canary-5percent.yaml -n sovr-prod

# Monitor for 30 minutes
sleep 1800

# Check metrics
kubectl port-forward svc/prometheus 9090:9090 -n sovr-prod

# If metrics are good, increase to 25%
kubectl apply -f k8s/traffic-routing/canary-25percent.yaml -n sovr-prod

# Continue incremental rollout
# 5% → 25% → 50% → 75% → 100%
```

### Phase 6: Validation and Testing

#### 6.1 Health Checks

```bash
#!/bin/bash
# validate-deployment.sh

API_URL="https://api.sovr.com"
GREEN_API_URL="https://api-green.sovr.com"

echo "Running Production Validation Tests..."

# Test blue environment (current)
echo "Testing blue environment..."
response=$(curl -s -o /dev/null -w "%{http_code}" $API_URL/health)
if [ $response -eq 200 ]; then
  echo "✅ Blue environment health check passed"
else
  echo "❌ Blue environment health check failed (HTTP $response)"
  exit 1
fi

# Test green environment
echo "Testing green environment..."
response=$(curl -s -o /dev/null -w "%{http_code}" $GREEN_API_URL/health)
if [ $response -eq 200 ]; then
  echo "✅ Green environment health check passed"
else
  echo "❌ Green environment health check failed (HTTP $response)"
  exit 1
fi

# Test database connectivity
echo "Testing database connectivity..."
kubectl exec -it deployment/api-gateway -n sovr-prod -- \
  npm run test:database-connection

# Test external integrations
echo "Testing external integrations..."
kubectl exec -it deployment/api-gateway -n sovr-prod -- \
  npm run test:integrations

echo "✅ All validation tests passed"
```

#### 6.2 Performance Testing

```bash
# Install k6 if not available
curl https://github.com/grafana/k6/releases/download/v0.45.0/k6-v0.45.0-linux-amd64.tar.gz -L | tar xvz

# Run production load test
./k6-v0.45.0-linux-amd64/k6 run tests/performance/production-load.js

# Metrics validation
# - Response time < 200ms (p95)
# - Error rate < 0.1%
# - Throughput > 1000 req/s
```

#### 6.3 Security Testing

```bash
# Run OWASP ZAP scan
docker run -t owasp/zap2docker-stable zap-baseline.py \
  -t https://api.sovr.com

# SSL/TLS test
ssl-test() {
  echo | openssl s_client -servername sovr.com -connect sovr.com:443 2>/dev/null | openssl x509 -noout -dates
}

# Container security scan
trivy image 123456789.dkr.ecr.us-east-1.amazonaws.com/sovr-api-gateway:production
```

### Phase 7: Production Cutover

#### 7.1 DNS Switch (Traffic Routing)

```bash
# Option 1: DNS switch (Blue → Green)
aws route53 change-resource-record-sets \
  --hosted-zone-id Z1234567890 \
  --change-batch file://dns-switch.json

# Option 2: Load balancer switch
kubectl apply -f k8s/traffic-routing/production-switch.yaml -n sovr-prod

# Verify DNS propagation
dig +short api.sovr.com
nslookup api.sovr.com
```

#### 7.2 Traffic Validation

```bash
# Monitor traffic distribution
kubectl logs -f deployment/api-gateway-blue -n sovr-prod
kubectl logs -f deployment/api-gateway-green -n sovr-prod

# Check load balancer metrics
aws elbv2 describe-load-balancers --names sovr-prod-alb
aws elbv2 describe-target-health --load-balancer-arn arn:aws:elasticloadbalancing:...
```

#### 7.3 Production Monitoring

```bash
# Access production monitoring
kubectl port-forward svc/grafana 3000:3000 -n sovr-prod
kubectl port-forward svc/prometheus 9090:9090 -n sovr-prod

# Check key metrics
# - Error rates
# - Response times
# - Resource utilization
# - Database performance
# - External service health
```

### Phase 8: Post-Deployment

#### 8.1 Monitoring and Alerting

```bash
# Verify all alerts are active
kubectl get prometheusrules -n sovr-prod

# Check AlertManager configuration
kubectl get configmap alertmanager-config -n sovr-prod -o yaml

# Test alert delivery
kubectl create job --from=cronjob/test-alerts test-alerts -n sovr-prod
```

#### 8.2 Database Optimization

```bash
# Update database statistics
kubectl create job --from=cronjob/db-optimize db-optimize-prod -n sovr-prod

# Check for long-running queries
kubectl exec -it deployment/database -n sovr-prod -- \
  psql -c "SELECT query, state, query_start FROM pg_stat_activity WHERE state != 'idle';"
```

#### 8.3 Documentation Update

```bash
# Update deployment records
echo "Production deployment completed on $(date)" >> deployment-records.md

# Update runbooks
# - Document any new procedures
# - Update troubleshooting guides
# - Revise emergency contacts
```

## Rollback Procedures

### Automatic Rollback Triggers

- Error rate > 1% for 5 minutes
- Response time > 500ms for 10 minutes
- Database connection failures > 50%
- Service availability < 99% for 5 minutes

### Manual Rollback Process

```bash
#!/bin/bash
# rollback-to-blue.sh

echo "Starting rollback to blue environment..."

# Switch traffic back to blue
kubectl apply -f k8s/traffic-routing/rollback-blue.yaml -n sovr-prod

# Verify blue environment
API_BLUE_URL=$(kubectl get service api-gateway-blue -n sovr-prod -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
curl -f http://$API_BLUE_URL/health

# Scale down green environment
kubectl scale deployment api-gateway-green --replicas=0 -n sovr-prod
kubectl scale deployment account-service-green --replicas=0 -n sovr-prod
kubectl scale deployment wallet-service-green --replicas=0 -n sovr-prod

# Database rollback (if needed)
if [ "$1" == "--database-rollback" ]; then
  kubectl create job --from=cronjob/db-rollback db-rollback-$(date +%Y%m%d-%H%M%S) -n sovr-prod
fi

echo "Rollback completed. Blue environment is active."
```

## Monitoring and Alerting

### Key Production Metrics

#### Application Metrics
- Request rate: > 1000 req/s
- Response time: < 200ms (p95), < 500ms (p99)
- Error rate: < 0.1%
- Active sessions: Monitor trends
- Transaction throughput: > 100 tx/s

#### Infrastructure Metrics
- CPU utilization: 60-80%
- Memory utilization: 70-85%
- Disk I/O: < 80% capacity
- Network I/O: Monitor bandwidth
- Load balancer health: 100% healthy

#### Business Metrics
- User registrations: Monitor trends
- Transaction volume: Track daily/hourly
- Compliance success rate: > 99.5%
- Payment success rate: > 95%
- Wallet connections: > 90% success

### Alert Rules

```yaml
# prometheus-alerts-production.yml
groups:
- name: production-critical
  rules:
  - alert: HighErrorRate
    expr: rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) > 0.01
    for: 2m
    labels:
      severity: critical
      team: platform
    annotations:
      summary: "High error rate in production"
      description: "Error rate is {{ $value | humanizePercentage }} for the last 5 minutes"

  - alert: HighResponseTime
    expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 0.5
    for: 5m
    labels:
      severity: warning
      team: platform
    annotations:
      summary: "High response time in production"
      description: "95th percentile response time is {{ $value }}s"

  - alert: DatabaseConnectionsHigh
    expr: database_connections_active / database_connections_max > 0.85
    for: 3m
    labels:
      severity: warning
      team: database
    annotations:
      summary: "Database connection pool usage high"
      description: "Connection pool usage is {{ $value | humanizePercentage }}"

  - alert: ServiceDown
    expr: up == 0
    for: 1m
    labels:
      severity: critical
      team: platform
    annotations:
      summary: "Service is down"
      description: "{{ $labels.job }} service is down"

  - alert: HighMemoryUsage
    expr: (1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100 > 85
    for: 5m
    labels:
      severity: warning
      team: platform
    annotations:
      summary: "High memory usage"
      description: "Memory usage is {{ $value }}% on {{ $labels.instance }}"
```

## Disaster Recovery

### Recovery Objectives

- **RTO (Recovery Time Objective)**: 15 minutes
- **RPO (Recovery Point Objective)**: 5 minutes
- **Data Loss Tolerance**: < 5 minutes

### Backup Procedures

```bash
#!/bin/bash
# production-backup.sh

# Database backup (every 5 minutes)
kubectl create job --from=cronjob/database-backup-incremental \
  db-backup-incremental-$(date +%Y%m%d-%H%M%S) -n sovr-prod

# S3 backup (continuous replication)
aws s3 sync s3://sovr-prod-data s3://sovr-prod-backup/data/ \
  --storage-class STANDARD_IA

# Configuration backup
kubectl get all,configmaps,secrets -n sovr-prod -o yaml > \
  backup/k8s-config-$(date +%Y%m%d).yaml

# AMI backup (weekly)
aws ec2 create-snapshots \
  --instance-specification InstanceIds=i-1234567890abcdef0 \
  --description "Production instance backup $(date +%Y%m%d)"
```

### Recovery Procedures

```bash
#!/bin/bash
# disaster-recovery.sh

# Database recovery
echo "Starting database recovery..."
kubectl create job --from=cronjob/database-restore \
  db-restore-$(date +%Y%m%d-%H%M%S) -n sovr-prod \
  --dry-run=client -o yaml | \
  kubectl apply -f - -n sovr-prod

# Infrastructure recovery (Terraform)
cd infrastructure/terraform
terraform plan -destroy -var-file="environments/production/production.tfvars"
terraform apply -var-file="environments/production/production.tfvars"

# Application recovery
kubectl apply -f k8s/base/ -n sovr-prod
helm upgrade --install sovr ./k8s/charts \
  --namespace sovr-prod \
  --values ./k8s/overlays/production/values.yaml

# Verify recovery
kubectl get pods -n sovr-prod
kubectl get services -n sovr-prod
```

## Support and Escalation

### Production Support Team

- **On-Call Engineer**: +1-XXX-XXX-XXXX (24/7)
- **DevOps Lead**: devops-lead@sovr.com
- **Engineering Manager**: engineering-mgr@sovr.com
- **CTO**: cto@sovr.com

### Escalation Matrix

| Severity | Response Time | Escalation | Contact |
|----------|---------------|------------|---------|
| P1 - Critical | 5 minutes | Immediate | On-call + Manager |
| P2 - High | 15 minutes | 30 minutes | Manager |
| P3 - Medium | 1 hour | 4 hours | Team Lead |
| P4 - Low | 4 hours | Next day | Assigned Engineer |

### Communication Channels

- **PagerDuty**: Production incidents
- **Slack**: #production-incidents, #production-status
- **Status Page**: https://status.sovr.com
- **Email**: production@sovr.com (non-urgent)

---

*Last Updated: October 30, 2025*
*Version: 1.0.0*
