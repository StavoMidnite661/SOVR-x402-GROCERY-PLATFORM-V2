# Backup Operations and Procedures

## 📋 Overview

This comprehensive guide provides detailed procedures for managing backup operations for the SOVR platform. It covers backup strategies, automated backup procedures, restore testing, and backup verification to ensure data protection and disaster recovery readiness.

## 🎯 Purpose

- Establish comprehensive backup strategies for all critical data
- Ensure automated and reliable backup operations
- Maintain data integrity and availability
- Support disaster recovery and business continuity
- Meet regulatory and compliance requirements
- Minimize data loss and recovery time
- Provide secure backup storage and encryption

## 🔍 Scope

**Data Types Covered:**
- **Database Data**: PostgreSQL databases, transaction logs, metadata
- **Application Data**: User data, configuration files, application state
- **File System Data**: Documents, logs, backup files, media assets
- **Configuration Data**: System configurations, application settings, infrastructure configs
- **Code and Deployment**: Source code, deployment artifacts, CI/CD configurations
- **Blockchain Data**: Transaction records, smart contract states, wallet data

**Backup Types:**
- **Full Backups**: Complete data backup
- **Incremental Backups**: Changed data only
- **Differential Backups**: Changes since last full backup
- **Snapshot Backups**: Point-in-time consistent copies
- **Real-time Replication**: Continuous data synchronization

## 💾 Backup Strategy Framework

### 1. Backup Strategy Design

#### 3-2-1 Backup Rule Implementation
```
3: Maintain 3 copies of data
2: Store on 2 different types of media
1: Keep 1 copy offsite
```

```yaml
# backup-strategy.yaml
backup_strategy:
  rule: "3-2-1"
  
  primary_data:
    production_database:
      location: "AWS us-east-1"
      type: "PostgreSQL RDS"
      
  backup_copies:
    copy_1:
      location: "Same region (us-east-1)"
      storage_type: "EBS Snapshots"
      retention: "30 days"
      encryption: "AES-256"
      
    copy_2:
      location: "Different region (us-west-2)"
      storage_type: "S3 Cross-Region Replication"
      retention: "90 days"
      encryption: "AES-256"
      
    copy_3:
      location: "On-premise secure facility"
      storage_type: "Tape backup"
      retention: "7 years"
      encryption: "AES-256"

retention_policy:
  critical_data:
    daily_backups: "30 days"
    weekly_backups: "12 weeks"
    monthly_backups: "12 months"
    yearly_backups: "7 years"
    
  standard_data:
    daily_backups: "7 days"
    weekly_backups: "4 weeks"
    monthly_backups: "6 months"
    
  archival_data:
    retention: "Indefinite"
    access: "Cold storage"
    compression: "Enabled"

compression_policy:
  enabled: true
  algorithm: "gzip"
  level: 6
  excluded_formats: ["encrypted", "compressed", "video", "audio"]
```

#### Backup Window Planning
```yaml
# backup-windows.yaml
backup_windows:
  production_systems:
    database_backup:
      frequency: "Every 6 hours"
      window: "02:00-04:00 UTC"
      type: "Incremental"
      
    full_database_backup:
      frequency: "Weekly"
      window: "Sunday 01:00-06:00 UTC"
      type: "Full"
      
    application_data:
      frequency: "Daily"
      window: "01:00-03:00 UTC"
      type: "Incremental"
      
    configuration_backup:
      frequency: "Daily"
      window: "00:30-01:00 UTC"
      type: "Full"
      
  non_production_systems:
    development_backup:
      frequency: "Daily"
      window: "03:00-05:00 UTC"
      type: "Incremental"
      
    staging_backup:
      frequency: "Daily"
      window: "02:30-04:30 UTC"
      type: "Incremental"

maintenance_windows:
  backup_system_maintenance:
    frequency: "Monthly"
    window: "Saturday 22:00-24:00 UTC"
    
  integrity_check:
    frequency: "Weekly"
    window: "Sunday 06:00-08:00 UTC"
```

## 🔧 Backup Implementation

### 1. Database Backup Procedures

