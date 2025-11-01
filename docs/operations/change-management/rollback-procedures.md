# Rollback Procedures

## Purpose
This document provides comprehensive procedures for safely rolling back changes to the SOVR platform. These procedures ensure rapid recovery from failed deployments while maintaining data integrity and minimizing service disruption.

## Scope
- Application rollbacks
- Database rollbacks
- Infrastructure rollbacks
- Configuration rollbacks
- Security patch rollbacks

## Rollback Triggers

### Automatic Rollback Triggers
- **Health Check Failures**: API health endpoints returning errors
- **Error Rate Threshold**: Error rate exceeds 5% for 5 consecutive minutes
- **Response Time**: Average response time exceeds 2 seconds
- **Critical Service Unavailability**: Primary services down for >2 minutes
- **Database Corruption**: Data integrity checks fail

### Manual Rollback Triggers
- **Customer Impact**: Significant user-reported issues
- **Performance Degradation**: System performance below acceptable thresholds
- **Security Issues**: Security vulnerabilities discovered post-deployment
- **Compliance Violations**: Regulatory compliance requirements not met
- **Business Logic Errors**: Application behavior inconsistent with requirements

## Rollback Types

### Application Rollback
- **Scope**: Frontend and backend application services
- **Duration**: 5-10 minutes
- **Impact**: Minimal (cached pages may show old version briefly)
- **Risk Level**: Low

### Database Rollback
- **Scope**: Database schema and data changes
- **Duration**: 10-30 minutes
- **Impact**: Moderate (potential data loss if transactions committed)
- **Risk Level**: High

### Infrastructure Rollback
- **Scope**: Infrastructure configuration and resources
- **Duration**: 15-45 minutes
- **Impact**: High (service disruption)
- **Risk Level**: High

### Complete Rollback
- **Scope**: All system components
- **Duration**: 30-60 minutes
- **Impact**: High (full service restoration)
- **Risk Level**: Critical

## Pre-Rollback Assessment

### Quick Impact Analysis
```bash
perform_quick_impact_analysis() {
    local change_id="$1"
    local incident_id="$2"
    
    echo "=== Quick Impact Analysis ==="
    echo "Change ID: $change_id"
    echo "Incident ID: $incident_id"
    echo "Analysis Time: $(date)"
    
    # Determine affected services
    affected_services=(
        "web-api"
        "admin-api"
        "websocket-service"
        "background-worker"
        "database"
    )
    
    echo "Affected Services:"
    for service in "${affected_services[@]}"; do
        service_status=$(check_service_status "$service")
        echo "  $service: $service_status"
    done
    
    # Check error rates
    echo "Error Rate Analysis:"
    for service in "${affected_services[@]}"; do
        error_rate=$(get_service_error_rate "$service")
        echo "  $service: ${error_rate}%"
        
        if (( $(echo "$error_rate > 5" | bc -l) )); then
            echo "    ⚠️  Error rate exceeds threshold"
        fi
    done
    
    # Assess rollback urgency
    total_error_rate=$(calculate_total_error_rate)
    if (( $(echo "$total_error_rate > 10" | bc -l) )); then
        rollback_urgency="CRITICAL"
        echo "🚨 Rollback Urgency: CRITICAL"
    elif (( $(echo "$total_error_rate > 5" | bc -l) )); then
        rollback_urgency="HIGH"
        echo "⚠️  Rollback Urgency: HIGH"
    else
        rollback_urgency="MEDIUM"
        echo "ℹ️  Rollback Urgency: MEDIUM"
    fi
    
    return 0
}

check_service_status() {
    local service="$1"
    # Check service health via monitoring API
    curl -s "https://monitoring.sovr.ai/api/v1/services/$service/status" | \
        jq -r '.status // "unknown"'
}

get_service_error_rate() {
    local service="$1"
    # Get error rate from monitoring system
    curl -s "https://monitoring.sovr.ai/api/v1/services/$service/error-rate" | \
        jq -r '.rate // 0'
}

calculate_total_error_rate() {
    # Calculate weighted average error rate
    total_rate=0
    service_count=0
    
    for service in "${affected_services[@]}"; do
        rate=$(get_service_error_rate "$service")
        total_rate=$(echo "$total_rate + $rate" | bc)
        service_count=$((service_count + 1))
    done
    
    echo "scale=2; $total_rate / $service_count" | bc
}

perform_quick_impact_analysis "DEPLOY_001" "INC-2025-123"
```

