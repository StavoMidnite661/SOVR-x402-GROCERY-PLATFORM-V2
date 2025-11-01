# Monitoring Threshold Configuration and Tuning

## 📋 Overview

This document provides comprehensive guidance for configuring and tuning monitoring thresholds across all systems in the SOVR platform. It includes threshold definitions, alert rules, tuning procedures, and optimization strategies to ensure effective monitoring while minimizing false positives.

## 🎯 Purpose

- Establish appropriate monitoring thresholds for all system components
- Minimize false positive alerts while maintaining high sensitivity
- Optimize alert routing and escalation procedures
- Ensure monitoring effectiveness and coverage
- Support proactive incident prevention
- Enable data-driven threshold optimization
- Maintain operational excellence standards

## 🔍 Scope

**Systems Covered:**
- **Application Layer**: API Gateway, microservices, load balancers
- **Database Layer**: PostgreSQL, Redis, connection pools
- **Infrastructure Layer**: Servers, containers, storage, networks
- **External Dependencies**: Third-party APIs, CDN, payment gateways
- **Business Metrics**: Transaction volumes, user activity, financial metrics
- **Security Monitoring**: Access logs, security events, compliance metrics

## 📊 Threshold Configuration Framework

### Threshold Classification

#### 1. Performance Thresholds
```yaml
# performance-thresholds.yaml
api_performance:
  response_time:
    warning: 300ms
    critical: 500ms
    target_sla: 95th percentile < 500ms
    
  throughput:
    warning: 800 req/s
    critical: 500 req/s
    target_sla: > 1000 req/s
    
  error_rate:
    warning: 0.5%
    critical: 1.0%
    target_sla: < 0.1%

database_performance:
  query_response_time:
    warning: 50ms
    critical: 100ms
    target_sla: 95th percentile < 100ms
    
  connection_utilization:
    warning: 70%
    critical: 85%
    target_sla: < 80%
    
  replication_lag:
    warning: 5s
    critical: 10s
    target_sla: < 5s
```

#### 2. Infrastructure Thresholds
```yaml
# infrastructure-thresholds.yaml
compute_resources:
  cpu_utilization:
    warning: 70%
    critical: 85%
    target_sla: < 70%
    
  memory_utilization:
    warning: 75%
    critical: 90%
    target_sla: < 80%
    
  disk_utilization:
    warning: 80%
    critical: 90%
    target_sla: < 85%
    
  disk_io:
    warning: 80% of max IOPS
    critical: 95% of max IOPS

network_performance:
  latency:
    warning: 50ms
    critical: 100ms
    target_sla: < 50ms
    
  packet_loss:
    warning: 0.1%
    critical: 1.0%
    target_sla: < 0.01%
    
  bandwidth_utilization:
    warning: 70%
    critical: 90%
```

#### 3. Business Metric Thresholds
```yaml
# business-metrics-thresholds.yaml
transaction_metrics:
  volume_decline:
    warning: 20% below normal
    critical: 50% below normal
    
  success_rate:
    warning: 98%
    critical: 95%
    target_sla: > 99%
    
  processing_delay:
    warning: 5 minutes
    critical: 15 minutes

user_metrics:
  login_failure_rate:
    warning: 5%
    critical: 10%
    
  session_duration:
    warning: < 2 minutes (average)
    critical: < 1 minute (average)
    
  user_activity_decline:
    warning: 30% below baseline
    critical: 50% below baseline
```

## ⚙️ Prometheus Alert Rules Configuration