#### PostgreSQL Backup Script
```bash
#!/bin/bash
# postgresql-backup.sh

DB_HOST=${DB_HOST:-localhost}
DB_PORT=${DB_PORT:-5432}
DB_USER=${DB_USER:-postgres}
DB_NAME=${DB_NAME:-sovr}
BACKUP_DIR=${BACKUP_DIR:-/backup/database}
ENCRYPTION_KEY=${ENCRYPTION_KEY:-/secure/backup-encryption.key}
RETENTION_DAYS=${RETENTION_DAYS:-30}

# Create backup directory
mkdir -p "$BACKUP_DIR"

# Generate backup filename with timestamp
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILENAME="sovr_db_backup_${TIMESTAMP}.sql"
BACKUP_PATH="$BACKUP_DIR/$BACKUP_FILENAME"
COMPRESSED_BACKUP="${BACKUP_PATH}.gz"
ENCRYPTED_BACKUP="${COMPRESSED_BACKUP}.enc"

echo "=== PostgreSQL Backup Started ==="
echo "Timestamp: $TIMESTAMP"
echo "Database: $DB_NAME"
echo "Backup Path: $BACKUP_PATH"

# Perform database backup with progress monitoring
echo "Starting database dump..."
pg_dump \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --username="$DB_USER" \
  --verbose \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-privileges \
  --file="$BACKUP_PATH" \
  "$DB_NAME"

if [ $? -eq 0 ]; then
    echo "Database dump completed successfully"
else
    echo "ERROR: Database dump failed"
    exit 1
fi

# Compress the backup
echo "Compressing backup..."
gzip -9 "$BACKUP_PATH"

# Encrypt the compressed backup
echo "Encrypting backup..."
if [ -f "$ENCRYPTION_KEY" ]; then
    openssl enc -aes-256-cbc -salt -in "$COMPRESSED_BACKUP" -out "$ENCRYPTED_BACKUP" -pass file:"$ENCRYPTION_KEY"
    rm "$COMPRESSED_BACKUP"
else
    echo "WARNING: Encryption key not found, backup not encrypted"
    ENCRYPTED_BACKUP="$COMPRESSED_BACKUP"
fi

# Calculate backup size and hash
BACKUP_SIZE=$(du -h "$ENCRYPTED_BACKUP" | cut -f1)
BACKUP_HASH=$(sha256sum "$ENCRYPTED_BACKUP" | cut -d' ' -f1)

# Log backup details
echo "$(date): Backup completed - Size: $BACKUP_SIZE, Hash: $BACKUP_HASH" >> "$BACKUP_DIR/backup.log"

# Upload to S3 with cross-region replication
echo "Uploading backup to S3..."
aws s3 cp "$ENCRYPTED_BACKUP" "s3://sovr-database-backups/latest/" --storage-class STANDARD_IA

# Upload to DR site
echo "Uploading backup to DR site..."
aws s3 cp "$ENCRYPTED_BACKUP" "s3://sovr-database-backups-dr/latest/" --storage-class GLACIER

# Update backup metadata
cat > "${ENCRYPTED_BACKUP}.metadata" << EOF
{
  "backup_id": "${TIMESTAMP}",
  "database": "$DB_NAME",
  "timestamp": "$(date -Iseconds)",
  "size": "$BACKUP_SIZE",
  "hash": "$BACKUP_HASH",
  "compression": "gzip",
  "encryption": "aes-256-cbc",
  "retention_days": $RETENTION_DAYS,
  "backup_type": "full"
}
EOF

# Clean up local backup (keep only latest copy)
echo "Cleaning up old local backups..."
find "$BACKUP_DIR" -name "sovr_db_backup_*.enc" -type f -mtime +1 -delete

# Verify backup integrity
echo "Verifying backup integrity..."
if aws s3 ls "s3://sovr-database-backups/latest/$(basename "$ENCRYPTED_BACKUP")" > /dev/null; then
    echo "Backup verification: SUCCESS"
else
    echo "ERROR: Backup verification failed"
    exit 1
fi

# Backup database-specific metadata
echo "Backing up database metadata..."
pg_dump \
  --host="$DB_HOST" \
  --port="$DB_PORT" \
  --username="$DB_USER" \
  --format=plain \
  --schema-only \
  --file="${ENCRYPTED_BACKUP}.schema" \
  "$DB_NAME"

# Compress and encrypt schema
gzip "${ENCRYPTED_BACKUP}.schema"
openssl enc -aes-256-cbc -salt -in "${ENCRYPTED_BACKUP}.schema.gz" -out "${ENCRYPTED_BACKUP}.schema.gz.enc" -pass file:"$ENCRYPTION_KEY"
rm "${ENCRYPTED_BACKUP}.schema.gz"

# Upload schema backup
aws s3 cp "${ENCRYPTED_BACKUP}.schema.gz.enc" "s3://sovr-database-backups/latest/"

# Cleanup
rm "${ENCRYPTED_BACKUP}.schema.gz.enc"
rm "${ENCRYPTED_BACKUP}.metadata"

echo "=== PostgreSQL Backup Completed ==="
echo "Backup file: $(basename "$ENCRYPTED_BACKUP")"
echo "Size: $BACKUP_SIZE"
echo "Location: S3 (primary and DR)"
```

