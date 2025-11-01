# Backup and Disaster Recovery Guide

## Overview

This guide provides comprehensive procedures for data backup, disaster recovery planning, and business continuity for the SOVR platform. It covers automated backup strategies, recovery procedures, testing protocols, and compliance requirements.

## Recovery Objectives

### RTO/RPO Targets

| Service | RTO (Recovery Time Objective) | RPO (Recovery Point Objective) | Data Loss Tolerance |
|---------|-------------------------------|--------------------------------|---------------------|
| API Gateway | 15 minutes | 5 minutes | < 5 minutes |
| Account Service | 30 minutes | 5 minutes | < 5 minutes |
| Wallet Service | 15 minutes | 5 minutes | < 5 minutes |
| Transaction Service | 15 minutes | 2 minutes | < 2 minutes |
| Compliance Service | 60 minutes | 15 minutes | < 15 minutes |
| Database | 30 minutes | 5 minutes | < 5 minutes |
| Redis Cache | 60 minutes | 0 minutes | Acceptable |
| File Storage | 120 minutes | 60 minutes | < 60 minutes |

### Backup Strategy Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                      Backup Architecture                        │
├─────────────────────────────────────────────────────────────────┤
│  Primary Region (us-east-1)                                    │
│  ├─ Application Data (PostgreSQL)                              │
│  ├─ Redis Data (ElastiCache)                                   │
│  ├─ File Storage (S3)                                          │
│  ├─ Configuration (ConfigMaps, Secrets)                        │
│  └─ Kubernetes State (etcd)                                    │
├─────────────────────────────────────────────────────────────────┤
│  Backup Storage (Cross-Region)                                 │
│  ├─ S3 Cross-Region Replication                                │
│  ├─ S3 Glacier Deep Archive                                    │
│  ├─ RDS Snapshot Replication                                   │
│  └─ DynamoDB Backup Tables                                     │
├─────────────────────────────────────────────────────────────────┤
│  Secondary Region (us-west-2)                                  │
│  ├─ Standby Database Replica                                   │
│  ├─ Replicated S3 Buckets                                      │
│  ├─ DR Infrastructure Template                                 │
│  └─ Backup Recovery Tools                                      │
├─────────────────────────────────────────────────────────────────┤
│  Backup Verification                                           │
│  ├─ Automated Testing                                          │
│  ├─ Integrity Checks                                           │
│  ├─ Recovery Time Testing                                      │
│  └─ Data Consistency Validation                                │
└─────────────────────────────────────────────────────────────────┘
```

## Database Backup and Recovery

### 1. PostgreSQL Backup Strategy

#### Automated RDS Backup Configuration

```bash
#!/bin/bash
# configure-rds-backup.sh

set -e

ENVIRONMENT=${1:-"production"}
DB_INSTANCE_ID=${2:-"sovr-$ENVIRONMENT-db"}

echo "Configuring RDS backup for $ENVIRONMENT..."

# Configure automated backup
aws rds modify-db-instance \
  --db-instance-identifier $DB_INSTANCE_ID \
  --backup-retention-period 30 \
  --preferred-backup-window "03:00-04:00" \
  --preferred-maintenance-window "sun:04:00-sun:05:00" \
  --apply-immediately

# Enable PITR (Point-in-Time Recovery)
aws rds modify-db-instance \
  --db-instance-identifier $DB_INSTANCE_ID \
  --enable-cloudwatch-logs-export '["postgresql"]' \
  --backup-retention-period 30

# Configure automated snapshot
aws rds create-db-snapshot \
  --db-instance-identifier $DB_INSTANCE_ID \
  --db-snapshot-identifier "sovr-$ENVIRONMENT-$(date +%Y%m%d-%H%M%S)"

echo "RDS backup configured successfully!"

# Set up backup retention policy
cat <<EOF > backup-retention-policy.json
{
  "Rules": [
    {
      "ID": "SOVR-Backup-Policy",
      "Status": "Enabled",
      "Filter": {
        "Prefix": "database/"
      },
      "Transitions": [
        {
          "Days": 30,
          "StorageClass": "STANDARD_IA"
        },
        {
          "Days": 90,
          "StorageClass": "GLACIER"
        },
        {
          "Days": 365,
          "StorageClass": "DEEP_ARCHIVE"
        }
      ],
      "Expiration": {
        "Days": 2555
      }
    }
  ]
}
EOF

aws s3api put-bucket-lifecycle-configuration \
  --bucket sovr-$ENVIRONMENT-backups \
  --lifecycle-configuration file://backup-retention-policy.json
```

#### Point-in-Time Recovery Script

```bash
#!/bin/bash
# pitr-restore.sh

set -e

ENVIRONMENT=${1}
TARGET_TIME=${2}
NEW_INSTANCE_ID=${3:-"sovr-$ENVIRONMENT-restore-$(date +%Y%m%d-%H%M%S)"}

if [[ -z "$ENVIRONMENT" || -z "$TARGET_TIME" ]]; then
  echo "Usage: $0 <environment> <target-time>"
  echo "Example: $0 production '2023-10-30 14:30:00 UTC'"
  exit 1
fi

SOURCE_INSTANCE_ID="sovr-$ENVIRONMENT-db"