### 1. Application Performance Alerts
```yaml
# prometheus-alerts.yml
groups:
  - name: application_performance
    rules:
      # API Response Time Alerts
      - alert: HighAPIResponseTimeP95
        expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 500
        for: 2m
        labels:
          severity: warning
          component: api-gateway
          team: engineering
        annotations:
          summary: "High API response time detected"
          description: "95th percentile response time is {{ $value }}ms for {{ $labels.service }}"
          runbook_url: "https://docs.sovr.com/runbooks/api-performance"
          
      - alert: CriticalAPIResponseTimeP95
        expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 1000
        for: 30s
        labels:
          severity: critical
          component: api-gateway
          team: engineering
        annotations:
          summary: "Critical API response time"
          description: "95th percentile response time is {{ $value }}ms - immediate action required"
          
      # API Error Rate Alerts
      - alert: HighAPIErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) > 0.01
        for: 1m
        labels:
          severity: warning
          component: api-gateway
        annotations:
          summary: "High API error rate detected"
          description: "Error rate is {{ $value | humanizePercentage }} for {{ $labels.service }}"
          
      - alert: CriticalAPIErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) > 0.05
        for: 30s
        labels:
          severity: critical
          component: api-gateway
        annotations:
          summary: "Critical API error rate"
          description: "Error rate is {{ $value | humanizePercentage }} - immediate investigation required"
          
      # API Availability Alerts
      - alert: APIUnavailable
        expr: up{job="api-gateway"} == 0
        for: 30s
        labels:
          severity: critical
          component: api-gateway
        annotations:
          summary: "API Gateway is unavailable"
          description: "API Gateway has been down for more than 30 seconds"
```

### 2. Database Performance Alerts
```yaml
# database-alerts.yml
groups:
  - name: database_performance
    rules:
      # Database Connection Alerts
      - alert: DatabaseHighConnectionCount
        expr: pg_stat_database_numbackends / pg_settings_max_connections * 100 > 80
        for: 2m
        labels:
          severity: warning
          component: database
          team: database
        annotations:
          summary: "High database connection count"
          description: "Database is using {{ $value }}% of available connections"
          
      - alert: DatabaseConnectionExhaustion
        expr: pg_stat_database_numbackends / pg_settings_max_connections * 100 > 95
        for: 30s
        labels:
          severity: critical
          component: database
          team: database
        annotations:
          summary: "Database connection exhaustion imminent"
          description: "Database connections at {{ $value }}% - immediate action required"
          
      # Database Performance Alerts
      - alert: DatabaseSlowQueries
        expr: rate(pg_stat_statements_mean_time_sum[5m]) / rate(pg_stat_statements_calls_sum[5m]) > 100
        for: 2m
        labels:
          severity: warning
          component: database
          team: database
        annotations:
          summary: "Database slow queries detected"
          description: "Average query time is {{ $value }}ms"
          
      - alert: DatabaseLongRunningQueries
        expr: rate(pg_stat_activity_query_duration_seconds_sum[5m]) / rate(pg_stat_activity_query_duration_seconds_count[5m]) > 300
        for: 1m
        labels:
          severity: critical
          component: database
          team: database
        annotations:
          summary: "Database long-running queries"
          description: "Query execution time average is {{ $value }}s"
          
      # Replication Lag Alerts
      - alert: DatabaseReplicationLag
        expr: pg_replication_lag_seconds > 5
        for: 1m
        labels:
          severity: warning
          component: database
          team: database
        annotations:
          summary: "Database replication lag detected"
          description: "Replication lag is {{ $value }}s"
          
      - alert: DatabaseReplicationFailure
        expr: pg_replication_lag_seconds > 30
        for: 30s
        labels:
          severity: critical
          component: database
          team: database
        annotations:
          summary: "Database replication failure"
          description: "Replication lag is {{ $value }}s - replica may be out of sync"
```