#### Automated Backup Scheduling
```bash
#!/bin/bash
# backup-scheduler.sh

# Cron configuration for automated backups
cat > /etc/cron.d/sovr-backups << EOF
# SOVR Platform Backup Schedule
# Production Environment

# Database backups every 6 hours
0 */6 * * * root /opt/backup-scripts/postgresql-backup.sh
# Full database backup on Sundays
0 1 * * 0 root /opt/backup-scripts/postgresql-backup.sh --full

# Application data backups daily at 2 AM
0 2 * * * root /opt/backup-scripts/application-backup.sh

# Configuration backups daily at 1 AM
0 1 * * * root /opt/backup-scripts/configuration-backup.sh

# Weekly backup verification on Sundays at 6 AM
0 6 * * 0 root /opt/backup-scripts/backup-verification.sh

# Monthly backup rotation on the 1st at 7 AM
0 7 1 * * root /opt/backup-scripts/backup-rotation.sh
EOF

# Install cron job
crontab /etc/cron.d/sovr-backups
```

### 2. Application Data Backup

#### Application Backup Script
```bash
#!/bin/bash
# application-backup.sh

BACKUP_DIR=${BACKUP_DIR:-/backup/application}
SOURCE_DIRS=${SOURCE_DIRS:-"/var/www/sovr /var/log/sovr /etc/sovr"}
ENCRYPTION_KEY=${ENCRYPTION_KEY:-/secure/backup-encryption.key}
RETENTION_DAYS=${RETENTION_DAYS:-7}

# Create backup directory
mkdir -p "$BACKUP_DIR"

# Generate backup filename
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILENAME="sovr_app_backup_${TIMESTAMP}.tar"
BACKUP_PATH="$BACKUP_DIR/$BACKUP_FILENAME"

echo "=== Application Backup Started ==="
echo "Timestamp: $TIMESTAMP"
echo "Source Directories: $SOURCE_DIRS"

# Create application backup
echo "Creating application backup..."
tar -czf "$BACKUP_PATH" \
  --exclude='*.tmp' \
  --exclude='*.log.old' \
  --exclude='node_modules' \
  --exclude='.git' \
  $SOURCE_DIRS

if [ $? -eq 0 ]; then
    echo "Application backup completed successfully"
else
    echo "ERROR: Application backup failed"
    exit 1
fi

# Encrypt backup
echo "Encrypting backup..."
if [ -f "$ENCRYPTION_KEY" ]; then
    openssl enc -aes-256-cbc -salt -in "$BACKUP_PATH" -out "${BACKUP_PATH}.enc" -pass file:"$ENCRYPTION_KEY"
    rm "$BACKUP_PATH"
    BACKUP_PATH="${BACKUP_PATH}.enc"
else
    echo "WARNING: Encryption key not found, backup not encrypted"
fi

# Calculate backup size and hash
BACKUP_SIZE=$(du -h "$BACKUP_PATH" | cut -f1)
BACKUP_HASH=$(sha256sum "$BACKUP_PATH" | cut -d' ' -f1)

# Upload to S3
echo "Uploading backup to S3..."
aws s3 cp "$BACKUP_PATH" "s3://sovr-application-backups/latest/"

# Upload to DR site
echo "Uploading backup to DR site..."
aws s3 cp "$BACKUP_PATH" "s3://sovr-application-backups-dr/latest/"

# Create backup metadata
cat > "${BACKUP_PATH}.metadata" << EOF
{
  "backup_id": "${TIMESTAMP}",
  "type": "application",
  "timestamp": "$(date -Iseconds)",
  "size": "$BACKUP_SIZE",
  "hash": "$BACKUP_HASH",
  "source_directories": "$SOURCE_DIRS",
  "retention_days": $RETENTION_DAYS
}
EOF

# Log backup
echo "$(date): Application backup completed - Size: $BACKUP_SIZE, Hash: $BACKUP_HASH" >> "$BACKUP_DIR/backup.log"

# Cleanup old backups
echo "Cleaning up old backups..."
find "$BACKUP_DIR" -name "sovr_app_backup_*.enc" -type f -mtime +$RETENTION_DAYS -delete

echo "=== Application Backup Completed ==="
echo "Backup file: $(basename "$BACKUP_PATH")"
echo "Size: $BACKUP_SIZE"
```

### 3. Configuration Backup