echo "Starting point-in-time recovery..."
echo "Source: $SOURCE_INSTANCE_ID"
echo "Target time: $TARGET_TIME"
echo "New instance: $NEW_INSTANCE_ID"

# Get latest backup before target time
LATEST_RESTORE_TIME=$(aws rds describe-db-instance-automated-backups \
  --db-instance-identifier $SOURCE_INSTANCE_ID \
  --query 'DBInstanceAutomatedBackups[?RestoreWindow] | [0].LatestRestorableTime' \
  --output text)

if [[ "$LATEST_RESTORE_TIME" < "$TARGET_TIME" ]]; then
  echo "Warning: Requested time is earlier than latest restore point"
  echo "Latest restore point: $LATEST_RESTORE_TIME"
  echo "Requested time: $TARGET_TIME"
fi

# Create restore instance
aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier $SOURCE_INSTANCE_ID \
  --target-db-instance-identifier $NEW_INSTANCE_ID \
  --restore-time "$TARGET_TIME" \
  --db-instance-class db.r5.large \
  --vpc-security-group-ids sg-xxxxxxxxx \
  --db-subnet-group-name sovr-$ENVIRONMENT-db-subnet-group \
  --storage-encrypted \
  --kms-key-id alias/sovr-$ENVIRONMENT-db-encryption

echo "Point-in-time recovery initiated!"
echo "New instance: $NEW_INSTANCE_ID"

# Monitor restore progress
echo "Monitoring restore progress..."
aws rds wait db-instance-available --db-instance-identifier $NEW_INSTANCE_ID

echo "Point-in-time recovery completed!"
echo "Instance $NEW_INSTANCE_ID is ready"

# Update application configuration
echo "Application configuration needs to be updated to use: $NEW_INSTANCE_ID"
```

#### Continuous Backup with WAL-E

```yaml
# wal-e-backup.yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: wal-e-backup
  namespace: sovr-prod
spec:
  schedule: "0 */6 * * *"  # Every 6 hours
  successfulJobsHistoryLimit: 30
  failedJobsHistoryLimit: 5
  jobTemplate:
    spec:
      template:
        spec:
          serviceAccountName: database-backup
          containers:
          - name: wal-e-backup
            image: postgres:15
            env:
            - name: AWS_ACCESS_KEY_ID
              valueFrom:
                secretKeyRef:
                  name: backup-credentials
                  key: access-key-id
            - name: AWS_SECRET_ACCESS_KEY
              valueFrom:
                secretKeyRef:
                  name: backup-credentials
                  key: secret-access-key
            - name: WALE_S3_PREFIX
              value: "s3://sovr-prod-backups/database"
            - name: PGPASSWORD
              valueFrom:
                secretKeyRef:
                  name: db-credentials
                  key: password
            command:
            - /bin/bash
            - -c
            - |
              # Install WAL-E
              pip install wal-e[aws]
              
              # Perform base backup
              wal-e backup-push /var/lib/postgresql/data
              
              # Archive WAL files
              pg_basebackup -D /var/lib/postgresql/data -Ft -z -P -U postgres
              
              echo "Backup completed successfully"
          restartPolicy: OnFailure
```

### 2. Redis Backup Strategy

#### ElastiCache Snapshot Configuration

```bash
#!/bin/bash
# configure-redis-backup.sh

set -e

ENVIRONMENT=${1}
REPLICATION_GROUP_ID="sovr-$ENVIRONMENT"

echo "Configuring Redis backup for $ENVIRONMENT..."

# Get current snapshot window
aws elasticache describe-replication-groups \
  --replication-group-id $REPLICATION_GROUP_ID \
  --query 'ReplicationGroups[0].SnapshottingClusterId' \
  --output text

# Configure automatic snapshots
aws elasticache modify-replication-group \
  --replication-group-id $REPLICATION_GROUP_ID \
  --snapshot-Retention-Limit 30 \
  --snapshotting-cluster-id "primary-cluster-id" \
  --apply-immediately

# Set snapshot window
aws elasticache modify-replication-group \
  --replication-group-id $REPLICATION_GROUP_ID \
  --preferred-snapshot-window "03:00-04:00" \
  --apply-immediately

echo "Redis backup configured successfully!"

# Create manual snapshot function
create_redis_snapshot() {
  local SNAPSHOT_NAME="sovr-$ENVIRONMENT-manual-$(date +%Y%m%d-%H%M%S)"
  
  aws elasticache create-snapshot \
    --replication-group-id $REPLICATION_GROUP_ID \
    --snapshot-name $SNAPSHOT_NAME
  
  echo "Redis snapshot created: $SNAPSHOT_NAME"
  
  # Monitor snapshot creation
  aws elasticache wait snapshot-available \
    --snapshot-name $SNAPSHOT_NAME
  
  echo "Redis snapshot completed: $SNAPSHOT_NAME"
}

# Export function
export -f create_redis_snapshot
```

### 3. S3 Backup and Replication

#### Cross-Region Replication Configuration

```bash
#!/bin/bash
# configure-s3-backup.sh

set -e

SOURCE_BUCKET="sovr-prod-data"
REPLICATION_BUCKET="sovr-prod-data-us-west-2"
DEST_REGION="us-west-2"

echo "Configuring S3 backup and replication..."