### 3. Infrastructure Alerts
```yaml
# infrastructure-alerts.yml
groups:
  - name: infrastructure
    rules:
      # CPU Utilization Alerts
      - alert: HighCPUUtilization
        expr: 100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100) > 80
        for: 5m
        labels:
          severity: warning
          component: infrastructure
          team: operations
        annotations:
          summary: "High CPU utilization"
          description: "CPU usage is {{ $value }}% on {{ $labels.instance }}"
          
      - alert: CriticalCPUUtilization
        expr: 100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100) > 90
        for: 1m
        labels:
          severity: critical
          component: infrastructure
          team: operations
        annotations:
          summary: "Critical CPU utilization"
          description: "CPU usage is {{ $value }}% on {{ $labels.instance }} - immediate action required"
          
      # Memory Utilization Alerts
      - alert: HighMemoryUtilization
        expr: (1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100 > 85
        for: 5m
        labels:
          severity: warning
          component: infrastructure
          team: operations
        annotations:
          summary: "High memory utilization"
          description: "Memory usage is {{ $value }}% on {{ $labels.instance }}"
          
      - alert: CriticalMemoryUtilization
        expr: (1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100 > 95
        for: 1m
        labels:
          severity: critical
          component: infrastructure
          team: operations
        annotations:
          summary: "Critical memory utilization"
          description: "Memory usage is {{ $value }}% on {{ $labels.instance }}"
          
      # Disk Space Alerts
      - alert: HighDiskUtilization
        expr: (1 - (node_filesystem_avail_bytes{fstype!="tmpfs"} / node_filesystem_size_bytes{fstype!="tmpfs"})) * 100 > 85
        for: 5m
        labels:
          severity: warning
          component: infrastructure
          team: operations
        annotations:
          summary: "High disk utilization"
          description: "Disk usage is {{ $value }}% on {{ $labels.instance }}:{{ $labels.mountpoint }}"
          
      - alert: CriticalDiskUtilization
        expr: (1 - (node_filesystem_avail_bytes{fstype!="tmpfs"} / node_filesystem_size_bytes{fstype!="tmpfs"})) * 100 > 95
        for: 1m
        labels:
          severity: critical
          component: infrastructure
          team: operations
        annotations:
          summary: "Critical disk utilization"
          description: "Disk usage is {{ $value }}% on {{ $labels.instance }}:{{ $labels.mountpoint }}"
          
      # Pod/Container Alerts
      - alert: PodCrashLooping
        expr: rate(kube_pod_container_status_restarts_total[15m]) * 60 * 15 > 0
        for: 5m
        labels:
          severity: warning
          component: kubernetes
          team: operations
        annotations:
          summary: "Pod crash looping"
          description: "Pod {{ $labels.pod }} in namespace {{ $labels.namespace }} is crash looping"
          
      - alert: PodNotReady
        expr: kube_pod_status_ready == 0
        for: 5m
        labels:
          severity: warning
          component: kubernetes
          team: operations
        annotations:
          summary: "Pod not ready"
          description: "Pod {{ $labels.pod }} in namespace {{ $labels.namespace }} has been not ready for 5 minutes"
```

### 4. Business Metric Alerts
```yaml
# business-metrics-alerts.yml
groups:
  - name: business_metrics
    rules:
      # Transaction Volume Alerts
      - alert: TransactionVolumeDecline
        expr: rate(transaction_volume_total[1h]) < (rate(transaction_volume_total[24h] offset 24h) * 0.8)
        for: 15m
        labels:
          severity: warning
          component: business
          team: operations
        annotations:
          summary: "Transaction volume decline detected"
          description: "Transaction volume is 20% below normal baseline"
          
      - alert: TransactionProcessingDelay
        expr: avg(transaction_processing_duration_seconds) > 300
        for: 5m
        labels:
          severity: critical
          component: business
          team: operations
        annotations:
          summary: "Transaction processing delay"
          description: "Average transaction processing time is {{ $value }}s"
          
      # User Activity Alerts
      - alert: UserLoginFailureSpike
        expr: rate(user_login_failures_total[5m]) > (rate(user_login_failures_total[1h] offset 1h) * 2)
        for: 2m
        labels:
          severity: warning
          component: business
          team: operations
        annotations:
          summary: "User login failure spike"
          description: "Login failure rate is significantly above normal"
          
      - alert: ActiveUserDecline
        expr: rate(active_users_total[1h]) < (rate(active_users_total[24h] offset 24h) * 0.7)
        for: 30m
        labels:
          severity: critical
          component: business
          team: operations
        annotations:
          summary: "Active user decline"
          description: "Active user count is 30% below normal baseline"
```

## 🎯 Alert Routing and Escalation

