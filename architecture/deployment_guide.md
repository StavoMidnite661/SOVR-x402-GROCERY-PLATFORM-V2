# SOVR Financial Platform: Deployment and Infrastructure Automation Guide

## Overview

This document provides comprehensive deployment instructions, infrastructure automation configurations, and operational procedures for the SOVR Financial Platform. It includes Kubernetes manifests, Terraform configurations, CI/CD pipelines, and monitoring setups for enterprise-grade deployment.

---

## Infrastructure as Code (Terraform)

### AWS Multi-Region Infrastructure

```hcl
# Main Terraform Configuration
terraform {
  required_version = ">= 1.5.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.20"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.10"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.4"
    }
  }
  
  backend "s3" {
    bucket = "sovr-terraform-state"
    key    = "infrastructure/terraform.tfstate"
    region = "us-east-1"
    encrypt = true
  }
}

# Provider Configuration
provider "aws" {
  region = var.aws_region
  default_tags {
    tags = {
      Project     = "SOVR"
      Environment = var.environment
      Owner       = "DevOps Team"
      ManagedBy   = "Terraform"
    }
  }
}

# Variables
variable "aws_region" {
  description = "AWS region for deployment"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "Environment must be one of: dev, staging, prod."
  }
}

variable "cluster_name" {
  description = "EKS cluster name"
  type        = string
}

variable "node_groups" {
  description = "EKS node group configurations"
  type = map(object({
    instance_types = list(string)
    capacity_type  = string
    scaling_config = object({
      desired_size = number
      max_size     = number
      min_size     = number
    })
  }))
  default = {
    general = {
      instance_types = ["m5.xlarge", "m5.2xlarge"]
      capacity_type  = "ON_DEMAND"
      scaling_config = {
        desired_size = 3
        max_size     = 10
        min_size     = 2
      }
    }
    compute_optimized = {
      instance_types = ["c5.xlarge", "c5.2xlarge"]
      capacity_type  = "ON_DEMAND"
      scaling_config = {
        desired_size = 2
        max_size     = 8
        min_size     = 1
      }
    }
    memory_optimized = {
      instance_types = ["r5.xlarge", "r5.2xlarge"]
      capacity_type  = "ON_DEMAND"
      scaling_config = {
        desired_size = 1
        max_size     = 4
        min_size     = 1
      }
    }
  }
}

# Data Sources
data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_eks_cluster_auth" "cluster" {
  name = module.eks.cluster_id
}

# VPC and Networking
module "vpc" {
  source = "terraform-aws-modules/vpc/aws"
  
  name = "${var.cluster_name}-vpc"
  cidr = "10.0.0.0/16"
  
  azs              = slice(data.aws_availability_zones.available.names, 0, 3)
  private_subnets  = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
  public_subnets   = ["10.0.101.0/24", "10.0.102.0/24", "10.0.103.0/24"]
  database_subnets = ["10.0.201.0/24", "10.0.202.0/24", "10.0.203.0/24"]
  
  enable_nat_gateway   = true
  single_nat_gateway   = false
  enable_dns_hostnames = true
  enable_dns_support   = true
  
  # VPC Flow Logs
  enable_flow_log                      = true
  create_flow_log_cloudwatch_iam_role  = true
  create_flow_log_cloudwatch_log_group = true
  
  # Tags for EKS
  public_subnet_tags = {
    "kubernetes.io/role/elb" = "1"
    "kubernetes.io/cluster/${var.cluster_name}" = "shared"
  }
  
  private_subnet_tags = {
    "kubernetes.io/role/internal-elb" = "1"
    "kubernetes.io/cluster/${var.cluster_name}" = "shared"
  }
}

# EKS Cluster
module "eks" {
  source = "terraform-aws-modules/eks/aws"
  
  cluster_name    = var.cluster_name
  cluster_version = "1.27"
  
  vpc_id                         = module.vpc.vpc_id
  subnet_ids                     = module.vpc.private_subnets
  cluster_endpoint_public_access = true
  
  # EKS Addons
  cluster_addons = {
    coredns = {
      most_recent = true
    }
    kube-proxy = {
      most_recent = true
    }
    vpc-cni = {
      most_recent = true
    }
    aws-ebs-csi-driver = {
      most_recent = true
    }
    aws-efs-csi-driver = {
      most_recent = true
    }
  }
  
  # Node Groups
  eks_managed_node_groups = var.node_groups
  
  # Cluster Security Group
  cluster_security_group_additional_rules = {
    ingress_nodes_ephemeral_ports_tcp = {
      description                = "Nodes on ephemeral ports"
      protocol                   = "tcp"
      from_port                  = 1025
      to_port                    = 65535
      type                       = "ingress"
      source_node_security_group = true
    }
  }
  
  # Node Security Group
  node_security_group_additional_rules = {
    ingress_cluster_all = {
      description                   = "All access to node group"
      protocol                      = "-1"
      type                          = "ingress"
      source_cluster_security_group = true
    }
    egress_all = {
      description = "Node all egress"
      protocol    = "-1"
      type        = "egress"
      cidr_blocks = ["0.0.0.0/0"]
    }
  }
}

# EFS for shared storage
module "efs" {
  source = "terraform-aws-modules/efs/aws"
  
  creation_token = "${var.cluster_name}-shared-storage"
  performance_mode                = "generalPurpose"
  throughput_mode                 = "bursting"
  provisioned_throughput_in_mibps = 50
  
  availability_zone_name = data.aws_availability_zones.available.names[0]
  
  encrypted = true
  kms_key_arn = aws_kms_key.efs.arn
  
  subnets = module.vpc.database_subnets
  security_groups = [aws_security_group.efs.id]
  
  access_points = {
    sovr-shared = {
      name         = "sovr-shared"
      root_directory_path = "/sovr"
      posix_user {
        gid = 1000
        uid = 1000
      }
      root_permissions = {
        Mode = "0777"
        Acl  = []
      }
    }
  }
  
  tags = {
    Name = "${var.cluster_name}-efs"
  }
}

# KMS Keys
resource "aws_kms_key" "eks" {
  description             = "EKS encryption key for secrets"
  deletion_window_in_days = 30
  
  tags = {
    Name = "${var.cluster_name}-eks-kms"
  }
}

resource "aws_kms_key" "ebs" {
  description             = "EBS encryption key for volumes"
  deletion_window_in_days = 30
  
  tags = {
    Name = "${var.cluster_name}-ebs-kms"
  }
}

resource "aws_kms_key" "efs" {
  description             = "EFS encryption key"
  deletion_window_in_days = 30
  
  tags = {
    Name = "${var.cluster_name}-efs-kms"
  }
}

# RDS Multi-AZ Database
resource "aws_db_instance" "postgres" {
  identifier = "${var.cluster_name}-postgres"
  
  engine         = "postgres"
  engine_version = "15.4"
  instance_class = "db.r6g.xlarge"
  
  allocated_storage     = 500
  max_allocated_storage = 1000
  storage_type          = "gp3"
  storage_encrypted     = true
  kms_key_id           = aws_kms_key.ebs.arn
  
  db_name  = "sovr"
  username = "sovr_admin"
  password = random_password.db_password.result
  
  vpc_security_group_ids = [aws_security_group.rds.id]
  db_subnet_group_name   = aws_db_subnet_group.postgres.name
  
  multi_az               = true
  publicly_accessible    = false
  backup_retention_period = 30
  backup_window          = "03:00-04:00"
  maintenance_window     = "sun:04:00-sun:05:00"
  
  performance_insights_enabled = true
  monitoring_interval         = 60
  monitoring_role_arn        = aws_iam_role.rds_monitoring.arn
  
  skip_final_snapshot = false
  final_snapshot_identifier = "${var.cluster_name}-final-snapshot-${formatdate("YYYY-MM-DD-hhmm", timestamp())}"
  
  tags = {
    Name = "${var.cluster_name}-postgres"
  }
}

# ElastiCache Redis Cluster
resource "aws_elasticache_subnet_group" "redis" {
  name       = "${var.cluster_name}-redis-subnet"
  subnet_ids = module.vpc.database_subnets
}

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id         = "${var.cluster_name}-redis"
  description                  = "Redis cluster for SOVR application"
  
  port                         = 6379
  parameter_group_name         = "default.redis7"
  node_type                    = "cache.r6g.large"
  
  num_cache_clusters           = 3
  automatic_failover_enabled   = true
  multi_az_enabled            = true
  
  subnet_group_name           = aws_elasticache_subnet_group.redis.name
  security_group_ids          = [aws_security_group.redis.id]
  
  at_rest_encryption_enabled  = true
  transit_encryption_enabled  = true
  auth_token                  = random_password.redis_auth_token.result
  
  log_delivery_configuration {
    destination      = aws_cloudwatch_log_group.redis_slow.name
    destination_type = "cloudwatch-logs"
    log_format       = "text"
    log_type         = "slow-log"
  }
  
  tags = {
    Name = "${var.cluster_name}-redis"
  }
}

# Security Groups
resource "aws_security_group" "eks" {
  name_prefix = "${var.cluster_name}-eks-"
  vpc_id      = module.vpc.vpc_id
  
  ingress {
    from_port = 443
    to_port   = 443
    protocol  = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
  
  tags = {
    Name = "${var.cluster_name}-eks"
  }
}

resource "aws_security_group" "rds" {
  name_prefix = "${var.cluster_name}-rds-"
  vpc_id      = module.vpc.vpc_id
  
  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.eks.id]
  }
  
  tags = {
    Name = "${var.cluster_name}-rds"
  }
}

resource "aws_security_group" "redis" {
  name_prefix = "${var.cluster_name}-redis-"
  vpc_id      = module.vpc.vpc_id
  
  ingress {
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [aws_security_group.eks.id]
  }
  
  tags = {
    Name = "${var.cluster_name}-redis"
  }
}

resource "aws_security_group" "efs" {
  name_prefix = "${var.cluster_name}-efs-"
  vpc_id      = module.vpc.vpc_id
  
  ingress {
    from_port       = 2049
    to_port         = 2049
    protocol        = "tcp"
    security_groups = [aws_security_group.eks.id]
  }
  
  tags = {
    Name = "${var.cluster_name}-efs"
  }
}

# Subnet Groups
resource "aws_db_subnet_group" "postgres" {
  name       = "${var.cluster_name}-postgres-subnet"
  subnet_ids = module.vpc.database_subnets
  
  tags = {
    Name = "${var.cluster_name}-postgres-subnet"
  }
}

# IAM Roles
resource "aws_iam_role" "eks_cluster" {
  name = "${var.cluster_name}-eks-cluster"
  
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "eks.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "eks_cluster_AmazonEKSClusterPolicy" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSClusterPolicy"
  role       = aws_iam_role.eks_cluster.name
}

resource "aws_iam_role" "eks_node" {
  name = "${var.cluster_name}-eks-node"
  
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ec2.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "eks_node_AmazonEKSWorkerNodePolicy" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy"
  role       = aws_iam_role.eks_node.name
}

resource "aws_iam_role_policy_attachment" "eks_node_AmazonEKS_CNI_Policy" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy"
  role       = aws_iam_role.eks_node.name
}

resource "aws_iam_role_policy_attachment" "eks_node_AmazonEC2ContainerRegistryReadOnly" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly"
  role       = aws_iam_role.eks_node.name
}

resource "aws_iam_role_policy_attachment" "eks_node_EBSCSIDriverPolicy" {
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonEBSCSIDriverPolicy"
  role       = aws_iam_role.eks_node.name
}

resource "aws_iam_role_policy_attachment" "eks_node_EFSCSIDriverPolicy" {
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonEFSCSIDriverPolicy"
  role       = aws_iam_role.eks_node.name
}

# RDS Monitoring Role
resource "aws_iam_role" "rds_monitoring" {
  name = "${var.cluster_name}-rds-monitoring"
  
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "monitoring.rds.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "rds_monitoring_AmazonRDSEnhancedMonitoringRole" {
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"
  role       = aws_iam_role.rds_monitoring.name
}

# CloudWatch Log Groups
resource "aws_cloudwatch_log_group" "eks" {
  name              = "/aws/eks/${var.cluster_name}/cluster"
  retention_in_days = 30
}

resource "aws_cloudwatch_log_group" "redis_slow" {
  name              = "/aws/elasticache/${var.cluster_name}/redis/slow"
  retention_in_days = 30
}

# Load Balancer Controller
resource "aws_iam_role" "lb_controller" {
  name = "${var.cluster_name}-lb-controller"
  
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "eks.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_role_policy_attachment" "lb_controller_AmazonEKSLoadBalancerControllerPolicy" {
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonEKSLoadBalancerControllerPolicy"
  role       = aws_iam_role.lb_controller.name
}

# Random Passwords
resource "random_password" "db_password" {
  length  = 32
  special = true
}

resource "random_password" "redis_auth_token" {
  length  = 32
  special = true
}

# Outputs
output "cluster_endpoint" {
  description = "Endpoint for EKS control plane"
  value       = module.eks.cluster_endpoint
}

output "cluster_security_group_id" {
  description = "Security group ids attached to the cluster control plane"
  value       = module.eks.cluster_security_group_id
}

output "cluster_iam_role_name" {
  description = "IAM role name associated with EKS cluster"
  value       = aws_iam_role.eks_cluster.name
}

output "node_iam_role_name" {
  description = "IAM role name associated with EKS nodes"
  value       = aws_iam_role.eks_node.name
}

output "rds_endpoint" {
  description = "RDS instance endpoint"
  value       = aws_db_instance.postgres.endpoint
}

output "redis_endpoint" {
  description = "Redis cluster endpoint"
  value       = aws_elasticache_replication_group.redis.primary_endpoint_address
}

output "efs_dns_name" {
  description = "EFS DNS name"
  value       = module.efs.dns_name
}
```