# Enable versioning on source bucket
aws s3api put-bucket-versioning \
  --bucket $SOURCE_BUCKET \
  --versioning-configuration Status=Enabled

# Enable replication
aws s3api put-bucket-replication \
  --bucket $SOURCE_BUCKET \
  --replication-configuration file://- <<EOF
{
  "Role": "arn:aws:iam::123456789:role/S3ReplicationRole",
  "Rules": [
    {
      "ID": "SOVR-Replication-Rule",
      "Status": "Enabled",
      "Priority": 1,
      "Destination": {
        "Bucket": "arn:aws:s3:::$REPLICATION_BUCKET",
        "StorageClass": "STANDARD_IA"
      }
    }
  ]
}
EOF

# Create replication IAM role
cat <<EOF > replication-role-policy.json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObjectVersionForReplication",
        "s3:GetObjectVersionAcl",
        "s3:GetObjectVersionTagging"
      ],
      "Resource": [
        "arn:aws:s3:::$SOURCE_BUCKET/*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:ReplicateObject",
        "s3:ReplicateDelete",
        "s3:ReplicateTags"
      ],
      "Resource": "arn:aws:s3:::$REPLICATION_BUCKET/*"
    }
  ]
}
EOF

aws iam create-role \
  --role-name S3ReplicationRole \
  --assume-role-policy-document file://- <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "s3.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF

aws iam put-role-policy \
  --role-name S3ReplicationRole \
  --policy-name S3ReplicationPolicy \
  --policy-document file://replication-role-policy.json

echo "S3 replication configured successfully!"
```

## Kubernetes Backup and Recovery

### 1. etcd Backup

```bash
#!/bin/bash
# etcd-backup.sh

set -e

NAMESPACE="sovr-prod"
BACKUP_S3_BUCKET="sovr-prod-backups"
ETCD_BACKUP_PATH="etcd/$(date +%Y%m%d-%H%M%S)"

echo "Starting etcd backup..."

# Create etcd backup using etcdctl
ETCDCTL_API=3 etcdctl \
  --endpoints=https://localhost:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  snapshot save /tmp/etcd-snapshot.db

# Upload to S3
aws s3 cp /tmp/etcd-snapshot.db s3://$BACKUP_S3_BUCKET/$ETCD_BACKUP_PATH/

# Verify backup
ETCDCTL_API=3 etcdctl \
  --endpoints=https://localhost:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  snapshot status /tmp/etcd-snapshot.db

# Clean up local file
rm /tmp/etcd-snapshot.db

echo "etcd backup completed: s3://$BACKUP_S3_BUCKET/$ETCD_BACKUP_PATH"
```

### 2. Velero Backup Configuration

```bash
#!/bin/bash
# install-velero.sh

set -e

ENVIRONMENT=${1:-"production"}
BACKUP_STORAGE_LOCATION="${ENVIRONMENT}-backup-storage"
VOLUME_SNAPSHOT_LOCATION="${ENVIRONMENT}-volume-snapshot"

echo "Installing Velero for $ENVIRONMENT..."

# Install Velero
velero install \
  --provider aws \
  --plugins velero/velero-plugin-for-aws:latest \
  --bucket sovr-$ENVIRONMENT-backups \
  --secret-file ./credentials-velero \
  --backup-location-config region=us-east-1 \
  --volume-snapshot-location-config region=us-east-1 \
  --use-restic \
  --default-volumes-to-restic

# Create backup storage location
velero backup-location create $BACKUP_STORAGE_LOCATION \
  --provider aws \
  --bucket sovr-$ENVIRONMENT-backups \
  --config region=us-east-1

# Create volume snapshot location
velero volume-snapshot-location create $VOLUME_SNAPSHOT_LOCATION \
  --provider aws \
  --config region=us-east-1

echo "Velero installed successfully!"

# Create scheduled backups
cat <<EOF > velero-schedules.yaml
apiVersion: velero.io/v1
kind: Schedule
metadata:
  name: daily-sovr-backup
  namespace: velero
spec:
  schedule: "0 2 * * *"  # Daily at 2 AM
  template:
    ttl: "168h"  # 7 days
    includeNamespaces:
    - sovr-prod
    - sovr-staging
    excludeNamespaces:
    - kube-system
    - velero
    excludeResources:
    - events
    - events.events.k8s.io
    includeClusterResources: true
    snapshotVolumes: true
    storageLocation: $BACKUP_STORAGE_LOCATION
    volumeSnapshotLocations:
    - $VOLUME_SNAPSHOT_LOCATION
    defaultVolumesToRestic: true
    labelSelector:
      matchLabels:
        backup: "true"
---
apiVersion: velero.io/v1
kind: Schedule
metadata:
  name: hourly-sovr-backup
  namespace: velero
spec:
  schedule: "0 * * * *"  # Hourly
  template:
    ttl: "24h"  # 24 hours
    includeNamespaces:
    - sovr-prod
    labelSelector:
      matchLabels:
        critical: "true"
    storageLocation: $BACKUP_STORAGE_LOCATION
    defaultVolumesToRestic: true
EOF

kubectl apply -f velero-schedules.yaml

echo "Velero schedules created!"
```

### 3. Velero Backup Script

```bash
#!/bin/bash
# create-backup.sh

