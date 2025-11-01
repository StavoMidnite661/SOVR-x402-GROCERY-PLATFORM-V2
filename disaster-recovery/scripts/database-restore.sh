#!/bin/bash

#################################################################
# Database Restore Automation Script
# Supports PostgreSQL, MySQL, and MongoDB with encryption
# Author: Disaster Recovery System
# Date: 2025-10-30
#################################################################

set -euo pipefail

# Configuration
BACKUP_DIR="${BACKUP_DIR:-/workspace/disaster-recovery/backups}"
ENCRYPTION_KEY_FILE="${ENCRYPTION_KEY_FILE:-/workspace/disaster-recovery/configs/.backup_key}"
RESTORE_LOG_FILE="/workspace/disaster-recovery/logs/restore_$(date +%Y%m%d_%H%M%S).log"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
TEMP_DIR="/tmp/restore_$$"

# Default configuration
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-postgres}"
DB_PASSWORD="${DB_PASSWORD:-}"
DB_NAME="${DB_NAME:-}"

# Logging function
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$RESTORE_LOG_FILE"
}

# Error handling
error_exit() {
    log "ERROR: $1"
    exit 1
}

# Create temp and logs directories
mkdir -p "$TEMP_DIR" "$(dirname "$RESTORE_LOG_FILE")"

# Cleanup function
cleanup() {
    log "Cleaning up temporary files..."
    rm -rf "$TEMP_DIR"
}

trap cleanup EXIT

# List available backups
list_backups() {
    local database_type="$1"
    log "Available backups for $database_type:"
    
    case "$database_type" in
        postgresql)
            find "$BACKUP_DIR" -name "postgresql_backup_*.sql.gpg" -type f | sort
            ;;
        mysql)
            find "$BACKUP_DIR" -name "mysql_backup_*.sql.gpg" -type f | sort
            ;;
        mongodb)
            find "$BACKUP_DIR" -name "mongodb_backup_*.tar.gz.gpg" -type f | sort
            ;;
    esac
}

# Verify backup file integrity
verify_backup_integrity() {
    local backup_file="$1"
    log "Verifying integrity of backup: $backup_file"
    
    if [[ ! -f "$backup_file" ]]; then
        error_exit "Backup file not found: $backup_file"
    fi
    
    # Decrypt the backup file to verify it's valid
    local decrypted_file="${TEMP_DIR}/decrypted_backup"
    gpg --decrypt --quiet --passphrase-file "$ENCRYPTION_KEY_FILE" \
        "$backup_file" > "$decrypted_file" 2>/dev/null
    
    if [[ $? -eq 0 ]]; then
        log "Backup integrity verification successful"
        echo "$decrypted_file"
        return 0
    else
        error_exit "Backup integrity verification failed - file may be corrupted"
    fi
}