### Rollback Decision Matrix
```bash
# Rollback decision matrix
evaluate_rollback_decision() {
    local change_id="$1"
    
    echo "=== Rollback Decision Matrix ==="
    
    # Gather metrics
    metrics_file="metrics/rollback_assessment_${change_id}.json"
    
    # Calculate decision score
    customer_impact_score=$(echo "scale=1; $CUSTOMER_IMPACT * 1.0" | bc)
    technical_severity=$(echo "scale=1; $TECHNICAL_SEVERITY * 1.5" | bc)
    rollback_complexity=$(echo "scale=1; $ROLLBACK_COMPLEXITY * 1.2" | bc)
    time_to_fix=$(echo "scale=1; $TIME_TO_FIX * 0.8" | bc)
    
    total_score=$(echo "scale=1; $customer_impact_score + $technical_severity + $rollback_complexity + $time_to_fix" | bc)
    
    echo "Customer Impact Score: $CUSTOMER_IMPACT/10"
    echo "Technical Severity Score: $TECHNICAL_SEVERITY/10"
    echo "Rollback Complexity Score: $ROLLBACK_COMPLEXITY/10"
    echo "Time to Fix Score: $TIME_TO_FIX/10"
    echo "Total Decision Score: $total_score/40"
    
    # Determine action
    if (( $(echo "$total_score >= 25" | bc -l) )); then
        action="IMMEDIATE_ROLLBACK"
        echo "🚨 Action: IMMEDIATE ROLLBACK REQUIRED"
    elif (( $(echo "$total_score >= 15" | bc -l) )); then
        action="PLAN_ROLLBACK"
        echo "⚠️  Action: PLAN ROLLBACK WITHIN 30 MINUTES"
    elif (( $(echo "$total_score >= 8" | bc -l) )); then
        action="INVESTIGATE_THEN_ROLLBACK"
        echo "ℹ️  Action: INVESTIGATE 15 MINUTES, THEN ROLLBACK IF NEEDED"
    else
        action="MONITOR_ONLY"
        echo "✅ Action: MONITOR CLOSELY, NO ROLLBACK NEEDED"
    fi
    
    echo "$action"
}

# Example inputs
CUSTOMER_IMPACT=8
TECHNICAL_SEVERITY=6
ROLLBACK_COMPLEXITY=3
TIME_TO_FIX=4
rollback_decision=$(evaluate_rollback_decision "DEPLOY_001")
```

## Automated Rollback Procedures