### Kubernetes Helm Charts

```yaml
# Chart.yaml
apiVersion: v2
name: sovr-platform
description: SOVR Financial Platform Kubernetes Deployment
type: application
version: 1.0.0
appVersion: "1.0.0"

dependencies:
  - name: postgresql
    version: "12.1.9"
    repository: "https://charts.bitnami.com/bitnami"
    condition: postgresql.enabled
  - name: redis
    version: "17.4.3"
    repository: "https://charts.bitnami.com/bitnami"
    condition: redis.enabled
  - name: rabbitmq
    version: "11.16.0"
    repository: "https://charts.bitnami.com/bitnami"
    condition: rabbitmq.enabled
  - name: kafka
    version: "26.3.6"
    repository: "https://charts.bitnami.com/bitnami"
    condition: kafka.enabled
  - name: cert-manager
    version: "v1.13.0"
    repository: "https://charts.jetstack.io"
    condition: cert-manager.enabled
  - name: ingress-nginx
    version: "4.7.0"
    repository: "https://kubernetes.github.io/ingress-nginx"
    condition: ingress-nginx.enabled
  - name: prometheus
    version: "25.8.0"
    repository: "https://prometheus-community.github.io/helm-charts"
    condition: prometheus.enabled
  - name: grafana
    version: "6.58.0"
    repository: "https://grafana.github.io/helm-charts"
    condition: grafana.enabled
```

