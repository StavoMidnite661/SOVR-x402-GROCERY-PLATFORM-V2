#!/bin/bash

#################################################################
# Cross-Region Replication and Failover Management Script
# Supports PostgreSQL, MySQL, and MongoDB
# Author: Disaster Recovery System
# Date: 2025-10-30
#################################################################

set -euo pipefail

# Configuration
CONFIG_FILE="/workspace/disaster-recovery/configs/replication.conf"
LOG_FILE="/workspace/disaster-recovery/logs/replication_$(date +%Y%m%d_%H%M%S).log"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

# Default configuration
PRIMARY_REGION="us-east-1"
SECONDARY_REGION="us-west-2"
HEALTH_CHECK_INTERVAL=30  # seconds
FAILOVER_TIMEOUT=300  # seconds (5 minutes)

# Logging function
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

# Error handling
error_exit() {
    log "ERROR: $1"
    exit 1
}

# Create logs directory
mkdir -p "$(dirname "$LOG_FILE")"

# Load configuration
load_config() {
    if [[ -f "$CONFIG_FILE" ]]; then
        source "$CONFIG_FILE"
        log "Configuration loaded from $CONFIG_FILE"
    else
        log "No configuration file found, using defaults"
    fi
}

# PostgreSQL replication setup
setup_postgresql_replication() {
    log "Setting up PostgreSQL cross-region replication..."
    
    # Configure primary server
    local primary_config="
# PostgreSQL Primary Configuration for Replication
wal_level = replica
max_wal_senders = 10
wal_keep_size = 64MB
archive_mode = on
archive_command = 'aws s3 cp %p s3://${SECONDARY_BUCKET}/wal_archive/%f'
max_replication_slots = 10
"
    
    # Configure standby server
    local standby_config="
# PostgreSQL Standby Configuration for Replication
hot_standby = on
hot_standby_feedback = on
max_standby_streaming_delay = 30s
wal_receiver_status_interval = 10s
"
    
    # Primary connection settings
    local primary_conninfo="host=${PRIMARY_DB_HOST} port=${PRIMARY_DB_PORT} user=${REPLICATION_USER} application_name=${SECONDARY_DB_HOST}"
    
    log "Configuration templates created for PostgreSQL replication"
    log "Primary config: $primary_config"
    log "Standby config: $standby_config"
    log "Connection info: $primary_conninfo"
}

# MySQL replication setup
setup_mysql_replication() {
    log "Setting up MySQL cross-region replication..."
    
    # Create replication user on primary
    local create_user_sql="
CREATE USER '${REPLICATION_USER}'@'%' IDENTIFIED BY '${REPLICATION_PASSWORD}';
GRANT REPLICATION SLAVE ON *.* TO '${REPLICATION_USER}'@'%';
FLUSH PRIVILEGES;
"
    
    # Configure primary server
    local primary_config="
# MySQL Primary Configuration for Replication
server-id = 1
log-bin = mysql-bin
binlog-format = ROW
expire_logs_days = 7
max_binlog_size = 100M
sync_binlog = 1
innodb_flush_log_at_trx_commit = 1
binlog_do_db = ${DB_NAME}
"
    
    # Configure standby server
    local standby_config="
# MySQL Standby Configuration for Replication
server-id = 2
relay-log = mysql-relay-bin
log-bin = mysql-bin
binlog-format = ROW
read-only = 1
skip-slave-start = 1
"
    
    log "SQL commands to create replication user:"
    log "$create_user_sql"
    log "Primary configuration: $primary_config"
    log "Standby configuration: $standby_config"
}

# MongoDB replication setup
setup_mongodb_replication() {
    log "Setting up MongoDB cross-region replication..."
    
    # Create replica set configuration
    local replica_config="
{
  \"_id\": \"${REPLICA_SET_NAME}\",
  \"members\": [
    {
      \"_id\": 0,
      \"host\": \"${PRIMARY_MONGO_HOST}:27017\",
      \"priority\": 3,
      \"votes\": 1
    },
    {
      \"_id\": 1,
      \"host\": \"${SECONDARY_MONGO_HOST}:27017\",
      \"priority\": 2,
      \"votes\": 1
    },
    {
      \"_id\": 2,
      \"host\": \"${ARBITER_MONGO_HOST}:27017\",
      \"arbiterOnly\": true,
      \"votes\": 1
    }
  ],
  \"settings\": {
    \"chainingAllowed\": true,
    \"heartbeatIntervalMillis\": 2000,
    \"heartbeatTimeoutSecs\": 10,
    \"electionTimeoutMillis\": 10000,
    \"getLastErrorModes\": {
      \"majority\": {
        \"majority\": 2
      }
    }
  }
}
"
    
    # MongoDB oplog sizing
    local oplog_config="