### AlertManager Configuration
```yaml
# alertmanager-config.yml
global:
  smtp_smarthost: 'smtp.company.com:587'
  smtp_from: 'alerts@sovr.com'

route:
  group_by: ['alertname', 'cluster', 'service']
  group_wait: 10s
  group_interval: 10s
  repeat_interval: 1h
  receiver: 'default-receiver'
  routes:
    # Critical alerts - immediate escalation
    - match:
        severity: critical
      receiver: 'critical-alerts'
      group_wait: 5s
      repeat_interval: 5m
      
    # Warning alerts - standard routing
    - match:
        severity: warning
      receiver: 'warning-alerts'
      group_wait: 30s
      repeat_interval: 2h
      
    # Component-specific routing
    - match:
        component: database
      receiver: 'database-team'
      
    - match:
        component: api-gateway
      receiver: 'engineering-team'
      
    - match:
        component: infrastructure
      receiver: 'operations-team'

receivers:
  - name: 'default-receiver'
    email_configs:
      - to: 'operations@sovr.com'
        subject: '[{{ .GroupLabels.severity | upper }}] {{ .GroupLabels.alertname }}'
        body: |
          {{ range .Alerts }}
          Alert: {{ .Annotations.summary }}
          Description: {{ .Annotations.description }}
          Instance: {{ .Labels.instance }}
          Time: {{ .StartsAt }}
          {{ end }}

  - name: 'critical-alerts'
    slack_configs:
      - api_url: 'https://hooks.slack.com/services/YOUR/SLACK/WEBHOOK'
        channel: '#critical-alerts'
        title: 'CRITICAL ALERT'
        text: '{{ range .Alerts }}{{ .Annotations.summary }}{{ end }}'
    pagerduty_configs:
      - routing_key: 'YOUR_PAGERDUTY_INTEGRATION_KEY'
    email_configs:
      - to: 'oncall@sovr.com,engineering-leads@sovr.com'
        subject: 'CRITICAL: {{ .GroupLabels.alertname }}'

  - name: 'warning-alerts'
    slack_configs:
      - api_url: 'https://hooks.slack.com/services/YOUR/SLACK/WEBHOOK'
        channel: '#operations'
        title: 'Warning Alert'
        text: '{{ range .Alerts }}{{ .Annotations.summary }}{{ end }}'

  - name: 'database-team'
    email_configs:
      - to: 'database-team@sovr.com'
        subject: 'Database Alert: {{ .GroupLabels.alertname }}'

  - name: 'engineering-team'
    email_configs:
      - to: 'engineering-team@sovr.com'
        subject: 'Engineering Alert: {{ .GroupLabels.alertname }}'

  - name: 'operations-team'
    email_configs:
      - to: 'operations-team@sovr.com'
        subject: 'Operations Alert: {{ .GroupLabels.alertname }}'

inhibit_rules:
  # Inhibit warning alerts if critical alert is firing
  - source_match:
      severity: 'critical'
    target_match:
      severity: 'warning'
    equal: ['alertname', 'cluster', 'service']
```

## 🔧 Threshold Tuning Procedures

### 1. Initial Threshold Setting

#### Baseline Establishment
```bash
#!/bin/bash
# establish-baseline.sh

echo "=== Establishing Performance Baselines ==="

# Collect 7 days of baseline data
for day in {1..7}; do
    echo "Collecting data for day $day..."
    
    # API performance baseline
    curl -s http://localhost:8080/metrics | \
      grep "http_request_duration_seconds" | \
      awk '{sum+=$2; count++} END {print "Day", day, "P95:", sum/count}' >> /tmp/api-baseline.txt
    
    # Database performance baseline
    psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "
      SELECT 
        'Day $day' as day,
        AVG(mean_time) as avg_query_time,
        STDDEV(mean_time) as query_time_stddev
      FROM pg_stat_statements 
      WHERE calls > 100
    " >> /tmp/db-baseline.txt
    
    # Infrastructure baseline
    top -bn1 | grep "Cpu(s)" | awk '{print "Day", day, "CPU:", $2}' >> /tmp/infra-baseline.txt
    
    sleep 86400  # Wait 24 hours
done

# Calculate thresholds
echo "=== Calculating Thresholds ==="

# Calculate P95 + 1.5 * stddev for warning
# Calculate P95 + 3 * stddev for critical
```