```yaml
# values.yaml
global:
  imageRegistry: ""
  imagePullSecrets: []
  storageClass: ""

# Common configuration
commonLabels: {}
commonAnnotations: {}

# Network Policy
networkPolicy:
  enabled: true
  ingress:
    enabled: true
    from:
      - podSelector:
          matchLabels:
            app.kubernetes.io/name: "ingress-nginx"
  egress:
    enabled: true
    to: []
    ports:
      - protocol: TCP
        port: 53
      - protocol: UDP
        port: 53

# Pod Security Standards
podSecurityPolicy:
  enabled: true
  annotations:
    seccomp.security.alpha.kubernetes.io/allowedProfileNames: 'runtime/default'
    seccomp.security.alpha.kubernetes.io/defaultProfileName:  'runtime/default'

# Service Account
serviceAccount:
  create: true
  annotations: {}
  name: ""

# RBAC
rbac:
  create: true
  rules:
    - apiGroups: [""]
      resources: ["nodes", "nodes/proxy", "services", "endpoints", "pods"]
      verbs: ["get", "list", "watch"]
    - apiGroups: ["extensions"]
      resources: ["ingresses"]
      verbs: ["get", "list", "watch"]
    - apiGroups: [""]
      resources: ["events"]
      verbs: ["create", "patch"]
    - apiGroups: ["coordination.k8s.io"]
      resources: ["leases"]
      verbs: ["create"]
    - apiGroups: ["coordination.k8s.io"]
      resources: ["leases"]
      resourceNames: ["sovr-platform-leader"]
      verbs: ["get", "update"]
    - apiGroups: [""]
      resources: ["configmaps"]
      verbs: ["get"]

# Pod Disruption Budget
podDisruptionBudget:
  enabled: true
  minAvailable: 1
  # maxUnavailable: 1

# Service Monitor for Prometheus
serviceMonitor:
  enabled: true
  interval: 30s
  path: /metrics
  scheme: http
  tlsConfig: {}

# Services Configuration
services:
  api-gateway:
    enabled: true
    replicas: 3
    image:
      repository: sovr/api-gateway
      tag: "latest"
      pullPolicy: IfNotPresent
    service:
      type: ClusterIP
      port: 80
      targetPort: 8080
    ingress:
      enabled: true
      className: nginx
      annotations:
        cert-manager.io/cluster-issuer: letsencrypt-prod
        nginx.ingress.kubernetes.io/rate-limit: "1000"
        nginx.ingress.kubernetes.io/rate-limit-window: "1m"
      hosts:
        - host: api.sovr.finance
          paths:
            - path: /
              pathType: Prefix
      tls:
        - secretName: sovr-tls
          hosts:
            - api.sovr.finance
    resources:
      requests:
        memory: "128Mi"
        cpu: "100m"
      limits:
        memory: "256Mi"
        cpu: "200m"
    livenessProbe:
      httpGet:
        path: /health
        port: 8080
      initialDelaySeconds: 30
      periodSeconds: 10
    readinessProbe:
      httpGet:
        path: /ready
        port: 8080
      initialDelaySeconds: 5
      periodSeconds: 5
    autoscaling:
      enabled: true
      minReplicas: 3
      maxReplicas: 10
      targetCPUUtilizationPercentage: 70
      targetMemoryUtilizationPercentage: 80

  account-service:
    enabled: true
    replicas: 3
    image:
      repository: sovr/account-service
      tag: "latest"
      pullPolicy: IfNotPresent
    service:
      type: ClusterIP
      port: 80
      targetPort: 3000
    resources:
      requests:
        memory: "256Mi"
        cpu: "250m"
      limits:
        memory: "512Mi"
        cpu: "500m"
    livenessProbe:
      httpGet:
        path: /health
        port: 3000
      initialDelaySeconds: 30
      periodSeconds: 10
    readinessProbe:
      httpGet:
        path: /ready
        port: 3000
      initialDelaySeconds: 5
      periodSeconds: 5
    autoscaling:
      enabled: true
      minReplicas: 3
      maxReplicas: 20
      targetCPUUtilizationPercentage: 70
      targetMemoryUtilizationPercentage: 80

  transaction-service:
    enabled: true
    replicas: 3
    image:
      repository: sovr/transaction-service
      tag: "latest"
      pullPolicy: IfNotPresent
    service:
      type: ClusterIP
      port: 80
      targetPort: 3000
    resources:
      requests:
        memory: "512Mi"
        cpu: "500m"
      limits:
        memory: "1Gi"
        cpu: "1000m"
    livenessProbe:
      httpGet:
        path: /health
        port: 3000
      initialDelaySeconds: 30
      periodSeconds: 10
    readinessProbe:
      httpGet:
        path: /ready
        port: 3000
      initialDelaySeconds: 5
      periodSeconds: 5
    autoscaling:
      enabled: true
      minReplicas: 3
      maxReplicas: 15
      targetCPUUtilizationPercentage: 70
      targetMemoryUtilizationPercentage: 80

  blockchain-adapter:
    enabled: true
    replicas: 2
    image:
      repository: sovr/blockchain-adapter
      tag: "latest"
      pullPolicy: IfNotPresent
    service:
      type: ClusterIP
      port: 80
      targetPort: 3000
    resources:
      requests:
        memory: "128Mi"
        cpu: "100m"
      limits:
        memory: "256Mi"
        cpu: "200m"
    livenessProbe:
      httpGet:
        path: /health
        port: 3000
      initialDelaySeconds: 30
      periodSeconds: 10
    readinessProbe:
      httpGet:
        path: /ready
        port: 3000
      initialDelaySeconds: 5
      periodSeconds: 5
    autoscaling:
      enabled: true
      minReplicas: 2
      maxReplicas: 5
      targetCPUUtilizationPercentage: 70
      targetMemoryUtilizationPercentage: 80

  compliance-service:
    enabled: true
    replicas: 2
    image:
      repository: sovr/compliance-service
      tag: "latest"
      pullPolicy: IfNotPresent
    service:
      type: ClusterIP
      port: 80
      targetPort: 3000
    resources:
      requests:
        memory: "256Mi"
        cpu: "200m"
      limits:
        memory: "512Mi"
        cpu: "400m"
    livenessProbe:
      httpGet:
        path: /health
        port: 3000
      initialDelaySeconds: 30
      periodSeconds: 10
    readinessProbe:
      httpGet:
        path: /ready
        port: 3000
      initialDelaySeconds: 5
      periodSeconds: 5
    autoscaling:
      enabled: true
      minReplicas: 2
      maxReplicas: 8
      targetCPUUtilizationPercentage: 70
      targetMemoryUtilizationPercentage: 80

# External Services (when not using chart dependencies)
externalServices:
  postgres:
    enabled: false
    host: "postgres-cluster.amazonaws.com"
    port: 5432
    database: "sovr"
    username: "sovr_admin"
    passwordSecret: "postgres-credentials"
    
  redis:
    enabled: false
    host: "redis-cluster.amazonaws.com"
    port: 6379
    passwordSecret: "redis-credentials"
    
  rabbitmq:
    enabled: false
    host: "rabbitmq-cluster.amazonaws.com"
    port: 5672
    username: "sovrabmq"
    passwordSecret: "rabbitmq-credentials"
    vhost: "sovr"
    
  kafka:
    enabled: false
    brokers: "kafka-cluster.amazonaws.com:9092"

# Monitoring
monitoring:
  prometheus:
    enabled: true
    serviceMonitor:
      enabled: true
      interval: 30s
    ruleFiles:
      - "sovr_rules.yml"
  
  grafana:
    enabled: true
    dashboards:
      enabled: true
    datasources:
      enabled: true

# Logging
logging:
  fluentd:
    enabled: true
    configMap:
      enabled: true
    daemonset:
      enabled: true
  
  elasticsearch:
    enabled: true
    replicas: 3
    
  kibana:
    enabled: true
    service:
      type: LoadBalancer

# Security
security:
  podSecurityPolicy:
    enabled: true
  networkPolicy:
    enabled: true
  secrets:
    management:
      enabled: true
    encryption:
      enabled: true

# Ingress
ingress:
  enabled: true
  className: nginx
  annotations:
    cert-manager.io/cluster-issuer: letsencrypt-prod
    nginx.ingress.kubernetes.io/rate-limit: "2000"
    nginx.ingress.kubernetes.io/rate-limit-window: "1m"
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/force-ssl-redirect: "true"
  hosts:
    - host: api.sovr.finance
      paths:
        - path: /
          pathType: Prefix
    - host: admin.sovr.finance
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: sovr-tls
      hosts:
        - api.sovr.finance
        - admin.sovr.finance

# Certificate Management
cert-manager:
  enabled: true
  installCRDs: true
  crds:
    enabled: true

# Ingress Controller
ingress-nginx:
  enabled: true
  controller:
    replicaCount: 3
    service:
      type: LoadBalancer
    publishService:
      enabled: true
    metrics:
      enabled: true
    config:
      proxy-body-size: "10m"
      proxy-read-timeout: "300"
      proxy-send-timeout: "300"
      upstream-keepalive-connections: "32"
      upstream-keepalive-timeout: "60s"
      upstream-keepalive-requests: "100"

# Persistence
persistence:
  enabled: true
  storageClass: "gp3"
  accessMode: "ReadWriteOnce"
  size: "10Gi"
  
  # EFS Configuration
  efs:
    enabled: true
    fileSystemId: "fs-12345678"
    accessPoints:
      - name: "sovr-shared"
        id: "fsap-123456789"

# Environment Variables
env:
  NODE_ENV: "production"
  LOG_LEVEL: "info"
  METRICS_ENABLED: "true"
  HEALTH_CHECK_ENABLED: "true"

# Affinity and Tolerations
affinity:
  podAntiAffinity:
    preferredDuringSchedulingIgnoredDuringExecution:
      - weight: 100
        podAffinityTerm:
          labelSelector:
            matchExpressions:
              - key: app
                operator: In
                values:
                  - sovr-platform
          topologyKey: kubernetes.io/hostname

tolerations:
  - key: "node.kubernetes.io/not-ready"
    operator: "Exists"
    effect: "NoExecute"
    tolerationSeconds: 300
  - key: "node.kubernetes.io/unreachable"
    operator: "Exists"
    effect: "NoExecute"
    tolerationSeconds: 300
```

