# Deployment Procedures

## Purpose
This document provides comprehensive procedures for deploying changes to the SOVR platform and associated systems. These procedures ensure safe, consistent, and auditable deployments while minimizing system downtime and risk.

## Scope
- Application deployments
- Infrastructure changes
- Database schema modifications
- Configuration updates
- Security patches
- Service updates

## Deployment Types

### Standard Deployment
- **Frequency**: Weekly scheduled deployments
- **Risk Level**: Low to Medium
- **Approval**: Change Advisory Board (CAB) approval required
- **Rollback**: Automated rollback capability required

### Emergency Deployment
- **Frequency**: As needed for critical fixes
- **Risk Level**: High
- **Approval**: Emergency CAB approval
- **Rollback**: Immediate rollback capability required

### Hot Fix Deployment
- **Frequency**: As needed for production issues
- **Risk Level**: Critical
- **Approval**: Director-level approval
- **Rollback**: Manual rollback plan required

## Pre-Deployment Requirements

### Environment Prerequisites
```bash
# Verify deployment environment
check_deployment_environment() {
    echo "=== Environment Verification ==="
    
    # Check available disk space
    DISK_USAGE=$(df / | awk 'NR==2 {print $5}' | sed 's/%//')
    if [ $DISK_USAGE -gt 85 ]; then
        echo "ERROR: Disk usage at $DISK_USAGE%"
        exit 1
    fi
    
    # Check memory usage
    MEM_USAGE=$(free | awk 'FNR == 2 {printf "%.0f", $3*100/$2}')
    if [ $MEM_USAGE -gt 90 ]; then
        echo "ERROR: Memory usage at $MEM_USAGE%"
        exit 1
    fi
    
    # Check database connectivity
    if ! pg_isready -h $DB_HOST -p $DB_PORT; then
        echo "ERROR: Database not reachable"
        exit 1
    fi
    
    # Check load balancer status
    curl -f -s https://api.sovr.ai/health > /dev/null || {
        echo "ERROR: Load balancer health check failed"
        exit 1
    }
    
    echo "Environment verification passed"
}

check_deployment_environment
```

### Code Quality Gates
```bash
# Pre-deployment code quality checks
run_quality_checks() {
    echo "=== Running Quality Gates ==="
    
    # Unit tests
    npm test --coverage --passWithNoTests || {
        echo "ERROR: Unit tests failed"
        exit 1
    }
    
    # Integration tests
    npm run test:integration || {
        echo "ERROR: Integration tests failed"
        exit 1
    }
    
    # Security scanning
    npm audit --audit-level high || {
        echo "ERROR: Security vulnerabilities found"
        exit 1
    }
    
    # Code quality
    npm run lint || {
        echo "ERROR: Linting failed"
        exit 1
    }
    
    # Performance tests
    npm run test:performance || {
        echo "WARNING: Performance tests below threshold"
        echo "Continue deployment? (y/N)"
        read -r response
        if [[ ! "$response" =~ ^[Yy]$ ]]; then
            exit 1
        fi
    }
    
    echo "All quality gates passed"
}

run_quality_checks
```

### Database Migration Verification
```sql
-- Pre-deployment database checks
BEGIN;

-- Check for pending migrations
SELECT schemaname, tablename, hasindexes, hasrules, hastriggers
FROM pg_tables
WHERE schemaname NOT IN ('information_schema', 'pg_catalog')
ORDER BY schemaname, tablename;

-- Check database size
SELECT 
    pg_size_pretty(pg_database_size(current_database())) as db_size;

-- Verify replication lag
SELECT 
    application_name,
    client_addr,
    state,
    sync_state,
    replay_lag
FROM pg_stat_replication;

COMMIT;
```

## Deployment Workflow