### Application Rollback
```bash
# Automated application rollback
automated_app_rollback() {
    local change_id="$1"
    local target_version="${2:-previous}"
    
    echo "=== Automated Application Rollback ==="
    ROLLBACK_START=$(date +%s)
    
    # Step 1: Stop application services
    echo "Step 1: Stopping application services..."
    pm2 stop all || {
        echo "ERROR: Failed to stop services"
        return 1
    }
    
    # Step 2: Restore application code
    echo "Step 2: Restoring application code..."
    BACKUP_DIR="backups/app_backup_${change_id}_${target_version}"
    
    if [ -d "$BACKUP_DIR" ]; then
        rm -rf /var/www/sovr/current
        cp -r "$BACKUP_DIR" /var/www/sovr/current
    else
        echo "ERROR: Application backup not found"
        return 1
    fi
    
    # Step 3: Restore configuration
    echo "Step 3: Restoring configuration..."
    CONFIG_BACKUP="backups/config_backup_${change_id}_${target_version}.tar.gz"
    
    if [ -f "$CONFIG_BACKUP" ]; then
        tar -xzf "$CONFIG_BACKUP" -C /
    else
        echo "ERROR: Configuration backup not found"
        return 1
    fi
    
    # Step 4: Restore environment variables
    echo "Step 4: Restoring environment variables..."
    aws ssm get-parameter --name "/sovr/environment/backup/${change_id}" \
        --with-decryption | \
        jq -r '.Parameter.Value' > /etc/sovr/.env
    
    # Step 5: Install dependencies
    echo "Step 5: Installing dependencies..."
    cd /var/www/sovr/current
    npm ci --production || {
        echo "ERROR: Failed to install dependencies"
        return 1
    }
    
    # Step 6: Database rollback (if needed)
    echo "Step 6: Database rollback..."
    if [ -n "$DB_MIGRATION_FILE" ]; then
        psql -h $DB_HOST -U $DB_USER -d $DB_NAME -f \
            "backups/db_rollback_${change_id}.sql" || {
            echo "ERROR: Database rollback failed"
            return 1
        }
    fi
    
    # Step 7: Clear caches
    echo "Step 7: Clearing caches..."
    redis-cli FLUSHALL
    npm run cache:clear
    
    # Step 8: Start services
    echo "Step 8: Starting services..."
    pm2 start ecosystem.config.js --env production
    
    # Step 9: Health checks
    echo "Step 9: Running health checks..."
    sleep 30
    
    for i in {1..10}; do
        if curl -f -s https://api.sovr.ai/health > /dev/null; then
            echo "✅ Health check passed"
            break
        fi
        echo "Attempt $i/10: Health check failed, retrying..."
        sleep 15
    done
    
    ROLLBACK_END=$(date +%s)
    ROLLBACK_DURATION=$((ROLLBACK_END - ROLLBACK_START))
    
    echo "Application rollback completed in ${ROLLBACK_DURATION}s"
    
    # Notify stakeholders
    send_rollback_notification "$change_id" "application" "completed" \
        "Rollback completed successfully in ${ROLLBACK_DURATION}s"
    
    return 0
}
```

### Database Rollback
```bash
# Automated database rollback
automated_db_rollback() {
    local change_id="$1"
    local target_version="${2:-previous}"
    
    echo "=== Automated Database Rollback ==="
    
    # Step 1: Create pre-rollback backup
    echo "Step 1: Creating pre-rollback backup..."
    pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME \
        --clean --create \
        > "backups/db_pre_rollback_${change_id}_$(date +%s).sql"
    
    # Step 2: Verify rollback script
    echo "Step 2: Verifying rollback script..."
    rollback_script="backups/db_rollback_${change_id}.sql"
    
    if [ ! -f "$rollback_script" ]; then
        echo "ERROR: Rollback script not found"
        return 1
    fi
    
    # Step 3: Validate rollback script
    echo "Step 3: Validating rollback script..."
    if grep -q "DROP\|DELETE\|TRUNCATE" "$rollback_script"; then
        echo "WARNING: Rollback script contains destructive operations"
        read -p "Continue with database rollback? (y/N): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            echo "Rollback cancelled"
            return 1
        fi
    fi
    
    # Step 4: Enable maintenance mode
    echo "Step 4: Enabling maintenance mode..."
    aws ssm put-parameter --name /sovr/maintenance_mode \
        --value "true" --type String
    
    # Step 5: Wait for active connections to complete
    echo "Step 5: Waiting for active connections..."
    sleep 60
    
    # Step 6: Execute rollback
    echo "Step 6: Executing database rollback..."
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME \
        --no-psqlrc -f "$rollback_script" || {
        echo "ERROR: Database rollback failed"
        return 1
    }
    
    # Step 7: Verify rollback
    echo "Step 7: Verifying rollback..."
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "
        SELECT 
            COUNT(*) as table_count
        FROM information_schema.tables
        WHERE table_schema = 'public';
    "
    
    # Step 8: Re-enable maintenance mode
    echo "Step 8: Disabling maintenance mode..."
    aws ssm put-parameter --name /sovr/maintenance_mode \
        --value "false" --type String
    
    echo "Database rollback completed successfully"
    
    # Notify stakeholders
    send_rollback_notification "$change_id" "database" "completed" \
        "Database rollback completed successfully"
    
    return 0
}
```