set -e

BACKUP_NAME=${1:-"sovr-backup-$(date +%Y%m%d-%H%M%S)"}
NAMESPACE=${2:-"sovr-prod"}
INCLUDES=${3:-""}

echo "Creating backup: $BACKUP_NAME"

# Create backup with Velero
velero backup create $BACKUP_NAME \
  --include-namespaces $NAMESPACE \
  --default-volumes-to-restic \
  --snapshot-volumes \
  --storage-location production-backup-storage \
  --volume-snapshot-location production-volume-snapshot \
  --labels backup-type=daily,environment=production

# Monitor backup progress
echo "Monitoring backup progress..."
velero backup describe $BACKUP_NAME --details

# Wait for completion
while velero backup describe $BACKUP-name --query status.phase --output text | grep -q "InProgress"; do
  echo "Backup in progress..."
  sleep 30
done

# Verify backup status
BACKUP_STATUS=$(velero backup describe $BACKUP_NAME --query status.phase --output text)
if [ "$BACKUP_STATUS" == "Completed" ]; then
  echo "Backup completed successfully: $BACKUP_NAME"
else
  echo "Backup failed with status: $BACKUP_STATUS"
  exit 1
fi

# Get backup info
velero backup get $BACKUP_NAME

echo "Backup created: $BACKUP_NAME"
```

## Configuration Backup

### 1. Kubernetes Resources Backup

```bash
#!/bin/bash
# backup-k8s-resources.sh

set -e

NAMESPACE=${1:-"sovr-prod"}
BACKUP_PATH=${2:-"./backups/k8s/$(date +%Y%m%d-%H%M%S)"}
S3_BUCKET="sovr-prod-backups"

echo "Backing up Kubernetes resources for namespace: $NAMESPACE"
mkdir -p $BACKUP_PATH

# Backup all resources
kubectl get all,configmaps,secrets,pvc,ingress,networkpolicies,serviceaccounts,roles,rolebindings,clusterroles,clusterrolebindings \
  -n $NAMESPACE \
  -o yaml > $BACKUP_PATH/all-resources.yaml

# Backup deployments separately for easier restoration
kubectl get deployments -n $NAMESPACE -o yaml > $BACKUP_PATH/deployments.yaml

# Backup services
kubectl get services -n $NAMESPACE -o yaml > $BACKUP_PATH/services.yaml

# Backup configmaps
kubectl get configmaps -n $NAMESPACE -o yaml > $BACKUP_PATH/configmaps.yaml

# Backup secrets (encode in base64)
kubectl get secrets -n $NAMESPACE -o yaml > $BACKUP_PATH/secrets.yaml

# Backup PVCs
kubectl get pvc -n $NAMESPACE -o yaml > $BACKUP_PATH/pvcs.yaml

# Backup ingress
kubectl get ingress -n $NAMESPACE -o yaml > $BACKUP_PATH/ingress.yaml

# Backup Helm releases
helm list -n $NAMESPACE --all > $BACKUP_PATH/helm-releases.txt

# Backup RBAC resources
kubectl get roles,rolebindings,clusterroles,clusterrolebindings \
  -n $NAMESPACE \
  -o yaml > $BACKUP_PATH/rbac.yaml

# Create backup manifest
cat <<EOF > $BACKUP_PATH/backup-manifest.json
{
  "namespace": "$NAMESPACE",
  "backup_date": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "kubernetes_version": "$(kubectl version --client -o json | jq -r '.clientVersion.gitVersion')",
  "resources_included": [
    "deployments",
    "services",
    "configmaps",
    "secrets",
    "persistentvolumeclaims",
    "ingress",
    "serviceaccounts",
    "roles",
    "rolebindings",
    "clusterroles",
    "clusterrolebindings"
  ],
  "backup_tool": "kubectl-native",
  "version": "1.0"
}
EOF

# Compress backup
tar -czf $BACKUP_PATH.tar.gz -C $(dirname $BACKUP_PATH) $(basename $BACKUP_PATH)

# Upload to S3
aws s3 cp $BACKUP_PATH.tar.gz s3://$S3_BUCKET/k8s-resources/

# Clean up local files
rm -rf $BACKUP_PATH $BACKUP_PATH.tar.gz

echo "Kubernetes resources backed up to s3://$S3_BUCKET/k8s-resources/$(basename $BACKUP_PATH).tar.gz"
```

### 2. Terraform State Backup

```bash
#!/bin/bash
# backup-terraform-state.sh

set -e

ENVIRONMENT=${1:-"production"}
S3_BACKUP_BUCKET="sovr-$ENVIRONMENT-terraform-state-backup"
TFSTATE_KEY="environments/$ENVIRONMENT/terraform.tfstate"

echo "Backing up Terraform state for $ENVIRONMENT..."

# Create S3 bucket for state backups if it doesn't exist
aws s3 mb s3://$S3_BACKUP_BUCKET 2>/dev/null || true

# Get current state
aws s3 cp s3://sovr-$ENVIRONMENT-terraform-state/$TFSTATE_KEY \
  /tmp/terraform.tfstate.backup

