# Deployment Strategies

## Purpose
This document outlines advanced deployment strategies for the SOVR platform, enabling safer deployments with reduced risk and improved rollback capabilities. These strategies provide different approaches to managing change while maintaining service availability.

## Scope
- Canary deployments
- Blue-green deployments
- Rolling deployments
- Feature flag deployments
- Database deployment strategies

## Deployment Strategy Selection Matrix

### Strategy Selection Criteria
| Criteria | Canary | Blue-Green | Rolling | Feature Flags |
|----------|--------|------------|---------|---------------|
| **Risk Level** | Low-Medium | High | Medium | Low |
| **Downtime** | None | Brief | None | None |
| **Rollback Speed** | Fast | Instant | Fast | Instant |
| **Cost** | Low | High | Medium | Low |
| **Complexity** | Medium | High | Low | Low |
| **Testing** | Real users | Full environment | Incremental | User controlled |

### Decision Matrix
```bash
# Select optimal deployment strategy
select_deployment_strategy() {
    local change_type="$1"
    local risk_level="$2"
    local urgency="$3"
    local budget="$4"
    
    echo "=== Deployment Strategy Selection ==="
    echo "Change Type: $change_type"
    echo "Risk Level: $risk_level"
    echo "Urgency: $urgency"
    echo "Budget: $budget"
    
    # Decision logic
    case "$risk_level:$urgency:$change_type" in
        "low:low:feature")
            strategy="canary"
            ;;
        "high:high:security")
            strategy="blue-green"
            ;;
        "medium:normal:bugfix")
            strategy="rolling"
            ;;
        "low:normal:experiment")
            strategy="feature-flags"
            ;;
        *)
            strategy="rolling"  # Default strategy
            ;;
    esac
    
    # Budget adjustment
    if [ "$budget" = "limited" ] && [ "$strategy" = "blue-green" ]; then
        strategy="canary"
        echo "Budget constraints: Switching from blue-green to canary"
    fi
    
    echo "Recommended Strategy: $strategy"
    echo "$strategy"
}

# Example usage
strategy=$(select_deployment_strategy "feature" "medium" "normal" "normal")
echo "Selected strategy: $strategy"
```

## Canary Deployment Strategy

### Overview
Canary deployments release changes to a small subset of users before rolling out to the entire user base. This allows for real-world testing with minimal risk.

### Implementation Architecture
```yaml
# canary-deployment.yml
apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: sovr-api-rollout
spec:
  replicas: 10
  strategy:
    canary:
      canaryService: sovr-api-canary
      stableService: sovr-api-stable
      steps:
      - setWeight: 10
      - pause: {duration: 30s}
      - setWeight: 20
      - pause: {duration: 60s}
      - setWeight: 50
      - pause: {duration: 120s}
      - setWeight: 100
      - pause: {duration: 300s}
      analysis:
        templates:
        - templateName: success-rate
        args:
        - name: service-name
          value: sovr-api
  selector:
    matchLabels:
      app: sovr-api
  template:
    metadata:
      labels:
        app: sovr-api
    spec:
      containers:
      - name: sovr-api
        image: sovr/api:$(IMAGE_TAG)
```