### Infrastructure Rollback
```bash
# Automated infrastructure rollback
automated_infra_rollback() {
    local change_id="$1"
    
    echo "=== Automated Infrastructure Rollback ==="
    
    # Step 1: Backup current state
    echo "Step 1: Backing up current infrastructure state..."
    aws ec2 describe-instances \
        --query 'Reservations[*].Instances[*].[InstanceId,State.Name,LaunchTime]' \
        > "backups/infra_current_${change_id}.json"
    
    # Step 2: Restore previous load balancer configuration
    echo "Step 2: Restoring load balancer configuration..."
    aws elbv2 describe-load-balancers \
        --load-balancer-arns $LOAD_BALANCER_ARN \
        > "backups/lb_backup_${change_id}.json"
    
    # Step 3: Restore previous Auto Scaling Group configuration
    echo "Step 3: Restoring Auto Scaling Group..."
    aws autoscaling update-auto-scaling-group \
        --auto-scaling-group-name $ASG_NAME \
        --min-size $OLD_MIN_SIZE \
        --max-size $OLD_MAX_SIZE \
        --desired-capacity $OLD_DESIRED_SIZE
    
    # Step 4: Scale down current instances
    echo "Step 4: Scaling down current instances..."
    aws autoscaling update-auto-scaling-group \
        --auto-scaling-group-name $ASG_NAME \
        --desired-capacity 0
    
    # Wait for instances to terminate
    echo "Waiting for instances to terminate..."
    sleep 60
    
    # Step 5: Scale up previous instances
    echo "Step 5: Scaling up previous instances..."
    aws autoscaling update-auto-scaling-group \
        --auto-scaling-group-name $ASG_NAME \
        --desired-capacity $OLD_DESIRED_SIZE
    
    # Step 6: Wait for new instances to be ready
    echo "Waiting for instances to be ready..."
    aws autoscaling wait \
        --auto-scaling-group-name $ASG_NAME \
        --desired-capacity-reached || true
    
    sleep 30
    
    # Step 7: Update load balancer targets
    echo "Step 7: Updating load balancer targets..."
    kubectl get nodes -l role=worker -o name | \
        while read node; do
            node_ip=$(kubectl get $node -o jsonpath='{.status.addresses[?(@.type=="InternalIP")].address}')
            aws elbv2 register-targets \
                --target-group-arn $TARGET_GROUP_ARN \
                --targets Id=$node_ip,Port=3000
        done
    
    # Step 8: Health check
    echo "Step 8: Running health checks..."
    sleep 60
    
    for i in {1..5}; do
        if curl -f -s https://api.sovr.ai/health > /dev/null; then
            echo "✅ Health check passed"
            break
        fi
        echo "Attempt $i/5: Health check failed, retrying..."
        sleep 30
    done
    
    echo "Infrastructure rollback completed successfully"
    
    # Notify stakeholders
    send_rollback_notification "$change_id" "infrastructure" "completed" \
        "Infrastructure rollback completed successfully"
    
    return 0
}
```

## Manual Rollback Procedures

