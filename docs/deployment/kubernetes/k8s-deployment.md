# Kubernetes Deployment Guide

## Overview

This guide provides comprehensive instructions for deploying the SOVR platform to Kubernetes clusters, covering cluster setup, application deployment, configuration management, and operational procedures.

## Architecture Overview

### Kubernetes Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Kubernetes Cluster                           │
├─────────────────────────────────────────────────────────────────┤
│  Control Plane (Managed - EKS/GKE/AKS)                         │
│  ├─ API Server                                                  │
│  ├─ etcd                                                        │
│  ├─ Scheduler                                                   │
│  └─ Controller Manager                                          │
├─────────────────────────────────────────────────────────────────┤
│  Ingress Layer                                                  │
│  ├─ NGINX Ingress Controller                                    │
│  ├─ External DNS                                               │
│  └─ Cert-Manager                                               │
├─────────────────────────────────────────────────────────────────┤
│  Service Mesh (Istio)                                          │
│  ├─ Ingress Gateway                                            │
│  ├─ Sidecar Proxies                                            │
│  └─ Service Discovery                                          │
├─────────────────────────────────────────────────────────────────┤
│  Application Layer                                             │
│  ┌─ Frontend Tier                                              │
│  │  ├─ Web Application (3 replicas)                           │
│  │  └─ Admin Dashboard (2 replicas)                           │
│  ├─ API Tier                                                   │
│  │  ├─ API Gateway (3 replicas)                              │
│  │  ├─ Account Service (3 replicas)                          │
│  │  ├─ Wallet Service (3 replicas)                           │
│  │  ├─ Transaction Service (2 replicas)                      │
│  │  └─ Compliance Service (2 replicas)                       │
│  └─ Worker Tier                                                │
│     ├─ Blockchain Worker (2 replicas)                         │
│     └─ Background Jobs (CronJobs)                             │
├─────────────────────────────────────────────────────────────────┤
│  Data Layer                                                    │
│  ├─ Database Proxy                                             │
│  ├─ Redis Cache                                                │
│  └─ Message Queue                                              │
├─────────────────────────────────────────────────────────────────┤
│  Storage Layer                                                 │
│  ├─ Persistent Volumes                                        │
│  ├─ ConfigMaps                                                │
│  └─ Secrets                                                   │
├─────────────────────────────────────────────────────────────────┤
│  Monitoring & Observability                                    │
│  ├─ Prometheus + Grafana                                      │
│  ├─ ELK Stack                                                 │
│  ├─ Jaeger                                                    │
│  └─ Custom Metrics Server                                     │
└─────────────────────────────────────────────────────────────────┘
```

## Prerequisites

### Required Tools

```bash
# Install kubectl
curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
sudo install -o root -g root -m 0755 kubectl /usr/local/bin/kubectl

# Install Helm
curl https://get.helm.sh/helm-v3.12.3-linux-amd64.tar.gz | tar xvz
sudo mv linux-amd64/helm /usr/local/bin/helm

# Install additional tools
brew install kubectx k9s stern

# Install cluster-specific tools
# AWS EKS
brew install aws-iam-authenticator

# Azure AKS
brew install azure-cli

# Google GKE
gcloud components install kubectl
```

### Access Requirements

- [ ] Kubernetes cluster access (kubeconfig configured)
- [ ] Helm repository access
- [ ] Container registry access (ECR/GCR/ACR)
- [ ] DNS management access
- [ ] SSL certificate management access

## Cluster Setup

### EKS Cluster Creation

```bash
# Create EKS cluster using eksctl
cat <<EOF > cluster-config.yaml
apiVersion: eksctl.io/v1alpha5
kind: ClusterConfig

metadata:
  name: sovr-prod
  region: us-east-1
  version: "1.28"

iam:
  withOIDC: true
  serviceAccounts:
  - metadata:
      name: ebs-csi-controller-sa
      namespace: kube-system
    wellKnownPolicies:
      ebsCSIController: true