### Canary Deployment Steps
```bash
# Execute canary deployment
execute_canary_deployment() {
    local image_tag="$1"
    local canary_percentage="${2:-10}"
    
    echo "=== Canary Deployment ==="
    echo "Image: $image_tag"
    echo "Initial Canary Percentage: $canary_percentage"
    
    # Step 1: Deploy to canary environment
    echo "Step 1: Deploying to canary environment..."
    kubectl set image deployment/sovr-api canary=sovr/api:$image_tag \
        --namespace=sovr-canary
    
    # Step 2: Wait for canary deployment
    echo "Step 2: Waiting for canary deployment..."
    kubectl rollout status deployment/sovr-api-canary \
        --namespace=sovr-canary --timeout=5m
    
    # Step 3: Configure traffic splitting
    echo "Step 3: Configuring traffic splitting..."
    istioctl destination \
        --service sovr-api \
        --namespace sovr \
        --subsets canary:weight=10 \
        --subsets stable:weight=90
    
    # Step 4: Monitor canary metrics
    echo "Step 4: Monitoring canary metrics..."
    monitor_canary_metrics "$image_tag" "300"  # 5 minutes
    
    # Step 5: Gradual traffic increase
    echo "Step 5: Gradual traffic increase..."
    local traffic_levels=(20 50 80 100)
    
    for level in "${traffic_levels[@]}"; do
        echo "Increasing traffic to ${level}%..."
        
        # Update traffic weights
        istioctl destination \
            --service sovr-api \
            --namespace sovr \
            --subsets canary:weight=$level \
            --subsets stable:weight=$((100 - level))
        
        # Monitor for issues
        monitor_canary_metrics "$image_tag" "120"  # 2 minutes per level
        
        # Check for errors
        error_rate=$(get_canary_error_rate)
        if (( $(echo "$error_rate > 1" | bc -l) )); then
            echo "ERROR: Error rate $error_rate% exceeds threshold"
            rollback_canary_deployment "$image_tag"
            return 1
        fi
    done
    
    echo "Canary deployment completed successfully"
}

# Monitor canary deployment metrics
monitor_canary_metrics() {
    local image_tag="$1"
    local duration="${2:-300}"  # seconds
    
    echo "Monitoring canary for ${duration}s..."
    
    local start_time=$(date +%s)
    local end_time=$((start_time + duration))
    
    while [ $(date +%s) -lt $end_time ]; do
        # Get current metrics
        error_rate=$(get_canary_error_rate)
        response_time=$(get_canary_response_time)
        throughput=$(get_canary_throughput)
        
        echo "[$(date '+%H:%M:%S')] Error Rate: ${error_rate}%, Response Time: ${response_time}s, Throughput: $throughput rps"
        
        # Alert on issues
        if (( $(echo "$error_rate > 2" | bc -l) )); then
            echo "⚠️  High error rate detected"
        fi
        
        if (( $(echo "$response_time > 2.0" | bc -l) )); then
            echo "⚠️  High response time detected"
        fi
        
        sleep 30
    done
}

# Get canary-specific metrics
get_canary_error_rate() {
    curl -s "https://monitoring.sovr.ai/api/v1/query" \
        --data-urlencode 'query=rate(http_requests_total{version="canary",status=~"5.."}[5m]) * 100' | \
        jq -r '.data.result[0].value[1] // 0'
}

get_canary_response_time() {
    curl -s "https://monitoring.sovr.ai/api/v1/query" \
        --data-urlencode 'query=histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{version="canary"}[5m]))' | \
        jq -r '.data.result[0].value[1] // 0'
}

get_canary_throughput() {
    curl -s "https://monitoring.sovr.ai/api/v1/query" \
        --data-urlencode 'query=rate(http_requests_total{version="canary"}[5m])' | \
        jq -r '.data.result[0].value[1] // 0'
}

# Rollback canary deployment
rollback_canary_deployment() {
    local image_tag="$1"
    
    echo "Rolling back canary deployment..."
    
    # Stop canary traffic
    istioctl destination \
        --service sovr-api \
        --namespace sovr \
        --subsets canary:weight=0 \
        --subsets stable:weight=100
    
    # Remove canary deployment
    kubectl delete deployment sovr-api-canary --namespace=sovr-canary
    
    # Send notification
    send_notification "Canary deployment rolled back" \
        "Image tag: $image_tag" "warning"
    
    echo "Canary rollback completed"
}
```

### Canary Analysis Templates
```yaml
# analysis-template.yaml
apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: success-rate
spec:
  args:
  - name: service-name
  metrics:
  - name: success-rate
    interval: 30s
    count: 10
    successCondition: result[0] >= 0.95
    query: |
      1 - (
        rate(
          http_requests_total{
            job="{{args.service-name}}",
            status=~"5.."
          }[5m]
        )
        /
        rate(
          http_requests_total{
            job="{{args.service-name}}"
          }[5m]
        )
      )
```

