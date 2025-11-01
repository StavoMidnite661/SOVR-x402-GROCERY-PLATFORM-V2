#!/bin/bash

#################################################################
# Database Backup Script with Encryption Support
# Supports PostgreSQL, MySQL, and MongoDB
# Author: Disaster Recovery System
# Date: 2025-10-30
#################################################################

set -euo pipefail

# Configuration
BACKUP_DIR="${BACKUP_DIR:-/workspace/disaster-recovery/backups}"
ENCRYPTION_KEY_FILE="${ENCRYPTION_KEY_FILE:-/workspace/disaster-recovery/configs/.backup_key}"
LOG_FILE="${BACKUP_DIR}/backup_$(date +%Y%m%d_%H%M%S).log"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

# Database configurations - modify these for your environment
declare -A DB_CONFIGS=(
    ["postgresql"]="host=localhost port=5432 user=backup_user dbname=production_db"
    ["mysql"]="-h localhost -u backup_user -p'backup_password' production_db"
    ["mongodb"]="mongodb://backup_user:backup_password@localhost:27017/production_db"
)

# Retention settings
DAILY_RETENTION=7
WEEKLY_RETENTION=4
MONTHLY_RETENTION=12

# Logging function
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

# Error handling
error_exit() {
    log "ERROR: $1"
    exit 1
}

# Create backup directory if it doesn't exist
mkdir -p "$BACKUP_DIR"

# Ensure encryption key exists
if [[ ! -f "$ENCRYPTION_KEY_FILE" ]]; then
    log "Creating encryption key..."
    openssl rand -base64 32 > "$ENCRYPTION_KEY_FILE"
    chmod 600 "$ENCRYPTION_KEY_FILE"
    log "Encryption key created at $ENCRYPTION_KEY_FILE"
fi

# PostgreSQL backup function
backup_postgresql() {
    local backup_name="postgresql_backup_${TIMESTAMP}.sql"
    local encrypted_backup="${backup_name}.gpg"
    
    log "Starting PostgreSQL backup..."
    
    # Create uncompressed SQL dump
    PGPASSWORD="${DB_PASSWORD}" pg_dump -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" \
        --format=custom --verbose --file="${BACKUP_DIR}/${backup_name}"
    
    if [[ $? -eq 0 ]]; then
        log "PostgreSQL backup created: $backup_name"
        
        # Encrypt the backup
        gpg --cipher-algo AES256 --compress-algo 1 --symmetric \
            --output "${BACKUP_DIR}/${encrypted_backup}" \
            --passphrase-file "$ENCRYPTION_KEY_FILE" \
            "${BACKUP_DIR}/${backup_name}"
        
        if [[ $? -eq 0 ]]; then
            log "PostgreSQL backup encrypted: $encrypted_backup"
            rm -f "${BACKUP_DIR}/${backup_name}"
            
            # Upload to secondary location (cloud storage)
            upload_to_cloud "$encrypted_backup"
        else
            error_exit "Failed to encrypt PostgreSQL backup"
        fi
    else
        error_exit "Failed to create PostgreSQL backup"
    fi
}

# MySQL backup function
backup_mysql() {
    local backup_name="mysql_backup_${TIMESTAMP}.sql"
    local encrypted_backup="${backup_name}.gpg"
    
    log "Starting MySQL backup..."
    
    # Create MySQL dump
    mysqldump --host="$DB_HOST" --user="$DB_USER" --password="$DB_PASSWORD" \
        --single-transaction --routines --triggers \
        --databases "$DB_NAME" > "${BACKUP_DIR}/${backup_name}"
    
    if [[ $? -eq 0 ]]; then
        log "MySQL backup created: $backup_name"
        
        # Encrypt the backup
        gpg --cipher-algo AES256 --compress-algo 1 --symmetric \
            --output "${BACKUP_DIR}/${encrypted_backup}" \
            --passphrase-file "$ENCRYPTION_KEY_FILE" \
            "${BACKUP_DIR}/${backup_name}"
        
        if [[ $? -eq 0 ]]; then
            log "MySQL backup encrypted: $encrypted_backup"
            rm -f "${BACKUP_DIR}/${backup_name}"
            
            # Upload to secondary location
            upload_to_cloud "$encrypted_backup"
        else
            error_exit "Failed to encrypt MySQL backup"
        fi
    else
        error_exit "Failed to create MySQL backup"
    fi
}