vpc:
  id: vpc-1234567890
  cidr: "10.0.0.0/16"
  subnets:
    public:
      - id: subnet-1234567890abcdef0
        cidr: "10.0.1.0/24"
      - id: subnet-1234567890abcdef1
        cidr: "10.0.2.0/24"
      - id: subnet-1234567890abcdef2
        cidr: "10.0.3.0/24"
    private:
      - id: subnet-1234567890abcdef3
        cidr: "10.0.101.0/24"
      - id: subnet-1234567890abcdef4
        cidr: "10.0.102.0/24"
      - id: subnet-1234567890abcdef5
        cidr: "10.0.103.0/24"

managedNodeGroups:
  - name: main-workers
    instanceType: m5.xlarge
    minSize: 6
    maxSize: 24
    desiredCapacity: 12
    volumeSize: 100
    volumeType: gp3
    ssh:
      allow: true
      publicKeyName: sovr-ssh-key
    
    labels:
      Environment: production
      Application: sovr
    
    taints:
      - key: dedicated
        value: "true"
        effect: NO_SCHEDULE
    
    tags:
      Environment: production
      Team: platform

  - name: spot-workers
    instanceType: m5.large
    minSize: 0
    maxSize: 10
    desiredCapacity: 0
    capacityType: SPOT
    volumeSize: 50
    volumeType: gp3
    
    labels:
      Environment: production
      Application: sovr
      capacityType: SPOT
    
    taints:
      - key: dedicated
        value: "spot"
        effect: NO_SCHEDULE
    
    tags:
      Environment: production
      Team: platform
      capacityType: SPOT

addons:
- name: vpc-cni
- name: kube-proxy
- name: coredns
- name: aws-ebs-csi-driver

cloudWatch:
  clusterLogging:
    enableTypes: ["*"]
EOF

# Create cluster
eksctl create cluster -f cluster-config.yaml

# Update kubeconfig
aws eks update-kubeconfig --region us-east-1 --name sovr-prod
```

### Basic Cluster Configuration

```bash
# Verify cluster access
kubectl cluster-info
kubectl get nodes

# Install essential add-ons
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo add jetstack https://charts.jetstack.io
helm repo update

# Install NGINX Ingress Controller
helm upgrade --install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx \
  --create-namespace \
  --set controller.replicaCount=3 \
  --set controller.nodeSelector."kubernetes\.io/os"=linux \
  --set controller.service.annotations."service\.beta\.kubernetes\.io/aws-load-balancer-type"=nlb

# Install Cert-Manager
helm upgrade --install cert-manager jetstack/cert-manager \
  --namespace cert-manager \
  --create-namespace \
  --version v1.13.3 \
  --set installCRDs=true

# Install External DNS
helm upgrade --install external-dns external-dns/external-dns \
  --namespace external-dns \
  --create-namespace \
  --set provider=aws \
  --set aws.zoneType=public \
  --set txtOwnerId=sovr-production \
  --set domainFilter=sovr.com
```

### RBAC Configuration

```yaml
# rbac.yaml
apiVersion: v1
kind: Namespace
metadata:
  name: sovr-prod
  labels:
    name: sovr-prod
    environment: production
---
apiVersion: v1
kind: ServiceAccount
metadata:
  name: sovr-service-account
  namespace: sovr-prod
  annotations:
    eks.amazonaws.com/role-arn: arn:aws:iam::123456789:role/sovr-prod-role
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: sovr-prod
  name: sovr-role
rules:
- apiGroups: [""]
  resources: ["configmaps", "secrets", "pods"]
  verbs: ["get", "list", "watch"]