---

## CI/CD Pipeline (GitHub Actions)

```yaml
# .github/workflows/deploy.yml
name: Deploy SOVR Platform

on:
  push:
    branches: [main, develop]
    tags: ['v*']
  pull_request:
    branches: [main]

env:
  REGISTRY: ghcr.io
  IMAGE_NAME: sovr

jobs:
  # Security Scanning
  security-scan:
    name: Security Scan
    runs-on: ubuntu-latest
    steps:
      - name: Checkout code
        uses: actions/checkout@v4
        
      - name: Run Trivy vulnerability scanner
        uses: aquasecurity/trivy-action@master
        with:
          scan-type: 'fs'
          format: 'sarif'
          output: 'trivy-results.sarif'
          
      - name: Upload Trivy scan results to GitHub Security tab
        uses: github/codeql-action/upload-sarif@v2
        with:
          sarif_file: 'trivy-results.sarif'
          
      - name: Run Semgrep
        uses: returntocorp/semgrep-action@v1
        with:
          config: >-
            p/security-audit
            p/secrets
            p/owasp-top-ten
            p/nodejs
            p/docker

  # Test and Build
  test-and-build:
    name: Test and Build
    runs-on: ubuntu-latest
    needs: security-scan
    strategy:
      matrix:
        service: [api-gateway, account-service, transaction-service, blockchain-adapter, compliance-service]
        
    steps:
      - name: Checkout code
        uses: actions/checkout@v4
        
      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '18'
          cache: 'npm'
          cache-dependency-path: '**/package-lock.json'
          
      - name: Set up Go
        uses: actions/setup-go@v4
        with:
          go-version: '1.21'
          
      - name: Install dependencies
        run: |
          cd services/${{ matrix.service }}
          npm ci
          
      - name: Run tests
        run: |
          cd services/${{ matrix.service }}
          npm test -- --coverage --coverageReporters=text-lcov
          
      - name: Run linting
        run: |
          cd services/${{ matrix.service }}
          npm run lint
          
      - name: Build Docker image
        run: |
          cd services/${{ matrix.service }}
          docker build -t ${{ env.REGISTRY }}/${{ env.IMAGE_NAME }}-${{ matrix.service }}:${{ github.sha }} .
          
      - name: Push Docker image
        if: github.ref == 'refs/heads/main'
        run: |
          echo "${{ secrets.GITHUB_TOKEN }}" | docker login ${{ env.REGISTRY }} -u ${{ github.actor }} --password-stdin
          docker push ${{ env.REGISTRY }}/${{ env.IMAGE_NAME }}-${{ matrix.service }}:${{ github.sha }}
          
      - name: Upload coverage reports
        uses: codecov/codecov-action@v3
        with:
          file: services/${{ matrix.service }}/coverage/lcov.info
          flags: ${{ matrix.service }}

  # Infrastructure Deployment
  infrastructure:
    name: Infrastructure Deployment
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main' && github.event_name == 'push'
    environment: production
    steps:
      - name: Checkout code
        uses: actions/checkout@v4
        with:
          fetch-depth: 0
          
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
          
      - name: Setup Terraform
        uses: hashicorp/setup-terraform@v3
        with:
          terraform_version: 1.5.0
          
      - name: Terraform Init
        run: |
          cd infrastructure/terraform
          terraform init -backend-config="env/production/backend.tfvars"
          
      - name: Terraform Plan
        run: |
          cd infrastructure/terraform
          terraform plan -var-file="env/production/terraform.tfvars"
          
      - name: Terraform Apply
        run: |
          cd infrastructure/terraform
          terraform apply -var-file="env/production/terraform.tfvars" -auto-approve

  # Kubernetes Deployment
  kubernetes-deploy:
    name: Kubernetes Deployment
    runs-on: ubuntu-latest
    needs: [test-and-build, infrastructure]
    if: github.ref == 'refs/heads/main'
    environment: production
    steps:
      - name: Checkout code
        uses: actions/checkout@v4
        
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
          
      - name: Setup kubectl
        uses: azure/setup-kubectl@v3
        with:
          version: 'v1.27.0'
          
      - name: Update kube config
        run: |
          aws eks update-kubeconfig --region us-east-1 --name sovr-prod-cluster
          
      - name: Setup Helm
        uses: azure/setup-helm@v3
        with:
          version: 'v3.12.0'
          
      - name: Install external-dns
        run: |
          helm repo add external-dns https://kubernetes-sigs.github.io/external-dns/
          helm install external-dns external-dns/external-dns \
            --set provider=aws \
            --set aws.zone-type=public \
            --set domainFilter=sovr.finance
          wait for external-dns deployment
            
      - name: Deploy application
        run: |
          helm upgrade --install sovr-platform ./helm/sovr-platform \
            --namespace sovr-production \
            --create-namespace \
            --set global.imageRegistry=${{ env.REGISTRY }} \
            --set services.api-gateway.image.tag=${{ github.sha }} \
            --set services.account-service.image.tag=${{ github.sha }} \
            --set services.transaction-service.image.tag=${{ github.sha }} \
            --set services.blockchain-adapter.image.tag=${{ github.sha }} \
            --set services.compliance-service.image.tag=${{ github.sha }}
            
      - name: Wait for deployment
        run: |
          kubectl wait --for=condition=available --timeout=600s deployment/api-gateway -n sovr-production
          kubectl wait --for=condition=available --timeout=600s deployment/account-service -n sovr-production
          kubectl wait --for=condition=available --timeout=600s deployment/transaction-service -n sovr-production
          
      - name: Run smoke tests
        run: |
          kubectl run smoke-test --image=curlimages/curl:latest --rm -i --restart=Never -- \
            curl -f http://api.sovr.finance/health || exit 1

  # Monitoring Setup
  monitoring-setup:
    name: Monitoring Setup
    runs-on: ubuntu-latest
    needs: kubernetes-deploy
    if: github.ref == 'refs/heads/main'
    steps:
      - name: Checkout code
        uses: actions/checkout@v4
        
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: us-east-1
          
      - name: Setup kubectl
        uses: azure/setup-kubectl@v3
        
      - name: Update kube config
        run: |
          aws eks update-kubeconfig --region us-east-1 --name sovr-prod-cluster
          
      - name: Setup Prometheus
        run: |
          helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
          helm repo add grafana https://grafana.github.io/helm-charts
          helm repo update
          
          helm upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
            --namespace monitoring \
            --create-namespace \
            --set grafana.adminPassword=${{ secrets.GRAFANA_PASSWORD }} \
            --set prometheus.prometheusSpec.retention=30d
          
      - name: Setup ELK Stack
        run: |
          helm repo add elastic https://helm.elastic.co
          helm upgrade --install elasticsearch elastic/elasticsearch \
            --namespace logging \
            --create-namespace \
            --set replicas=3 \
            --set minimumMasterNodes=2
            
          helm upgrade --install kibana elastic/kibana \
            --namespace logging \
            --set service.type=LoadBalancer
```