## Blue-Green Deployment Strategy

### Overview
Blue-green deployments maintain two identical production environments. At any time, one environment serves production traffic while the other serves as staging. This enables instant rollback and comprehensive testing.

### Infrastructure Setup
```bash
# Setup blue-green environments
setup_blue_green_environments() {
    echo "=== Setting up Blue-Green Environments ==="
    
    # Create load balancers
    aws elbv2 create-load-balancer \
        --name sovr-api-blue-lb \
        --subnets $PUBLIC_SUBNETS \
        --security-groups $SECURITY_GROUPS \
        --scheme internet-facing \
        --type application \
        --ip-address-type ipv4
    
    aws elbv2 create-load-balancer \
        --name sovr-api-green-lb \
        --subnets $PUBLIC_SUBNETS \
        --security-groups $SECURITY_GROUPS \
        --scheme internet-facing \
        --type application \
        --ip-address-type ipv4
    
    # Create target groups
    aws elbv2 create-target-group \
        --name sovr-api-blue-tg \
        --protocol HTTPS \
        --port 443 \
        --vpc-id $VPC_ID \
        --target-type instance \
        --health-check-path /health \
        --health-check-protocol HTTPS
    
    aws elbv2 create-target-group \
        --name sovr-api-green-tg \
        --protocol HTTPS \
        --port 443 \
        --vpc-id $VPC_ID \
        --target-type instance \
        --health-check-path /health \
        --health-check-protocol HTTPS
    
    # Create listener rules
    BLUE_LISTENER=$(aws elbv2 create-listener \
        --load-balancer-arn $BLUE_LB_ARN \
        --protocol HTTPS \
        --port 443 \
        --certificates CertificateArn=$CERTIFICATE_ARN \
        --default-actions Type=forward,TargetGroupArn=$BLUE_TG_ARN \
        --query 'Listeners[0].ListenerArn' \
        --output text)
    
    GREEN_LISTENER=$(aws elbv2 create-listener \
        --load-balancer-arn $GREEN_LB_ARN \
        --protocol HTTPS \
        --port 443 \
        --certificates CertificateArn=$CERTIFICATE_ARN \
        --default-actions Type=forward,TargetGroupArn=$GREEN_TG_ARN \
        --query 'Listeners[0].ListenerArn' \
        --output text)
    
    echo "Blue-Green infrastructure setup completed"
}
```