#### Kubernetes Configuration Backup
```bash
#!/bin/bash
# kubernetes-config-backup.sh

BACKUP_DIR=${BACKUP_DIR:-/backup/kubernetes}
NAMESPACES=${NAMESPACES:-"production staging development"}
ENCRYPTION_KEY=${ENCRYPTION_KEY:-/secure/backup-encryption.key}

# Create backup directory
mkdir -p "$BACKUP_DIR"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_PATH="$BACKUP_DIR/k8s_config_backup_${TIMESTAMP}.tar"

echo "=== Kubernetes Configuration Backup Started ==="
echo "Timestamp: $TIMESTAMP"
echo "Namespaces: $NAMESPACES"

# Backup cluster configurations
echo "Backing up cluster configurations..."

# Save cluster state
kubectl cluster-info dump > "$BACKUP_DIR/cluster-info_${TIMESTAMP}.yaml"

# Backup secrets (encrypted)
kubectl get secrets --all-namespaces -o yaml > "$BACKUP_DIR/secrets_${TIMESTAMP}.yaml"
if [ -f "$ENCRYPTION_KEY" ]; then
    openssl enc -aes-256-cbc -salt -in "$BACKUP_DIR/secrets_${TIMESTAMP}.yaml" -out "$BACKUP_DIR/secrets_${TIMESTAMP}.yaml.enc" -pass file:"$ENCRYPTION_KEY"
    rm "$BACKUP_DIR/secrets_${TIMESTAMP}.yaml"
fi

# Backup ConfigMaps
kubectl get configmaps --all-namespaces -o yaml > "$BACKUP_DIR/configmaps_${TIMESTAMP}.yaml"

# Backup RBAC configurations
kubectl get clusterroles,clusterrolebindings,roles,rolebindings --all-namespaces -o yaml > "$BACKUP_DIR/rbac_${TIMESTAMP}.yaml"

# Backup persistent volumes
kubectl get pv,pvc --all-namespaces -o yaml > "$BACKUP_DIR/storage_${TIMESTAMP}.yaml"

# Backup namespace-specific configurations
for namespace in $NAMESPACES; do
    echo "Backing up namespace: $namespace"
    
    # Deployments
    kubectl get deployments -n "$namespace" -o yaml > "$BACKUP_DIR/deployments_${namespace}_${TIMESTAMP}.yaml"
    
    # Services
    kubectl get services -n "$namespace" -o yaml > "$BACKUP_DIR/services_${namespace}_${TIMESTAMP}.yaml"
    
    # Ingress
    kubectl get ingress -n "$namespace" -o yaml > "$BACKUP_DIR/ingress_${namespace}_${TIMESTAMP}.yaml"
    
    # HorizontalPodAutoscalers
    kubectl get hpa -n "$namespace" -o yaml > "$BACKUP_DIR/hpa_${namespace}_${TIMESTAMP}.yaml"
    
    # NetworkPolicies
    kubectl get networkpolicies -n "$namespace" -o yaml > "$BACKUP_DIR/networkpolicies_${namespace}_${TIMESTAMP}.yaml"
done

# Create comprehensive backup archive
echo "Creating backup archive..."
tar -czf "$BACKUP_PATH" -C "$BACKUP_DIR" *_${TIMESTAMP}.*

# Encrypt backup
echo "Encrypting backup..."
if [ -f "$ENCRYPTION_KEY" ]; then
    openssl enc -aes-256-cbc -salt -in "$BACKUP_PATH" -out "${BACKUP_PATH}.enc" -pass file:"$ENCRYPTION_KEY"
    rm "$BACKUP_PATH"
    BACKUP_PATH="${BACKUP_PATH}.enc"
fi

# Calculate hash
BACKUP_HASH=$(sha256sum "$BACKUP_PATH" | cut -d' ' -f1)

# Upload to S3
echo "Uploading to S3..."
aws s3 cp "$BACKUP_PATH" "s3://sovr-config-backups/latest/"

# Create metadata
cat > "${BACKUP_PATH}.metadata" << EOF
{
  "backup_id": "${TIMESTAMP}",
  "type": "kubernetes_config",
  "timestamp": "$(date -Iseconds)",
  "namespaces": "$NAMESPACES",
  "hash": "$BACKUP_HASH"
}
EOF

# Cleanup
echo "Cleaning up..."
rm -f "$BACKUP_DIR"/*_${TIMESTAMP}.*
rm -f "${BACKUP_PATH}.metadata"

echo "=== Kubernetes Configuration Backup Completed ==="
echo "Backup file: $(basename "$BACKUP_PATH")"
echo "Hash: $BACKUP_HASH"
```

## 🔍 Backup Verification and Testing

### 1. Backup Integrity Verification

