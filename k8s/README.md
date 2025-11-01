# SOVR Financial Platform - Kubernetes Orchestration

This directory contains the complete Kubernetes orchestration manifests for the SOVR Financial Platform microservices architecture.

## Architecture Overview

The SOVR platform consists of 5 main microservices:

1. **API Gateway** - Unified API entry point with rate limiting, authentication, and request routing
2. **Account Service** - Real-time blockchain verification and account management
3. **Transaction Service** - Transaction processing with idempotency and precise arithmetic
4. **Wallet Service** - KMS/HSM-backed wallet operations and key management
5. **Compliance Service** - PCI DSS, AML, Travel Rule, and regulatory compliance

## Directory Structure

```
k8s/
├── base/                          # Base Kubernetes manifests
│   ├── serviceaccounts.yaml      # Service account definitions
│   ├── rbac.yaml                 # RBAC roles and bindings
│   ├── configmaps.yaml           # Configuration management
│   ├── secrets.yaml              # Sensitive data management
│   ├── pvcs.yaml                 # Persistent volume claims
│   ├── database.yaml             # PostgreSQL and Redis deployments
│   ├── api-gateway.yaml          # API Gateway deployment
│   ├── account-service.yaml      # Account Service deployment
│   ├── transaction-service.yaml  # Transaction Service deployment
│   ├── wallet-service.yaml       # Wallet Service deployment
│   ├── compliance-service.yaml   # Compliance Service deployment
│   ├── network-policies.yaml     # Network security policies
│   └── ingress.yaml              # Ingress controllers
├── istio/                        # Service mesh configuration
│   └── service-mesh.yaml         # Istio Gateway, VirtualService, DestinationRule
├── charts/                       # Helm chart definitions
│   ├── Chart.yaml                # Main chart metadata
│   ├── values.yaml               # Default values
│   └── sovr-common/              # Common Helm templates
├── overlays/                     # Environment overlays
│   ├── dev/                      # Development environment
│   ├── staging/                  # Staging environment
│   └── prod/                     # Production environment
└── namespaces/                   # Namespace definitions
    └── sovr.yaml                 # SOVR namespaces
```

## Features

### 1. Kubernetes Manifests

All microservices are deployed with:
- **Resource Limits and Requests**: CPU and memory constraints for optimal resource usage
- **Health Checks**: Liveness, readiness, and startup probes
- **Security Contexts**: Non-root users, read-only filesystems, dropped capabilities
- **Pod Disruption Budgets**: Ensures availability during maintenance
- **Rolling Updates**: Zero-downtime deployments

### 2. Helm Charts

- **Package Management**: Helm charts for versioning and deployment
- **Common Templates**: Reusable Helm templates with helper functions
- **Values Configuration**: Environment-specific configurations
- **Dependencies**: PostgreSQL, Redis, and Istio integration

### 3. ConfigMaps and Secrets

- **Configuration Management**: Environment-specific configurations
- **Secrets**: JWT tokens, API keys, database credentials, blockchain endpoints
- **Security**: Base64 encoded secrets with rotation capabilities

### 4. Ingress Controllers

- **Load Balancing**: Istio-based ingress with TLS termination
- **Rate Limiting**: Request throttling and circuit breakers
- **SSL/TLS**: Automatic certificate management with cert-manager
- **CORS**: Cross-origin resource sharing configuration

### 5. Service Mesh (Istio)

- **Traffic Management**: Load balancing, circuit breaking, retry logic
- **Security**: mTLS between services
- **Observability**: Distributed tracing and metrics
- **Gateway Configuration**: External and internal traffic routing

### 6. Horizontal Pod Autoscaling (HPA)

- **CPU-Based Scaling**: Automatic scaling based on CPU utilization
- **Memory-Based Scaling**: Automatic scaling based on memory usage
- **Custom Metrics**: Application-specific scaling triggers
- **Behavior Control**: Scale-up and scale-down policies

### 7. Persistent Volume Claims

- **Database Storage**: PostgreSQL data, WAL, and backup storage
- **Cache Storage**: Redis persistence
- **Audit Logs**: Immutable audit log storage
- **Blockchain Data**: Node data and cache storage
- **Storage Classes**: Different tiers (fast-ssd, storage-standard)

### 8. Network Policies

- **Namespace Isolation**: Network policies for each namespace
- **Service Communication**: Controlled inter-service communication
- **Egress Rules**: Outbound traffic restrictions
- **Ingress Protection**: Inbound traffic filtering

### 9. RBAC (Role-Based Access Control)

- **Service Accounts**: Dedicated service accounts for each microservice
- **Roles and Bindings**: Least privilege access control
- **Namespace Scoping**: Cluster-wide and namespace-specific roles

### 10. Health Checks and Readiness Probes

- **Liveness Probes**: Detect and restart unhealthy pods
- **Readiness Probes**: Control traffic routing to ready pods
- **Startup Probes**: Support slow-starting applications
- **Custom Endpoints**: Application-specific health check endpoints

