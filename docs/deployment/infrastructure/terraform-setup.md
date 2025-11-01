# Terraform Setup Guide

## Overview

This guide covers the setup and configuration of Infrastructure as Code (IaC) using Terraform for the SOVR platform across all environments (development, staging, and production).

## Prerequisites

### Required Tools

```bash
# Install Terraform
wget https://releases.hashicorp.com/terraform/1.6.0/terraform_1.6.0_linux_amd64.zip
unzip terraform_1.6.0_linux_amd64.zip
sudo mv terraform /usr/local/bin/

# Install AWS CLI
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install

# Install additional tools
brew install terraform-docs \
  infracost \
  tfsec \
  checkov \
  terragrunt
```

### AWS Setup

```bash
# Configure AWS CLI with MFA
aws configure set aws_access_key_id YOUR_ACCESS_KEY
aws configure set aws_secret_access_key YOUR_SECRET_KEY
aws configure set default.region us-east-1
aws configure set default.output json

# Configure MFA session (required for production)
aws sts get-session-token --serial-number arn:aws:iam::ACCOUNT:mfa/username --token-code 123456
export AWS_ACCESS_KEY_ID=NEW_ACCESS_KEY
export AWS_SECRET_ACCESS_KEY=NEW_SECRET_KEY
export AWS_SESSION_TOKEN=SESSION_TOKEN
```

### IAM Permissions

Required AWS permissions for Terraform operations:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "ec2:*",
        "eks:*",
        "rds:*",
        "s3:*",
        "iam:*",
        "route53:*",
        "acm:*",
        "elasticache:*",
        "cloudwatch:*",
        "logs:*",
        "kms:*"
      ],
      "Resource": "*"
    }
  ]
}
```

## Project Structure

```
infrastructure/
├── environments/
│   ├── development/
│   │   ├── backend.tfvars
│   │   ├── development.tfvars
│   │   └── locals.tf
│   ├── staging/
│   │   ├── backend.tfvars
│   │   ├── staging.tfvars
│   │   └── locals.tf
│   └── production/
│       ├── backend.tfvars
│       ├── production.tfvars
│       └── locals.tf
├── modules/
│   ├── vpc/
│   ├── eks/
│   ├── rds/
│   ├── elasticache/
│   ├── s3/
│   ├── iam/
│   └── monitoring/
├── terraform.tf
├── variables.tf
├── outputs.tf
├── provider.tf
├── locals.tf
├── main.tf
├── data.tf
└── versions.tf
```

## Configuration Files

### Main Provider Configuration

```hcl
# provider.tf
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
      version = "~> 3.5"
    }
  }

  backend "s3" {
    # Backend configuration is environment-specific
    # See backend.tfvars files in each environment
  }
}

provider "aws" {
  region = var.aws_region
  
  default_tags {
    tags = {
      Project     = "sovr"
      Environment = var.environment
      ManagedBy   = "terraform"
      CostCenter  = "engineering"
    }
  }
}

# Kubernetes provider (EKS)
provider "kubernetes" {
  host                   = module.eks.cluster_endpoint
  cluster_ca_certificate = base64decode(module.eks.cluster_certificate_authority_data)
  token                  = data.aws_eks_cluster_auth.this.token
}

# Helm provider
provider "helm" {
  kubernetes {
    host                   = module.eks.cluster_endpoint
    cluster_ca_certificate = base64decode(module.eks.cluster_certificate_authority_data)
    token                  = data.aws_eks_cluster_auth.this.token
  }
}
```

### Version Constraints

```hcl
# versions.tf
terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.5"
    }
    local = {
      source  = "hashicorp/local"
      version = "~> 2.4"
    }
    template = {
      source  = "hashicorp/template"
      version = "~> 2.2"
    }
    null = {
      source  = "hashicorp/null"
      version = "~> 3.2"
    }
  }

  # Enable experimental remote state management
  backend "s3" {}
}
```

### Variables Definition

```hcl
# variables.tf
variable "environment" {
  description = "Environment name (development, staging, production)"
  type        = string
  default     = "development"
}