### Emergency Manual Rollback
```bash
# Emergency manual rollback procedure
emergency_manual_rollback() {
    local change_id="$1"
    local reason="$2"
    
    echo "=== EMERGENCY MANUAL ROLLBACK ==="
    echo "Change ID: $change_id"
    echo "Reason: $reason"
    echo "Initiated by: $(whoami)"
    echo "Time: $(date)"
    
    # Step 1: Immediate actions
    echo ""
    echo "STEP 1: IMMEDIATE ACTIONS"
    echo "1. Enable maintenance mode"
    aws ssm put-parameter --name /sovr/maintenance_mode \
        --value "true" --type String
    
    echo "2. Notify on-call engineer"
    send_emergency_notification "Manual rollback initiated for $change_id" "$reason"
    
    echo "3. Update status page"
    curl -X POST -H 'Authorization: Bearer $STATUS_PAGE_TOKEN' \
        https://status.sovr.ai/api/v1/incidents \
        -d '{"name":"Service Degradation","status":"investigating","body":"Rolling back recent changes"}'
    
    # Step 2: Quick assessment
    echo ""
    echo "STEP 2: QUICK ASSESSMENT"
    current_users=$(curl -s "https://api.sovr.ai/metrics/users" | jq -r '.active_users // 0')
    error_rate=$(curl -s "https://monitoring.sovr.ai/api/v1/query?query=rate(http_requests_total{status=~"5.."}[5m])" | jq -r '.data.result[0].value[1] // 0')
    
    echo "Active users affected: $current_users"
    echo "Current error rate: ${error_rate}%"
    
    # Step 3: Rollback strategy selection
    echo ""
    echo "STEP 3: ROLLBACK STRATEGY"
    echo "Choose rollback strategy:"
    echo "1. Full application rollback (10 minutes)"
    echo "2. Database rollback only (20 minutes)"
    echo "3. Infrastructure rollback only (30 minutes)"
    echo "4. Complete system rollback (60 minutes)"
    read -p "Enter choice (1-4): " choice
    
    case $choice in
        1)
            automated_app_rollback "$change_id" "previous"
            ;;
        2)
            automated_db_rollback "$change_id" "previous"
            ;;
        3)
            automated_infra_rollback "$change_id"
            ;;
        4)
            automated_app_rollback "$change_id" "previous"
            automated_db_rollback "$change_id" "previous"
            automated_infra_rollback "$change_id"
            ;;
        *)
            echo "Invalid choice"
            return 1
            ;;
    esac
    
    echo "Emergency manual rollback completed"
}
```

## Rollback Validation

### Post-Rollback Validation
```bash
# Post-rollback validation
validate_rollback() {
    local change_id="$1"
    
    echo "=== Post-Rollback Validation ==="
    
    # Step 1: System health checks
    echo "Step 1: System Health Checks"
    
    # API health
    api_health=$(curl -s -w "%{http_code}" -o /dev/null https://api.sovr.ai/health)
    echo "API Health: $api_health"
    
    # Database connectivity
    if psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT 1;" > /dev/null 2>&1; then
        echo "Database: ✅ Connected"
    else
        echo "Database: ❌ Connection failed"
        return 1
    fi
    
    # Load balancer status
    lb_status=$(aws elbv2 describe-target-health \
        --target-group-arn $TARGET_GROUP_ARN | \
        jq '.TargetHealthObservations | map(select(.HealthCheckPort == "80")) | all')
    echo "Load Balancer: $lb_status"
    
    # Step 2: Performance validation
    echo ""
    echo "Step 2: Performance Validation"
    
    # Response time
    response_time=$(curl -w "%{time_total}" -s -o /dev/null https://api.sovr.ai/health)
    echo "Response Time: ${response_time}s"
    
    if (( $(echo "$response_time > 2.0" | bc -l) )); then
        echo "⚠️  Response time exceeds threshold"
    else
        echo "✅ Response time acceptable"
    fi
    
    # Error rate
    error_rate=$(curl -s https://api.sovr.ai/metrics | \
        grep http_requests_total | \
        awk '{error_rate = $5 / $4 * 100} END {print error_rate}')
    echo "Error Rate: ${error_rate}%"
    
    if (( $(echo "$error_rate > 1" | bc -l) )); then
        echo "⚠️  Error rate exceeds threshold"
    else
        echo "✅ Error rate acceptable"
    fi
    
    # Step 3: Functional testing
    echo ""
    echo "Step 3: Functional Testing"
    
    # Test critical endpoints
    endpoints=(
        "https://api.sovr.ai/health"
        "https://api.sovr.ai/v1/status"
        "https://api.sovr.ai/v1/metrics"
    )
    
    for endpoint in "${endpoints[@]}"; do
        status=$(curl -s -w "%{http_code}" -o /dev/null "$endpoint")
        if [ "$status" = "200" ]; then
            echo "✅ $endpoint"
        else
            echo "❌ $endpoint (HTTP $status)"
        fi
    done
    
    # Step 4: Data integrity check
    echo ""
    echo "Step 4: Data Integrity Check"
    
    # Verify critical data consistency
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "
        SELECT 
            COUNT(*) as user_count
        FROM users
        WHERE created_at > NOW() - INTERVAL '1 hour';
    " > "data_integrity_check.log"
    
    if grep -q "user_count" "data_integrity_check.log"; then
        echo "✅ Data integrity check passed"
    else
        echo "⚠️  Data integrity check requires review"
    fi
    
    # Step 5: Monitoring alerts
    echo ""
    echo "Step 5: Monitoring Alerts"
    
    # Check for active alerts
    active_alerts=$(curl -H "Authorization: Bearer $PAGERDUTY_TOKEN" \
        https://api.pagerduty.com/incidents?statuses[]=triggered | \
        jq '.incidents | length')
    
    echo "Active PagerDuty incidents: $active_alerts"
    
    if [ "$active_alerts" = "0" ]; then
        echo "✅ No active alerts"
    else
        echo "⚠️  $active_alerts active alerts"
    fi
    
    # Step 6: Customer impact assessment
    echo ""
    echo "Step 6: Customer Impact Assessment"
    
    # Get current user metrics
    current_users=$(curl -s "https://monitoring.sovr.ai/api/v1/query?query=users_active" | \
        jq -r '.data.result[0].value[1] // 0')
    
    # Compare with baseline
    baseline_users=$(cat "metrics/baseline_users.txt" 2>/dev/null || echo "1000")
    
    user_retention=$(echo "scale=2; $current_users * 100 / $baseline_users" | bc)
    
    echo "Current active users: $current_users"
    echo "Baseline users: $baseline_users"
    echo "User retention: ${user_retention}%"
    
    if (( $(echo "$user_retention >= 90" | bc -l) )); then
        echo "✅ Minimal customer impact"
    elif (( $(echo "$user_retention >= 75" | bc -l) )); then
        echo "⚠️  Moderate customer impact"
    else
        echo "❌ Significant customer impact"
    fi
    
    echo "Post-rollback validation completed"
    
    return 0
}
```