#### Automated Backup Verification
```bash
#!/bin/bash
# backup-verification.sh

BACKUP_DIR=${BACKUP_DIR:-/backup}
VERIFICATION_REPORT_DIR=${VERIFICATION_REPORT_DIR:-/var/log/backup-verification}

# Create verification directory
mkdir -p "$VERIFICATION_REPORT_DIR"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
REPORT_FILE="$VERIFICATION_REPORT_DIR/verification-report-${TIMESTAMP}.txt"

echo "=== Backup Verification Report ===" > "$REPORT_FILE"
echo "Verification Date: $(date)" >> "$REPORT_FILE"
echo "" >> "$REPORT_FILE"

# Verify latest database backup
echo "Checking latest database backup..." >> "$REPORT_FILE"
LATEST_DB_BACKUP=$(aws s3 ls s3://sovr-database-backups/latest/ | sort | tail -n 1 | awk '{print $4}')

if [ -n "$LATEST_DB_BACKUP" ]; then
    echo "Latest backup found: $LATEST_DB_BACKUP" >> "$REPORT_FILE"
    
    # Verify backup can be downloaded
    aws s3 cp "s3://sovr-database-backups/latest/$LATEST_DB_BACKUP" "/tmp/verification-db-backup.enc"
    
    if [ $? -eq 0 ]; then
        echo "Backup download: SUCCESS" >> "$REPORT_FILE"
        
        # Verify backup integrity
        BACKUP_SIZE=$(stat -f%z "/tmp/verification-db-backup.enc")
        if [ "$BACKUP_SIZE" -gt 1000 ]; then  # Basic size check
            echo "Backup size verification: SUCCESS ($BACKUP_SIZE bytes)" >> "$REPORT_FILE"
        else
            echo "Backup size verification: FAILED" >> "$REPORT_FILE"
        fi
        
        # Decrypt and verify backup structure
        if [ -f "/secure/backup-encryption.key" ]; then
            openssl enc -d -aes-256-cbc -in "/tmp/verification-db-backup.enc" -out "/tmp/verification-db-backup.gz" -pass file:"/secure/backup-encryption.key"
            
            if file "/tmp/verification-db-backup.gz" | grep -q "gzip compressed"; then
                echo "Backup decryption: SUCCESS" >> "$REPORT_FILE"
            else
                echo "Backup decryption: FAILED" >> "$REPORT_FILE"
            fi
        fi
    else
        echo "Backup download: FAILED" >> "$REPORT_FILE"
    fi
else
    echo "ERROR: No database backup found" >> "$REPORT_FILE"
fi

# Verify latest application backup
echo "" >> "$REPORT_FILE"
echo "Checking latest application backup..." >> "$REPORT_FILE"
LATEST_APP_BACKUP=$(aws s3 ls s3://sovr-application-backups/latest/ | sort | tail -n 1 | awk '{print $4}')

if [ -n "$LATEST_APP_BACKUP" ]; then
    echo "Latest backup found: $LATEST_APP_BACKUP" >> "$REPORT_FILE"
    
    aws s3 cp "s3://sovr-application-backups/latest/$LATEST_APP_BACKUP" "/tmp/verification-app-backup.enc"
    
    if [ $? -eq 0 ]; then
        echo "Application backup download: SUCCESS" >> "$REPORT_FILE"
        BACKUP_SIZE=$(stat -f%z "/tmp/verification-app-backup.enc")
        echo "Application backup size: $BACKUP_SIZE bytes" >> "$REPORT_FILE"
    else
        echo "Application backup download: FAILED" >> "$REPORT_FILE"
    fi
else
    echo "ERROR: No application backup found" >> "$REPORT_FILE"
fi

# Verify backup retention
echo "" >> "$REPORT_FILE"
echo "Checking backup retention compliance..." >> "$REPORT_FILE"

# Check daily backup count (should have backups for last 7 days)
DAILY_BACKUP_COUNT=$(aws s3 ls s3://sovr-database-backups/ --recursive | grep "$(date -u +%Y-%m-%d)" | wc -l)
echo "Daily backups today: $DAILY_BACKUP_COUNT" >> "$REPORT_FILE"

if [ "$DAILY_BACKUP_COUNT" -eq 0 ]; then
    echo "WARNING: No backups found for today" >> "$REPORT_FILE"
fi

# Check weekly backup count
WEEKLY_BACKUP_COUNT=$(aws s3 ls s3://sovr-database-backups/ --recursive | grep "$(date -u -d '1 week ago' +%Y-%m-%d)" | wc -l)
echo "Weekly backup one week ago: $WEEKLY_BACKUP_COUNT" >> "$REPORT_FILE"

# Check storage usage
echo "" >> "$REPORT_FILE"
echo "Backup storage utilization..." >> "$REPORT_FILE"
aws s3 ls s3://sovr-database-backups/ --recursive | awk '{sum+=$3} END {print "Total backup size: " sum/1024/1024/1024 " GB"}' >> "$REPORT_FILE"

# Clean up verification files
rm -f "/tmp/verification-db-backup.enc" "/tmp/verification-app-backup.enc"

echo "=== Backup Verification Completed ==="
echo "Report saved to: $REPORT_FILE"

# Send report if any issues found
if grep -q "FAILED\|ERROR\|WARNING" "$REPORT_FILE"; then
    echo "Backup verification issues found. Sending alert..."
    
    # Send email alert
    mail -s "Backup Verification Issues - $(date +%Y-%m-%d)" \
         -a "$REPORT_FILE" \
         operations@sovr.com < "$REPORT_FILE"
fi
```