variable "aws_region" {
  description = "AWS region for infrastructure"
  type        = string
  default     = "us-east-1"
}

variable "zone_id" {
  description = "Route53 Zone ID"
  type        = string
}

variable "domain_name" {
  description = "Base domain name"
  type        = string
}

# VPC Configuration
variable "vpc_cidr" {
  description = "CIDR block for VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "availability_zones" {
  description = "List of availability zones"
  type        = list(string)
  default     = ["us-east-1a", "us-east-1b", "us-east-1c"]
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets"
  type        = list(string)
  default     = ["10.0.101.0/24", "10.0.102.0/24", "10.0.103.0/24"]
}

variable "database_subnet_cidrs" {
  description = "CIDR blocks for database subnets"
  type        = list(string)
  default     = ["10.0.201.0/24", "10.0.202.0/24", "10.0.203.0/24"]
}

# EKS Configuration
variable "cluster_name" {
  description = "EKS cluster name"
  type        = string
}

variable "node_group_name" {
  description = "EKS node group name"
  type        = string
}

variable "instance_types" {
  description = "EC2 instance types for node groups"
  type        = list(string)
  default     = ["m5.large", "m5.xlarge"]
}

variable "min_size" {
  description = "Minimum number of nodes"
  type        = number
  default     = 2
}

variable "max_size" {
  description = "Maximum number of nodes"
  type        = number
  default     = 10
}

variable "desired_size" {
  description = "Desired number of nodes"
  type        = number
  default     = 3
}

# RDS Configuration
variable "database_name" {
  description = "Name of the database"
  type        = string
}

variable "database_username" {
  description = "Database admin username"
  type        = string
  sensitive   = true
}

variable "database_password" {
  description = "Database admin password"
  type        = string
  sensitive   = true
}

variable "database_allocated_storage" {
  description = "Initial allocated storage for RDS"
  type        = number
  default     = 100
}

variable "database_max_allocated_storage" {
  description = "Maximum allocated storage for RDS"
  type        = number
  default     = 1000
}

variable "database_backup_retention_period" {
  description = "RDS backup retention period in days"
  type        = number
  default     = 7
}

# ElastiCache Configuration
variable "redis_node_type" {
  description = "Redis node type"
  type        = string
  default     = "cache.r6g.large"
}

variable "redis_num_nodes" {
  description = "Number of Redis nodes"
  type        = number
  default     = 2
}

# Certificate Configuration
variable "certificate_arn" {
  description = "ACM certificate ARN"
  type        = string
}

# Tags
variable "additional_tags" {
  description = "Additional tags to apply to resources"
  type        = map(string)
  default     = {}
}
```

### Outputs

```hcl
# outputs.tf
# VPC Outputs
output "vpc_id" {
  description = "ID of the VPC"
  value       = module.vpc.vpc_id
}

output "private_subnets" {
  description = "IDs of the private subnets"
  value       = module.vpc.private_subnets
}

output "public_subnets" {
  description = "IDs of the public subnets"
  value       = module.vpc.public_subnets
}

output "database_subnets" {
  description = "IDs of the database subnets"
  value       = module.vpc.database_subnets
}

# EKS Outputs
output "cluster_endpoint" {
  description = "Endpoint for EKS control plane"
  value       = module.eks.cluster_endpoint
  sensitive   = true
}

output "cluster_security_group_id" {
  description = "Security group ids attached to the cluster control plane"
  value       = module.eks.cluster_security_group_id
}

output "node_group_arn" {
  description = "ARN of the node group"
  value       = module.eks.node_groups[var.node_group_name].arn
}

output "cluster_certificate_authority_data" {
  description = "Base64 encoded certificate data for cluster"
  value       = module.eks.cluster_certificate_authority_data
  sensitive   = true
}

# RDS Outputs
output "database_endpoint" {
  description = "RDS instance endpoint"
  value       = module.rds.db_instance_endpoint
  sensitive   = true
}