---

## Monitoring and Alerting Setup

### Prometheus Configuration

```yaml
# prometheus-config.yml
global:
  scrape_interval: 15s
  evaluation_interval: 15s
  external_labels:
    cluster: 'sovr-production'
    replica: 'prometheus-1'

rule_files:
  - "sovr_alerts.yml"
  - "sovr_rules.yml"

alerting:
  alertmanagers:
    - static_configs:
        - targets:
          - alertmanager:9093

scrape_configs:
  # Kubernetes API Server
  - job_name: 'kubernetes-apiserver'
    kubernetes_sd_configs:
      - role: endpoints
        namespaces:
          names:
            - default
    scheme: https
    tls_config:
      ca_file: /var/run/secrets/kubernetes.io/serviceaccount/ca.crt
    bearer_token_file: /var/run/secrets/kubernetes.io/serviceaccount/token
    relabel_configs:
      - source_labels: [__meta_kubernetes_namespace, __meta_kubernetes_service_name, __meta_kubernetes_endpoint_port_name]
        action: keep
        regex: default;kubernetes;https

  # Kubernetes Nodes
  - job_name: 'kubernetes-nodes'
    kubernetes_sd_configs:
      - role: node
    scheme: https
    tls_config:
      ca_file: /var/run/secrets/kubernetes.io/serviceaccount/ca.crt
    bearer_token_file: /var/run/secrets/kubernetes.io/serviceaccount/token
    relabel_configs:
      - action: labelmap
        regex: __meta_kubernetes_node_label_(.+)
      - target_label: __address__
        replacement: kubernetes.default.svc:443
      - source_labels: [__meta_kubernetes_node_name]
        regex: (.+)
        target_label: __metrics_path__
        replacement: /api/v1/nodes/${1}/proxy/metrics

  # Kubernetes Pods
  - job_name: 'kubernetes-pods'
    kubernetes_sd_configs:
      - role: pod
        namespaces:
          names:
            - sovr-production
    relabel_configs:
      - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_scrape]
        action: keep
        regex: true
      - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_path]
        action: replace
        target_label: __metrics_path__
        regex: (.+)
      - source_labels: [__address__, __meta_kubernetes_pod_annotation_prometheus_io_port]
        action: replace
        regex: ([^:]+)(?::\d+)?;(\d+)
        replacement: $1:$2
        target_label: __address__
      - action: labelmap
        regex: __meta_kubernetes_pod_label_(.+)
      - source_labels: [__meta_kubernetes_namespace]
        action: replace
        target_label: kubernetes_namespace
      - source_labels: [__meta_kubernetes_pod_name]
        action: replace
        target_label: kubernetes_pod_name

  # SOVR Services
  - job_name: 'sovr-api-gateway'
    kubernetes_sd_configs:
      - role: endpoints
        namespaces:
          names:
            - sovr-production
    relabel_configs:
      - source_labels: [__meta_kubernetes_service_name]
        action: keep
        regex: api-gateway
      - source_labels: [__meta_kubernetes_endpoint_port_name]
        action: keep
        regex: metrics

  - job_name: 'sovr-account-service'
    kubernetes_sd_configs:
      - role: endpoints
        namespaces:
          names:
            - sovr-production
    relabel_configs:
      - source_labels: [__meta_kubernetes_service_name]
        action: keep
        regex: account-service

  - job_name: 'sovr-transaction-service'
    kubernetes_sd_configs:
      - role: endpoints
        namespaces:
          names:
            - sovr-production
    relabel_configs:
      - source_labels: [__meta_kubernetes_service_name]
        action: keep
        regex: transaction-service

  # PostgreSQL Exporter
  - job_name: 'postgresql'
    static_configs:
      - targets: ['postgres-exporter:9187']

  # Redis Exporter
  - job_name: 'redis'
    static_configs:
      - targets: ['redis-exporter:9121']

  # RabbitMQ Exporter
  - job_name: 'rabbitmq'
    static_configs:
      - targets: ['rabbitmq-exporter:9419']

  # Node Exporter
  - job_name: 'node-exporter'
    kubernetes_sd_configs:
      - role: endpoints
        namespaces:
          names:
            - monitoring
    relabel_configs:
      - source_labels: [__meta_kubernetes_service_name]
        action: keep
        regex: node-exporter

  # Blackbox Exporter
  - job_name: 'blackbox'
    metrics_path: /probe
    params:
      module: [http_2xx]
    static_configs:
      - targets:
        - https://api.sovr.finance/health
        - https://admin.sovr.finance/health
    relabel_configs:
      - source_labels: [__address__]
        target_label: __param_target
      - source_labels: [__param_target]
        target_label: instance
      - target_label: __address__
        replacement: blackbox-exporter:9115

  # AWS CloudWatch
  - job_name: 'aws-cloudwatch'
    aws_sd_config:
      - region: us-east-1
        namespace: AWS/EC2
        dimension_requirements:
          - dimension_key: InstanceId
            dimension_value_regex: ".*"
    relabel_configs:
      - source_labels: [__meta_aws_ec2_instance_id]
        target_label: instance_id
      - source_labels: [__meta_aws_ec2_tag_Name]
        target_label: name

# Alert Rules
groups:
  - name: sovr.critical
    rules:
      - alert: SOVRAPIHighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) > 0.05
        for: 2m
        labels:
          severity: critical
          team: platform
        annotations:
          summary: "SOVR API high error rate detected"
          description: "API error rate is {{ $value | humanizePercentage }} for {{ $labels.service }} service"
          
      - alert: SOVRDatabaseDown
        expr: up{job="postgresql"} == 0
        for: 1m
        labels:
          severity: critical
          team: database
        annotations:
          summary: "PostgreSQL database is down"
          description: "PostgreSQL instance {{ $labels.instance }} has been down for more than 1 minute"
          
      - alert: SOVRBlockchainSyncFailing
        expr: time() - max(blockchain_last_synced_timestamp) > 300
        for: 1m
        labels:
          severity: critical
          team: blockchain
        annotations:
          summary: "Blockchain synchronization failing"
          description: "Blockchain sync lag is {{ $value }} seconds, exceeds threshold of 300 seconds"
          
      - alert: SOVRComplianceCheckFailing
        expr: rate(compliance_checks_total{status="failed"}[5m]) / rate(compliance_checks_total[5m]) > 0.1
        for: 1m
        labels:
          severity: warning
          team: compliance
        annotations:
          summary: "High compliance check failure rate"
          description: "Compliance failure rate is {{ $value | humanizePercentage }} for {{ $labels.check_type }}"

  - name: sovr.warning
    rules:
      - alert: SOVRHighMemoryUsage
        expr: (1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100 > 85
        for: 5m
        labels:
          severity: warning
          team: infrastructure
        annotations:
          summary: "High memory usage detected"
          description: "Memory usage is {{ $value }}% on {{ $labels.instance }}"
          
      - alert: SOVRHighCPUUsage
        expr: 100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100) > 80
        for: 5m
        labels:
          severity: warning
          team: infrastructure
        annotations:
          summary: "High CPU usage detected"
          description: "CPU usage is {{ $value }}% on {{ $labels.instance }}"
          
      - alert: SOVRLowDiskSpace
        expr: (1 - (node_filesystem_avail_bytes / node_filesystem_size_bytes)) * 100 > 85
        for: 5m
        labels:
          severity: warning
          team: infrastructure
        annotations:
          summary: "Low disk space detected"
          description: "Disk usage is {{ $value }}% on {{ $labels.instance }}:{{ $labels.mountpoint }}"
```