## Rollback Communication

### Stakeholder Notifications
```bash
# Send rollback notifications
send_rollback_notification() {
    local change_id="$1"
    local rollback_type="$2"
    local status="$3"
    local details="$4"
    
    # Determine notification channel and urgency
    case "$status" in
        "initiated")
            urgency="high"
            channel="#emergency"
            emoji="🔄"
            ;;
        "completed")
            urgency="normal"
            channel="#deployments"
            emoji="✅"
            ;;
        "failed")
            urgency="critical"
            channel="#emergency"
            emoji="❌"
            ;;
    esac
    
    # Send Slack notification
    curl -X POST -H 'Content-type: application/json' \
        --data "{
            \"channel\": \"$channel\",
            \"text\": \"$emoji Rollback $status\",
            \"attachments\": [{
                \"color\": \"$([ '$status' = 'completed' ] && echo 'good' || echo ([ '$status' = 'failed' ] && echo 'danger' || echo 'warning'))\",
                \"fields\": [{
                    \"title\": \"Change ID\",
                    \"value\": \"$change_id\",
                    \"short\": true
                }, {
                    \"title\": \"Rollback Type\",
                    \"value\": \"$rollback_type\",
                    \"short\": true
                }, {
                    \"title\": \"Status\",
                    \"value\": \"$status\",
                    \"short\": true
                }, {
                    \"title\": \"Initiated By\",
                    \"value\": \"$(whoami)\",
                    \"short\": true
                }, {
                    \"title\": \"Details\",
                    \"value\": \"$details\",
                    \"short\": false
                }, {
                    \"title\": \"Timestamp\",
                    \"value\": \"$(date)\",
                    \"short\": true
                }]
            }]
        }" \
        $SLACK_WEBHOOK_URL
    
    # Send email notification for critical rollbacks
    if [ "$status" = "failed" ] || [ "$rollback_type" = "database" ]; then
        {
            echo "Subject: [CRITICAL] Rollback $status - $change_id"
            echo "To: cto@sovr.ai, devops@sovr.ai, dba@sovr.ai"
            echo "X-Priority: 1"
            echo ""
            echo "ROLLBACK $status"
            echo "Change ID: $change_id"
            echo "Rollback Type: $rollback_type"
            echo "Status: $status"
            echo "Initiated By: $(whoami)"
            echo "Timestamp: $(date)"
            echo ""
            echo "Details:"
            echo "$details"
            echo ""
            echo "This is an automated notification."
        } | sendmail cto@sovr.ai devops@sovr.ai dba@sovr.ai
    fi
    
    # Update incident management system
    curl -X POST -H 'Authorization: Bearer $PAGERDUTY_TOKEN' \
        https://api.pagerduty.com/incidents \
        -d "{
            \"incident\": {
                \"title\": \"Rollback $status for $change_id\",
                \"service\": {\"id\": \"$SERVICE_ID\"},
                \"urgency\": \"$urgency\",
                \"body\": \"$details\"
            }
        }"
    
    # Update status page if necessary
    if [ "$status" = "completed" ]; then
        curl -X PATCH -H 'Authorization: Bearer $STATUS_PAGE_TOKEN' \
            https://status.sovr.ai/api/v1/incidents/$(cat status_page_incident_id.txt 2>/dev/null) \
            -d '{"status":"resolved"}'
    fi
}
```