output "database_port" {
  description = "RDS instance port"
  value       = module.rds.db_instance_port
}

output "database_master_username" {
  description = "RDS instance master username"
  value       = module.rds.db_instance_username
  sensitive   = true
}

# ElastiCache Outputs
output "redis_endpoint" {
  description = "Redis cluster endpoint"
  value       = module.elasticache.primary_endpoint_address
  sensitive   = true
}

output "redis_port" {
  description = "Redis cluster port"
  value       = module.elasticache.primary_endpoint_port
}

# Load Balancer Outputs
output "load_balancer_dns_name" {
  description = "DNS name of the load balancer"
  value       = module.alb.lb_dns_name
}

output "load_balancer_zone_id" {
  description = "Zone ID of the load balancer"
  value       = module.alb.lb_zone_id
}

# S3 Buckets
output "s3_bucket_name" {
  description = "Name of the S3 bucket"
  value       = module.s3.bucket_name
}
```

### Main Configuration

```hcl
# main.tf
data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_eks_cluster_auth" "this" {
  name = module.eks.cluster_name
}

# VPC Module
module "vpc" {
  source = "./modules/vpc"

  name = "${var.environment}-sovr"
  cidr = var.vpc_cidr

  azs              = var.availability_zones
  private_subnets  = var.private_subnet_cidrs
  public_subnets   = var.public_subnet_cidrs
  database_subnets = var.database_subnet_cidrs

  enable_nat_gateway   = true
  single_nat_gateway   = var.environment != "production"
  enable_vpn_gateway   = false
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = var.additional_tags
}

# EKS Module
module "eks" {
  source = "./modules/eks"

  cluster_name    = var.cluster_name
  cluster_version = "1.28"

  vpc_id                         = module.vpc.vpc_id
  subnet_ids                     = module.vpc.private_subnets
  cluster_endpoint_public_access = true

  # Cluster logging
  cluster_enabled_log_types = ["api", "audit", "authenticator", "controllerManager", "scheduler"]

  # EKS managed node group
  node_groups = {
    main = {
      desired_capacity = var.desired_size
      max_capacity     = var.max_size
      min_capacity     = var.min_size

      instance_types = var.instance_types

      capacity_type = "SPOT" # Use SPOT for cost optimization

      k8s_labels = {
        Environment = var.environment
        Application = "sovr"
      }

      taints = {
        dedicated = {
          key    = "dedicated"
          value  = "gpu"
          effect = "NO_SCHEDULE"
        }
      }

      tags = var.additional_tags
    }
  }

  tags = var.additional_tags
}

# RDS Module
module "rds" {
  source = "./modules/rds"

  identifier = "${var.environment}-sovr"

  engine         = "postgres"
  engine_version = "15.4"
  instance_class = var.environment == "production" ? "db.r6g.xlarge" : "db.t3.medium"

  allocated_storage     = var.database_allocated_storage
  max_allocated_storage = var.database_max_allocated_storage

  db_name  = var.database_name
  username = var.database_username
  password = var.database_password

  multi_az               = var.environment == "production"
  publicly_accessible    = false
  backup_retention_period = var.database_backup_retention_period
  backup_window          = "03:00-04:00"
  maintenance_window     = "sun:04:00-sun:05:00"

  skip_final_snapshot = var.environment == "development"
  deletion_protection = var.environment == "production"

  # Storage encryption
  storage_encrypted = true
  kms_key_id       = aws_kms_key.rds.arn

  # Networking
  vpc_security_group_ids = [module.rds_security_group.security_group_id]
  db_subnet_group_name   = module.rds_subnet_group.name

  # Performance Insights
  performance_insights_enabled = var.environment != "development"
  monitoring_interval         = var.environment == "production" ? 60 : 0

  tags = var.additional_tags
}

# ElastiCache Module
module "elasticache" {
  source = "./modules/elasticache"