# MongoDB backup function
backup_mongodb() {
    local backup_name="mongodb_backup_${TIMESTAMP}"
    local encrypted_backup="${backup_name}.tar.gz.gpg"
    
    log "Starting MongoDB backup..."
    
    # Create MongoDB backup
    mongodump --uri="$MONGO_URI" --out="${BACKUP_DIR}/${backup_name}"
    
    if [[ $? -eq 0 ]]; then
        log "MongoDB backup created directory: $backup_name"
        
        # Compress the backup
        tar -czf "${BACKUP_DIR}/${backup_name}.tar.gz" -C "$BACKUP_DIR" "$backup_name"
        
        # Encrypt the compressed backup
        gpg --cipher-algo AES256 --compress-algo 1 --symmetric \
            --output "${BACKUP_DIR}/${encrypted_backup}" \
            --passphrase-file "$ENCRYPTION_KEY_FILE" \
            "${BACKUP_DIR}/${backup_name}.tar.gz"
        
        if [[ $? -eq 0 ]]; then
            log "MongoDB backup encrypted: $encrypted_backup"
            rm -f "${BACKUP_DIR}/${backup_name}" "${BACKUP_DIR}/${backup_name}.tar.gz"
            
            # Upload to secondary location
            upload_to_cloud "$encrypted_backup"
        else
            error_exit "Failed to encrypt MongoDB backup"
        fi
    else
        error_exit "Failed to create MongoDB backup"
    fi
}

# Cloud upload function (implement based on your cloud provider)
upload_to_cloud() {
    local file="$1"
    local file_name=$(basename "$file")
    
    log "Uploading $file_name to cloud storage..."
    
    # Example implementation for AWS S3
    # aws s3 cp "$file" "s3://your-backup-bucket/$(date +%Y/%m/%d)/${file_name}" \
    #     --server-side-encryption AES256
    
    # Example implementation for Azure Blob Storage
    # az storage blob upload --file "$file" \
    #     --account-name "$AZURE_ACCOUNT" --container-name "backups" \
    #     --name "$(date +%Y/%m/%d)/${file_name}" \
    #     --encryption-scope "backups"
    
    # Placeholder for cloud upload - implement based on your requirements
    log "Cloud upload functionality needs to be implemented for your cloud provider"
}

# Cleanup old backups based on retention policy
cleanup_old_backups() {
    log "Cleaning up old backups based on retention policy..."
    
    # Delete daily backups older than retention period
    find "$BACKUP_DIR" -name "*.gpg" -type f -mtime +${DAILY_RETENTION} -delete
    
    # Keep weekly backups (Sundays) for WEEKS_RETENTION weeks
    find "$BACKUP_DIR" -name "*weekly*.gpg" -type f -mtime +$((WEEKLY_RETENTION * 7)) -delete
    
    # Keep monthly backups (1st of month) for MONTHS_RETENTION months
    find "$BACKUP_DIR" -name "*monthly*.gpg" -type f -mtime +$((MONTHLY_RETENTION * 30)) -delete
}

# Verify backup integrity
verify_backup() {
    local backup_file="$1"
    log "Verifying integrity of $backup_file..."
    
    if gpg --decrypt --quiet --passphrase-file "$ENCRYPTION_KEY_FILE" "$backup_file" > /dev/null; then
        log "Backup verification successful: $backup_file"
        return 0
    else
        log "Backup verification failed: $backup_file"
        return 1
    fi
}

# Main execution
main() {
    log "Starting database backup process..."
    
    # Source environment variables
    if [[ -f "/workspace/disaster-recovery/configs/.env" ]]; then
        source /workspace/disaster-recovery/configs/.env
    fi
    
    # Parse command line arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --database)
                DATABASE_TYPE="$2"
                shift 2
                ;;
            --all)
                BACKUP_ALL=true
                shift
                ;;
            --verify)
                VERIFY_ONLY=true
                shift
                ;;
            *)
                echo "Unknown option: $1"
                exit 1
                ;;
        esac
    done
    
    # Perform backup
    case "${DATABASE_TYPE:-all}" in
        postgresql)
            backup_postgresql
            ;;
        mysql)
            backup_mysql
            ;;
        mongodb)
            backup_mongodb
            ;;
        all|"")
            if [[ "${BACKUP_ALL:-false}" == "true" ]]; then
                backup_postgresql
                backup_mysql
                backup_mongodb
            else
                error_exit "Please specify database type (--database postgresql|mysql|mongodb|all)"
            fi
            ;;
    esac
    
    # Cleanup old backups
    cleanup_old_backups
    
    # Send notification (implement based on your notification system)
    send_notification "Backup completed successfully for $DATABASE_TYPE"
    
    log "Database backup process completed successfully"
}

# Send notification function
send_notification() {
    local message="$1"
    
    # Example: Send to Slack, email, or other notification system
    # curl -X POST -H 'Content-type: application/json' \
    #     --data "{\"text\":\"$message\"}" \
    #     "$SLACK_WEBHOOK_URL"
    
    log "Notification: $message"
}

# Run main function
main "$@"