## Deployment

### Prerequisites

- Kubernetes 1.24+
- Helm 3.x
- Istio 1.20+
- cert-manager
- Ingress controller (Istio ingress gateway)

### Quick Start

#### Development Environment

```bash
# Deploy to development environment
kubectl apply -k overlays/dev/

# Verify deployment
kubectl get pods -n sovr-dev
kubectl get pods -n sovr-dev-data
```

#### Staging Environment

```bash
# Deploy to staging environment
kubectl apply -k overlays/staging/

# Verify deployment
kubectl get pods -n sovr-staging
kubectl get pods -n sovr-staging-data
```

#### Production Environment

```bash
# Deploy to production environment
kubectl apply -k overlays/prod/

# Verify deployment
kubectl get pods -n sovr
kubectl get pods -n sovr-data

# Check HPA status
kubectl get hpa -n sovr
```

### Using Helm

```bash
# Add Helm repository
helm repo add sovr https://charts.sovr.finance
helm repo update

# Install with Helm
helm install sovr-platform sovr/sovr-platform \
  --namespace sovr \
  --create-namespace \
  --values charts/values.yaml

# Upgrade existing release
helm upgrade sovr-platform sovr/sovr-platform \
  --namespace sovr \
  --values charts/values-prod.yaml
```

## Environment Configurations

### Development
- Single replica for all services
- Debug logging enabled
- Relaxed security policies
- Ephemeral storage emphasis

### Staging
- 2 replicas for services, 1 for infrastructure
- Production-like security
- Integration testing configuration
- Performance testing ready

### Production
- 5+ replicas for high availability
- Restricted security policies
- Full observability stack
- Auto-scaling enabled (3-50 pods)
- Multi-AZ deployment ready

## Monitoring and Observability

### Metrics
- Prometheus integration
- Grafana dashboards
- Custom metrics for business logic

### Logging
- Structured logging
- Log aggregation
- Audit logging

### Tracing
- Distributed tracing with Jaeger
- Request correlation
- Performance monitoring

### Health Checks
- Application health endpoints
- Database connectivity checks
- External service availability

## Security

### Pod Security Standards
- **Restricted**: Production environment
- **Baseline**: Development environment
- Non-root execution
- Read-only root filesystem
- Dropped Linux capabilities

### Network Security
- Network policies for all namespaces
- Service-to-service communication control
- Egress restrictions
- Ingress validation

### Secrets Management
- Kubernetes secrets
- External secret management integration
- Regular rotation
- Encryption at rest and in transit

### RBAC
- Service-specific service accounts
- Least privilege access
- Namespace isolation
- Audit logging

## Backup and Recovery

### Database Backups
- Automated PostgreSQL backups
- Point-in-time recovery
- Cross-region backup storage

### Configuration Backups
- Git-based configuration management
- Backup of Kubernetes resources
- Secrets backup (encrypted)

## Troubleshooting

### Common Commands

```bash
# Check pod status
kubectl get pods -n sovr

# View pod logs
kubectl logs -f deployment/api-gateway -n sovr

# Describe pod for events
kubectl describe pod <pod-name> -n sovr

# Check HPA status
kubectl get hpa -n sovr

# View network policies
kubectl get networkpolicies -n sovr

# Check ingress status
kubectl get ingress -n sovr

# View Istio configuration
kubectl get virtualservices -n sovr
kubectl get destinationrules -n sovr
kubectl get gateways -n sovr
```

### Debugging Tips

1. **Pod Issues**: Check logs, events, and describe pod status
2. **Network Issues**: Verify network policies and service endpoints
3. **Resource Issues**: Check HPA status and resource usage
4. **Ingress Issues**: Verify Istio configuration and TLS certificates
5. **Database Issues**: Check PVC status and database logs

## Maintenance

### Rolling Updates

All services support rolling updates with zero downtime:
- Max surge: 1 pod
- Max unavailable: 0 pods
- Health check integration
- Automatic rollback on failure

### Scaling

```bash
# Manual scaling
kubectl scale deployment api-gateway --replicas=10 -n sovr

# Auto-scaling (HPA) configured for all services
kubectl get hpa -n sovr
```

### Updates

```bash
# Update image tags and apply changes
kubectl set image deployment/api-gateway api-gateway=sovr/api-gateway:1.1.0 -n sovr

# Rollback deployment
kubectl rollout undo deployment/api-gateway -n sovr
```

## Contributing

When adding new microservices:

1. Create base manifests in `base/`
2. Add environment overlays in `overlays/`
3. Update Helm charts if needed
4. Add network policies
5. Configure HPA settings
6. Update this README

## Support

For issues and questions:
- Check Kubernetes logs and events
- Review Istio proxy logs
- Consult Grafana dashboards
- Contact DevOps team: devops@sovr.finance