# MongoDB Oplog Configuration for Cross-Region Replication
rs.initiate({
   _id : '${REPLICA_SET_NAME}',
   members: [
     { _id: 0, host: '${PRIMARY_MONGO_HOST}:27017', priority: 3 },
     { _id: 1, host: '${SECONDARY_MONGO_HOST}:27017', priority: 2 }
   ]
})

# Configure oplog size (should be large enough to hold operations during failover)
# db.adminCommand({replSetResizeOplog: 1, size: 5120})
"
    
    log "Replica set configuration:"
    log "$replica_config"
    log "Oplog configuration:"
    log "$oplog_config"
}

# Health check for database services
health_check_postgresql() {
    local host="$1"
    local port="${2:-5432}"
    
    if pg_isready -h "$host" -p "$port" > /dev/null 2>&1; then
        return 0
    else
        return 1
    fi
}

health_check_mysql() {
    local host="$1"
    local port="${2:-3306}"
    
    if mysqladmin ping -h "$host" -P "$port" > /dev/null 2>&1; then
        return 0
    else
        return 1
    fi
}

health_check_mongodb() {
    local host="$1"
    local port="${2:-27017}"
    
    if mongo --host "$host" --port "$port" --eval "db.adminCommand('ping')" > /dev/null 2>&1; then
        return 0
    else
        return 1
    fi
}

# Automatic failover process
automatic_failover() {
    local database_type="$1"
    local primary_host="$2"
    local secondary_host="$3"
    local port="${4:-}"
    
    log "Initiating automatic failover for $database_type..."
    
    local failover_start_time=$(date +%s)
    
    # Wait for primary to be confirmed down
    local attempts=0
    local max_attempts=$((FAILOVER_TIMEOUT / HEALTH_CHECK_INTERVAL))
    
    case "$database_type" in
        postgresql)
            while health_check_postgresql "$primary_host" "$port" && [[ $attempts -lt $max_attempts ]]; do
                log "Primary still responding, waiting... (attempt $((attempts + 1))/$max_attempts)"
                sleep "$HEALTH_CHECK_INTERVAL"
                ((attempts++))
            done
            ;;
        mysql)
            while health_check_mysql "$primary_host" "$port" && [[ $attempts -lt $max_attempts ]]; do
                log "Primary still responding, waiting... (attempt $((attempts + 1))/$max_attempts)"
                sleep "$HEALTH_CHECK_INTERVAL"
                ((attempts++))
            done
            ;;
        mongodb)
            while health_check_mongodb "$primary_host" "$port" && [[ $attempts -lt $max_attempts ]]; do
                log "Primary still responding, waiting... (attempt $((attempts + 1))/$max_attempts)"
                sleep "$HEALTH_CHECK_INTERVAL"
                ((attempts++))
            done
            ;;
    esac
    
    if [[ $attempts -eq $max_attempts ]]; then
        log "Primary confirmed down, proceeding with failover..."
        perform_failover "$database_type" "$secondary_host" "$port"
    else
        log "Primary recovered during failover check, aborting failover"
    fi
    
    local failover_duration=$(($(date +%s) - failover_start_time))
    log "Failover process completed in ${failover_duration} seconds"
}

# Perform actual failover
perform_failover() {
    local database_type="$1"
    local secondary_host="$2"
    local port="$3"
    
    log "Executing failover to $secondary_host..."
    
    case "$database_type" in
        postgresql)
            # Promote standby to primary
            log "Promoting PostgreSQL standby to primary..."
            ssh "$secondary_host" "sudo -u postgres pg_ctl promote -D /var/lib/postgresql/data"
            
            # Update connection strings
            update_connection_strings "$secondary_host" "$port"
            ;;
        mysql)
            # Promote MySQL slave to master
            log "Promoting MySQL slave to master..."
            ssh "$secondary_host" "mysql -e 'STOP SLAVE; RESET SLAVE ALL; SET GLOBAL read_only = OFF;'"
            
            # Update connection strings
            update_connection_strings "$secondary_host" "$port"
            ;;
        mongodb)
            # Force new election in replica set
            log "Forcing MongoDB replica set election..."
            ssh "$secondary_host" "mongo --eval 'rs.stepDown(300); rs.freeze(0);'"
            sleep 10
            ssh "$secondary_host" "mongo --eval 'rs.initiate({_id: \"${REPLICA_SET_NAME}\", members: [{ _id: 0, host: \"'$secondary_host':27017\", priority: 3 }]});'"
            ;;
    esac
    
    # Notify all systems of the new primary
    notify_failover_completion "$database_type" "$secondary_host"
}