#### Statistical Threshold Calculation
```python
#!/usr/bin/env python3
# threshold-calculator.py

import pandas as pd
import numpy as np
from scipy import stats
import json

class ThresholdCalculator:
    def __init__(self, baseline_data):
        self.data = baseline_data
    
    def calculate_thresholds(self, metric_name):
        """Calculate statistical thresholds based on baseline data"""
        values = self.data[metric_name].dropna()
        
        if len(values) < 30:  # Need sufficient data
            print(f"Insufficient data for {metric_name}")
            return None
        
        # Calculate statistical measures
        mean = values.mean()
        std = values.std()
        p95 = values.quantile(0.95)
        p99 = values.quantile(0.99)
        
        # Calculate thresholds
        thresholds = {
            'metric': metric_name,
            'baseline_stats': {
                'mean': float(mean),
                'std': float(std),
                'p95': float(p95),
                'p99': float(p99),
                'sample_size': len(values)
            },
            'recommended_thresholds': {
                'warning': float(p95 + 1.5 * std),
                'critical': float(p95 + 3 * std),
                'statistical_warning': float(mean + 2 * std),
                'statistical_critical': float(mean + 3 * std)
            },
            'recommended_durations': {
                'warning_duration': '2m',
                'critical_duration': '30s'
            }
        }
        
        return thresholds
    
    def validate_thresholds(self, thresholds, validation_data):
        """Validate thresholds against new data"""
        validation_results = []
        
        for threshold in thresholds:
            metric = threshold['metric']
            warning_threshold = threshold['recommended_thresholds']['warning']
            critical_threshold = threshold['recommended_thresholds']['critical']
            
            if metric in validation_data:
                values = validation_data[metric]
                
                # Calculate false positive rate
                warning_violations = (values > warning_threshold).sum()
                critical_violations = (values > critical_threshold).sum()
                
                total_observations = len(values)
                
                validation_results.append({
                    'metric': metric,
                    'warning_false_positive_rate': warning_violations / total_observations,
                    'critical_false_positive_rate': critical_violations / total_observations,
                    'validation_sample_size': total_observations
                })
        
        return validation_results

# Usage example
def calculate_all_thresholds():
    # Load baseline data
    baseline_data = pd.read_csv('/tmp/baseline-data.csv')
    
    calculator = ThresholdCalculator(baseline_data)
    
    # Calculate thresholds for all metrics
    metrics = ['api_response_time', 'cpu_usage', 'memory_usage', 'db_query_time']
    thresholds = []
    
    for metric in metrics:
        threshold = calculator.calculate_thresholds(metric)
        if threshold:
            thresholds.append(threshold)
    
    # Save thresholds
    with open('/tmp/calculated-thresholds.json', 'w') as f:
        json.dump(thresholds, f, indent=2)
    
    print("Threshold calculation completed")
    return thresholds
```

### 2. Threshold Validation and Tuning

#### Threshold Testing Framework
```bash
#!/bin/bash
# threshold-validation.sh

TEST_DATA_FILE=$1
THRESHOLD_CONFIG=$2

echo "=== Validating Thresholds ==="

# Load threshold configuration
source $THRESHOLD_CONFIG

# Test each threshold
test_metric() {
    local metric_name=$1
    local warning_threshold=$2
    local critical_threshold=$3
    local test_data=$4
    
    echo "Testing $metric_name..."
    
    # Count violations
    warning_count=$(awk -v threshold=$warning_threshold '$1 > threshold' $test_data | wc -l)
    critical_count=$(awk -v threshold=$critical_threshold '$1 > threshold' $test_data | wc -l)
    total_count=$(wc -l < $test_data)
    
    # Calculate violation rates
    warning_rate=$(echo "scale=4; $warning_count / $total_count" | bc)
    critical_rate=$(echo "scale=4; $critical_count / $total_count" | bc)
    
    echo "$metric_name: Warning rate: ${warning_rate}, Critical rate: ${critical_rate}"
    
    # Validate against acceptable limits
    if (( $(echo "$warning_rate > 0.05" | bc -l) )); then
        echo "WARNING: $metric_name warning threshold too sensitive (${warning_rate} violations)"
    fi
    
    if (( $(echo "$critical_rate > 0.01" | bc -l) )); then
        echo "WARNING: $metric_name critical threshold too sensitive (${critical_rate} violations)"
    fi
}

# Test API response time
test_metric "api_response_time" $API_WARNING_THRESHOLD $API_CRITICAL_THRESHOLD /tmp/api-test-data.txt

# Test CPU usage
test_metric "cpu_usage" $CPU_WARNING_THRESHOLD $CPU_CRITICAL_THRESHOLD /tmp/cpu-test-data.txt

# Test memory usage
test_metric "memory_usage" $MEMORY_WARNING_THRESHOLD $MEMORY_CRITICAL_THRESHOLD /tmp/memory-test-data.txt

echo "Threshold validation completed"
```