### Blue-Green Deployment Process
```bash
# Execute blue-green deployment
execute_blue_green_deployment() {
    local image_tag="$1"
    local active_environment="$2"  # "blue" or "green"
    local new_environment="$3"
    
    echo "=== Blue-Green Deployment ==="
    echo "Active Environment: $active_environment"
    echo "New Environment: $new_environment"
    echo "Image: $image_tag"
    
    # Step 1: Prepare new environment
    echo "Step 1: Preparing new environment..."
    deploy_to_environment "$new_environment" "$image_tag"
    
    # Step 2: Run smoke tests
    echo "Step 2: Running smoke tests..."
    if ! run_smoke_tests "$new_environment"; then
        echo "ERROR: Smoke tests failed"
        cleanup_environment "$new_environment"
        return 1
    fi
    
    # Step 3: Performance testing
    echo "Step 3: Performance testing..."
    if ! run_performance_tests "$new_environment"; then
        echo "WARNING: Performance tests failed, continuing..."
    fi
    
    # Step 4: DNS switch
    echo "Step 4: Switching traffic to new environment..."
    switch_traffic "$active_environment" "$new_environment"
    
    # Step 5: Validation
    echo "Step 5: Validating deployment..."
    sleep 30
    if ! validate_deployment "$new_environment"; then
        echo "ERROR: Post-switch validation failed"
        rollback_blue_green "$active_environment" "$new_environment"
        return 1
    fi
    
    # Step 6: Cleanup old environment
    echo "Step 6: Cleaning up old environment..."
    cleanup_environment "$active_environment"
    
    echo "Blue-green deployment completed successfully"
}

# Deploy to specific environment
deploy_to_environment() {
    local environment="$1"
    local image_tag="$2"
    
    echo "Deploying to $environment environment..."
    
    # Update Auto Scaling Group configuration
    aws autoscaling update-auto-scaling-group \
        --auto-scaling-group-name sovr-api-${environment} \
        --launch-template LaunchTemplateName=sovr-api-${environment},Version=Latest
    
    # Scale to desired capacity
    aws autoscaling update-auto-scaling-group \
        --auto-scaling-group-name sovr-api-${environment} \
        --desired-capacity 5 \
        --min-size 3 \
        --max-size 10
    
    # Wait for instances to be ready
    aws autoscaling wait \
        --auto-scaling-group-name sovr-api-${environment} \
        --desired-capacity-reached || true
    
    echo "Deployment to $environment completed"
}

# Switch traffic between environments
switch_traffic() {
    local from_env="$1"
    local to_env="$2"
    
    echo "Switching traffic from $from_env to $to_env..."
    
    # Get new environment DNS
    NEW_LB_DNS=$(aws elbv2 describe-load-balancers \
        --load-balancer-arns $(${to_env^^}_LB_ARN) \
        --query 'LoadBalancers[0].DNSName' \
        --output text)
    
    # Update Route53
    aws route53 change-resource-record-sets \
        --hosted-zone-id $HOSTED_ZONE_ID \
        --change-batch '{
            "Changes": [{
                "Action": "UPSERT",
                "ResourceRecordSet": {
                    "Name": "api.sovr.ai",
                    "Type": "CNAME",
                    "TTL": 60,
                    "ResourceRecords": [{"Value": "'$NEW_LB_DNS'"}]
                }
            }]
        }'
    
    # Update SSL certificate
    update_ssl_certificate "$to_env"
    
    # Update monitoring labels
    update_monitoring_labels "$to_env"
    
    echo "Traffic switch completed"
}

# Validate deployment
validate_deployment() {
    local environment="$1"
    
    echo "Validating $environment deployment..."
    
    # API health check
    for i in {1..10}; do
        if curl -f -s "https://${environment}.sovr.ai/health" > /dev/null; then
            echo "✅ API health check passed"
            break
        fi
        echo "Attempt $i/10: Health check failed, retrying..."
        sleep 15
    done
    
    # Functional tests
    run_functional_tests "$environment" || return 1
    
    # Performance validation
    run_quick_performance_test "$environment" || return 1
    
    echo "Deployment validation completed successfully"
    return 0
}

# Rollback blue-green deployment
rollback_blue_green() {
    local from_env="$1"
    local to_env="$2"
    
    echo "Rolling back from $to_env to $from_env..."
    
    # Switch traffic back
    switch_traffic "$to_env" "$from_env"
    
    # Cleanup failed environment
    cleanup_environment "$to_env"
    
    # Send notification
    send_notification "Blue-green deployment rolled back" \
        "From: $to_env, To: $from_env" "error"
    
    echo "Blue-green rollback completed"
}
```

## Rolling Deployment Strategy

### Overview
Rolling deployments gradually replace instances with new versions, ensuring continuous service availability during the deployment process.