### AlertManager Configuration

```yaml
# alertmanager-config.yml
global:
  smtp_smarthost: 'smtp.gmail.com:587'
  smtp_from: 'alerts@sovr.finance'
  smtp_auth_username: 'alerts@sovr.finance'
  smtp_auth_password: '${SMTP_PASSWORD}'
  slack_api_url: '${SLACK_API_URL}'

route:
  group_by: ['alertname', 'cluster', 'service']
  group_wait: 10s
  group_interval: 10s
  repeat_interval: 1h
  receiver: 'default'
  routes:
    - match:
        severity: critical
      receiver: 'critical-alerts'
      group_wait: 10s
      repeat_interval: 5m
    - match:
        severity: warning
      receiver: 'warning-alerts'
      group_wait: 30s
      repeat_interval: 30m
    - match:
        team: database
      receiver: 'database-team'
      group_interval: 5m
    - match:
        team: blockchain
      receiver: 'blockchain-team'
      group_interval: 5m
    - match:
        team: compliance
      receiver: 'compliance-team'
      group_interval: 5m

receivers:
  - name: 'default'
    email_configs:
      - to: 'ops@sovr.finance'
        subject: 'SOVR Alert: {{ .GroupLabels.alertname }}'
        body: |
          {{ range .Alerts }}
          Alert: {{ .Annotations.summary }}
          Description: {{ .Annotations.description }}
          Labels: {{ range .Labels.SortedPairs }} - {{ .Name }}: {{ .Value }} {{ end }}
          {{ end }}
    slack_configs:
      - api_url: '${SLACK_API_URL}'
        channel: '#alerts'
        title: 'SOVR Alert: {{ .GroupLabels.alertname }}'
        text: '{{ range .Alerts }}{{ .Annotations.summary }}{{ end }}'

  - name: 'critical-alerts'
    email_configs:
      - to: 'critical@sovr.finance'
        subject: '🚨 CRITICAL: SOVR Alert'
    slack_configs:
      - api_url: '${SLACK_API_URL}'
        channel: '#critical-alerts'
        title: '🚨 CRITICAL: {{ .GroupLabels.alertname }}'
        color: 'danger'
    pagerduty_configs:
      - service_key: '${PAGERDUTY_SERVICE_KEY}'
        description: 'Critical SOVR alert: {{ .GroupLabels.alertname }}'

  - name: 'warning-alerts'
    email_configs:
      - to: 'warnings@sovr.finance'
        subject: '⚠️ WARNING: SOVR Alert'
    slack_configs:
      - api_url: '${SLACK_API_URL}'
        channel: '#warnings'
        title: '⚠️ WARNING: {{ .GroupLabels.alertname }}'
        color: 'warning'

  - name: 'database-team'
    email_configs:
      - to: 'database-team@sovr.finance'
        subject: 'Database Alert: {{ .GroupLabels.alertname }}'
    slack_configs:
      - api_url: '${SLACK_API_URL}'
        channel: '#database-alerts'
        title: 'Database Alert: {{ .GroupLabels.alertname }}'

  - name: 'blockchain-team'
    email_configs:
      - to: 'blockchain-team@sovr.finance'
        subject: 'Blockchain Alert: {{ .GroupLabels.alertname }}'
    slack_configs:
      - api_url: '${SLACK_API_URL}'
        channel: '#blockchain-alerts'
        title: 'Blockchain Alert: {{ .GroupLabels.alertname }}'

  - name: 'compliance-team'
    email_configs:
      - to: 'compliance-team@sovr.finance'
        subject: 'Compliance Alert: {{ .GroupLabels.alertname }}'
    slack_configs:
      - api_url: '${SLACK_API_URL}'
        channel: '#compliance-alerts'
        title: 'Compliance Alert: {{ .GroupLabels.alertname }}'

inhibit_rules:
  - source_match:
      severity: 'critical'
    target_match:
      severity: 'warning'
    equal: ['alertname', 'service']

  - source_match:
      service: 'postgresql'
    target_match:
      service: 'sovr-api-gateway'
    equal: ['instance']
```