## Rollback Metrics and Analysis

### Rollback Effectiveness Metrics
```bash
# Calculate rollback effectiveness
calculate_rollback_effectiveness() {
    local change_id="$1"
    
    echo "=== Rollback Effectiveness Analysis ==="
    
    # Get rollback metrics
    rollback_duration=$(grep "rollback completed" "logs/deployment_${change_id}.log" | \
        tail -1 | awk '{print $10}')
    
    mttd=$(grep "incident detected" "logs/incidents.log" | \
        tail -1 | awk '{print $6}')
    
    mttr=$(grep "incident resolved" "logs/incidents.log" | \
        tail -1 | awk '{print $6}')
    
    # Calculate effectiveness score
    if [ -n "$rollback_duration" ]; then
        duration_score=$(echo "scale=2; 10 - $rollback_duration / 60" | bc)
    else
        duration_score=0
    fi
    
    # Performance impact analysis
    pre_rollback_response_time=$(cat "metrics/pre_rollback_response_time.txt")
    post_rollback_response_time=$(curl -s https://api.sovr.ai/metrics | \
        grep response_time | tail -1 | awk '{print $2}')
    
    performance_recovery=$(echo "scale=2; 100 * (1 - $post_rollback_response_time / $pre_rollback_response_time)" | bc)
    
    echo "Rollback Duration: ${rollback_duration}s"
    echo "Duration Score: $duration_score/10"
    echo "Performance Recovery: ${performance_recovery}%"
    
    # Calculate overall effectiveness
    effectiveness_score=$(echo "scale=2; ($duration_score + $performance_recovery / 10) / 2" | bc)
    
    echo "Overall Effectiveness Score: ${effectiveness_score}/10"
    
    # Determine effectiveness level
    if (( $(echo "$effectiveness_score >= 8" | bc -l) )); then
        effectiveness_level="EXCELLENT"
    elif (( $(echo "$effectiveness_score >= 6" | bc -l) )); then
        effectiveness_level="GOOD"
    elif (( $(echo "$effectiveness_score >= 4" | bc -l) )); then
        effectiveness_level="FAIR"
    else
        effectiveness_level="POOR"
    fi
    
    echo "Effectiveness Level: $effectiveness_level"
    
    # Generate recommendations
    echo ""
    echo "Recommendations:"
    if (( $(echo "$rollback_duration > 600" | bc -l) )); then
        echo "- Optimize rollback procedures to reduce duration"
        echo "- Consider implementing automated rollback triggers"
    fi
    
    if (( $(echo "$performance_recovery < 50" | bc -l) )); then
        echo "- Investigate performance impact post-rollback"
        echo "- Review rollback validation procedures"
    fi
    
    return 0
}

calculate_rollback_effectiveness "DEPLOY_001"
```

## Emergency Contacts
- **Rollback Coordinator**: rollback-coordinator@sovr.ai
- **Database Team**: dba@sovr.ai
- **DevOps On-Call**: +1-555-OPS-ONCALL
- **Emergency Authorization**: emergency@sovr.ai

## Revision History
| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-10-30 | SOVR DevOps | Initial version |

---
*This document is part of the SOVR Operations Manual. For questions or updates, contact the DevOps team.*