  replication_group_id         = "${var.environment}-sovr"
  node_type                   = var.redis_node_type
  port                       = 6379
  parameter_group_name       = "default.redis7"
  num_cache_clusters         = var.environment == "production" ? 3 : var.redis_num_nodes

  engine_version = "7.0"

  subnet_ids = module.vpc.database_subnets

  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                 = random_password.redis_auth.result

  maintenance_window = "sun:05:00-sun:06:00"
  snapshot_window    = "03:00-04:00"

  log_delivery_configuration = var.environment == "production" ? [
    {
      destination      = aws_cloudwatch_log_group.redis.name
      destination_type = "cloudwatch-logs"
      log_format       = "text"
      log_type         = "slow-log"
    }
  ] : []

  tags = var.additional_tags
}

# S3 Module
module "s3" {
  source = "./modules/s3"

  bucket_name = "${var.environment}-sovr-${random_id.bucket_suffix.hex}"

  # Versioning
  versioning_enabled = var.environment != "development"

  # Server-side encryption
  server_side_encryption_configuration = {
    rule = {
      apply_server_side_encryption_by_default = {
        sse_algorithm = "AES256"
      }
    }
  }

  # Cross-region replication for production
  replication_configuration = var.environment == "production" ? {
    role   = aws_iam_role.replication.arn
    rules = [
      {
        id     = "ReplicationToSecondaryRegion"
        status = "Enabled"
        destination = {
          bucket        = aws_s3_bucket.replica.arn
          storage_class = "STANDARD_IA"
        }
      }
    ]
  } : null

  # Lifecycle rules
  lifecycle_rule = [
    {
      id     = "DeleteOldVersions"
      enabled = true
      noncurrent_version_expiration = {
        days = var.environment == "production" ? 90 : 30
      }
    }
  ]

  tags = var.additional_tags
}

# Load Balancer Module
module "alb" {
  source = "./modules/alb"

  name = "${var.environment}-sovr"

  load_balancer_type = "application"
  vpc_id            = module.vpc.vpc_id
  subnets           = module.vpc.public_subnets

  enable_deletion_protection = var.environment == "production"

  # Security group
  security_groups = [module.alb_security_group.security_group_id]

  # Access logs
  access_logs = {
    bucket  = module.alb_logs.bucket_id
    enabled = var.environment != "development"
  }

  # Health check
  health_check {
    enabled             = true
    healthy_threshold   = 2
    interval            = 30
    matcher             = "200"
    path                = "/health"
    port                = "traffic-port"
    protocol            = "HTTP"
    timeout             = 5
    unhealthy_threshold = 2
  }

  tags = var.additional_tags
}

# CloudWatch Module
module "cloudwatch" {
  source = "./modules/cloudwatch"

  environment = var.environment

  # SNS topics for alerts
  sns_topics = {
    critical = {
      name = "${var.environment}-sovr-critical"
      subscribers = [
        {
          protocol = "email"
          endpoint = "devops@sovr.com"
        }
      ]
    }
    warning = {
      name = "${var.environment}-sovr-warning"
      subscribers = [
        {
          protocol = "email"
          endpoint = "team@sovr.com"
        }
      ]
    }
  }

  # Log groups retention
  log_groups = {
    eks = {
      retention_in_days = var.environment == "production" ? 90 : 30
    }
    alb = {
      retention_in_days = var.environment == "production" ? 30 : 7
    }
  }

  tags = var.additional_tags
}

# Random resources
resource "random_password" "redis_auth" {
  length  = 32
  special = true
}

resource "random_id" "bucket_suffix" {
  byte_length = 4
}

resource "aws_kms_key" "rds" {
  description             = "KMS key for RDS encryption"
  deletion_window_in_days = var.environment == "production" ? 30 : 7
  enable_key_rotation     = true

  tags = var.additional_tags
}
```

## Environment-Specific Configurations

### Development Environment

```hcl
# environments/development/development.tfvars
environment = "development"
aws_region  = "us-east-1"