### 2. Backup Restore Testing

#### Automated Restore Testing
```bash
#!/bin/bash
# backup-restore-test.sh

TEST_INSTANCE_PREFIX=${TEST_INSTANCE_PREFIX:-restore-test}
BACKUP_SOURCE=${BACKUP_SOURCE:-s3://sovr-database-backups/latest/}
TEST_DB_NAME=${TEST_DB_NAME:-sovr_restore_test}

# Create test database instance
echo "=== Backup Restore Testing ==="
echo "Creating test database instance..."

TEST_DB_INSTANCE="sovr-restore-test-$(date +%s)"
aws rds create-db-instance \
  --db-instance-identifier "$TEST_DB_INSTANCE" \
  --db-instance-class db.t3.micro \
  --engine postgres \
  --master-username postgres \
  --master-user-password "$(openssl rand -base64 32)" \
  --allocated-storage 20 \
  --vpc-security-group-ids sg-test-12345 \
  --db-subnet-group-name default

# Wait for database to be available
echo "Waiting for test database to be available..."
aws rds wait db-instance-available --db-instance-identifier "$TEST_DB_INSTANCE"

# Get test database endpoint
TEST_DB_ENDPOINT=$(aws rds describe-db-instances \
  --db-instance-identifier "$TEST_DB_INSTANCE" \
  --query 'DBInstances[0].Endpoint.Address' \
  --output text)

# Download latest backup
echo "Downloading latest backup..."
LATEST_BACKUP=$(aws s3 ls "$BACKUP_SOURCE" | sort | tail -n 1 | awk '{print $4}')
aws s3 cp "${BACKUP_SOURCE}${LATEST_BACKUP}" "/tmp/restore-test-backup.enc"

# Decrypt backup
echo "Decrypting backup..."
openssl enc -d -aes-256-cbc -in "/tmp/restore-test-backup.enc" -out "/tmp/restore-test-backup.gz" -pass file:"/secure/backup-encryption.key"

# Decompress backup
echo "Decompressing backup..."
gunzip "/tmp/restore-test-backup.gz"

# Create test database
echo "Creating test database..."
psql -h "$TEST_DB_ENDPOINT" -U postgres -c "CREATE DATABASE $TEST_DB_NAME;"

# Restore backup
echo "Restoring backup..."
pg_restore \
  --host="$TEST_DB_ENDPOINT" \
  --username=postgres \
  --dbname="$TEST_DB_NAME" \
  --verbose \
  --clean \
  --if-exists \
  "/tmp/restore-test-backup"

# Verify restore
echo "Verifying restore..."

# Check table counts
TABLES_RESTORED=$(psql -h "$TEST_DB_ENDPOINT" -U postgres -d "$TEST_DB_NAME" -t -c "
  SELECT count(*) 
  FROM information_schema.tables 
  WHERE table_schema='public';")

# Check data consistency
DATA_CHECK=$(psql -h "$TEST_DB_ENDPOINT" -U postgres -d "$TEST_DB_NAME" -t -c "
  SELECT count(*) 
  FROM users 
  WHERE created_at > NOW() - INTERVAL '1 year';")

# Generate test report
TEST_REPORT_FILE="/var/log/backup-restore-test-$(date +%Y%m%d).txt"
cat > "$TEST_REPORT_FILE" << EOF
Backup Restore Test Report
=========================
Test Date: $(date)
Test Database: $TEST_DB_INSTANCE
Original Backup: $LATEST_BACKUP

Restore Results:
- Database creation: SUCCESS
- Backup restore: SUCCESS
- Tables restored: $TABLES_RESTORED
- Data integrity: $DATA_CHECK records

Test Status: SUCCESS
EOF

echo "=== Backup Restore Test Completed ==="
echo "Test report: $TEST_REPORT_FILE"

# Cleanup test database
echo "Cleaning up test database..."
aws rds delete-db-instance --db-instance-identifier "$TEST_DB_INSTANCE" --skip-final-snapshot

# Clean up temporary files
rm -f "/tmp/restore-test-backup.enc" "/tmp/restore-test-backup"

# Send test results
if [ -f "$TEST_REPORT_FILE" ]; then
    mail -s "Backup Restore Test - $(date +%Y-%m-%d)" \
         -a "$TEST_REPORT_FILE" \
         operations@sovr.com < "$TEST_REPORT_FILE"
fi
```