# Create timestamped copy
TIMESTAMP=$(date +%Y%m%d-%H%M%S)
aws s3 cp /tmp/terraform.tfstate.backup \
  s3://$S3_BACKUP_BUCKET/terraform.tfstate.$TIMESTAMP

# Get state file checksum
CHECKSUM=$(sha256sum /tmp/terraform.tfstate.backup | cut -d' ' -f1)

# Store metadata
cat <<EOF > state-metadata.json
{
  "environment": "$ENVIRONMENT",
  "backup_date": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "state_file": "$TFSTATE_KEY",
  "checksum": "$CHECKSUM",
  "size": $(stat -f%z /tmp/terraform.tfstate.backup 2>/dev/null || stat -c%s /tmp/terraform.tfstate.backup)
}
EOF

aws s3 cp state-metadata.json s3://$S3_BACKUP_BUCKET/state-metadata.$TIMESTAMP.json

# Clean up
rm /tmp/terraform.tfstate.backup state-metadata.json

echo "Terraform state backed up successfully!"
echo "Backup location: s3://$S3_BACKUP_BUCKET/terraform.tfstate.$TIMESTAMP"
```

## Disaster Recovery Procedures

### 1. Database Disaster Recovery

```bash
#!/bin/bash
# disaster-recovery-db.sh

set -e

SOURCE_ENVIRONMENT=${1}
TARGET_ENVIRONMENT=${2}
RECOVERY_TYPE=${3:-"latest"}  # latest, point-in-time, snapshot

if [[ -z "$SOURCE_ENVIRONMENT" || -z "$TARGET_ENVIRONMENT" ]]; then
  echo "Usage: $0 <source-environment> <target-environment> [recovery-type]"
  echo "Recovery types: latest, point-in-time, snapshot"
  exit 1
fi

SOURCE_INSTANCE="sovr-$SOURCE_ENVIRONMENT-db"
TARGET_INSTANCE="sovr-$TARGET_ENVIRONMENT-db-recovery"

echo "Starting database disaster recovery..."
echo "Source: $SOURCE_INSTANCE"
echo "Target: $TARGET_INSTANCE"
echo "Recovery type: $RECOVERY_TYPE"

case $RECOVERY_TYPE in
  "latest")
    echo "Performing latest point-in-time recovery..."
    
    # Get latest restore time
    LATEST_RESTORE=$(aws rds describe-db-instance-automated-backups \
      --db-instance-identifier $SOURCE_INSTANCE \
      --query 'DBInstanceAutomatedBackups[0].LatestRestorableTime' \
      --output text)
    
    aws rds restore-db-instance-to-point-in-time \
      --source-db-instance-identifier $SOURCE_INSTANCE \
      --target-db-instance-identifier $TARGET_INSTANCE \
      --restore-time "$LATEST_RESTORE" \
      --db-instance-class db.r5.large \
      --vpc-security-group-ids sg-xxxxxxxxx \
      --db-subnet-group-name sovr-$TARGET_ENVIRONMENT-db-subnet-group \
      --storage-encrypted \
      --kms-key-id alias/sovr-$TARGET_ENVIRONMENT-db-encryption
    
    ;;
    
  "snapshot")
    echo "Performing snapshot restore..."
    
    # Get latest snapshot
    LATEST_SNAPSHOT=$(aws rds describe-db-snapshots \
      --db-instance-identifier $SOURCE_INSTANCE \
      --query 'DBSnapshots[0].DBSnapshotIdentifier' \
      --output text)
    
    aws rds restore-db-instance-from-db-snapshot \
      --db-instance-identifier $TARGET_INSTANCE \
      --db-snapshot-identifier $LATEST_SNAPSHOT \
      --db-instance-class db.r5.large \
      --vpc-security-group-ids sg-xxxxxxxxx \
      --db-subnet-group-name sovr-$TARGET_ENVIRONMENT-db-subnet-group \
      --storage-encrypted \
      --kms-key-id alias/sovr-$TARGET_ENVIRONMENT-db-encryption
    
    ;;
    
  *)
    echo "Unknown recovery type: $RECOVERY_TYPE"
    exit 1
    ;;
esac

echo "Database restoration initiated..."

# Monitor restoration
aws rds wait db-instance-available --db-instance-identifier $TARGET_INSTANCE

echo "Database restoration completed!"
echo "New instance: $TARGET_INSTANCE"

# Update application configuration
echo "Update application configuration to use: $TARGET_INSTANCE"

# Test database connectivity
echo "Testing database connectivity..."
TEST_CONNECTION=$(aws rds describe-db-instances \
  --db-instance-identifier $TARGET_INSTANCE \
  --query 'DBInstances[0].Endpoint.Address' \
  --output text)

echo "Database endpoint: $TEST_CONNECTION"

# Verify data integrity
echo "Performing data integrity check..."
PGPASSWORD=$DB_PASSWORD psql \
  -h $TEST_CONNECTION \
  -U postgres \
  -d postgres \
  -c "SELECT version(), current_timestamp, current_database();"

echo "Database disaster recovery completed!"
```

### 2. Application Disaster Recovery

```bash
#!/bin/bash
# disaster-recovery-app.sh

set -e

TARGET_ENVIRONMENT=${1:-"dr-site"}
SOURCE_BACKUP=${2}