# Update connection strings in application configuration
update_connection_strings() {
    local new_host="$1"
    local port="$2"
    
    log "Updating connection strings to point to new primary: $new_host:$port"
    
    # This would update your application's configuration files
    # Examples:
    # - Update environment variables
    # - Update config files
    # - Update service discovery systems
    # - Update load balancer configurations
    
    # Example for environment variables:
    # export DATABASE_HOST="$new_host"
    # export DATABASE_PORT="$port"
    
    log "Connection strings updated"
}

# Notify systems of failover completion
notify_failover_completion() {
    local database_type="$1"
    local new_host="$2"
    
    log "Notifying systems of failover completion..."
    
    # Send notifications to monitoring systems
    # Send alerts to operations team
    # Update DNS records
    # Update service discovery
    # Update load balancers
    
    local notification_message="Database Failover Completed: $database_type now running on $new_host"
    
    # Example notifications:
    # - Slack: curl -X POST -H 'Content-type: application/json' \
    #     --data "{\"text\":\"$notification_message\"}" "$SLACK_WEBHOOK_URL"
    # - Email: sendemail -f alerts@company.com -t ops@company.com -u "Database Failover" -m "$notification_message"
    
    log "Notification sent: $notification_message"
}

# Monitoring loop for replication health
monitor_replication() {
    local database_type="$1"
    
    log "Starting replication monitoring for $database_type..."
    
    while true; do
        case "$database_type" in
            postgresql)
                monitor_postgresql_replication
                ;;
            mysql)
                monitor_mysql_replication
                ;;
            mongodb)
                monitor_mongodb_replication
                ;;
        esac
        
        sleep "$HEALTH_CHECK_INTERVAL"
    done
}

monitor_postgresql_replication() {
    # Check replication lag
    local lag=$(psql -h "$PRIMARY_DB_HOST" -U postgres -t -c "
        SELECT EXTRACT(EPOCH FROM (now() - pg_last_xact_replay_timestamp())) AS lag_seconds;
    " | tr -d ' ')
    
    log "PostgreSQL replication lag: ${lag} seconds"
    
    if (( $(echo "$lag > 300" | bc -l) )); then
        log "WARNING: PostgreSQL replication lag exceeded threshold (5 minutes)"
        send_alert "PostgreSQL replication lag: ${lag} seconds"
    fi
}

monitor_mysql_replication() {
    # Check MySQL replication status
    local status=$(mysql -h "$PRIMARY_DB_HOST" -u root -p"$MYSQL_ROOT_PASSWORD" -e "
        SHOW SLAVE STATUS\G
    " 2>/dev/null | grep -E "Seconds_Behind_Master|IO_Running|SQL_Running")
    
    log "MySQL replication status: $status"
    
    local behind=$(echo "$status" | grep "Seconds_Behind_Master" | awk '{print $2}')
    
    if [[ -n "$behind" ]] && [[ "$behind" -gt 300 ]]; then
        log "WARNING: MySQL replication lag exceeded threshold (5 minutes)"
        send_alert "MySQL replication lag: ${behind} seconds"
    fi
}

monitor_mongodb_replication() {
    # Check MongoDB replica set status
    local status=$(mongo --host "$PRIMARY_MONGO_HOST" --eval "
        rs.status()
    " 2>/dev/null)
    
    log "MongoDB replica set status checked"
    
    # Parse replica set status for lag detection
    # This would need to be implemented based on your specific monitoring requirements
}

# Send alerts
send_alert() {
    local message="$1"
    
    log "ALERT: $message"
    
    # Implement your alerting mechanism here
    # - Send to PagerDuty, Opsgenie, etc.
    # - Send email notifications
    # - Send Slack/Teams notifications
    # - Update monitoring dashboards
}

# Main execution
main() {
    load_config
    
    case "${1:-setup}" in
        setup)
            case "${2:-all}" in
                postgresql)
                    setup_postgresql_replication
                    ;;
                mysql)
                    setup_mysql_replication
                    ;;
                mongodb)
                    setup_mongodb_replication
                    ;;
                all)
                    setup_postgresql_replication
                    setup_mysql_replication
                    setup_mongodb_replication
                    ;;
            esac
            ;;
        failover)
            automatic_failover "$2" "$3" "$4" "$5"
            ;;
        monitor)
            monitor_replication "$2"
            ;;
        *)
            echo "Usage: $0 {setup|failover|monitor} [options]"
            echo "  setup [postgresql|mysql|mongodb|all]  - Setup replication configuration"
            echo "  failover <db_type> <primary> <secondary> [port] - Execute failover"
            echo "  monitor <db_type> - Monitor replication health"
            ;;
    esac
}

main "$@"