### 3. Continuous Threshold Optimization

#### Automated Threshold Tuning
```python
#!/usr/bin/env python3
# threshold-optimizer.py

import pandas as pd
import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler
import json

class ThresholdOptimizer:
    def __init__(self, historical_data_file):
        self.historical_data = pd.read_csv(historical_data_file)
        self.anomaly_detector = IsolationForest(contamination=0.1)
    
    def detect_anomalies(self, metric_data):
        """Detect anomalies in metric data"""
        # Standardize the data
        scaler = StandardScaler()
        scaled_data = scaler.fit_transform(metric_data.values.reshape(-1, 1))
        
        # Detect anomalies
        anomalies = self.anomaly_detector.fit_predict(scaled_data)
        
        return anomalies
    
    def optimize_thresholds(self, metric_name, current_thresholds):
        """Optimize thresholds based on historical data and anomalies"""
        metric_data = self.historical_data[metric_name]
        
        # Detect anomalies
        anomalies = self.detect_anomalies(metric_data)
        
        # Filter out anomalies for normal operation baseline
        normal_data = metric_data[anomalies == 1]
        
        # Calculate optimized thresholds
        p95 = normal_data.quantile(0.95)
        p99 = normal_data.quantile(0.99)
        
        # Add buffer to account for normal variation
        std_dev = normal_data.std()
        
        optimized_thresholds = {
            'metric': metric_name,
            'current_thresholds': current_thresholds,
            'optimized_thresholds': {
                'warning': float(p95 + 1.5 * std_dev),
                'critical': float(p99 + 2 * std_dev)
            },
            'optimization_data': {
                'sample_size': len(normal_data),
                'anomaly_count': len(anomalies[anomalies == -1]),
                'baseline_std': float(std_dev),
                'optimization_date': pd.Timestamp.now().isoformat()
            }
        }
        
        return optimized_thresholds
    
    def generate_tuning_report(self, all_optimizations):
        """Generate comprehensive tuning report"""
        report = {
            'tuning_date': pd.Timestamp.now().isoformat(),
            'total_metrics_tuned': len(all_optimizations),
            'optimizations': all_optimizations,
            'recommendations': self.generate_recommendations(all_optimizations)
        }
        
        return report
    
    def generate_recommendations(self, optimizations):
        """Generate recommendations based on optimization results"""
        recommendations = []
        
        for optimization in optimizations:
            metric = optimization['metric']
            current = optimization['current_thresholds']
            optimized = optimization['optimized_thresholds']
            
            # Check if thresholds should be adjusted
            if optimized['warning'] < current['warning']:
                recommendations.append({
                    'metric': metric,
                    'recommendation': 'adjust_warning_down',
                    'reason': 'Warning threshold can be lowered based on historical performance',
                    'new_warning': optimized['warning']
                })
            
            if optimized['critical'] < current['critical']:
                recommendations.append({
                    'metric': metric,
                    'recommendation': 'adjust_critical_down',
                    'reason': 'Critical threshold can be lowered for earlier detection',
                    'new_critical': optimized['critical']
                })
        
        return recommendations

if __name__ == "__main__":
    optimizer = ThresholdOptimizer('/tmp/historical-metrics.csv')
    
    # Optimize thresholds for all metrics
    metrics = ['api_response_time', 'cpu_usage', 'memory_usage', 'db_query_time']
    current_thresholds = {
        'api_response_time': {'warning': 300, 'critical': 500},
        'cpu_usage': {'warning': 70, 'critical': 85},
        'memory_usage': {'warning': 75, 'critical': 90},
        'db_query_time': {'warning': 50, 'critical': 100}
    }
    
    optimizations = []
    for metric in metrics:
        optimization = optimizer.optimize_thresholds(metric, current_thresholds[metric])
        optimizations.append(optimization)
    
    # Generate tuning report
    report = optimizer.generate_tuning_report(optimizations)
    
    # Save report
    with open('/tmp/threshold-optimization-report.json', 'w') as f:
        json.dump(report, f, indent=2)
    
    print("Threshold optimization completed")
```