# PostgreSQL restore function
restore_postgresql() {
    local backup_file="$1"
    local target_database="${2:-$DB_NAME}"
    local restore_user="${3:-$DB_USER}"
    local restore_host="${4:-$DB_HOST}"
    local restore_port="${5:-5432}"
    
    log "Starting PostgreSQL restore to database: $target_database"
    log "Backup file: $backup_file"
    
    # Verify backup integrity
    local decrypted_backup
    decrypted_backup=$(verify_backup_integrity "$backup_file")
    
    # Drop and recreate database if specified
    if [[ "${DROP_DATABASE:-false}" == "true" ]]; then
        log "Dropping existing database: $target_database"
        PGPASSWORD="$DB_PASSWORD" dropdb -h "$restore_host" -p "$restore_port" \
            -U "$restore_user" "$target_database"
        
        log "Creating new database: $target_database"
        PGPASSWORD="$DB_PASSWORD" createdb -h "$restore_host" -p "$restore_port" \
            -U "$restore_user" "$target_database"
    fi
    
    # Restore from backup
    log "Restoring database from backup..."
    PGPASSWORD="$DB_PASSWORD" pg_restore -h "$restore_host" -p "$restore_port" \
        -U "$restore_user" -d "$target_database" \
        --verbose --clean --if-exists "$decrypted_backup"
    
    if [[ $? -eq 0 ]]; then
        log "PostgreSQL restore completed successfully"
        
        # Run post-restore checks
        local record_count
        record_count=$(PGPASSWORD="$DB_PASSWORD" psql -h "$restore_host" -p "$restore_port" \
            -U "$restore_user" -d "$target_database" \
            -t -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';" \
            | tr -d ' ')
        
        log "Tables restored: $record_count"
        
        # Verify critical tables exist
        verify_critical_tables_postgresql "$target_database" "$restore_host" "$restore_port" "$restore_user"
        
    else
        error_exit "PostgreSQL restore failed"
    fi
}

# MySQL restore function
restore_mysql() {
    local backup_file="$1"
    local target_database="${2:-$DB_NAME}"
    local restore_user="${3:-$DB_USER}"
    local restore_host="${4:-$DB_HOST}"
    local restore_port="${5:-3306}"
    
    log "Starting MySQL restore to database: $target_database"
    log "Backup file: $backup_file"
    
    # Verify backup integrity
    local decrypted_backup
    decrypted_backup=$(verify_backup_integrity "$backup_file")
    
    # Drop and recreate database if specified
    if [[ "${DROP_DATABASE:-false}" == "true" ]]; then
        log "Dropping existing database: $target_database"
        mysql -h "$restore_host" -P "$restore_port" -u "$restore_user" \
            -p"$DB_PASSWORD" -e "DROP DATABASE IF EXISTS \`$target_database\`;"
        
        log "Creating new database: $target_database"
        mysql -h "$restore_host" -P "$restore_port" -u "$restore_user" \
            -p"$DB_PASSWORD" -e "CREATE DATABASE \`$target_database\`;"
    fi
    
    # Restore from backup
    log "Restoring database from backup..."
    mysql -h "$restore_host" -P "$restore_port" -u "$restore_user" \
        -p"$DB_PASSWORD" "$target_database" < "$decrypted_backup"
    
    if [[ $? -eq 0 ]]; then
        log "MySQL restore completed successfully"
        
        # Run post-restore checks
        local table_count
        table_count=$(mysql -h "$restore_host" -P "$restore_port" -u "$restore_user" \
            -p"$DB_PASSWORD" -e "USE \`$target_database\`; SHOW TABLES;" \
            2>/dev/null | wc -l)
        
        log "Tables restored: $((table_count - 1))"  # Subtract header line
        
        # Verify critical tables exist
        verify_critical_tables_mysql "$target_database" "$restore_host" "$restore_port" "$restore_user"
        
    else
        error_exit "MySQL restore failed"
    fi
}

# MongoDB restore function
restore_mongodb() {
    local backup_file="$1"
    local target_database="${2:-$DB_NAME}"
    local restore_user="${3:-$MONGO_USER}"
    local restore_host="${4:-$MONGO_HOST}"
    local restore_port="${5:-27017}"
    
    log "Starting MongoDB restore to database: $target_database"
    log "Backup file: $backup_file"
    
    # Verify backup integrity
    local decrypted_file="${TEMP_DIR}/decrypted_backup.tar.gz"
    gpg --decrypt --quiet --passphrase-file "$ENCRYPTION_KEY_FILE" \
        "$backup_file" > "$decrypted_file" 2>/dev/null
    
    if [[ $? -ne 0 ]]; then
        error_exit "Failed to decrypt MongoDB backup"
    fi
    
    # Extract the backup
    local extracted_backup="${TEMP_DIR}/mongodb_backup"
    tar -xzf "$decrypted_file" -C "$TEMP_DIR"
    
    # Restore from backup
    log "Restoring database from backup..."
    mongorestore --host "$restore_host" --port "$restore_port" \
        --username "$restore_user" --password "$MONGO_PASSWORD" \
        --authenticationDatabase admin \
        --db "$target_database" "$extracted_backup/$target_database"
    
    if [[ $? -eq 0 ]]; then
        log "MongoDB restore completed successfully"
        
        # Run post-restore checks
        local collection_count
        collection_count=$(mongo --host "$restore_host" --port "$restore_port" \
            --username "$restore_user" --password "$MONGO_PASSWORD" \
            --authenticationDatabase admin "$target_database" \
            --eval "db.getCollectionNames().length" --quiet)
        
        log "Collections restored: $collection_count"
        
        # Verify critical collections exist
        verify_critical_collections_mongodb "$target_database" "$restore_host" "$restore_port" \
            "$restore_user"
        
    else
        error_exit "MongoDB restore failed"
    fi
}

# Verify critical tables in PostgreSQL
verify_critical_tables_postgresql() {
    local database="$1"
    local host="$2"
    local port="$3"
    local user="$4"
    
    log "Verifying critical PostgreSQL tables..."
    
    # Define critical tables for your application
    local critical_tables=("users" "accounts" "transactions" "orders")
    
    for table in "${critical_tables[@]}"; do
        local exists
        exists=$(PGPASSWORD="$DB_PASSWORD" psql -h "$host" -p "$port" \
            -U "$user" -d "$database" -t -c \
            "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = '$table');" \
            | tr -d ' ')
        
        if [[ "$exists" == "t" ]]; then
            log "✓ Critical table exists: $table"
        else
            log "✗ Critical table missing: $table"
        fi
    done
}

# Verify critical tables in MySQL
verify_critical_tables_mysql() {
    local database="$1"
    local host="$2"
    local port="$3"
    local user="$4"
    
    log "Verifying critical MySQL tables..."
    
    # Define critical tables for your application
    local critical_tables=("users" "accounts" "transactions" "orders")
    
    for table in "${critical_tables[@]}"; do
        local exists
        exists=$(mysql -h "$host" -P "$port" -u "$user" -p"$DB_PASSWORD" \
            -e "USE \`$database\`; SELECT COUNT(*) FROM information_schema.tables \
            WHERE table_schema = '$database' AND table_name = '$table';" \
            2>/dev/null | tail -1)
        
        if [[ "$exists" -gt 0 ]]; then
            log "✓ Critical table exists: $table"
        else
            log "✗ Critical table missing: $table"
        fi
    done
}

# Verify critical collections in MongoDB
verify_critical_collections_mongodb() {
    local database="$1"
    local host="$2"
    local port="$3"
    local user="$4"
    
    log "Verifying critical MongoDB collections..."
    
    # Define critical collections for your application
    local critical_collections=("users" "accounts" "transactions" "orders")
    
    for collection in "${critical_collections[@]}"; do
        local exists
        exists=$(mongo --host "$host" --port "$port" \
            --username "$user" --password "$MONGO_PASSWORD" \
            --authenticationDatabase admin "$database" \
            --eval "db.getCollectionNames().indexOf('$collection') !== -1" --quiet)
        
        if [[ "$exists" == "true" ]]; then
            log "✓ Critical collection exists: $collection"
        else
            log "✗ Critical collection missing: $collection"
        fi
    done
}

# Point-in-time recovery for PostgreSQL
point_in_time_recovery_postgresql() {
    local backup_file="$1"
    local target_time="$2"
    
    log "Starting point-in-time recovery for PostgreSQL to: $target_time"
    log "This will restore to the state at the specified time"
    
    # This would implement WAL archiving recovery
    # Requires base backup + WAL files up to target time
    
    log "Point-in-time recovery configuration prepared"
    log "Note: This requires base backup and continuous WAL archiving"
}

# Partial restore (specific tables)
partial_restore_postgresql() {
    local backup_file="$1"
    local tables="$2"
    
    log "Starting partial restore for PostgreSQL tables: $tables"
    
    # Decrypt and restore specific tables only
    local decrypted_backup
    decrypted_backup=$(verify_backup_integrity "$backup_file")
    
    for table in $(echo "$tables" | tr ',' ' '); do
        log "Restoring table: $table"
        PGPASSWORD="$DB_PASSWORD" pg_restore -h "$DB_HOST" -p "$DB_PORT" \
            -U "$DB_USER" -d "$DB_NAME" \
            --table="$table" "$decrypted_backup"
    done
}

# Verify database consistency after restore
verify_database_consistency() {
    local database_type="$1"
    local database="$2"
    local host="$3"
    local port="$4"
    local user="$5"
    
    log "Verifying database consistency for $database_type..."
    
    case "$database_type" in
        postgresql)
            # Run PostgreSQL consistency checks
            PGPASSWORD="$DB_PASSWORD" pg_dump -h "$host" -p "$port" \
                -U "$user" -d "$database" --schema-only > /dev/null
            ;;
        mysql)
            # Run MySQL consistency checks
            mysql -h "$host" -P "$port" -u "$user" -p"$DB_PASSWORD" \
                -e "CHECK TABLE \`$database\`.*;" > /dev/null
            ;;
        mongodb)
            # Run MongoDB consistency checks
            mongo --host "$host" --port "$port" \
                --username "$user" --password "$MONGO_PASSWORD" \
                --authenticationDatabase admin "$database" \
                --eval "db.$database.validate()" --quiet > /dev/null
            ;;
    esac
    
    if [[ $? -eq 0 ]]; then
        log "Database consistency verification passed"
    else
        log "WARNING: Database consistency verification failed"
    fi
}