### Phase 1: Preparation (T-30 minutes)
1. **Environment Backup**
```bash
create_deployment_backup() {
    local deployment_id="$1"
    local timestamp=$(date +%Y%m%d_%H%M%S)
    
    echo "Creating deployment backup..."
    
    # Database backup
    pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME \
        --clean --create \
        > "backups/db_backup_${deployment_id}_${timestamp}.sql"
    
    # Configuration backup
    tar -czf "backups/config_backup_${deployment_id}_${timestamp}.tar.gz" \
        /etc/sovr/ \
        /var/www/sovr/config/
    
    # Application backup
    tar -czf "backups/app_backup_${deployment_id}_${timestamp}.tar.gz" \
        /var/www/sovr/current/
    
    echo "Backup completed: $deployment_id-$timestamp"
}

create_deployment_backup "DEPLOY_001"
```

2. **Health Check Baseline**
```bash
capture_baseline_metrics() {
    echo "Capturing baseline metrics..."
    
    # API response times
    curl -w "@curl-format.txt" -o /dev/null -s \
        https://api.sovr.ai/health
    
    # Database performance
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "
        SELECT 
            datname,
            numbackends,
            xact_commit,
            xact_rollback,
            blks_read,
            blks_hit,
            tup_returned,
            tup_fetched
        FROM pg_stat_database 
        WHERE datname = '$DB_NAME';
    " > "metrics/baseline_db_$(date +%s).txt"
    
    # System resources
    top -b -n 1 > "metrics/baseline_system_$(date +%s).txt"
    
    echo "Baseline metrics captured"
}

capture_baseline_metrics
```

### Phase 2: Staging Deployment
1. **Deploy to Staging**
```bash
deploy_to_staging() {
    echo "=== Staging Deployment ==="
    
    # Switch to staging environment
    export ENVIRONMENT=staging
    export CONFIG_FILE="/etc/sovr/staging.conf"
    
    # Pull latest code
    git fetch origin
    git checkout $DEPLOYMENT_BRANCH
    git pull origin $DEPLOYMENT_BRANCH
    
    # Install dependencies
    npm ci --production
    
    # Run database migrations
    npm run migrate:up
    
    # Build application
    npm run build:production
    
    # Start services
    pm2 start ecosystem.config.js --env staging
    
    # Health check
    sleep 30
    curl -f https://staging.sovr.ai/health || {
        echo "ERROR: Staging health check failed"
        exit 1
    }
    
    echo "Staging deployment successful"
}

deploy_to_staging
```

2. **Staging Verification**
```bash
verify_staging_deployment() {
    echo "=== Staging Verification ==="
    
    # Run staging tests
    npm run test:staging
    
    # Performance validation
    npm run test:performance:staging
    
    # Security scan
    npm run security:scan
    
    # User acceptance testing
    echo "Please perform UAT in staging environment"
    echo "Press Enter when UAT is complete..."
    read -r
    
    echo "Staging verification complete"
}

verify_staging_deployment
```

### Phase 3: Production Deployment
1. **Pre-Production Checklist**
```bash
pre_production_checks() {
    echo "=== Pre-Production Checks ==="
    
    # Verify staging is healthy
    curl -f https://staging.sovr.ai/health || {
        echo "ERROR: Staging not healthy"
        exit 1
    }
    
    # Verify no active alerts
    curl -H "Authorization: Bearer $PAGERDUTY_TOKEN" \
        https://api.pagerduty.com/incidents?statuses[]=triggered | \
        jq '.incidents | length' | grep -q '^0$' || {
        echo "ERROR: Active PagerDuty incidents found"
        exit 1
    }
    
    # Verify load balancer capacity
    aws elbv2 describe-target-health \
        --target-group-arn $TARGET_GROUP_ARN | \
        jq '.TargetHealthObservations' | grep -q '"State": "healthy"' || {
        echo "ERROR: Target health check failed"
        exit 1
    }
    
    # Verify monitoring systems
    curl -f https://monitoring.sovr.ai/api/v1/query?query=up | \
        jq '.data.result[0].value[1]' | grep -q '"1"' || {
        echo "ERROR: Monitoring systems not operational"
        exit 1
    }
    
    echo "All pre-production checks passed"
}

pre_production_checks
```