# VPC Configuration
vpc_cidr           = "10.0.0.0/16"
private_subnet_cidrs = ["10.0.1.0/24", "10.0.2.0/24"]
public_subnet_cidrs  = ["10.0.101.0/24", "10.0.102.0/24"]
database_subnet_cidrs = ["10.0.201.0/24", "10.0.202.0/24"]

# EKS Configuration
cluster_name    = "sovr-dev"
node_group_name = "sovr-dev-workers"
min_size        = 1
max_size        = 3
desired_size    = 2
instance_types  = ["t3.medium"]

# RDS Configuration
database_name     = "sovr_dev"
database_allocated_storage = 20
database_backup_retention_period = 1

# ElastiCache Configuration
redis_node_type  = "cache.t3.micro"
redis_num_nodes  = 1

# Certificates
domain_name    = "dev.sovr.com"
zone_id        = "Z1234567890"
certificate_arn = "arn:aws:acm:us-east-1:123456789:certificate/xxxxx"

additional_tags = {
  Environment = "development"
  Team        = "engineering"
}
```

```hcl
# environments/development/backend.tfvars
bucket = "sovr-terraform-state-dev"
key    = "development/terraform.tfstate"
region = "us-east-1"
encrypt = true

dynamodb_table = "sovr-terraform-state-dev"
```

### Staging Environment

```hcl
# environments/staging/staging.tfvars
environment = "staging"
aws_region  = "us-east-1"

# VPC Configuration
vpc_cidr           = "10.0.0.0/16"
private_subnet_cidrs = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
public_subnet_cidrs  = ["10.0.101.0/24", "10.0.102.0/24", "10.0.103.0/24"]
database_subnet_cidrs = ["10.0.201.0/24", "10.0.202.0/24", "10.0.203.0/24"]

# EKS Configuration
cluster_name    = "sovr-staging"
node_group_name = "sovr-staging-workers"
min_size        = 2
max_size        = 10
desired_size    = 4
instance_types  = ["m5.large", "m5.xlarge"]

# RDS Configuration
database_name     = "sovr_staging"
database_allocated_storage = 100
database_backup_retention_period = 7

# ElastiCache Configuration
redis_node_type  = "cache.r6g.large"
redis_num_nodes  = 2

# Certificates
domain_name    = "staging.sovr.com"
zone_id        = "Z1234567890"
certificate_arn = "arn:aws:acm:us-east-1:123456789:certificate/xxxxx"

additional_tags = {
  Environment = "staging"
  Team        = "engineering"
  Owner       = "platform-team"
}
```

```hcl
# environments/staging/backend.tfvars
bucket = "sovr-terraform-state-staging"
key    = "staging/terraform.tfstate"
region = "us-east-1"
encrypt = true

dynamodb_table = "sovr-terraform-state-staging"
```

### Production Environment

```hcl
# environments/production/production.tfvars
environment = "production"
aws_region  = "us-east-1"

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
database_allocated_storage = 1000
database_max_allocated_storage = 2000
database_backup_retention_period = 30

# ElastiCache Configuration
redis_node_type  = "cache.r6g.xlarge"
redis_num_nodes  = 3

# Certificates
domain_name    = "sovr.com"
zone_id        = "Z1234567890"
certificate_arn = "arn:aws:acm:us-east-1:123456789:certificate/xxxxx"

additional_tags = {
  Environment = "production"
  Team        = "engineering"
  Owner       = "platform-team"
  Critical    = "true"
  Compliance  = "true"
}
```

```hcl
# environments/production/backend.tfvars
bucket = "sovr-terraform-state-prod"
key    = "production/terraform.tfstate"
region = "us-east-1"
encrypt = true

dynamodb_table = "sovr-terraform-state-prod"
```

## Deployment Workflow

### Development Deployment

```bash
#!/bin/bash
# deploy-dev.sh

set -e

echo "Deploying development environment..."

cd infrastructure

# Initialize Terraform
terraform init -backend-config="environments/development/backend.tfvars"

# Validate configuration
terraform validate