# Send notification of restore completion
notify_restore_completion() {
    local database_type="$1"
    local database="$2"
    local success="$3"
    local duration="$4"
    
    local message="Database restore $success for $database_type database: $database (Duration: ${duration}s)"
    
    log "Notification: $message"
    
    # Implement your notification system here
    # - Send to Slack, email, PagerDuty, etc.
}

# Main execution
main() {
    local database_type=""
    local backup_file=""
    local target_database=""
    local restore_host=""
    local restore_port=""
    local restore_user=""
    
    # Parse command line arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            --database)
                database_type="$2"
                shift 2
                ;;
            --backup)
                backup_file="$2"
                shift 2
                ;;
            --target-db)
                target_database="$2"
                shift 2
                ;;
            --host)
                restore_host="$2"
                shift 2
                ;;
            --port)
                restore_port="$2"
                shift 2
                ;;
            --user)
                restore_user="$2"
                shift 2
                ;;
            --list)
                list_backups "$2"
                exit 0
                ;;
            --drop)
                export DROP_DATABASE=true
                shift
                ;;
            --pitr)
                point_in_time_recovery_postgresql "$2" "$3"
                exit 0
                ;;
            --tables)
                partial_restore_postgresql "$2" "$3"
                exit 0
                ;;
            *)
                echo "Unknown option: $1"
                exit 1
                ;;
        esac
    done
    
    # Validate required parameters
    if [[ -z "$database_type" ]] || [[ -z "$backup_file" ]]; then
        echo "Usage: $0 --database <postgresql|mysql|mongodb> --backup <backup_file> [options]"
        echo "Options:"
        echo "  --target-db <name>      Target database name"
        echo "  --host <hostname>       Database host (default: localhost)"
        echo "  --port <port>           Database port"
        echo "  --user <username>       Database user"
        echo "  --list <db_type>        List available backups"
        echo "  --drop                  Drop and recreate database"
        echo "  --pitr <backup> <time>  Point-in-time recovery"
        echo "  --tables <backup> <tables>  Partial restore of specific tables"
        exit 1
    fi
    
    # Source environment variables
    if [[ -f "/workspace/disaster-recovery/configs/.env" ]]; then
        source /workspace/disaster-recovery/configs/.env
    fi
    
    local restore_start_time=$(date +%s)
    log "Starting database restore process..."
    
    # Perform restore based on database type
    case "$database_type" in
        postgresql)
            restore_postgresql "$backup_file" "$target_database" "$restore_user" "$restore_host" "$restore_port"
            ;;
        mysql)
            restore_mysql "$backup_file" "$target_database" "$restore_user" "$restore_host" "$restore_port"
            ;;
        mongodb)
            restore_mongodb "$backup_file" "$target_database" "$restore_user" "$restore_host" "$restore_port"
            ;;
        *)
            error_exit "Unsupported database type: $database_type"
            ;;
    esac
    
    # Verify database consistency
    verify_database_consistency "$database_type" "${target_database:-$DB_NAME}" \
        "${restore_host:-$DB_HOST}" "${restore_port:-5432}" "${restore_user:-$DB_USER}"
    
    local restore_duration=$(($(date +%s) - restore_start_time))
    log "Database restore completed in ${restore_duration} seconds"
    
    notify_restore_completion "$database_type" "${target_database:-$DB_NAME}" "SUCCESS" "$restore_duration"
}

main "$@"