2. **Production Deployment**
```bash
deploy_to_production() {
    echo "=== Production Deployment ==="
    DEPLOYMENT_START=$(date +%s)
    
    # Switch to maintenance mode
    kubectl patch configmap app-config -p \
        '{"data":{"maintenance_mode":"true"}}' || \
        aws ssm put-parameter --name /sovr/maintenance_mode \
            --value "true" --type String
    
    # Wait for existing requests to complete
    echo "Waiting for active connections to close..."
    sleep 60
    
    # Deploy new version
    kubectl set image deployment/api api=$NEW_IMAGE_TAG
    kubectl set image deployment/worker worker=$NEW_IMAGE_TAG
    
    # Monitor rollout
    kubectl rollout status deployment/api --timeout=10m
    kubectl rollout status deployment/worker --timeout=10m
    
    # Run database migrations (if any)
    if [ -n "$MIGRATION_SCRIPT" ]; then
        echo "Running database migrations..."
        kubectl exec -n sovr deployment/api -- \
            npm run migrate:up:production
    fi
    
    # Clear caches
    kubectl exec -n sovr deployment/api -- \
        npm run cache:clear
    
    # Disable maintenance mode
    kubectl patch configmap app-config -p \
        '{"data":{"maintenance_mode":"false"}}'
    
    DEPLOYMENT_END=$(date +%s)
    DEPLOYMENT_DURATION=$((DEPLOYMENT_END - DEPLOYMENT_START))
    
    echo "Production deployment completed in ${DEPLOYMENT_DURATION}s"
}

deploy_to_production
```

### Phase 4: Post-Deployment Validation
1. **Health Check Validation**
```bash
post_deployment_validation() {
    echo "=== Post-Deployment Validation ==="
    
    # Wait for services to stabilize
    echo "Waiting for service stabilization..."
    sleep 120
    
    # Check API health
    for i in {1..10}; do
        response=$(curl -w "%{http_code}" -s -o /dev/null \
            https://api.sovr.ai/health)
        if [ "$response" = "200" ]; then
            echo "API health check passed"
            break
        fi
        echo "Attempt $i/10: API health check failed, retrying..."
        sleep 30
    done
    
    # Check database connectivity
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c \
        "SELECT 1;" || {
        echo "ERROR: Database connectivity check failed"
        exit 1
    }
    
    # Check critical endpoints
    endpoints=(
        "https://api.sovr.ai/health"
        "https://api.sovr.ai/v1/status"
        "https://api.sovr.ai/v1/metrics"
    )
    
    for endpoint in "${endpoints[@]}"; do
        status=$(curl -w "%{http_code}" -s -o /dev/null "$endpoint")
        if [ "$status" != "200" ]; then
            echo "ERROR: Endpoint $endpoint returned $status"
            exit 1
        fi
        echo "Endpoint check passed: $endpoint"
    done
    
    echo "Post-deployment validation complete"
}

post_deployment_validation
```

2. **Performance Validation**
```bash
validate_performance() {
    echo "=== Performance Validation ==="
    
    # Run smoke tests
    npm run test:smoke
    
    # Check response times
    response_time=$(curl -w "%{time_total}" -s -o /dev/null \
        https://api.sovr.ai/health)
    
    # Check error rates
    error_rate=$(curl -s https://api.sovr.ai/metrics | \
        grep http_requests_total | \
        awk '{error_rate = $5 / $4 * 100} END {print error_rate}')
    
    if (( $(echo "$response_time > 0.5" | bc -l) )); then
        echo "WARNING: Response time ${response_time}s exceeds threshold"
    fi
    
    if (( $(echo "$error_rate > 1" | bc -l) )); then
        echo "ERROR: Error rate ${error_rate}% exceeds threshold"
        exit 1
    fi
    
    echo "Performance validation complete"
}

validate_performance
```