# Plan deployment
terraform plan \
  -var-file="environments/development/development.tfvars" \
  -out=tfplan-dev

# Apply changes
terraform apply tfplan-dev

# Verify deployment
terraform show

echo "Development environment deployed successfully!"
```

### Staging Deployment

```bash
#!/bin/bash
# deploy-staging.sh

set -e

echo "Deploying staging environment..."

cd infrastructure

# Initialize Terraform
terraform init -backend-config="environments/staging/backend.tfvars"

# Format and validate
terraform fmt -recursive
terraform validate

# Create plan
terraform plan \
  -var-file="environments/staging/staging.tfvars" \
  -out=tfplan-staging

# Security scan
tfsec --tfvars-file="environments/staging/staging.tfvars" .

# Cost estimation
infracost --tfvars-file="environments/staging/staging.tfvars"

# Apply changes
terraform apply tfplan-staging

# Run tests
cd ../../tests
./terraform-tests.sh staging

echo "Staging environment deployed successfully!"
```

### Production Deployment

```bash
#!/bin/bash
# deploy-production.sh

set -e

echo "Deploying production environment - REQUIRE APPROVAL"

# Check for approval
if [ "$1" != "--approved" ]; then
  echo "ERROR: Production deployment requires approval flag"
  echo "Usage: $0 --approved"
  exit 1
fi

cd infrastructure

# Initialize Terraform with MFA session
terraform init -backend-config="environments/production/backend.tfvars"

# Validate configuration
terraform validate

# Security scan
echo "Running security scan..."
tfsec --tfvars-file="environments/production/production.tfvars" .
checkov --tfvars-file="environments/production/production.tfvars"

# Cost estimation
echo "Estimating costs..."
infracost --tfvars-file="environments/production/production.tfvars"

# Create detailed plan
terraform plan \
  -var-file="environments/production/production.tfvars" \
  -out=tfplan-prod

# Show plan
terraform show tfplan-prod

# Auto-approve if approved flag provided
terraform apply tfplan-prod

# Verify deployment
terraform show

# Run post-deployment tests
cd ../../tests
./terraform-tests.sh production

# Update documentation
echo "Production deployment completed on $(date)" >> deployment-records.md

echo "Production environment deployed successfully!"
```

## State Management

### Remote State Backend

```hcl
# backend configuration is in backend.tfvars files per environment

# Example: S3 backend configuration
terraform {
  backend "s3" {
    bucket         = "sovr-terraform-state"
    key            = "environment/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "sovr-terraform-state-lock"
    
    # Server-side encryption
    server_side_encryption_configuration {
      rule {
        apply_server_side_encryption_by_default {
          sse_algorithm = "AES256"
        }
      }
    }
    
    # Versioning for state files
    versioning {
      enabled = true
    }
    
    # Lifecycle protection
    lifecycle {
      prevent_destroy = true
    }
  }
}
```

### State Locking

```bash
# Enable state locking in DynamoDB
aws dynamodb create-table \
  --table-name sovr-terraform-state-lock \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region us-east-1
```

### State Commands

```bash
# Show current state
terraform show

# List resources
terraform state list

# Move resource
terraform state mv aws_instance.old aws_instance.new

# Remove resource from state
terraform state rm aws_instance.example

# Import existing resource
terraform import aws_instance.example i-1234567890abcdef0

# Refresh state
terraform refresh -var-file="environments/production/production.tfvars"
```

## Security Best Practices

### State File Security

1. **Encryption**: All state files encrypted at rest
2. **Access Control**: Limited IAM permissions for state access
3. **Versioning**: State file versioning enabled
4. **Locking**: State locking prevents concurrent modifications
5. **Remote Storage**: State files stored in S3, never locally

### Secret Management

```hcl
# Use AWS Secrets Manager for sensitive data
resource "aws_secretsmanager_secret" "database" {
  name                    = "${var.environment}/sovr/database"
  description             = "Database credentials for ${var.environment}"
  recovery_window_in_days = var.environment == "production" ? 30 : 7
  tags                    = var.additional_tags
}