---

## Backup and Disaster Recovery

### Database Backup Strategy

```yaml
# Database Backup CronJob
apiVersion: batch/v1
kind: CronJob
metadata:
  name: postgres-backup
  namespace: sovr-production
spec:
  schedule: "0 2 * * *"  # Daily at 2 AM
  successfulJobsHistoryLimit: 7
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: postgres-backup
            image: postgres:15-alpine
            command:
            - /bin/bash
            - -c
            - |
              set -e
              
              # Set backup filename with timestamp
              BACKUP_FILE="sovr-postgres-$(date +%Y%m%d-%H%M%S).sql"
              
              # Create backup
              PGPASSWORD=$DB_PASSWORD pg_dump \
                -h $DB_HOST \
                -U $DB_USER \
                -d $DB_NAME \
                --verbose \
                --no-owner \
                --no-privileges \
                --format=custom \
                --file="/backups/$BACKUP_FILE"
              
              # Compress backup
              gzip "/backups/$BACKUP_FILE"
              
              # Upload to S3
              aws s3 cp "/backups/$BACKUP_FILE.gz" "s3://sovr-backups/postgresql/$BACKUP_FILE.gz"
              
              # Clean up local backup
              rm "/backups/$BACKUP_FILE.gz"
              
              # Clean up old S3 backups (keep 30 days)
              aws s3 ls s3://sovr-backups/postgresql/ | \
                awk '{print $4}' | \
                while read line; do
                  if [[ $line < $(date -d '30 days ago' +%Y%m%d)* ]]; then
                    aws s3 rm "s3://sovr-backups/postgresql/$line"
                  fi
                done
            env:
            - name: DB_HOST
              valueFrom:
                secretKeyRef:
                  name: postgres-credentials
                  key: host
            - name: DB_USER
              valueFrom:
                secretKeyRef:
                  name: postgres-credentials
                  key: username
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: postgres-credentials
                  key: password
            - name: DB_NAME
              valueFrom:
                secretKeyRef:
                  name: postgres-credentials
                  key: database
            volumeMounts:
            - name: backup-storage
              mountPath: /backups
          volumes:
          - name: backup-storage
            persistentVolumeClaim:
              claimName: backup-storage
          restartPolicy: OnFailure

---
# Backup Storage PVC
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: backup-storage
  namespace: sovr-production
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 100Gi
  storageClassName: gp3
```