- apiGroups: [""]
  resources: ["services"]
  verbs: ["get", "list", "watch", "create", "update", "patch", "delete"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: sovr-role-binding
  namespace: sovr-prod
subjects:
- kind: ServiceAccount
  name: sovr-service-account
  namespace: sovr-prod
roleRef:
  kind: Role
  name: sovr-role
  apiGroup: rbac.authorization.k8s.io
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: sovr-cluster-role
rules:
- apiGroups: [""]
  resources: ["nodes", "namespaces"]
  verbs: ["get", "list", "watch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: sovr-cluster-role-binding
subjects:
- kind: ServiceAccount
  name: sovr-service-account
  namespace: sovr-prod
roleRef:
  kind: ClusterRole
  name: sovr-cluster-role
  apiGroup: rbac.authorization.k8s.io
```

```bash
# Apply RBAC configuration
kubectl apply -f rbac.yaml
```

## Application Deployment

### Helm Chart Structure

```
k8s/
├── Chart.yaml
├── values.yaml
├── templates/
│   ├── _helpers.tpl
│   ├── api-gateway/
│   │   ├── deployment.yaml
│   │   ├── service.yaml
│   │   ├── ingress.yaml
│   │   └── hpa.yaml
│   ├── account-service/
│   ├── wallet-service/
│   ├── transaction-service/
│   ├── compliance-service/
│   └── common/
│       ├── configmap.yaml
│       ├── secret.yaml
│       └── network-policy.yaml
├── overlays/
│   ├── development/
│   │   └── values.yaml
│   ├── staging/
│   │   └── values.yaml
│   └── production/
│       └── values.yaml
```

### Main Chart.yaml

```yaml
# Chart.yaml
apiVersion: v2
name: sovr-platform
description: SOVR Platform - Multi-service blockchain financial platform
type: application
version: 1.0.0
appVersion: "1.0"

keywords:
  - blockchain
  - financial
  - sovr

home: https://sovr.com
sources:
  - https://github.com/sovr/sovr-platform

maintainers:
  - name: Platform Team
    email: platform@sovr.com

dependencies:
  - name: common
    version: 1.x.x
    repository: https://charts.bitnami.com/bitnami
  - name: postgresql
    version: 12.x.x
    repository: https://charts.bitnami.com/bitnami
    condition: postgresql.enabled
  - name: redis
    version: 17.x.x
    repository: https://charts.bitnami.com/bitnami
    condition: redis.enabled
```

### Values Configuration

```yaml
# values.yaml
global:
  imageRegistry: &registry "123456789.dkr.ecr.us-east-1.amazonaws.com"
  imagePullPolicy: IfNotPresent
  imagePullSecrets:
    - name: registry-secret
  
  environment: development
  timezone: UTC
  
  # Common labels
  commonLabels:
    app.kubernetes.io/name: sovr
    app.kubernetes.io/instance: sovr
    app.kubernetes.io/managed-by: Helm

# Image configuration
images:
  apiGateway:
    registry: *registry
    repository: sovr-api-gateway
    tag: "1.0.0"
    pullPolicy: IfNotPresent
  
  accountService:
    registry: *registry
    repository: sovr-account-service
    tag: "1.0.0"
    pullPolicy: IfNotPresent
  
  walletService:
    registry: *registry
    repository: sovr-wallet-service
    tag: "1.0.0"
    pullPolicy: IfNotPresent
  
  transactionService:
    registry: *registry
    repository: sovr-transaction-service
    tag: "1.0.0"
    pullPolicy: IfNotPresent
  
  complianceService:
    registry: *registry
    repository: sovr-compliance-service
    tag: "1.0.0"
    pullPolicy: IfNotPresent

# API Gateway Configuration
apiGateway:
  enabled: true
  replicaCount: 2
  
  service:
    type: ClusterIP
    port: 80
    targetPort: 3000
  
  ingress:
    enabled: true
    className: nginx
    annotations:
      kubernetes.io/ingress.class: nginx
      cert-manager.io/cluster-issuer: letsencrypt-prod
      nginx.ingress.kubernetes.io/rate-limit: "1000"
      nginx.ingress.kubernetes.io/rate-limit-window: "1m"
    hosts:
      - host: api.sovr.com
        paths:
          - path: /
            pathType: Prefix
    tls:
      - secretName: sovr-api-tls
        hosts:
          - api.sovr.com
  
  resources:
    limits:
      cpu: 500m
      memory: 512Mi
    requests:
      cpu: 100m
      memory: 128Mi
  
  autoscaling:
    enabled: true
    minReplicas: 2
    maxReplicas: 10
    targetCPUUtilizationPercentage: 70
    targetMemoryUtilizationPercentage: 80
  
  podDisruptionBudget:
    enabled: true
    minAvailable: 1
  
  healthCheck:
    enabled: true
    path: /health
    port: 3000
  
  environment:
    NODE_ENV: development
    LOG_LEVEL: info
    PORT: 3000
    REDIS_HOST: redis-headless
    REDIS_PORT: 6379
    DATABASE_URL: postgresql://postgres:password@postgresql:5432/sovr

# Account Service Configuration
accountService:
  enabled: true
  replicaCount: 2
  
  service:
    type: ClusterIP
    port: 80
    targetPort: 3001
  
  resources:
    limits:
      cpu: 500m
      memory: 512Mi
    requests:
      cpu: 100m
      memory: 128Mi
  
  autoscaling:
    enabled: true
    minReplicas: 2
    maxReplicas: 8
    targetCPUUtilizationPercentage: 70
  
  environment:
    NODE_ENV: development
    PORT: 3001
    DATABASE_URL: postgresql://postgres:password@postgresql:5432/sovr
    JWT_SECRET: ""
    KYC_PROVIDER_API_KEY: ""

# Wallet Service Configuration
walletService:
  enabled: true
  replicaCount: 2
  
  service:
    type: ClusterIP
    port: 80
    targetPort: 3002
  
  resources:
    limits:
      cpu: 500m
      memory: 512Mi
    requests:
      cpu: 100m
      memory: 128Mi
  
  environment:
    NODE_ENV: development
    PORT: 3002
    ETHEREUM_RPC_URL: ""
    POLYGON_RPC_URL: ""
    BSC_RPC_URL: ""
    SOLANA_RPC_URL: ""

# Database Configuration
postgresql:
  enabled: true
  auth:
    postgresPassword: postgres
    database: sovr
  primary:
    persistence:
      enabled: true
      size: 20Gi
    resources:
      limits:
        cpu: 1
        memory: 2Gi
      requests:
        cpu: 100m
        memory: 256Mi

# Redis Configuration
redis:
  enabled: true
  auth:
    enabled: true
    password: redis
  master:
    persistence:
      enabled: true
      size: 10Gi
    resources:
      limits:
        cpu: 500m
        memory: 1Gi
      requests:
        cpu: 100m
        memory: 128Mi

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

# Security
security:
  podSecurityPolicy:
    enabled: true
    privileged: false
  
  networkPolicy:
    enabled: true
    ingress:
      - from:
        - namespaceSelector:
            matchLabels:
              name: ingress-nginx
    egress:
      - to:
        - namespaceSelector:
            matchLabels:
              name: sovr-prod
  
  # Service mesh
  istio:
    enabled: false
    namespace: istio-system

# Ingress
ingress:
  enabled: true
  className: nginx
  annotations:
    kubernetes.io/ingress.class: nginx
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/force-ssl-redirect: "true"
```

### Production Values Override

```yaml
# overlays/production/values.yaml
global:
  environment: production
  imagePullPolicy: Always
  
  commonLabels:
    environment: production

# Increase replica counts for production
apiGateway:
  replicaCount: 3
  autoscaling:
    minReplicas: 3
    maxReplicas: 15
    targetCPUUtilizationPercentage: 60

accountService:
  replicaCount: 3
  autoscaling:
    minReplicas: 3
    maxReplicas: 12

walletService:
  replicaCount: 3
  autoscaling:
    minReplicas: 3
    maxReplicas: 12

# Enhanced resources for production
resources:
  limits:
    cpu: 1
    memory: 1Gi
  requests:
    cpu: 200m
    memory: 256Mi

# Production-grade database
postgresql:
  primary:
    persistence:
      size: 100Gi
    resources:
      limits:
        cpu: 2
        memory: 4Gi
  backup:
    enabled: true
    schedule: "0 2 * * *"

# Production-grade Redis
redis:
  master:
    persistence:
      size: 50Gi
    resources:
      limits:
        cpu: 1
        memory: 2Gi

# Enable service mesh
security:
  istio:
    enabled: true
    meshConfig:
      defaultConfig:
        proxyStatsMatcher:
          inclusionRegexps:
          - ".*"
          exclusionRegexps:
          - ".*outlier_detection.*"

# Enhanced monitoring
monitoring:
  serviceMonitor:
    interval: 15s
  
  prometheusRule:
    rules:
      highErrorRate: true
      highLatency: true
      serviceDown: true
      highMemoryUsage: true
      highCPUUsage: true

# Ingress configuration
ingress:
  annotations:
    nginx.ingress.kubernetes.io/rate-limit: "5000"
    nginx.ingress.kubernetes.io/rate-limit-window: "1m"
    nginx.ingress.kubernetes.io/ssl-protocols: "TLSv1.2 TLSv1.3"
```

### Deployment Templates

```yaml
# templates/api-gateway/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "sovr-platform.apiGateway.fullname" . }}
  labels:
    {{- include "sovr-platform.apiGateway.labels" . | nindent 4 }}
spec:
  {{- if not .Values.apiGateway.autoscaling.enabled }}
  replicas: {{ .Values.apiGateway.replicaCount }}
  {{- end }}
  selector:
    matchLabels:
      {{- include "sovr-platform.apiGateway.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      annotations:
        checksum/config: {{ include (print $.Template.BasePath "/api-gateway/configmap.yaml") . | sha256sum }}
        checksum/secret: {{ include (print $.Template.BasePath "/api-gateway/secret.yaml") . | sha256sum }}
        prometheus.io/scrape: "true"
        prometheus.io/port: "3000"
        prometheus.io/path: "/metrics"
      labels:
        {{- include "sovr-platform.apiGateway.selectorLabels" . | nindent 8 }}
    spec:
      {{- with .Values.global.imagePullSecrets }}
      imagePullSecrets:
        {{- toYaml . | nindent 8 }}
      {{- end }}
      serviceAccountName: {{ include "sovr-platform.serviceAccountName" . }}
      securityContext:
        {{- toYaml .Values.apiGateway.podSecurityContext | nindent 8 }}
      containers:
      - name: api-gateway
        securityContext:
          {{- toYaml .Values.apiGateway.securityContext | nindent 12 }}
        image: "{{ .Values.images.apiGateway.registry }}/{{ .Values.images.apiGateway.repository }}:{{ .Values.images.apiGateway.tag }}"
        imagePullPolicy: {{ .Values.images.apiGateway.pullPolicy }}
        ports:
        - name: http
          containerPort: {{ .Values.apiGateway.service.targetPort }}
          protocol: TCP
        livenessProbe:
          httpGet:
            path: {{ .Values.apiGateway.healthCheck.path }}
            port: {{ .Values.apiGateway.healthCheck.port }}
          initialDelaySeconds: 60
          periodSeconds: 30
          timeoutSeconds: 5
          failureThreshold: 3
        readinessProbe:
          httpGet:
            path: /ready
            port: {{ .Values.apiGateway.healthCheck.port }}
          initialDelaySeconds: 30
          periodSeconds: 10
          timeoutSeconds: 3
          failureThreshold: 3
        resources:
          {{- toYaml .Values.apiGateway.resources | nindent 12 }}
        env:
        {{- include "sovr-platform.apiGateway.env" . | nindent 8 }}
        envFrom:
        - configMapRef:
            name: {{ include "sovr-platform.apiGateway.fullname" . }}-config
        - secretRef:
            name: {{ include "sovr-platform.apiGateway.fullname" . }}-secret
      {{- with .Values.apiGateway.nodeSelector }}
      nodeSelector:
        {{- toYaml . | nindent 8 }}
      {{- end }}
      {{- with .Values.apiGateway.affinity }}
      affinity:
        {{- toYaml . | nindent 8 }}
      {{- end }}
      {{- with .Values.apiGateway.tolerations }}
      tolerations:
        {{- toYaml . | nindent 8 }}
      {{- end }}
```

## Deployment Process

### Development Deployment

```bash
#!/bin/bash
# deploy-dev.sh

set -e

echo "Deploying to development environment..."

# Add/update Helm repositories
helm repo update

# Create namespace
kubectl create namespace sovr-dev --dry-run=client -o yaml | kubectl apply -f -

# Install SOVR platform
helm upgrade --install sovr ./k8s \
  --namespace sovr-dev \
  --create-namespace \
  --values ./k8s/overlays/development/values.yaml \
  --set global.environment=development

# Wait for deployment
kubectl wait --for=condition=available --timeout=300s deployment/sovr-api-gateway -n sovr-dev
kubectl wait --for=condition=available --timeout=300s deployment/sovr-account-service -n sovr-dev

# Get ingress URL
INGRESS_IP=$(kubectl get ingress sovr-api-gateway -n sovr-dev -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
echo "Application available at: http://$INGRESS_IP"

# Run smoke tests
./scripts/smoke-tests.sh dev $INGRESS_IP

echo "Development deployment completed successfully!"
```

### Staging Deployment

```bash
#!/bin/bash
# deploy-staging.sh

set -e

echo "Deploying to staging environment..."

# Validate Helm chart
helm lint ./k8s

# Create namespace
kubectl create namespace sovr-staging --dry-run=client -o yaml | kubectl apply -f -

# Deploy with verification
helm upgrade --install sovr ./k8s \
  --namespace sovr-staging \
  --create-namespace \
  --values ./k8s/overlays/staging/values.yaml \
  --set global.environment=staging \
  --wait \
  --timeout=600s \
  --debug

# Run health checks
kubectl exec -it deployment/sovr-api-gateway -n sovr-staging -- \
  curl -f http://localhost:3000/health

kubectl exec -it deployment/sovr-account-service -n sovr-staging -- \
  curl -f http://localhost:3001/health

# Run integration tests
./scripts/integration-tests.sh staging

echo "Staging deployment completed successfully!"
```

### Production Deployment (Blue-Green)

```bash
#!/bin/bash
# deploy-production-blue-green.sh

set -e

DEPLOYMENT_TYPE=${1:-"blue"}
GREEN_VERSION=${2:-"latest"}

if [[ "$DEPLOYMENT_TYPE" != "blue" && "$DEPLOYMENT_TYPE" != "green" ]]; then
  echo "Usage: $0 <blue|green> [version]"
  exit 1
fi

echo "Starting $DEPLOYMENT_TYPE deployment to production..."

# Get current blue deployment
BLUE_EXISTS=$(kubectl get deployment sovr-api-gateway-blue -n sovr-prod --ignore-not-found=true)
GREEN_EXISTS=$(kubectl get deployment sovr-api-gateway-green -n sovr-prod --ignore-not-found=true)

case $DEPLOYMENT_TYPE in
  "blue")
    if [ -n "$BLUE_EXISTS" ]; then
      echo "Blue deployment already exists. Performing rolling update..."
      helm upgrade sovr-blue ./k8s \
        --namespace sovr-prod \
        --values ./k8s/overlays/production/values-blue.yaml \
        --set image.tag=$GREEN_VERSION \
        --set environment.color=blue
    else
      echo "Creating new blue deployment..."
      helm install sovr-blue ./k8s \
        --namespace sovr-prod \
        --create-namespace \
        --values ./k8s/overlays/production/values-blue.yaml \
        --set image.tag=$GREEN_VERSION \
        --set environment.color=blue
    fi
    ;;
  "green")
    if [ -n "$GREEN_EXISTS" ]; then
      echo "Green deployment already exists. Performing rolling update..."
      helm upgrade sovr-green ./k8s \
        --namespace sovr-prod \
        --values ./k8s/overlays/production/values-green.yaml \
        --set image.tag=$GREEN_VERSION \
        --set environment.color=green
    else
      echo "Creating new green deployment..."
      helm install sovr-green ./k8s \
        --namespace sovr-prod \
        --create-namespace \
        --values ./k8s/overlays/production/values-green.yaml \
        --set image.tag=$GREEN_VERSION \
        --set environment.color=green
    fi
    ;;
esac

# Wait for deployment to be ready
kubectl rollout status deployment/sovr-api-gateway-$DEPLOYMENT_TYPE -n sovr-prod --timeout=600s

# Run health checks
echo "Running health checks..."
./scripts/health-checks.sh prod $DEPLOYMENT_TYPE

# Run performance tests
echo "Running performance tests..."
./scripts/performance-tests.sh prod $DEPLOYMENT_TYPE

echo "$DEPLOYMENT_TYPE deployment completed successfully!"
```

### Traffic Management

```yaml
# templates/istio/virtual-service.yaml
{{- if .Values.security.istio.enabled }}
apiVersion: networking.istio.io/v1beta1
kind: VirtualService
metadata:
  name: {{ include "sovr-platform.apiGateway.fullname" . }}-vs
  namespace: {{ .Release.Namespace }}
spec:
  hosts:
  - {{ .Values.ingress.hosts[0].host }}
  gateways:
  - {{ include "sovr-platform.apiGateway.fullname" . }}-gateway
  http:
  - match:
    - uri:
        prefix: /
    route:
    - destination:
        host: {{ include "sovr-platform.apiGateway.fullname" . }}-{{ .Values.environment.color }}.{{ .Release.Namespace }}.svc.cluster.local
        port:
          number: 80
    weight: {{ .Values.environment.trafficWeight | default 100 }}
{{- if .Values.environment.canary.enabled }}
  - match:
    - uri:
        prefix: /canary
    route:
    - destination:
        host: {{ include "sovr-platform.apiGateway.fullname" . }}-green.{{ .Release.Namespace }}.svc.cluster.local
        port:
          number: 80
      weight: {{ .Values.environment.canary.weight }}
{{- end }}
{{- end }}
```

## Service Mesh Configuration

### Istio Installation

```bash
# Install Istio
curl -L https://istio.io/downloadIstio | sh -
cd istio-1.19.0
export PATH=$PWD/bin:$PATH

# Install Istio with demo profile (production should use default or remote)
istioctl install --set values.defaultRevision=default

# Verify installation
kubectl get pods -n istio-system
```

### Istio Configuration

```yaml
# templates/istio/gateway.yaml
apiVersion: networking.istio.io/v1beta1
kind: Gateway
metadata:
  name: {{ include "sovr-platform.apiGateway.fullname" . }}-gateway
  namespace: {{ .Release.Namespace }}
spec:
  selector:
    istio: ingressgateway
  servers:
  - port:
      number: 443
      name: https
      protocol: HTTPS
    tls:
      mode: SIMPLE
      credentialName: sovr-api-tls
    hosts:
    - {{ .Values.ingress.hosts[0].host }}
---
apiVersion: networking.istio.io/v1beta1
kind: DestinationRule
metadata:
  name: {{ include "sovr-platform.apiGateway.fullname" . }}-dr
  namespace: {{ .Release.Namespace }}
spec:
  host: {{ include "sovr-platform.apiGateway.fullname" . }}.{{ .Release.Namespace }}.svc.cluster.local
  trafficPolicy:
    loadBalancer:
      simple: LEAST_CONN
    connectionPool:
      http:
        http1MaxPendingRequests: 1000
        maxRequestsPerConnection: 100
    outlierDetection:
      consecutive5xxErrors: 3
      interval: 30s
      baseEjectionTime: 30s
      maxEjectionPercent: 50
  subsets:
  - name: blue
    labels:
      version: blue
  - name: green
    labels:
      version: green
```

## Monitoring and Observability

### Prometheus Configuration

```yaml
# templates/monitoring/servicemonitor.yaml
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: {{ include "sovr-platform.apiGateway.fullname" . }}
  namespace: {{ .Release.Namespace }}
  labels:
    {{- include "sovr-platform.apiGateway.labels" . | nindent 4 }}
spec:
  selector:
    matchLabels:
      {{- include "sovr-platform.apiGateway.selectorLabels" . | nindent 6 }}
  endpoints:
  - port: http
    path: /metrics
    interval: 30s
    scrapeTimeout: 10s
    honorLabels: true
```

### Grafana Dashboard

```yaml
# templates/monitoring/grafana-dashboard.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ include "sovr-platform.apiGateway.fullname" . }}-grafana-dashboard
  namespace: monitoring
  labels:
    grafana_dashboard: "1"
data:
  sovr-api-dashboard.json: |
    {
      "dashboard": {
        "id": null,
        "title": "SOVR API Gateway",
        "tags": ["sovr", "api"],
        "timezone": "UTC",
        "panels": [
          {
            "id": 1,
            "title": "Request Rate",
            "type": "graph",
            "targets": [
              {
                "expr": "rate(http_requests_total{job=\"sovr-api-gateway\"}[5m])",
                "legendFormat": "{{method}} {{status}}"
              }
            ]
          },
          {
            "id": 2,
            "title": "Response Time",
            "type": "graph",
            "targets": [
              {
                "expr": "histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{job=\"sovr-api-gateway\"}[5m]))",
                "legendFormat": "95th percentile"
              }
            ]
          }
        ]
      }
    }
```

## Troubleshooting

### Common Issues

#### Pod CrashLoopBackOff

```bash
# Diagnose pod issues
kubectl describe pod <pod-name> -n sovr-prod
kubectl logs <pod-name> -n sovr-prod --previous

# Check resource limits
kubectl describe resourcequota -n sovr-prod
kubectl describe limitrange -n sovr-prod

# Debug image pull issues
kubectl get events --field-selector reason=FailedPullImage -n sovr-prod

# Check network connectivity
kubectl exec -it <pod-name> -n sovr-prod -- ping google.com
kubectl exec -it <pod-name> -n sovr-prod -- nslookup api.sovr.com
```

#### Service Discovery Issues

```bash
# Check services
kubectl get services -n sovr-prod
kubectl get endpoints -n sovr-prod

# Test service connectivity
kubectl run tmp-shell --rm -i --tty --image nicolaka/netshoot -- /bin/bash
kubectl exec -it tmp-shell -n sovr-prod -- curl http://sovr-api-gateway:80/health

# Check DNS resolution
kubectl exec -it <pod-name> -n sovr-prod -- nslookup sovr-api-gateway.sovr-prod.svc.cluster.local
```

#### Ingress Issues

```bash
# Check ingress controller
kubectl get pods -n ingress-nginx
kubectl logs -n ingress-nginx deployment/ingress-nginx-controller

# Check ingress resources
kubectl get ingress -n sovr-prod
kubectl describe ingress <ingress-name> -n sovr-prod

# Check certificate status
kubectl get certificates -n sovr-prod
kubectl describe certificate <cert-name> -n sovr-prod

# Test ingress connectivity
curl -I https://api.sovr.com/health
curl -I http://api.sovr.com/health
```

### Debugging Tools

```bash
# Install debugging tools
kubectl run debug --image=nicolaka/netshoot --rm -it -- sh

# Common debugging commands inside pod
kubectl exec -it <pod-name> -n sovr-prod -- sh

# Inside the pod:
# Check network connectivity
ping 8.8.8.8
curl -I https://api.sovr.com

# Check DNS
nslookup sovr-api-gateway
nslookup google.com

# Check processes
ps aux
top

# Check file system
df -h
ls -la /

# Check environment variables
env | grep -E "(DATABASE|REDIS|JWT)"

# Check application logs
tail -f /var/log/app.log
```

### Performance Debugging

```bash
# Monitor resource usage
kubectl top pods -n sovr-prod
kubectl top nodes

# Check node resources
kubectl describe nodes

# Monitor network traffic
kubectl exec -it <pod-name> -n sovr-prod -- netstat -i

# Check disk I/O
kubectl exec -it <pod-name> -n sovr-prod -- iostat

# Profile application
kubectl exec -it <pod-name> -n sovr-prod -- profiler
```

## Best Practices

### Application Development

1. **Health Checks**: Implement liveness and readiness probes
2. **Graceful Shutdown**: Handle SIGTERM properly
3. **Configuration**: Use ConfigMaps and Secrets
4. **Resource Limits**: Set appropriate CPU/memory limits
5. **Environment Variables**: Use proper defaults

### Deployment

1. **Rolling Updates**: Use rolling update strategies
2. **Pod Disruption Budgets**: Ensure availability during updates
3. **Readiness Gates**: Control traffic to new pods
4. **Deployment Strategies**: Use blue-green or canary deployments
5. **Rollback**: Test rollback procedures regularly

### Security

1. **RBAC**: Implement proper role-based access control
2. **Pod Security**: Use security contexts and policies
3. **Network Policies**: Restrict network communication
4. **Secrets Management**: Use secure secret storage
5. **Image Security**: Scan and sign container images

### Monitoring

1. **Metrics**: Export Prometheus metrics
2. **Logging**: Structured logging with context
3. **Tracing**: Implement distributed tracing
4. **Alerting**: Configure meaningful alerts
5. **Dashboarding**: Create useful Grafana dashboards

---

*Last Updated: October 30, 2025*
*Version: 1.0.0*