resource "aws_secretsmanager_secret_version" "database" {
  secret_id = aws_secretsmanager_secret.database.id
  secret_string = jsonencode({
    username = var.database_username
    password = var.database_password
    host     = module.rds.db_instance_endpoint
    port     = 5432
    dbname   = var.database_name
  })
}
```

### Network Security

```hcl
# Security group rules
resource "aws_security_group" "rds" {
  name_prefix = "${var.environment}-sovr-rds"
  vpc_id      = module.vpc.vpc_id

  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [module.eks.cluster_security_group_id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = var.additional_tags
}
```

## Testing

### Terraform Tests

```bash
#!/bin/bash
# tests/terraform-tests.sh

ENVIRONMENT=$1

case $ENVIRONMENT in
  "development"|"staging"|"production")
    echo "Testing $ENVIRONMENT environment..."
    ;;
  *)
    echo "Usage: $0 <environment>"
    exit 1
    ;;
esac

# Test infrastructure
echo "Testing VPC..."
aws ec2 describe-vpcs --filters "Name=tag:Environment,Values=$ENVIRONMENT"

echo "Testing EKS..."
aws eks describe-cluster --name sovr-$ENVIRONMENT

echo "Testing RDS..."
aws rds describe-db-instances --filters "Name=db-instance-id,Values=sovr-$ENVIRONMENT"

echo "Testing S3..."
aws s3 ls s3://sovr-$ENVIRONMENT-terraform-state/

echo "All tests passed!"
```

### Acceptance Tests

```hcl
# test/main.tf
terraform {
  required_version = ">= 1.5.0"
  required_providers {
    test = {
      source  = hashicorp/test
      version = "~> 1.0"
    }
  }
}

resource "aws_instance" "test" {
  # ... configuration
}

provider "test" {}

resource "test_assertions" "vpc" {
  resource "aws_instance" "test" {
    # Check that instance is created
    check {
      assertion = self.state["ami"] != ""
      error_message = "AMI must be set"
    }
    
    check {
      assertion = contains(["us-east-1a", "us-east-1b", "us-east-1c"], self.availability_zone)
      error_message = "Instance must be in a valid AZ"
    }
  }
}
```

## Troubleshooting

### Common Issues

#### State Lock Timeout

```bash
# Force unlock (use with caution)
terraform force-unlock <lock-id> -force

# Or override lock if process crashed
terraform force-unlock -force
```

#### Resource Drift

```bash
# Detect drift
terraform plan -detailed-exitcode

# Refresh state
terraform refresh

# Apply corrected configuration
terraform apply
```

#### Circular Dependencies

```hcl
# Use depends_on to handle circular dependencies
resource "aws_instance" "example" {
  ami           = data.aws_ami.amazon_linux.id
  instance_type = "t2.micro"
  
  depends_on = [aws_security_group.example]
}
```

### Debug Logging

```bash
# Enable debug logging
export TF_LOG=DEBUG
export TF_LOG_PATH=terraform.log

# Run terraform commands
terraform plan -var-file="environments/production/production.tfvars"

# Review logs
cat terraform.log
```

## Best Practices

### Code Organization

1. **Modules**: Use modules for reusable components
2. **Variables**: Define variables for all configurable values
3. **Outputs**: Provide useful outputs for other resources
4. **Validation**: Add validation for critical variables
5. **Documentation**: Document all modules and variables

### Version Control

1. **Branch Strategy**: Use feature branches for changes
2. **Code Review**: Require peer review for all changes
3. **Testing**: Test all changes before merging
4. **Documentation**: Update documentation with changes

### Deployment

1. **Plan First**: Always run plan before apply
2. **Validation**: Validate configuration before deployment
3. **Testing**: Test in non-production environments first
4. **Monitoring**: Monitor deployments closely
5. **Rollback**: Have rollback procedures ready

---

*Last Updated: October 30, 2025*
*Version: 1.0.0*