## Automated Deployment Scripts

### Full Deployment Pipeline
```bash
#!/bin/bash
# deploy-production.sh

set -e

# Configuration
DEPLOYMENT_ID="DEPLOY_$(date +%Y%m%d_%H%M%S)"
BRANCH="${1:-main}"
ENVIRONMENT="production"

# Logging
exec > >(tee -a "logs/deployment_${DEPLOYMENT_ID}.log")
exec 2> >(tee -a "logs/deployment_${DEPLOYMENT_ID}.log" >&2)

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

error_exit() {
    log "ERROR: $1"
    log "DEPLOYMENT FAILED: $DEPLOYMENT_ID"
    exit 1
}

# Pre-deployment checks
log "Starting deployment: $DEPLOYMENT_ID"
log "Branch: $BRANCH"
log "Environment: $ENVIRONMENT"

# Quality gates
log "Running quality gates..."
npm ci --quiet || error_exit "Failed to install dependencies"
npm test --quiet || error_exit "Tests failed"
npm run lint --quiet || error_exit "Linting failed"

# Security scan
log "Running security scan..."
npm audit --audit-level high --production || error_exit "Security vulnerabilities found"

# Create backup
log "Creating pre-deployment backup..."
pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME \
    --clean --create \
    > "backups/pre_deploy_${DEPLOYMENT_ID}.sql" || error_exit "Database backup failed"

# Deploy to staging
log "Deploying to staging..."
git fetch origin
git checkout $BRANCH || error_exit "Failed to checkout branch"
git pull origin $BRANCH || error_exit "Failed to pull latest changes"
npm run build:staging || error_exit "Staging build failed"

# Deploy to production
log "Deploying to production..."
./scripts/deploy-to-production.sh $DEPLOYMENT_ID || error_exit "Production deployment failed"

# Post-deployment validation
log "Validating deployment..."
./scripts/validate-deployment.sh || error_exit "Deployment validation failed"

# Update monitoring
log "Updating monitoring dashboards..."
./scripts/update-dashboards.sh $DEPLOYMENT_ID

# Notify stakeholders
log "Sending deployment notifications..."
./scripts/notify-deployment.sh $DEPLOYMENT_ID success

log "Deployment completed successfully: $DEPLOYMENT_ID"
```

### Continuous Deployment Pipeline
```yaml
# .github/workflows/deploy.yml
name: Deploy to Production

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Setup Node.js
      uses: actions/setup-node@v3
      with:
        node-version: '18'
        cache: 'npm'
    
    - name: Install dependencies
      run: npm ci
    
    - name: Run tests
      run: npm test
    
    - name: Run security audit
      run: npm audit --audit-level high
    
    - name: Build application
      run: npm run build:production
    
    - name: Deploy to staging
      run: ./scripts/deploy-staging.sh
      
    - name: Run integration tests
      run: npm run test:integration
      
    - name: Deploy to production
      if: success()
      run: ./scripts/deploy-production.sh
      
    - name: Validate deployment
      if: success()
      run: ./scripts/validate-deployment.sh
      
    - name: Rollback on failure
      if: failure()
      run: ./scripts/rollback.sh
```

## Deployment Monitoring