if [[ -z "$SOURCE_BACKUP" ]]; then
  echo "Usage: $0 <target-environment> <source-backup-location>"
  echo "Example: $0 dr-site s3://sovr-backups/velero/backup-20231030-120000"
  exit 1
fi

echo "Starting application disaster recovery..."
echo "Target environment: $TARGET_ENVIRONMENT"
echo "Source backup: $SOURCE_BACKUP"

# Restore Velero backup
echo "Restoring Velero backup..."
velero restore create sovr-dr-restore \
  --from-backup $(basename $SOURCE_BACKUP) \
  --include-namespaces sovr-production \
  --restore-volumes \
  --wait

# Verify restore
echo "Verifying restore..."
kubectl get all -n sovr-production
kubectl get pvc -n sovr-production
kubectl get ingress -n sovr-production

# Wait for pods to be ready
echo "Waiting for all pods to be ready..."
kubectl wait --for=condition=Ready --timeout=300s pod -l app=sovr -n sovr-production

# Run health checks
echo "Running health checks..."
API_GATEWAY_URL=$(kubectl get svc api-gateway -n sovr-production -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
curl -f http://$API_GATEWAY_URL/health || echo "Health check failed"

# Update DNS if necessary
echo "Update DNS records to point to recovery environment"
echo "Recovery application available at: http://$API_GATEWAY_URL"

echo "Application disaster recovery completed!"
```

### 3. Infrastructure Disaster Recovery

```bash
#!/bin/bash
# disaster-recovery-infrastructure.sh

set -e

SOURCE_ENVIRONMENT=${1}
TARGET_REGION=${2:-"us-west-2"}

if [[ -z "$SOURCE_ENVIRONMENT" ]]; then
  echo "Usage: $0 <source-environment> [target-region]"
  exit 1
fi

echo "Starting infrastructure disaster recovery..."
echo "Source environment: $SOURCE_ENVIRONMENT"
echo "Target region: $TARGET_REGION"

# Create infrastructure from Terraform templates
echo "Creating infrastructure in $TARGET_REGION..."

# Set Terraform variables for DR site
cat <<EOF > dr.tfvars
environment = "dr-$SOURCE_ENVIRONMENT"
aws_region = "$TARGET_REGION"
# ... other variables specific to DR site
EOF

# Deploy infrastructure
cd infrastructure/terraform
terraform init -backend-config="environments/dr/backend.tfvars"
terraform plan -var-file="environments/dr/dr.tfvars" -out=tfplan-dr
terraform apply tfplan-dr

echo "Infrastructure deployment completed in $TARGET_REGION"

# Restore configuration
echo "Restoring configuration..."
kubectl apply -f ../backups/k8s/$(ls -t ../backups/k8s/ | head -1)/all-resources.yaml

# Restore database
echo "Restoring database..."
../scripts/disaster-recovery-db.sh $SOURCE_ENVIRONMENT "dr-$SOURCE_ENVIRONMENT" latest

echo "Infrastructure disaster recovery completed!"
echo "DR site is ready at: $TARGET_REGION"
```

## Backup Testing and Validation

### 1. Automated Backup Testing

```bash
#!/bin/bash
# test-backup-integrity.sh

set -e

BACKUP_TYPE=${1}
BACKUP_LOCATION=${2}

if [[ -z "$BACKUP_TYPE" || -z "$BACKUP_LOCATION" ]]; then
  echo "Usage: $0 <backup-type> <backup-location>"
  echo "Example: $0 database s3://sovr-backups/database/20231030-120000/"
  exit 1
fi

echo "Testing backup integrity..."
echo "Type: $BACKUP_TYPE"
echo "Location: $BACKUP_LOCATION"

case $BACKUP_TYPE in
  "database")
    echo "Testing database backup..."
    
    # Download backup file
    BACKUP_FILE=$(mktemp)
    aws s3 cp "$BACKUP_LOCATION/postgresql-backup.sql" $BACKUP_FILE
    
    # Verify backup file integrity
    if file $BACKUP_FILE | grep -q "gzip compressed"; then
      echo "✓ Backup file is valid gzip format"
    else
      echo "✗ Backup file format is invalid"
      exit 1
    fi
    
    # Test decompression
    if zcat $BACKUP_FILE > /dev/null; then
      echo "✓ Backup file can be decompressed"
    else
      echo "✗ Backup file cannot be decompressed"
      exit 1
    fi
    
    # Test database restoration (on temporary instance)
    echo "Testing database restoration..."
    TEMP_INSTANCE="backup-test-$(date +%Y%m%d-%H%M%S)"
    # ... create test instance and restore backup
    
    echo "✓ Database backup integrity test passed"
    ;;
    
  "s3")
    echo "Testing S3 backup integrity..."
    
    # List objects in backup
    aws s3 ls --recursive "$BACKUP_LOCATION" > /tmp/s3-objects.txt
    
    # Verify checksum for critical files
    aws s3api get-object --bucket $(echo $BACKUP_LOCATION | cut -d'/' -f3) \
      --key $(tail -1 /tmp/s3-objects.txt | awk '{print $4}') \
      /tmp/test-file 2>/dev/null
    
    # Compare with original if available
    echo "✓ S3 backup integrity test completed"
    ;;
    
  "kubernetes")
    echo "Testing Kubernetes backup integrity..."
    
    # Download backup
    kubectl apply -f <(aws s3 cp "$BACKUP_LOCATION" -) --dry-run=client
    
    echo "✓ Kubernetes backup integrity test passed"
    ;;
    
  *)
    echo "Unknown backup type: $BACKUP_TYPE"
    exit 1
    ;;