### Implementation
```bash
# Execute rolling deployment
execute_rolling_deployment() {
    local image_tag="$1"
    
    echo "=== Rolling Deployment ==="
    echo "Image: $image_tag"
    
    # Get current deployment configuration
    CURRENT_REPLICAS=$(kubectl get deployment sovr-api \
        -o jsonpath='{.spec.replicas}')
    
    echo "Current replicas: $CURRENT_REPLICAS"
    
    # Calculate rolling update parameters
    MAX_UNAVAILABLE=1
    MAX_SURGE=1
    
    # Step 1: Update deployment
    echo "Step 1: Initiating rolling update..."
    kubectl patch deployment sovr-api \
        -p '{"spec":{"template":{"spec":{"containers":[{"name":"sovr-api","image":"sovr/api:'$image_tag'"}]}}}}'
    
    # Step 2: Monitor rollout progress
    echo "Step 2: Monitoring rollout progress..."
    kubectl rollout status deployment/sovr-api \
        --timeout=15m
    
    # Step 3: Verify deployment
    echo "Step 3: Verifying deployment..."
    sleep 30
    
    if ! validate_deployment "production"; then
        echo "ERROR: Deployment validation failed"
        rollback_rolling_deployment
        return 1
    fi
    
    echo "Rolling deployment completed successfully"
}

# Rollback rolling deployment
rollback_rolling_deployment() {
    echo "Rolling back deployment..."
    
    # Rollback to previous revision
    kubectl rollout undo deployment/sovr-api
    
    # Wait for rollback completion
    kubectl rollout status deployment/sovr-api \
        --timeout=10m
    
    echo "Rollback completed"
}
```

## Feature Flag Deployment Strategy

### Implementation with LaunchDarkly
```javascript
// Feature flag configuration
const featureFlags = {
    newDashboard: {
        key: 'new-dashboard',
        variation: true,
        targets: [
            { variation: 0, rollout: { variations: [100, 0, 0] } }
        ],
        prerequisites: [],
        salt: 'feature-flag-salt'
    },
    newApi: {
        key: 'new-api-endpoint',
        variation: true,
        targets: [
            { variation: 0, rollout: { variations: [10, 90] } }
        ],
        prerequisites: [],
        salt: 'feature-flag-salt'
    }
};

// LaunchDarkly SDK integration
const ldClient = require('launchdarkly-node-server-sdk');

async function initializeFeatureFlags() {
    const client = ldClient.init(process.env.LAUNCHDARKLY_SDK_KEY);
    
    await client.waitForInitialization();
    
    // Update flags
    for (const [flagKey, flagConfig] of Object.entries(featureFlags)) {
        await client.variation(flagKey, { key: 'system' }, false);
    }
    
    return client;
}

module.exports = { initializeFeatureFlags };
```

### Gradual Feature Rollout
```bash
# Gradual feature rollout
gradual_feature_rollout() {
    local feature_name="$1"
    local initial_percentage="$2"
    local increment="${3:-10}"
    local duration="${4:-300}"  # seconds between increments
    
    echo "=== Gradual Feature Rollout ==="
    echo "Feature: $feature_name"
    echo "Initial Percentage: $initial_percentage%"
    
    local current_percentage=$initial_percentage
    
    while [ $current_percentage -le 100 ]; do
        echo "Rolling out to ${current_percentage}% of users..."
        
        # Update feature flag
        launchdarkly flag-update "$feature_name" \
            --variation "{\"rollout\": {\"variations\": [{\"variation\": 0, \"weight\": $((100 - current_percentage))}, {\"variation\": 1, \"weight\": $current_percentage}]}}"
        
        # Monitor metrics
        monitor_feature_metrics "$feature_name" "$duration"
        
        # Check for issues
        if check_feature_issues "$feature_name"; then
            echo "Issues detected, stopping rollout"
            launchdarkly flag-update "$feature_name" \
                --variation "{\"rollout\": {\"variations\": [{\"variation\": 0, \"weight\": 100}, {\"variation\": 1, \"weight\": 0}]}}"
            return 1
        fi
        
        current_percentage=$((current_percentage + increment))
        
        if [ $current_percentage -le 100 ]; then
            echo "Waiting ${duration}s before next increment..."
            sleep $duration
        fi
    done
    
    echo "Feature rollout completed"
}

monitor_feature_metrics() {
    local feature_name="$1"
    local duration="$2"
    
    local end_time=$(($(date +%s) + duration))
    
    while [ $(date +%s) -lt $end_time ]; do
        # Monitor feature-specific metrics
        usage_rate=$(get_feature_usage_rate "$feature_name")
        error_rate=$(get_feature_error_rate "$feature_name")
        performance_impact=$(get_feature_performance_impact "$feature_name")
        
        echo "[$(date '+%H:%M:%S')] Usage: ${usage_rate}%, Errors: ${error_rate}%, Performance Impact: ${performance_impact}ms"
        
        sleep 30
    done
}
```