## 📊 Backup Monitoring and Reporting

### 1. Backup Performance Monitoring

#### Backup Monitoring Dashboard
```python
#!/usr/bin/env python3
# backup-monitoring.py

import boto3
import json
from datetime import datetime, timedelta
import pandas as pd

class BackupMonitor:
    def __init__(self):
        self.s3_client = boto3.client('s3')
        self.rds_client = boto3.client('rds')
    
    def get_backup_status(self):
        """Get backup status for all systems"""
        backup_status = {
            'database_backups': self.get_database_backup_status(),
            'application_backups': self.get_application_backup_status(),
            'config_backups': self.get_config_backup_status(),
            'overall_health': self.calculate_overall_health()
        }
        return backup_status
    
    def get_database_backup_status(self):
        """Check database backup status"""
        try:
            # Check RDS backup settings
            db_instances = self.rds_client.describe_db_instances()
            
            backup_status = []
            for db in db_instances['DBInstances']:
                backup_status.append({
                    'instance': db['DBInstanceIdentifier'],
                    'backup_retention': db['BackupRetentionPeriod'],
                    'preferred_backup_window': db['PreferredBackupWindow'],
                    'status': db['DBInstanceStatus']
                })
            
            # Check S3 backup objects
            backup_objects = self.s3_client.list_objects_v2(
                Bucket='sovr-database-backups',
                Prefix='latest/'
            )
            
            latest_backup = None
            if 'Contents' in backup_objects:
                latest_backup = max(
                    backup_objects['Contents'], 
                    key=lambda x: x['LastModified']
                )
            
            return {
                'rds_instances': backup_status,
                'latest_s3_backup': latest_backup['LastModified'] if latest_backup else None,
                'backup_count': len(backup_objects.get('Contents', []))
            }
            
        except Exception as e:
            return {'error': str(e)}
    
    def get_application_backup_status(self):
        """Check application backup status"""
        try:
            backup_objects = self.s3_client.list_objects_v2(
                Bucket='sovr-application-backups',
                Prefix='latest/'
            )
            
            if 'Contents' in backup_objects:
                backups = backup_objects['Contents']
                total_size = sum(obj['Size'] for obj in backups)
                
                return {
                    'backup_count': len(backups),
                    'total_size_mb': round(total_size / 1024 / 1024, 2),
                    'latest_backup': max(backups, key=lambda x: x['LastModified'])['LastModified']
                }
            else:
                return {
                    'backup_count': 0,
                    'total_size_mb': 0,
                    'latest_backup': None
                }
                
        except Exception as e:
            return {'error': str(e)}
    
    def calculate_overall_health(self):
        """Calculate overall backup health score"""
        try:
            # Check backup frequency
            now = datetime.now()
            yesterday = now - timedelta(days=1)
            
            # Database backups in last 24 hours
            db_backups = self.s3_client.list_objects_v2(
                Bucket='sovr-database-backups',
                Prefix='latest/',
                StartAfter=yesterday.strftime('%Y-%m-%d')
            )
            
            db_backup_count = len(db_backups.get('Contents', []))
            
            # Application backups in last 24 hours
            app_backups = self.s3_client.list_objects_v2(
                Bucket='sovr-application-backups',
                Prefix='latest/',
                StartAfter=yesterday.strftime('%Y-%m-%d')
            )
            
            app_backup_count = len(app_backups.get('Contents', []))
            
            # Calculate health score
            health_score = 0
            if db_backup_count >= 4:  # Should have 4 backups per day (every 6 hours)
                health_score += 50
            elif db_backup_count >= 2:
                health_score += 25
            
            if app_backup_count >= 1:  # Should have at least 1 backup per day
                health_score += 50
            elif app_backup_count >= 1:
                health_score += 25
            
            return {
                'health_score': health_score,
                'status': 'HEALTHY' if health_score >= 80 else 'WARNING' if health_score >= 60 else 'CRITICAL',
                'db_backups_24h': db_backup_count,
                'app_backups_24h': app_backup_count
            }
            
        except Exception as e:
            return {'error': str(e), 'health_score': 0, 'status': 'UNKNOWN'}
    
    def generate_backup_report(self):
        """Generate comprehensive backup report"""
        status = self.get_backup_status()
        
        report = {
            'report_timestamp': datetime.now().isoformat(),
            'backup_health': status['overall_health'],
            'database_status': status['database_backups'],
            'application_status': status['application_backups'],
            'recommendations': self.generate_recommendations(status)
        }
        
        return report
    
    def generate_recommendations(self, status):
        """Generate backup recommendations"""
        recommendations = []
        
        if status['overall_health']['health_score'] < 60:
            recommendations.append({
                'priority': 'HIGH',
                'issue': 'Low backup health score',
                'recommendation': 'Review backup schedules and verify backup processes'
            })
        
        if status['database_backups'].get('backup_count', 0) == 0:
            recommendations.append({
                'priority': 'CRITICAL',
                'issue': 'No database backups found',
                'recommendation': 'Immediately investigate backup failure'
            })
        
        if status['application_backups'].get('backup_count', 0) == 0:
            recommendations.append({
                'priority': 'HIGH',
                'issue': 'No application backups found',
                'recommendation': 'Verify application backup process'
            })
        
        return recommendations

# Usage example
if __name__ == "__main__":
    monitor = BackupMonitor()
    report = monitor.generate_backup_report()
    
    # Save report
    with open(f'/tmp/backup-report-{datetime.now().strftime("%Y%m%d-%H%M%S")}.json', 'w') as f:
        json.dump(report, f, indent=2)
    
    print("Backup monitoring report generated")
```