## 📊 Monitoring Coverage and Effectiveness

### Coverage Analysis
```bash
#!/bin/bash
# monitoring-coverage-analysis.sh

echo "=== Monitoring Coverage Analysis ==="

# Check monitoring completeness
echo "=== System Component Coverage ==="
components=("api-gateway" "account-service" "transaction-service" "wallet-service" "compliance-service" "database" "redis")

for component in "${components[@]}"; do
    echo "Checking $component..."
    
    # Check if component has monitoring
    if kubectl get service $component -n production > /dev/null 2>&1; then
        monitoring_status="MONITORED"
    else
        monitoring_status="NOT_MONITORED"
    fi
    
    echo "$component: $monitoring_status"
    
    # Check Prometheus targets
    prom_targets=$(curl -s http://prometheus:9090/api/v1/targets | \
      jq -r ".data.activeTargets[] | select(.labels.job == \"$component\") | .health")
    
    if [ "$prom_targets" == "up" ]; then
        target_status="HEALTHY"
    else
        target_status="UNHEALTHY"
    fi
    
    echo "  Prometheus Target: $target_status"
done

# Check alert coverage
echo "=== Alert Rule Coverage ==="
total_rules=$(curl -s http://prometheus:9090/api/v1/rules | jq '.data.groups | length')
echo "Total alert groups: $total_rules"

# Check for uncovered metrics
echo "=== Potential Uncovered Metrics ==="
# This would analyze system logs for error patterns not covered by alerts
grep -i "error\|exception\|timeout" /var/log/application.log | \
  awk '{print $5}' | sort | uniq -c | sort -nr | head -10

echo "Coverage analysis completed"
```

### Effectiveness Metrics
```yaml
# monitoring-effectiveness-metrics.yaml
effectiveness_metrics:
  alert_quality:
    false_positive_rate:
      target: "< 5%"
      measurement: "alerts_invalidated / total_alerts"
      
    false_negative_rate:
      target: "< 1%"
      measurement: "incidents_unalerted / total_incidents"
      
    detection_time:
      target: "< 5 minutes"
      measurement: "incident_detection_time"
      
  alert_routing:
    correct_team_routing:
      target: "> 98%"
      measurement: "alerts_routed_correctly / total_alerts"
      
    response_time:
      target: "warning < 30min, critical < 15min"
      measurement: "time_to_acknowledgment"
      
  system_coverage:
    monitored_components:
      target: "100%"
      measurement: "components_monitored / total_components"
      
    metric_coverage:
      target: "> 95%"
      measurement: "key_metrics_monitored / total_key_metrics"
```

## 📋 Threshold Configuration Checklist

### Initial Setup
- [ ] Define baseline monitoring periods (minimum 7 days)
- [ ] Establish initial thresholds based on statistical analysis
- [ ] Configure alert rules in Prometheus
- [ ] Set up AlertManager routing and escalation
- [ ] Test alert delivery and escalation
- [ ] Train on-call teams on alert handling

### Validation Phase
- [ ] Monitor alert false positive rates
- [ ] Validate alert routing effectiveness
- [ ] Test incident detection timing
- [ ] Review alert acknowledgment times
- [ ] Assess team response effectiveness

### Optimization Phase
- [ ] Analyze alert patterns and trends
- [ ] Adjust thresholds based on performance data
- [ ] Implement anomaly detection
- [ ] Optimize alert routing rules
- [ ] Update escalation procedures

### Continuous Improvement
- [ ] Regular threshold review (monthly)
- [ ] Performance metric updates
- [ ] New system integration thresholds
- [ ] Automated threshold tuning
- [ ] Effectiveness reporting

## 📚 Related Documents

- [Performance Monitoring](./performance-monitoring.md)
- [System Optimization](./system-optimization.md)
- [Incident Response - Performance](../incident-response/performance-incident-response.md)
- [On-Call Procedures](../on-call/on-call-procedures.md)
- [Emergency Contacts](../emergency/emergency-contacts.md)

---

**Document Version**: 1.0  
**Last Updated**: October 30, 2025  
**Next Review**: November 30, 2025  
**Owner**: Engineering and Operations Teams  
**Approved By**: VP Engineering