## Database Deployment Strategies

### Schema Migration with Zero Downtime
```sql
-- Zero-downtime migration example
-- 1. Add new column (non-breaking)
ALTER TABLE users ADD COLUMN new_field VARCHAR(255) NULL;

-- 2. Backfill data
UPDATE users SET new_field = 'default_value' WHERE new_field IS NULL;

-- 3. Add NOT NULL constraint
ALTER TABLE users ALTER COLUMN new_field SET NOT NULL;

-- 4. Add index
CREATE INDEX idx_users_new_field ON users(new_field);

-- 5. Update application code to use new field
-- 6. Remove old column (after code update)
-- ALTER TABLE users DROP COLUMN old_field;
```

### Database Deployment Scripts
```bash
# Database deployment with rollback capability
execute_db_deployment() {
    local migration_file="$1"
    local backup_rollback_file="$2"
    
    echo "=== Database Deployment ==="
    echo "Migration: $migration_file"
    
    # Step 1: Create backup
    echo "Step 1: Creating pre-deployment backup..."
    BACKUP_FILE="backups/db_pre_deploy_$(date +%s).sql"
    pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME \
        --clean --create > "$BACKUP_FILE"
    
    # Step 2: Apply migration
    echo "Step 2: Applying migration..."
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME \
        --transaction-mode=immediat \
        -f "$migration_file" || {
        echo "ERROR: Migration failed"
        return 1
    }
    
    # Step 3: Verify migration
    echo "Step 3: Verifying migration..."
    verify_database_schema || {
        echo "ERROR: Schema verification failed"
        execute_db_rollback "$BACKUP_FILE"
        return 1
    }
    
    # Step 4: Update statistics
    echo "Step 4: Updating database statistics..."
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "ANALYZE;"
    
    echo "Database deployment completed successfully"
}

execute_db_rollback() {
    local backup_file="$1"
    
    echo "Rolling back database deployment..."
    
    # Restore from backup
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME \
        --clean --create < "$backup_file"
    
    echo "Database rollback completed"
}
```

## Deployment Monitoring and Analysis

### Real-time Deployment Metrics
```bash
# Monitor deployment metrics
monitor_deployment_metrics() {
    local deployment_id="$1"
    local deployment_type="$2"
    
    echo "=== Deployment Metrics Monitoring ==="
    echo "Deployment ID: $deployment_id"
    echo "Deployment Type: $deployment_type"
    
    # Create monitoring dashboard
    create_deployment_dashboard "$deployment_id"
    
    # Start real-time monitoring
    local start_time=$(date +%s)
    
    while true; do
        current_time=$(date +%s)
        elapsed=$((current_time - start_time))
        
        # Get current metrics
        error_rate=$(get_current_error_rate)
        response_time=$(get_current_response_time)
        throughput=$(get_current_throughput)
        availability=$(get_current_availability)
        
        # Update dashboard
        update_dashboard_metrics "$deployment_id" \
            "$elapsed" "$error_rate" "$response_time" "$throughput" "$availability"
        
        # Check thresholds
        if (( $(echo "$error_rate > 5" | bc -l) )); then
            send_alert "High error rate: ${error_rate}%" "warning"
        fi
        
        if (( $(echo "$response_time > 2.0" | bc -l) )); then
            send_alert "High response time: ${response_time}s" "warning"
        fi
        
        if (( $(echo "$availability < 99.9" | bc -l) )); then
            send_alert "Low availability: ${availability}%" "critical"
        fi
        
        sleep 30
    done
}

# Generate deployment report
generate_deployment_report() {
    local deployment_id="$1"
    
    echo "=== Deployment Report ==="
    
    # Collect metrics
    duration=$(get_deployment_duration "$deployment_id")
    error_rate=$(get_average_error_rate "$deployment_id")
    performance_impact=$(get_performance_impact "$deployment_id")
    rollback_triggered=$(was_rollback_triggered "$deployment_id")
    
    # Generate report
    cat > "reports/deployment_report_${deployment_id}.md" << EOF
# Deployment Report: $deployment_id

## Summary
- **Duration**: ${duration}s
- **Error Rate**: ${error_rate}%
- **Performance Impact**: ${performance_impact}ms
- **Rollback Triggered**: $rollback_triggered

## Metrics
$(cat "metrics/deployment_${deployment_id}_metrics.json")

## Timeline
$(cat "logs/deployment_${deployment_id}_timeline.log")

## Recommendations
$(generate_recommendations "$deployment_id")
EOF
    
    echo "Deployment report generated: reports/deployment_report_${deployment_id}.md"
}
```