### Kubernetes Backup

```bash
#!/bin/bash
# backup-cluster.sh

set -e

NAMESPACE="sovr-production"
BACKUP_DATE=$(date +%Y%m%d-%H%M%S)
BACKUP_DIR="/tmp/cluster-backup-$BACKUP_DATE"

echo "Starting cluster backup..."

# Create backup directory
mkdir -p $BACKUP_DIR

# Backup all namespaces
for ns in $(kubectl get ns -o name | cut -d'/' -f2); do
  echo "Backing up namespace: $ns"
  kubectl get all,configmaps,secrets,pvc,ingress,networkpolicies -n $ns -o yaml > "$BACKUP_DIR/$ns.yaml"
done

# Backup cluster-wide resources
kubectl get clusterroles,clusterrolebindings,nodes,persistentvolumes -o yaml > "$BACKUP_DIR/cluster-wide.yaml"

# Create tarball
tar -czf "sovr-cluster-backup-$BACKUP_DATE.tar.gz" -C /tmp "cluster-backup-$BACKUP_DATE"

# Upload to S3
aws s3 cp "sovr-cluster-backup-$BACKUP_DATE.tar.gz" "s3://sovr-backups/kubernetes/"

# Clean up
rm -rf $BACKUP_DIR "sovr-cluster-backup-$BACKUP_DATE.tar.gz"

echo "Backup completed successfully!"
```

---

## Performance Testing

### K6 Load Testing Script

```javascript
// performance-test.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

export const errorRate = new Rate('errors');
export const responseTime = new Trend('response_time');

export const options = {
  stages: [
    { duration: '2m', target: 100 }, // Ramp up to 100 users
    { duration: '5m', target: 100 }, // Stay at 100 users
    { duration: '2m', target: 200 }, // Ramp up to 200 users
    { duration: '5m', target: 200 }, // Stay at 200 users
    { duration: '2m', target: 0 },   // Ramp down to 0 users
  ],
  thresholds: {
    errors: ['rate<0.1'],              // Error rate should be less than 10%
    response_time: ['p(95)<5000'],     // 95th percentile response time < 5s
  },
};

// Test data
const BASE_URL = 'https://api.sovr.finance';
const testUsers = [
  { email: 'test1@example.com', password: 'test123' },
  { email: 'test2@example.com', password: 'test123' },
  // Add more test users
];

export default function() {
  const user = testUsers[Math.floor(Math.random() * testUsers.length)];
  
  // Login
  const loginPayload = {
    email: user.email,
    password: user.password,
    device_fingerprint: 'test-device-123'
  };
  
  const loginRes = http.post(`${BASE_URL}/api/v1/auth/login`, JSON.stringify(loginPayload), {
    headers: { 'Content-Type': 'application/json' },
  });
  
  const loginCheck = check(loginRes, {
    'login successful': (r) => r.status === 200,
    'response time < 2000ms': (r) => r.timings.duration < 2000,
  });
  
  errorRate.add(!loginCheck);
  responseTime.add(loginRes.timings.duration);
  
  if (!loginCheck) {
    return;
  }
  
  const accessToken = loginRes.json('access_token');
  
  // Test wallet operations
  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${accessToken}`,
    'X-Request-ID': `test-${Date.now()}`
  };
  
  // Get wallets
  const walletsRes = http.get(`${BASE_URL}/api/v1/wallets`, {
    headers: authHeaders,
  });
  
  const walletsCheck = check(walletsRes, {
    'wallets fetched successfully': (r) => r.status === 200,
    'response time < 1000ms': (r) => r.timings.duration < 1000,
  });
  
  errorRate.add(!walletsCheck);
  responseTime.add(walletsRes.timings.duration);
  
  if (walletsCheck && walletsRes.json('wallets').length > 0) {
    const walletId = walletsRes.json('wallets')[0].id;
    
    // Get balance
    const balanceRes = http.get(`${BASE_URL}/api/v1/wallets/${walletId}/balance`, {
      headers: authHeaders,
    });
    
    const balanceCheck = check(balanceRes, {
      'balance fetched successfully': (r) => r.status === 200,
      'response time < 500ms': (r) => r.timings.duration < 500,
    });
    
    errorRate.add(!balanceCheck);
    responseTime.add(balanceRes.timings.duration);
    
    // Test transaction creation (small amount for testing)
    const transactionPayload = {
      type: 'transfer',
      to_wallet: walletId, // Self-transfer for testing
      amount: 0.01,
      currency: 'USD',
      metadata: {
        test_run: true,
        k6_test_id: __VU // Virtual User ID
      }
    };
    
    const transactionRes = http.post(`${BASE_URL}/api/v1/transactions`, JSON.stringify(transactionPayload), {
      headers: authHeaders,
    });
    
    const transactionCheck = check(transactionRes, {
      'transaction created successfully': (r) => r.status === 200 || r.status === 201,
      'response time < 2000ms': (r) => r.timings.duration < 2000,
    });
    
    errorRate.add(!transactionCheck);
    responseTime.add(transactionRes.timings.duration);
  }
  
  // Think time between requests
  sleep(1);
}
```

This comprehensive deployment and infrastructure automation guide provides the foundation for deploying the SOVR Financial Platform at enterprise scale with proper monitoring, alerting, backup, and disaster recovery capabilities. The configurations follow AWS and Kubernetes best practices and include security, performance, and operational considerations.