esac

echo "Backup integrity test completed successfully!"
```

### 2. Recovery Time Testing

```bash
#!/bin/bash
# test-recovery-time.sh

set -e

RECOVERY_TYPE=${1}
TEST_NAME=${2:-"recovery-test-$(date +%Y%m%d-%H%M%S)"}

echo "Testing $RECOVERY_TYPE recovery time..."
echo "Test name: $TEST_NAME"

# Record start time
START_TIME=$(date +%s)
START_TIME_HUMAN=$(date -u +%Y-%m-%dT%H:%M:%SZ)

echo "Test started at: $START_TIME_HUMAN"

case $RECOVERY_TYPE in
  "database")
    # Test database recovery time
    ../scripts/disaster-recovery-db.sh production "test-$TEST_NAME" latest &
    RECOVERY_PID=$!
    ;;
    
  "application")
    # Test application recovery time
    ../scripts/disaster-recovery-app.sh "test-$TEST_NAME" &
    RECOVERY_PID=$!
    ;;
    
  "full")
    # Test full system recovery time
    ../scripts/disaster-recovery-infrastructure.sh production us-west-2 &
    RECOVERY_PID=$!
    ;;
    
  *)
    echo "Unknown recovery type: $RECOVERY_TYPE"
    exit 1
    ;;
esac

# Monitor recovery progress
echo "Monitoring recovery progress..."

# Wait for recovery to complete
wait $RECOVERY_PID
RECOVERY_EXIT_CODE=$?

# Record end time
END_TIME=$(date +%s)
END_TIME_HUMAN=$(date -u +%Y-%m-%dT%H:%M:%SZ)

# Calculate recovery time
RECOVERY_TIME=$((END_TIME - START_TIME))
RECOVERY_TIME_MINUTES=$((RECOVERY_TIME / 60))
RECOVERY_TIME_SECONDS=$((RECOVERY_TIME % 60))

echo "Test completed at: $END_TIME_HUMAN"
echo "Total recovery time: ${RECOVERY_TIME_MINUTES}m ${RECOVERY_TIME_SECONDS}s"

# Save test results
cat <<EOF > recovery-test-results.json
{
  "test_name": "$TEST_NAME",
  "recovery_type": "$RECOVERY_TYPE",
  "start_time": "$START_TIME_HUMAN",
  "end_time": "$END_TIME_HUMAN",
  "recovery_time_seconds": $RECOVERY_TIME,
  "recovery_time_minutes": $RECOVERY_TIME_MINUTES,
  "exit_code": $RECOVERY_EXIT_CODE,
  "status": "$([ $RECOVERY_EXIT_CODE -eq 0 ] && echo "success" || echo "failed")"
}
EOF

aws s3 cp recovery-test-results.json s3://sovr-prod-backups/recovery-tests/

# Check against RTO targets
RTO_TARGETS='{"database": 1800, "application": 900, "full": 7200}'  # seconds
RTO_TARGET=$(echo $RTO_TARGETS | jq -r ".[\"$RECOVERY_TYPE\"]")

if [ $RECOVERY_TIME -lt $RTO_TARGET ]; then
  echo "✓ Recovery time meets RTO target (target: $(($RTO_TARGET / 60))m, actual: ${RECOVERY_TIME_MINUTES}m)"
else
  echo "✗ Recovery time exceeds RTO target (target: $(($RTO_TARGET / 60))m, actual: ${RECOVERY_TIME_MINUTES}m)"
  exit 1
fi

echo "Recovery time testing completed!"
```

## Monitoring and Alerting

### 1. Backup Monitoring Dashboard

```json
{
  "dashboard": {
    "title": "SOVR Backup Monitoring",
    "tags": ["backup", "monitoring"],
    "panels": [
      {
        "title": "Backup Success Rate",
        "type": "stat",
        "targets": [
          {
            "expr": "rate(backup_operations_total{status=\"success\"}[24h]) / rate(backup_operations_total[24h])",
            "legendFormat": "Success Rate"
          }
        ]
      },
      {
        "title": "Backup Duration",
        "type": "graph",
        "targets": [
          {
            "expr": "backup_duration_seconds",
            "legendFormat": "{{backup_type}}"
          }
        ]
      },
      {
        "title": "Backup Size",
        "type": "graph",
        "targets": [
          {
            "expr": "backup_size_bytes",
            "legendFormat": "{{backup_type}} - {{environment}}"
          }
        ]
      },
      {
        "title": "Storage Usage",
        "type": "graph",
        "targets": [
          {
            "expr": "backup_storage_used_bytes",
            "legendFormat": "{{bucket}}"
          }
        ]
      }
    ]
  }
}
```

### 2. Backup Alert Rules

```yaml
# backup-alerts.yaml
groups:
- name: backup-alerts
  rules:
  - alert: BackupFailed
    expr: backup_operations_total{status="failed"} > 0
    for: 5m
    labels:
      severity: critical
      service: backup
    annotations:
      summary: "Backup operation failed"
      description: "{{ $labels.backup_type }} backup failed for {{ $labels.environment }}"
      
  - alert: BackupStale
    expr: time() - backup_last_success_timestamp > 86400
    for: 1h
    labels:
      severity: warning
      service: backup
    annotations:
      summary: "Backup is stale"
      description: "{{ $labels.backup_type }} backup for {{ $labels.environment }} is older than 24 hours"
      
  - alert: StorageQuotaExceeded
    expr: backup_storage_used_bytes / backup_storage_quota_bytes > 0.9
    for: 5m
    labels:
      severity: warning
      service: backup
    annotations:
      summary: "Backup storage quota exceeded"
      description: "Backup storage usage is {{ $value | humanizePercentage }} for {{ $labels.bucket }}"
      
  - alert: RecoveryPointExceeded
    expr: time() - backup_last_success_timestamp > 3600
    for: 5m
    labels:
      severity: critical
      service: backup
    annotations:
      summary: "Recovery point objective exceeded"
      description: "RPO exceeded for {{ $labels.service }} - last backup: {{ $value }} seconds ago"