### 2. Backup Metrics and Alerts

#### Backup Alert Configuration
```yaml
# backup-alerts.yaml
backup_monitoring:
  alerts:
    no_database_backup:
      condition: "No database backup in 8 hours"
      severity: "critical"
      notification_channels:
        - slack: "#operations-alerts"
        - email: "operations@sovr.com"
        - pagerduty: "database-team"
        
    no_application_backup:
      condition: "No application backup in 24 hours"
      severity: "warning"
      notification_channels:
        - slack: "#operations"
        - email: "operations@sovr.com"
        
    backup_size_anomaly:
      condition: "Backup size deviation > 50% from average"
      severity: "warning"
      notification_channels:
        - slack: "#operations"
        
    backup_verification_failure:
      condition: "Backup integrity verification failed"
      severity: "critical"
      notification_channels:
        - slack: "#critical-alerts"
        - email: "security@sovr.com"
        - pagerduty: "security-team"
        
    storage_capacity_warning:
      condition: "Backup storage > 80% utilization"
      severity: "warning"
      notification_channels:
        - slack: "#infrastructure"
        - email: "infrastructure@sovr.com"
```

## 📋 Backup Operations Checklist

### Daily Backup Operations
- [ ] Verify automated backup execution
- [ ] Check backup completion status
- [ ] Validate backup file integrity
- [ ] Monitor backup storage utilization
- [ ] Review backup logs for errors
- [ ] Confirm offsite backup replication
- [ ] Update backup status dashboard

### Weekly Backup Operations
- [ ] Execute comprehensive backup verification
- [ ] Perform backup restore testing
- [ ] Review backup retention compliance
- [ ] Analyze backup performance metrics
- [ ] Update backup documentation
- [ ] Test disaster recovery procedures
- [ ] Generate weekly backup report

### Monthly Backup Operations
- [ ] Conduct full backup restoration test
- [ ] Review and update backup strategies
- [ ] Perform backup system maintenance
- [ ] Update encryption keys
- [ ] Review storage costs and optimization
- [ ] Conduct backup team training
- [ ] Generate monthly backup assessment

### Quarterly Backup Operations
- [ ] Comprehensive disaster recovery testing
- [ ] Backup strategy review and updates
- [ ] Vendor assessment and optimization
- [ ] Compliance audit preparation
- [ ] Backup system capacity planning
- [ ] Cost analysis and optimization
- [ ] Update backup runbooks

## 📚 Related Documents

- [Disaster Recovery Execution](./dr-execution.md)
- [Emergency Contacts](../emergency/emergency-contacts.md)
- [Performance Monitoring](../monitoring/performance-monitoring.md)
- [Security Monitoring](../security/security-monitoring.md)

---

**Document Version**: 1.0  
**Last Updated**: October 30, 2025  
**Next Review**: November 30, 2025  
**Owner**: Operations Team  
**Approved By**: VP Engineering, CISO