### Key Metrics to Monitor
```bash
deployment_metrics_check() {
    echo "=== Deployment Metrics Check ==="
    
    # Deployment duration
    DEPLOY_DURATION=$(aws logs filter-log-events \
        --log-group-name /sovr/deployments \
        --filter-pattern "Deployment completed" \
        --start-time $(date -d '1 hour ago' +%s)000 | \
        jq '.events[0].timestamp')
    
    # Error rate
    ERROR_RATE=$(curl -s https://monitoring.sovr.ai/api/v1/query \
        --data-urlencode 'query=rate(http_requests_total{job="api"}[5m])' | \
        jq '.data.result[0].value[1]' | cut -d'.' -f1)
    
    # Response time
    RESPONSE_TIME=$(curl -w "%{time_total}" -s -o /dev/null \
        https://api.sovr.ai/health)
    
    # Database connections
    DB_CONNECTIONS=$(psql -h $DB_HOST -U $DB_USER -d $DB_NAME -t \
        -c "SELECT count(*) FROM pg_stat_activity WHERE state = 'active';")
    
    echo "Deployment Duration: ${DEPLOY_DURATION}s"
    echo "Error Rate: ${ERROR_RATE}%"
    echo "Response Time: ${RESPONSE_TIME}s"
    echo "Active DB Connections: ${DB_CONNECTIONS}"
    
    # Check thresholds
    if [ "$ERROR_RATE" -gt 1 ]; then
        echo "WARNING: Error rate exceeds threshold"
        return 1
    fi
    
    if (( $(echo "$RESPONSE_TIME > 0.5" | bc -l) )); then
        echo "WARNING: Response time exceeds threshold"
        return 1
    fi
    
    return 0
}

deployment_metrics_check
```

### Deployment Alerts
```yaml
# alerts/deployment-alerts.yml
groups:
- name: deployment_alerts
  rules:
  - alert: DeploymentFailed
    expr: deployment_status == 0
    for: 0m
    labels:
      severity: critical
    annotations:
      summary: "Deployment {{ $labels.deployment_id }} failed"
      description: "Deployment {{ $labels.deployment_id }} to {{ $labels.environment }} failed"
      
  - alert: DeploymentDurationHigh
    expr: deployment_duration_seconds > 1800
    for: 5m
    labels:
      severity: warning
    annotations:
      summary: "Deployment taking longer than expected"
      description: "Deployment {{ $labels.deployment_id }} has been running for more than 30 minutes"
      
  - alert: PostDeploymentErrors
    expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.01
    for: 10m
    labels:
      severity: warning
    annotations:
      summary: "High error rate after deployment"
      description: "Error rate is {{ $value }}% after deployment"
```

## Communication Procedures

### Deployment Notifications
```bash
send_deployment_notification() {
    local status="$1"
    local deployment_id="$2"
    local details="$3"
    
    # Slack notification
    curl -X POST -H 'Content-type: application/json' \
        --data "{
            \"text\": \"Deployment $status\",
            \"attachments\": [{
                \"color\": \"$([ '$status' = 'success' ] && echo 'good' || echo 'danger')\",
                \"fields\": [{
                    \"title\": \"Deployment ID\",
                    \"value\": \"$deployment_id\",
                    \"short\": true
                }, {
                    \"title\": \"Environment\",
                    \"value\": \"Production\",
                    \"short\": true
                }, {
                    \"title\": \"Details\",
                    \"value\": \"$details\",
                    \"short\": false
                }]
            }]
        }" \
        $SLACK_WEBHOOK_URL
    
    # Email notification
    {
        echo "Subject: [SOVR] Deployment $status"
        echo "To: $DEVOPS_TEAM_EMAIL"
        echo ""
        echo "Deployment: $deployment_id"
        echo "Environment: Production"
        echo "Status: $status"
        echo "Details: $details"
        echo "Timestamp: $(date)"
    } | sendmail $DEVOPS_TEAM_EMAIL
}

send_deployment_notification "started" "DEPLOY_001" "Starting weekly deployment"
```

## Rollback Procedures
Detailed rollback procedures are documented in [rollback-procedures.md](./rollback-procedures.md)

## Change Approval Process
Detailed change approval process is documented in [change-approval.md](./change-approval.md)

## Contact Information
- **Deployment Coordinator**: devops@sovr.ai
- **On-Call Engineer**: +1-555-OPS-TEAM
- **Database Team**: dba@sovr.ai
- **Security Team**: security@sovr.ai

## Revision History
| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-10-30 | SOVR DevOps | Initial version |

---
*This document is part of the SOVR Operations Manual. For questions or updates, contact the DevOps team.*