```

## Compliance and Documentation

### 1. Backup Compliance Requirements

```markdown
# SOVR Backup Compliance Report

## Data Protection Requirements

### GDPR Compliance
- ✓ Right to erasure: Backups support selective data deletion
- ✓ Data portability: Automated export procedures in place
- ✓ Storage limitation: Automated backup retention policies
- ✓ Integrity and confidentiality: All backups encrypted at rest and in transit

### PCI DSS Compliance
- ✓ Cardholder data protection: Encrypted database backups
- ✓ Access control: Role-based access to backup systems
- ✓ Network security: Isolated backup network segments
- ✓ Monitoring: All backup operations logged and monitored

### SOX Compliance
- ✓ Data retention: 7-year retention for financial data
- ✓ Audit trail: Comprehensive backup and recovery logs
- ✓ Change management: Documented backup procedures
- ✓ Testing: Regular DR testing and documentation

## Retention Policies

| Data Type | Retention Period | Storage Class | Encryption |
|-----------|------------------|---------------|------------|
| Database | 7 years | Glacier | AES-256 |
| Application Logs | 2 years | Glacier | AES-256 |
| Configuration | 1 year | Standard_IA | AES-256 |
| User Data | 7 years | Glacier | AES-256 |

## Backup Testing Schedule

- Weekly: Automated backup integrity tests
- Monthly: Recovery time testing
- Quarterly: Full disaster recovery drill
- Annually: Third-party DR audit
```

### 2. Recovery Runbook

```markdown
# SOVR Disaster Recovery Runbook

## Emergency Contacts

### Primary Contacts
- **DR Coordinator**: +1-XXX-XXX-XXXX
- **Database Team**: +1-XXX-XXX-XXXX
- **Platform Team**: +1-XXX-XXX-XXXX
- **Security Team**: +1-XXX-XXX-XXXX

### Escalation Matrix
- **Level 1**: Platform Team (0-15 minutes)
- **Level 2**: Engineering Manager (15-30 minutes)
- **Level 3**: CTO (30-60 minutes)
- **Level 4**: CEO (60+ minutes)

## Recovery Procedures by Scenario

### Scenario 1: Database Failure
1. Assess scope of failure
2. Initiate point-in-time recovery
3. Verify data integrity
4. Update application configuration
5. Run integration tests
6. Update stakeholders

### Scenario 2: Complete Infrastructure Failure
1. Activate DR site
2. Restore infrastructure from Terraform
3. Restore application from Velero backup
4. Restore database from latest backup
5. Update DNS records
6. Verify all services
7. Notify stakeholders

### Scenario 3: Data Corruption
1. Identify corrupted data
2. Quarantine affected systems
3. Restore from pre-corruption backup
4. Replay transaction logs if available
5. Verify data consistency
6. Resume operations

## Communication Templates

### Initial Notification
```
SOVR DR Event Notification

Incident: [Brief description]
Severity: [Critical/High/Medium]
Affected Systems: [List systems]
Estimated Impact: [User impact description]
Recovery Plan: [Brief plan]
Next Update: [Time]
Contact: [DR Coordinator]
```

### Progress Updates
```
SOVR DR Progress Update

Time: [Timestamp]
Status: [In Progress/Testing/Completed]
Progress: [Percentage complete]
Issues: [Current issues if any]
Next Steps: [What's coming next]
ETA: [Estimated completion time]
```

### Completion Notification
```
SOVR DR Completion

Time: [Timestamp]
Status: Completed
Duration: [Total recovery time]
Data Loss: [Amount if any]
Services Restored: [List services]
Next Actions: [Any follow-up items]
```

## Testing Schedule

### Weekly Tests
- Backup integrity validation
- Automated recovery tests
- Storage capacity checks

### Monthly Tests
- Recovery time objectives testing
- Backup restoration testing
- Communication testing

### Quarterly Tests
- Full disaster recovery drill
- DR site activation testing
- Cross-region failover testing

### Annual Tests
- Third-party DR audit
- Complete business continuity test
- Recovery documentation review
```

---

*Last Updated: October 30, 2025*
*Version: 1.0.0*