## Deployment Best Practices

### Pre-Deployment Checklist
```bash
# Pre-deployment checklist
pre_deployment_checklist() {
    echo "=== Pre-Deployment Checklist ==="
    
    checks_passed=0
    total_checks=0
    
    # Code quality
    ((total_checks++))
    if npm run lint --quiet && npm run test --quiet; then
        echo "✅ Code quality checks passed"
        ((checks_passed++))
    else
        echo "❌ Code quality checks failed"
    fi
    
    # Security scan
    ((total_checks++))
    if npm audit --audit-level high --production; then
        echo "✅ Security scan passed"
        ((checks_passed++))
    else
        echo "❌ Security scan failed"
    fi
    
    # Database migration validation
    ((total_checks++))
    if validate_migrations; then
        echo "✅ Database migrations validated"
        ((checks_passed++))
    else
        echo "❌ Database migration validation failed"
    fi
    
    # Backup verification
    ((total_checks++))
    if verify_backup; then
        echo "✅ Backup verification passed"
        ((checks_passed++))
    else
        echo "❌ Backup verification failed"
    fi
    
    # Infrastructure readiness
    ((total_checks++))
    if check_infrastructure_readiness; then
        echo "✅ Infrastructure ready"
        ((checks_passed++))
    else
        echo "❌ Infrastructure not ready"
    fi
    
    echo ""
    echo "Checks Passed: $checks_passed/$total_checks"
    
    if [ $checks_passed -eq $total_checks ]; then
        echo "✅ All checks passed, ready for deployment"
        return 0
    else
        echo "❌ Some checks failed, deployment not recommended"
        return 1
    fi
}
```

### Post-Deployment Validation
```bash
# Post-deployment validation
post_deployment_validation() {
    local deployment_id="$1"
    
    echo "=== Post-Deployment Validation ==="
    
    # Health checks
    if ! run_health_checks; then
        echo "❌ Health checks failed"
        return 1
    fi
    echo "✅ Health checks passed"
    
    # Smoke tests
    if ! run_smoke_tests; then
        echo "❌ Smoke tests failed"
        return 1
    fi
    echo "✅ Smoke tests passed"
    
    # Performance validation
    if ! validate_performance; then
        echo "⚠️  Performance validation failed"
        return 1
    fi
    echo "✅ Performance validation passed"
    
    # Security validation
    if ! validate_security; then
        echo "❌ Security validation failed"
        return 1
    fi
    echo "✅ Security validation passed"
    
    echo "Post-deployment validation completed successfully"
    return 0
}
```

## Contact Information
- **Deployment Strategies Lead**: deployment-strategies@sovr.ai
- **DevOps Team**: devops@sovr.ai
- **Architecture Team**: architecture@sovr.ai

## Revision History
| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-10-30 | SOVR DevOps | Initial version |

---
*This document is part of the SOVR Operations Manual. For questions or updates, contact the DevOps team.*