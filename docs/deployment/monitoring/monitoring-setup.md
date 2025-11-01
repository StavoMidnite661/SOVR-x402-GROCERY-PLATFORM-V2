# Monitoring and Alerting Setup Guide

## Overview

This guide provides comprehensive instructions for setting up monitoring, alerting, and observability for the SOVR platform across all environments. It covers application metrics, infrastructure monitoring, log aggregation, distributed tracing, and alerting strategies.

## Monitoring Architecture

### Observability Stack

```
┌─────────────────────────────────────────────────────────────────┐
│                    Observability Platform                       │
├─────────────────────────────────────────────────────────────────┤
│  Data Collection Layer                                          │
│  ├─ Prometheus (Metrics)                                       │
│  ├─ ELK Stack (Logs)                                          │
│  ├─ Jaeger (Traces)                                           │
│  ├─ CloudWatch (AWS Integration)                              │
│  └─ Custom Exporters                                          │
├─────────────────────────────────────────────────────────────────┤
│  Visualization Layer                                            │
│  ├─ Grafana Dashboards                                        │
│  ├─ Kibana Logs Visualization                                 │
│  ├─ Jaeger UI (Trace Analysis)                               │
│  └─ Prometheus UI (Metrics Queries)                           │
├─────────────────────────────────────────────────────────────────┤
│  Alerting Layer                                                │
│  ├─ AlertManager (Route & Notify)                            │
│  ├─ PagerDuty Integration                                     │
│  ├─ Slack/Teams Notifications                                 │
│  └─ Email Alerts                                              │
├─────────────────────────────────────────────────────────────────┤
│  Application Layer                                             │
│  ├─ API Gateway Metrics                                       │
│  ├─ Account Service Monitoring                                │
│  ├─ Wallet Service Metrics                                    │
│  ├─ Transaction Service Monitoring                            │
│  └─ Compliance Service Monitoring                             │
├─────────────────────────────────────────────────────────────────┤
│  Infrastructure Layer                                          │
│  ├─ Kubernetes Cluster Metrics                               │
│  ├─ Node-Level Monitoring                                     │
│  ├─ Database Monitoring                                       │
│  ├─ Load Balancer Metrics                                     │
│  └─ Network Monitoring                                        │
└─────────────────────────────────────────────────────────────────┘
```

## Prerequisites

### Required Tools

```bash
# Install Prometheus and Grafana
brew install prometheus grafana

# Install additional monitoring tools
npm install -g @sovr/monitoring-exporters

# Install logging tools
sudo apt-get install -y filebeat logstash elasticsearch kibana

# Install tracing tools
curl -L https://github.com/jaegertracing/jaeger/releases/download/v1.48.0/jaeger-1.48.0-linux-amd64.tar.gz | tar xvz
sudo mv jaeger-1.48.0-linux-amd64/jaeger /usr/local/bin/

# Install Helm chart repos
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo add grafana https://grafana.github.io/helm-charts
helm repo add elastic https://helm.elastic.co
helm repo add jaegertracing https://jaegertracing.github.io/helm-charts
helm repo update
```

### Access Requirements

- [ ] Kubernetes cluster access
- [ ] Prometheus and Grafana admin access
- [ ] ELK stack access
- [ ] CloudWatch access (if using AWS)
- [ ] Alert notification channels configured

## Prometheus Configuration

### 1. Prometheus Operator Installation

```bash
#!/bin/bash
# install-prometheus.sh

set -e

NAMESPACE="monitoring"

echo "Installing Prometheus Operator..."

# Create namespace
kubectl create namespace $NAMESPACE --dry-run=client -o yaml | kubectl apply -f -

# Install Prometheus Operator
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  --namespace $NAMESPACE \
  --create-namespace \
  --set prometheus.prometheusSpec.serviceMonitorSelectorNilUsesHelmValues=false \
  --set prometheus.prometheusSpec.podMonitorSelectorNilUsesHelmValues=false \
  --set prometheus.prometheusSpec.probeSelectorNilUsesHelmValues=false \
  --set prometheus.prometheusSpec.ruleSelectorNilUsesHelmValues=false

# Wait for installation
kubectl wait --for=condition=available --timeout=300s deployment/kube-prometheus-stack-operator -n $NAMESPACE

echo "Prometheus Operator installed successfully!"
```

### 2. Prometheus Configuration

```yaml
# prometheus-values.yaml
prometheus:
  prometheusSpec:
    # Storage configuration
    storageSpec:
      volumeClaimTemplate:
        spec:
          storageClassName: gp3
          accessModes: ["ReadWriteOnce"]
          resources:
            requests:
              storage: 100Gi

    # Retention configuration
    retention: 30d
    retentionSize: 50GB

    # Resource limits
    resources:
      requests:
        cpu: 1000m
        memory: 2Gi
      limits:
        cpu: 2000m
        memory: 4Gi

    # Remote write configuration for long-term storage
    remoteWrite:
      - url: "https://prometheus-remote-write.com/api/v1/write"
        queue_config:
          max_samples_per_send: 10000
          max_shards: 200
          capacity: 2500

    # Scrape configuration
    scrapeConfigSelector:
      matchLabels:
        prometheus: kube-prometheus-stack

    # Service discovery
    serviceMonitorSelectorNilUsesHelmValues: false
    podMonitorSelectorNilUsesHelmValues: false
    probeSelectorNilUsesHelmValues: false
    ruleSelectorNilUsesHelmValues: false

    # Additional scrape configs
    additionalScrapeConfigs:
      name: additional-scrape-configs
      key: prometheus-additional.yaml

alertmanager:
  alertmanagerSpec:
    # Storage configuration
    storage:
      volumeClaimTemplate:
        spec:
          storageClassName: gp3
          accessModes: ["ReadWriteOnce"]
          resources:
            requests:
              storage: 10Gi

    # Resource limits
    resources:
      requests:
        cpu: 100m
        memory: 256Mi
      limits:
        cpu: 500m
        memory: 1Gi

    # External configuration
    configSecret: alertmanager-main-config

grafana:
  enabled: true
  
  # Grafana admin configuration
  adminPassword: "admin-password"
  
  # Plugins
  plugins:
    - grafana-piechart-panel
    - grafana-worldmap-panel
    - grafana-clock-panel
  
  # Datasources
  datasources:
    datasources.yaml:
      apiVersion: 1
      datasources:
      - name: Prometheus
        type: prometheus
        access: proxy
        url: http://kube-prometheus-stack-prometheus.monitoring:9090
        isDefault: true
      - name: Jaeger
        type: jaeger
        access: proxy
        url: http://jaeger-query:16686
      - name: Elasticsearch
        type: elasticsearch
        access: proxy
        url: http://elasticsearch:9200
        database: "logs-*"
      
  # Dashboard providers
  dashboardProviders:
    dashboardproviders.yaml:
      apiVersion: 1
      providers:
      - name: 'default'
        orgId: 1
        folder: ''
        type: file
        disableDeletion: false
        updateIntervalSeconds: 10
        allowUiUpdates: true
        options:
          path: /var/lib/grafana/dashboards/default
      
  # Dashboards
  dashboards:
    default:
      sovr-overview:
        gnetId: 0000
        revision: 1
        datasource: Prometheus
        url: https://grafana.com/dashboards/0000

# Additional configuration
additionalPrometheusRules:
  - name: sovr-rules
    groups:
      - name: sovr.rules
        rules:
        - alert: HighErrorRate
          expr: rate(http_requests_total{status=~"5.."}[5m]) / rate(http_requests_total[5m]) > 0.05
          for: 2m
          labels:
            severity: warning
          annotations:
            summary: "High error rate detected"
            description: "Error rate is {{ $value }} for {{ $labels.instance }}"

additionalScrapeConfigs:
  - job_name: 'sovr-services'
    kubernetes_sd_configs:
    - role: pod
    relabel_configs:
    - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_scrape]
      action: keep
      regex: true
    - source_labels: [__meta_kubernetes_pod_annotation_prometheus_io_path]
      action: replace
      target_label: __metrics_path__
      regex: (.+)
```

### 3. ServiceMonitor Configuration

```yaml
# service-monitor-sovr.yaml
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: sovr-services
  namespace: monitoring
  labels:
    prometheus: kube-prometheus-stack
spec:
  selector:
    matchLabels:
      app: sovr
  endpoints:
  - port: http
    path: /metrics
    interval: 30s
    scrapeTimeout: 10s
    honorLabels: true
    
  - port: http
    path: /health/metrics
    interval: 30s
    scrapeTimeout: 5s
    
  namespaceSelector:
    matchNames:
    - sovr-prod
    - sovr-staging
```

### 4. Custom Metrics Exporters

#### Application Metrics Exporter

```typescript
// metrics-exporter.ts
import { collectDefaultMetrics, Registry, Counter, Histogram, Gauge } from 'prom-client';
import { Request, Response, NextFunction } from 'express';

export class MetricsExporter {
  private registry: Registry;
  private httpRequestDuration: Histogram<string>;
  private httpRequestTotal: Counter<string>;
  private activeConnections: Gauge<string>;
  private databaseConnections: Gauge<string>;
  private cacheHitRate: Gauge<string>;

  constructor() {
    this.registry = new Registry();

    // Collect default metrics
    collectDefaultMetrics({ register: this.registry });

    // Custom metrics
    this.httpRequestDuration = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests in seconds',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.1, 0.3, 0.5, 0.7, 1, 3, 5, 7, 10],
      registers: [this.registry],
    });

    this.httpRequestTotal = new Counter({
      name: 'http_requests_total',
      help: 'Total number of HTTP requests',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    this.activeConnections = new Gauge({
      name: 'active_connections',
      help: 'Number of active connections',
      labelNames: ['service'],
      registers: [this.registry],
    });

    this.databaseConnections = new Gauge({
      name: 'database_connections_active',
      help: 'Number of active database connections',
      labelNames: ['database'],
      registers: [this.registry],
    });

    this.cacheHitRate = new Gauge({
      name: 'cache_hit_rate',
      help: 'Cache hit rate percentage',
      labelNames: ['cache'],
      registers: [this.registry],
    });
  }

  /**
   * Middleware to track HTTP metrics
   */
  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const startTime = Date.now();

      // Track request
      this.httpRequestTotal.inc({
        method: req.method,
        route: req.route?.path || req.path,
        status_code: res.statusCode.toString(),
      });

      res.on('finish', () => {
        const duration = (Date.now() - startTime) / 1000;
        this.httpRequestDuration.observe(
          {
            method: req.method,
            route: req.route?.path || req.path,
            status_code: res.statusCode.toString(),
          },
          duration
        );
      });

      next();
    };
  }

  /**
   * Update service metrics
   */
  updateServiceMetrics(data: {
    activeConnections?: number;
    databaseConnections?: number;
    cacheHitRate?: number;
  }) {
    if (data.activeConnections !== undefined) {
      this.activeConnections.set({ service: 'api-gateway' }, data.activeConnections);
    }
    if (data.databaseConnections !== undefined) {
      this.databaseConnections.set({ database: 'postgresql' }, data.databaseConnections);
    }
    if (data.cacheHitRate !== undefined) {
      this.cacheHitRate.set({ cache: 'redis' }, data.cacheHitRate);
    }
  }

  /**
   * Get metrics in Prometheus format
   */
  async getMetrics(): Promise<string> {
    return await this.registry.metrics();
  }

  /**
   * Register with Prometheus
   */
  registerMetrics(app: any) {
    app.get('/metrics', async (req: Request, res: Response) => {
      res.set('Content-Type', this.registry.contentType);
      res.end(await this.getMetrics());
    });
  }
}

// Usage in application
const metrics = new MetricsExporter();
app.use(metrics.middleware());

// Update metrics periodically
setInterval(() => {
  metrics.updateServiceMetrics({
    activeConnections: getActiveConnections(),
    databaseConnections: getDatabaseConnections(),
    cacheHitRate: getCacheHitRate(),
  });
}, 30000);
```

## Grafana Dashboards

### 1. SOVR Platform Overview Dashboard

```json
{
  "dashboard": {
    "id": null,
    "title": "SOVR Platform Overview",
    "tags": ["sovr", "platform"],
    "timezone": "UTC",
    "schemaVersion": 30,
    "version": 1,
    "refresh": "30s",
    "time": {
      "from": "now-1h",
      "to": "now"
    },
    "panels": [
      {
        "id": 1,
        "title": "API Request Rate",
        "type": "graph",
        "gridPos": {"h": 8, "w": 12, "x": 0, "y": 0},
        "targets": [
          {
            "expr": "rate(http_requests_total{service=~\"sovr.*\"}[5m])",
            "legendFormat": "{{method}} {{status_code}} - {{service}}",
            "refId": "A"
          }
        ],
        "yAxes": [
          {
            "label": "Requests/sec",
            "min": 0
          }
        ],
        "options": {
          "legend": {
            "displayMode": "table",
            "placement": "right"
          }
        }
      },
      {
        "id": 2,
        "title": "Response Time (95th percentile)",
        "type": "graph",
        "gridPos": {"h": 8, "w": 12, "x": 12, "y": 0},
        "targets": [
          {
            "expr": "histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{service=~\"sovr.*\"}[5m]))",
            "legendFormat": "{{service}}",
            "refId": "A"
          }
        ],
        "yAxes": [
          {
            "label": "Seconds",
            "min": 0
          }
        ]
      },
      {
        "id": 3,
        "title": "Error Rate",
        "type": "graph",
        "gridPos": {"h": 8, "w": 24, "x": 0, "y": 8},
        "targets": [
          {
            "expr": "rate(http_requests_total{service=~\"sovr.*\",status_code=~\"5..\"}[5m]) / rate(http_requests_total{service=~\"sovr.*\"}[5m])",
            "legendFormat": "{{service}}",
            "refId": "A"
          }
        ],
        "yAxes": [
          {
            "label": "Error Rate",
            "min": 0,
            "max": 1
          }
        ],
        "thresholds": [
          {
            "value": 0.01,
            "colorMode": "critical",
            "op": "gt"
          }
        ]
      },
      {
        "id": 4,
        "title": "Database Connections",
        "type": "stat",
        "gridPos": {"h": 4, "w": 6, "x": 0, "y": 16},
        "targets": [
          {
            "expr": "database_connections_active{database=\"postgresql\"}",
            "legendFormat": "Active",
            "refId": "A"
          },
          {
            "expr": "database_connections_max{database=\"postgresql\"}",
            "legendFormat": "Max",
            "refId": "B"
          }
        ]
      },
      {
        "id": 5,
        "title": "Cache Hit Rate",
        "type": "gauge",
        "gridPos": {"h": 4, "w": 6, "x": 6, "y": 16},
        "targets": [
          {
            "expr": "cache_hit_rate{cache=\"redis\"}",
            "legendFormat": "Hit Rate",
            "refId": "A"
          }
        ],
        "fieldConfig": {
          "defaults": {
            "min": 0,
            "max": 100,
            "unit": "percent"
          }
        }
      },
      {
        "id": 6,
        "title": "Transaction Volume",
        "type": "graph",
        "gridPos": {"h": 8, "w": 12, "x": 0, "y": 20},
        "targets": [
          {
            "expr": "rate(transactions_total{service=\"transaction-service\"}[5m])",
            "legendFormat": "Transactions/sec",
            "refId": "A"
          }
        ]
      },
      {
        "id": 7,
        "title": "Active Users",
        "type": "stat",
        "gridPos": {"h": 4, "w": 6, "x": 12, "y": 20},
        "targets": [
          {
            "expr": "active_users{service=\"account-service\"}",
            "legendFormat": "Active Users",
            "refId": "A"
          }
        ]
      },
      {
        "id": 8,
        "title": "System Resources",
        "type": "graph",
        "gridPos": {"h": 8, "w": 12, "x": 12, "y": 24},
        "targets": [
          {
            "expr": "rate(container_cpu_usage_seconds_total{namespace=\"sovr-prod\"}[5m])",
            "legendFormat": "{{pod}} - CPU",
            "refId": "A"
          },
          {
            "expr": "container_memory_usage_bytes{namespace=\"sovr-prod\"}",
            "legendFormat": "{{pod}} - Memory",
            "refId": "B"
          }
        ]
      }
    ]
  }
}
```

### 2. Infrastructure Dashboard

```json
{
  "dashboard": {
    "title": "SOVR Infrastructure",
    "tags": ["sovr", "infrastructure"],
    "panels": [
      {
        "title": "Cluster CPU Usage",
        "type": "graph",
        "targets": [
          {
            "expr": "sum(rate(container_cpu_usage_seconds_total{namespace=\"sovr-prod\"}[5m])) by (node)",
            "legendFormat": "Node: {{node}}"
          }
        ]
      },
      {
        "title": "Cluster Memory Usage",
        "type": "graph",
        "targets": [
          {
            "expr": "sum(container_memory_usage_bytes{namespace=\"sovr-prod\"}) by (node)",
            "legendFormat": "Node: {{node}}"
          }
        ]
      },
      {
        "title": "Network I/O",
        "type": "graph",
        "targets": [
          {
            "expr": "sum(rate(container_network_receive_bytes_total{namespace=\"sovr-prod\"}[5m])) by (pod)",
            "legendFormat": "Receive - {{pod}}"
          },
          {
            "expr": "sum(rate(container_network_transmit_bytes_total{namespace=\"sovr-prod\"}[5m])) by (pod)",
            "legendFormat": "Transmit - {{pod}}"
          }
        ]
      },
      {
        "title": "Pod Restarts",
        "type": "graph",
        "targets": [
          {
            "expr": "increase(kube_pod_container_status_restarts_total{namespace=\"sovr-prod\"}[1h])",
            "legendFormat": "{{pod}}"
          }
        ]
      }
    ]
  }
}
```

## ELK Stack Configuration

### 1. Elasticsearch and Kibana Setup

```bash
#!/bin/bash
# install-elk.sh

set -e

NAMESPACE="logging"

echo "Installing ELK Stack..."

# Create namespace
kubectl create namespace $NAMESPACE --dry-run=client -o yaml | kubectl apply -f -

# Install Elasticsearch
helm upgrade --install elasticsearch elastic/elasticsearch \
  --namespace $NAMESPACE \
  --set replicas=3 \
  --set minimumMasterNodes=2 \
  --set resources.requests.memory=2Gi \
  --set resources.limits.memory=4Gi \
  --set volumeClaimTemplate.storageClassName=gp3 \
  --set volumeClaimTemplate.resources.requests.storage=100Gi

# Install Kibana
helm upgrade --install kibana elastic/kibana \
  --namespace $NAMESPACE \
  --set service.type=LoadBalancer \
  --set resources.requests.memory=1Gi \
  --set resources.limits.memory=2Gi

# Wait for installation
kubectl wait --for=condition=available --timeout=300s statefulset/elasticsearch-master -n $NAMESPACE
kubectl wait --for=condition=available --timeout=300s deployment/kibana-kibana -n $NAMESPACE

echo "ELK Stack installed successfully!"
```

### 2. Logstash Configuration

```yaml
# logstash-config.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: logstash-config
  namespace: logging
data:
  logstash.yml: |
    http.host: "0.0.0.0"
    path.config: /usr/share/logstash/pipeline
    pipeline.workers: 2
    pipeline.batch.size: 1000

  logstash.conf: |
    input {
      beats {
        port => 5044
      }
      
      http {
        port => 8080
        type => "api-logs"
      }
      
      tcp {
        port => 5000
        type => "application-logs"
        codec => json_lines
      }
    }

    filter {
      if [type] == "api-logs" {
        grok {
          match => { "message" => "%{TIMESTAMP_ISO8601:timestamp} %{LOGLEVEL:level} %{DATA:logger} - %{GREEDYDATA:log_message}" }
        }
        
        date {
          match => [ "timestamp", "yyyy-MM-dd HH:mm:ss.SSS" ]
        }
      }
      
      if [kubernetes] {
        # Parse Kubernetes metadata
        json {
          source => "message"
        }
        
        mutate {
          add_field => {
            "service" => "%{[kubernetes][container][name]}"
            "namespace" => "%{[kubernetes][namespace]}"
            "pod" => "%{[kubernetes][pod][name]}"
            "node" => "%{[kubernetes][node][name]}"
          }
        }
      }
      
      # Add SOVR-specific fields
      if [fields][service] == "api-gateway" {
        mutate {
          add_field => { "service_type" => "gateway" }
        }
      }
      
      if [fields][service] == "account-service" {
        mutate {
          add_field => { "service_type" => "backend" }
        }
      }
      
      # Parse JSON logs
      if [message] =~ /^[{]/ {
        json {
          source => "message"
        }
      }
    }

    output {
      elasticsearch {
        hosts => ["elasticsearch-master.logging.svc.cluster.local:9200"]
        index => "sovr-logs-%{+YYYY.MM.dd}"
        
        template_name => "sovr-logs"
        template_pattern => "sovr-logs-*"
      }
      
      # Debug output (comment out in production)
      # stdout { codec => rubydebug }
    }
```

### 3. Filebeat Configuration

```yaml
# filebeat-config.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: filebeat-config
  namespace: logging
data:
  filebeat.yml: |
    filebeat.inputs:
    - type: container
      paths:
        - /var/log/containers/*sovr*.log
      processors:
      - add_kubernetes_metadata:
          host: ${NODE_NAME}
          matchers:
          - logs_path:
              logs_path: "/var/log/containers/"
      - decode_json_fields:
          fields: ["message"]
          target: "json"
          overwrite_keys: true
      - drop_fields:
          fields: ["host", "agent", "ecs"]
      
    filebeat.config.modules:
      path: ${path.config}/modules.d/*.yml
      reload.enabled: true
      reload.period: 10s

    setup.kibana:
      host: "kibana-kibana.logging.svc.cluster.local:5601"

    output.logstash:
      hosts: ["logstash.logging.svc.cluster.local:5044"]

    processors:
    - add_cloud_metadata:
    - add_host_metadata:
        when.not.contains.tags: forwarded

    xpack.monitoring.enabled: true
    xpack.monitoring.elasticsearch:
      hosts: ["elasticsearch-master.logging.svc.cluster.local:9200"]
```

## Jaeger Distributed Tracing

### 1. Jaeger Setup

```bash
#!/bin/bash
# install-jaeger.sh

set -e

NAMESPACE="observability"

echo "Installing Jaeger..."

# Create namespace
kubectl create namespace $NAMESPACE --dry-run=client -o yaml | kubectl apply -f -

# Install Jaeger
helm upgrade --install jaeger jaegertracing/jaeger \
  --namespace $NAMESPACE \
  --set query.service.type=LoadBalancer \
  --set storage.type=elasticsearch \
  --set elasticsearch.host=elasticsearch-master.logging.svc.cluster.local \
  --set elasticsearch.port=9200 \
  --set resources.requests.memory=512Mi \
  --set resources.limits.memory=1Gi

# Wait for installation
kubectl wait --for=condition=available --timeout=300s deployment/jaeger-query -n $NAMESPACE

echo "Jaeger installed successfully!"
```

### 2. Jaeger Instrumentation

```typescript
// jaeger-instrumentation.ts
import { initTracer, Tags, FORMAT_HTTP_HEADERS } from 'jaeger-client';
import { Tags as OpenTelemetryTags } from 'opentracing';
import { Request, Response, NextFunction } from 'express';

const tracer = initTracer({
  serviceName: process.env.SERVICE_NAME || 'sovr-service',
  reporter: {
    logSpans: true,
    agentHost: process.env.JAEGER_AGENT_HOST || 'jaeger-agent',
    agentPort: 6832,
  },
  sampler: {
    type: 'const',
    param: 1,
  },
}, {
  logger: console,
  tags: {
    [Tags.SERVICE_NAME]: process.env.SERVICE_NAME || 'sovr-service',
    [Tags.ENVIRONMENT]: process.env.NODE_ENV || 'development',
  },
});

export class TracingMiddleware {
  /**
   * Express middleware for request tracing
   */
  static requestTracing() {
    return (req: Request, res: Response, next: NextFunction) => {
      const spanContext = tracer.extract(FORMAT_HTTP_HEADERS, req.headers);
      const span = tracer.startSpan(`${req.method} ${req.path}`, {
        childOf: spanContext,
      });

      // Add HTTP tags
      span.setTag(Tags.HTTP_METHOD, req.method);
      span.setTag(Tags.HTTP_URL, req.url);
      span.setTag(Tags.HTTP_STATUS_CODE, res.statusCode);
      span.setTag(Tags.COMPONENT, 'http-server');

      // Add custom tags
      span.setTag('service.name', process.env.SERVICE_NAME);
      span.setTag('service.version', process.env.SERVICE_VERSION);

      // Add response headers for trace propagation
      res.on('finish', () => {
        if (spanContext) {
          tracer.inject(spanContext, FORMAT_HTTP_HEADERS, res.headers);
        }
        span.finish();
      });

      res.locals.span = span;
      next();
    };
  }

  /**
   * Trace database operations
   */
  static traceDatabaseOperation(operation: string) {
    return (target: any, propertyKey: string, descriptor: PropertyDescriptor) => {
      const originalMethod = descriptor.value;

      descriptor.value = async function(...args: any[]) {
        const span = tracer.startSpan(`database.${operation}`, {
          childOf: this.req?.locals?.span,
        });

        span.setTag(Tags.DB_TYPE, 'postgresql');
        span.setTag(Tags.DB_STATEMENT, operation);

        try {
          const result = await originalMethod.apply(this, args);
          span.setTag(Tags.DB_RESULT, 'success');
          return result;
        } catch (error) {
          span.setTag(Tags.ERROR, true);
          span.log({
            'error.object': error,
            'error.kind': error.name,
            'message': error.message,
          });
          throw error;
        } finally {
          span.finish();
        }
      };

      return descriptor;
    };
  }

  /**
   * Trace external API calls
   */
  static traceExternalCall(service: string, endpoint: string) {
    return (target: any, propertyKey: string, descriptor: PropertyDescriptor) => {
      const originalMethod = descriptor.value;

      descriptor.value = async function(...args: any[]) {
        const span = tracer.startSpan(`external.${service}.${endpoint}`, {
          childOf: this.req?.locals?.span,
        });

        span.setTag(Tags.PEER_SERVICE, service);
        span.setTag(Tags.PEER_ADDRESS, endpoint);
        span.setTag(Tags.COMPONENT, 'http-client');

        try {
          const result = await originalMethod.apply(this, args);
          span.setTag(Tags.HTTP_STATUS_CODE, result.status);
          span.setTag(Tags.DB_RESULT, 'success');
          return result;
        } catch (error) {
          span.setTag(Tags.ERROR, true);
          span.setTag(Tags.HTTP_STATUS_CODE, error.status || 500);
          span.log({
            'error.object': error,
            'error.kind': error.name,
            'message': error.message,
          });
          throw error;
        } finally {
          span.finish();
        }
      };

      return descriptor;
    };
  }

  /**
   * Trace blockchain operations
   */
  static traceBlockchainOperation(chain: string, operation: string) {
    return (target: any, propertyKey: string, descriptor: PropertyDescriptor) => {
      const originalMethod = descriptor.value;

      descriptor.value = async function(...args: any[]) {
        const span = tracer.startSpan(`blockchain.${chain}.${operation}`, {
          childOf: this.req?.locals?.span,
        });

        span.setTag('blockchain.network', chain);
        span.setTag('blockchain.operation', operation);
        span.setTag(Tags.COMPONENT, 'blockchain-client');

        try {
          const result = await originalMethod.apply(this, args);
          span.setTag(Tags.DB_RESULT, 'success');
          return result;
        } catch (error) {
          span.setTag(Tags.ERROR, true);
          span.log({
            'error.object': error,
            'error.kind': error.name,
            'message': error.message,
          });
          throw error;
        } finally {
          span.finish();
        }
      };

      return descriptor;
    };
  }
}

// Usage in Express application
const app = express();

// Add tracing middleware
app.use(TracingMiddleware.requestTracing());

// Example usage
class AccountService {
  @TracingMiddleware.traceDatabaseOperation('get_user')
  async getUser(userId: string) {
    // Database operation implementation
  }

  @TracingMiddleware.traceExternalCall('kyc-provider', 'verify_identity')
  async verifyIdentity(kycData: any) {
    // External API call implementation
  }
}

class BlockchainService {
  @TracingMiddleware.traceBlockchainOperation('ethereum', 'get_balance')
  async getBalance(address: string) {
    // Blockchain operation implementation
  }
}
```

## AlertManager Configuration

### 1. AlertManager Setup

```yaml
# alertmanager-config.yaml
global:
  smtp_smarthost: 'smtp.gmail.com:587'
  smtp_from: 'alerts@sovr.com'
  smtp_auth_username: 'alerts@sovr.com'
  smtp_auth_password: 'password'

route:
  group_by: ['alertname', 'cluster', 'service']
  group_wait: 10s
  group_interval: 10s
  repeat_interval: 1h
  receiver: 'default'
  routes:
  - match:
      severity: critical
    receiver: 'pagerduty-critical'
    group_wait: 10s
    repeat_interval: 5m
  
  - match:
      severity: warning
    receiver: 'slack-warnings'
    group_wait: 30s
    repeat_interval: 1h

receivers:
- name: 'default'
  email_configs:
  - to: 'devops@sovr.com'
    subject: '[SOVR] Alert: {{ .GroupLabels.alertname }}'
    body: |
      {{ range .Alerts }}
      Alert: {{ .Annotations.summary }}
      Description: {{ .Annotations.description }}
      Labels: {{ range .Labels.SortedPairs }} - {{ .Name }}: {{ .Value }}{{ end }}
      {{ end }}

- name: 'pagerduty-critical'
  pagerduty_configs:
  - routing_key: 'YOUR_PAGERDUTY_INTEGRATION_KEY'
    description: 'Critical alert: {{ .GroupLabels.alertname }}'
    severity: 'critical'
    source: 'SOVR Platform'
    
- name: 'slack-warnings'
  slack_configs:
  - api_url: 'YOUR_SLACK_WEBHOOK_URL'
    channel: '#alerts'
    title: 'SOVR Alert: {{ .GroupLabels.alertname }}'
    text: |
      {{ range .Alerts }}
      *Alert:* {{ .Annotations.summary }}
      *Description:* {{ .Annotations.description }}
      *Severity:* {{ .Labels.severity }}
      *Service:* {{ .Labels.service }}
      *Instance:* {{ .Labels.instance }}
      {{ end }}
    send_resolved: true
```

### 2. Alert Rules

```yaml
# alert-rules.yaml
apiVersion: monitoring.coreos.com/v1
kind: PrometheusRule
metadata:
  name: sovr-alerts
  namespace: monitoring
spec:
  groups:
  - name: sovr.rules
    rules:
    # Application Alerts
    - alert: HighErrorRate
      expr: |
        (
          rate(http_requests_total{status=~"5.."}[5m]) / 
          rate(http_requests_total[5m])
        ) > 0.05
      for: 2m
      labels:
        severity: warning
        service: sovr
      annotations:
        summary: "High error rate detected"
        description: "Error rate is {{ $value | humanizePercentage }} for {{ $labels.service }}"

    - alert: HighLatency
      expr: |
        histogram_quantile(0.95, 
          rate(http_request_duration_seconds_bucket{service=~"sovr.*"}[5m])
        ) > 0.5
      for: 5m
      labels:
        severity: warning
        service: sovr
      annotations:
        summary: "High response time detected"
        description: "95th percentile response time is {{ $value }}s for {{ $labels.service }}"

    - alert: ServiceDown
      expr: up{job=~"sovr.*"} == 0
      for: 1m
      labels:
        severity: critical
        service: sovr
      annotations:
        summary: "Service is down"
        description: "{{ $labels.job }} service is down"

    # Infrastructure Alerts
    - alert: HighCPUUsage
      expr: |
        (
          rate(container_cpu_usage_seconds_total{namespace="sovr-prod"}[5m]) * 100
        ) > 80
      for: 5m
      labels:
        severity: warning
        service: infrastructure
      annotations:
        summary: "High CPU usage detected"
        description: "CPU usage is {{ $value }}% on {{ $labels.node }}"

    - alert: HighMemoryUsage
      expr: |
        (
          container_memory_usage_bytes{namespace="sovr-prod"} / 
          container_spec_memory_limit_bytes{namespace="sovr-prod"}
        ) * 100 > 85
      for: 5m
      labels:
        severity: warning
        service: infrastructure
      annotations:
        summary: "High memory usage detected"
        description: "Memory usage is {{ $value }}% for {{ $labels.pod }}"

    - alert: DiskSpaceLow
      expr: |
        (
          node_filesystem_avail_bytes{mountpoint="/"} / 
          node_filesystem_size_bytes{mountpoint="/"}
        ) * 100 < 20
      for: 5m
      labels:
        severity: warning
        service: infrastructure
      annotations:
        summary: "Low disk space"
        description: "Disk space is {{ $value }}% full on {{ $labels.instance }}"

    # Database Alerts
    - alert: DatabaseConnectionsHigh
      expr: |
        database_connections_active / database_connections_max > 0.85
      for: 3m
      labels:
        severity: warning
        service: database
      annotations:
        summary: "High database connection usage"
        description: "Database connection pool is {{ $value | humanizePercentage }} full"

    - alert: DatabaseConnectionsExhausted
      expr: |
        database_connections_active / database_connections_max > 0.95
      for: 1m
      labels:
        severity: critical
        service: database
      annotations:
        summary: "Database connection pool exhausted"
        description: "Database connection pool is {{ $value | humanizePercentage }} full"

    # Blockchain Alerts
    - alert: BlockchainNodeDown
      expr: up{job=~"blockchain.*"} == 0
      for: 2m
      labels:
        severity: critical
        service: blockchain
      annotations:
        summary: "Blockchain node is down"
        description: "{{ $labels.job }} blockchain node is down"

    - alert: HighTransactionFailures
      expr: |
        rate(blockchain_transactions_failed_total[5m]) / 
        rate(blockchain_transactions_total[5m]) > 0.1
      for: 3m
      labels:
        severity: warning
        service: blockchain
      annotations:
        summary: "High blockchain transaction failure rate"
        description: "Transaction failure rate is {{ $value | humanizePercentage }} for {{ $labels.blockchain }}"
```

## Business Metrics

### 1. Custom Metrics Collection

```typescript
// business-metrics.ts
import { Counter, Gauge, Histogram } from 'prom-client';

export class BusinessMetrics {
  private userRegistrations: Counter<string>;
  private activeUsers: Gauge<string>;
  private transactionVolume: Counter<string>;
  private transactionValue: Histogram<string>;
  private walletConnections: Counter<string>;
  private complianceChecks: Counter<string>;
  private kycCompletions: Counter<string>;

  constructor() {
    // User metrics
    this.userRegistrations = new Counter({
      name: 'user_registrations_total',
      help: 'Total number of user registrations',
      labelNames: ['source'],
      registers: [this.getRegistry()],
    });

    this.activeUsers = new Gauge({
      name: 'active_users',
      help: 'Number of active users',
      labelNames: ['service'],
      registers: [this.getRegistry()],
    });

    // Transaction metrics
    this.transactionVolume = new Counter({
      name: 'transactions_total',
      help: 'Total number of transactions',
      labelNames: ['type', 'status'],
      registers: [this.getRegistry()],
    });

    this.transactionValue = new Histogram({
      name: 'transaction_value_usd',
      help: 'Transaction value in USD',
      labelNames: ['currency', 'type'],
      buckets: [10, 50, 100, 500, 1000, 5000, 10000, 50000, 100000],
      registers: [this.getRegistry()],
    });

    // Wallet metrics
    this.walletConnections = new Counter({
      name: 'wallet_connections_total',
      help: 'Total number of wallet connections',
      labelNames: ['wallet_type', 'status'],
      registers: [this.getRegistry()],
    });

    // Compliance metrics
    this.complianceChecks = new Counter({
      name: 'compliance_checks_total',
      help: 'Total number of compliance checks',
      labelNames: ['check_type', 'result'],
      registers: [this.getRegistry()],
    });

    this.kycCompletions = new Counter({
      name: 'kyc_completions_total',
      help: 'Total number of KYC completions',
      labelNames: ['level'],
      registers: [this.getRegistry()],
    });
  }

  /**
   * Track user registration
   */
  trackUserRegistration(source: string) {
    this.userRegistrations.inc({ source });
  }

  /**
   * Update active user count
   */
  updateActiveUsers(count: number, service: string) {
    this.activeUsers.set({ service }, count);
  }

  /**
   * Track transaction
   */
  trackTransaction(type: string, status: string, value?: number, currency?: string) {
    this.transactionVolume.inc({ type, status });
    
    if (value !== undefined && currency !== undefined) {
      this.transactionValue.observe({ currency, type }, value);
    }
  }

  /**
   * Track wallet connection
   */
  trackWalletConnection(walletType: string, status: string) {
    this.walletConnections.inc({ wallet_type: walletType, status });
  }

  /**
   * Track compliance check
   */
  trackComplianceCheck(checkType: string, result: string) {
    this.complianceChecks.inc({ check_type: checkType, result });
  }

  /**
   * Track KYC completion
   */
  trackKYCCompletion(level: string) {
    this.kycCompletions.inc({ level });
  }

  private getRegistry() {
    // Return the global Prometheus registry
    return require('prom-client').register;
  }
}
```

## Monitoring Deployment

### Development Environment

```bash
#!/bin/bash
# deploy-monitoring-dev.sh

set -e

NAMESPACE="monitoring"

echo "Deploying monitoring to development environment..."

# Create namespace
kubectl create namespace $NAMESPACE --dry-run=client -o yaml | kubectl apply -f -

# Install Prometheus and Grafana with development configuration
helm upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  --namespace $NAMESPACE \
  --create-namespace \
  --set prometheus.prometheusSpec.retention=7d \
  --set prometheus.prometheusSpec.storageSpec.volumeClaimTemplate.spec.resources.requests.storage=10Gi \
  --set grafana.adminPassword=admin

# Install Jaeger with development configuration
helm upgrade --install jaeger jaegertracing/jaeger \
  --namespace $NAMESPACE \
  --set query.enabled=true \
  --set collector.enabled=true \
  --set memory.maxTraces=5000

# Wait for deployments
kubectl wait --for=condition=available --timeout=300s deployment/kube-prometheus-stack-prometheus -n $NAMESPACE
kubectl wait --for=condition=available --timeout=300s deployment/grafana -n $NAMESPACE

# Create basic ServiceMonitors
kubectl apply -f - <<EOF
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: sovr-dev-services
  namespace: $NAMESPACE
spec:
  selector:
    matchLabels:
      app: sovr
  namespaceSelector:
    matchNames:
    - sovr-dev
  endpoints:
  - port: http
    path: /metrics
    interval: 30s
EOF

echo "Monitoring deployed to development environment!"
echo "Access Grafana at: http://$(kubectl get svc kube-prometheus-stack-grafana -n $NAMESPACE -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'):80"
```

### Production Environment

```bash
#!/bin/bash
# deploy-monitoring-prod.sh

set -e

NAMESPACE="monitoring"

echo "Deploying monitoring to production environment..."

# High-availability Prometheus
helm upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
  --namespace $NAMESPACE \
  --create-namespace \
  --set prometheus.prometheusSpec.retention=30d \
  --set prometheus.prometheusSpec.storageSpec.volumeClaimTemplate.spec.resources.requests.storage=100Gi \
  --set prometheus.prometheusSpec.storageSpec.volumeClaimTemplate.spec.storageClassName=gp3 \
  --set prometheus.prometheusSpec.resources.requests.cpu=2 \
  --set prometheus.prometheusSpec.resources.requests.memory=4Gi \
  --set prometheus.prometheusSpec.resources.limits.cpu=4 \
  --set prometheus.prometheusSpec.resources.limits.memory=8Gi \
  --set alertmanager.alertmanagerSpec.resources.requests.cpu=100m \
  --set alertmanager.alertmanagerSpec.resources.requests.memory=256Mi \
  --set grafana.adminPassword="$GRAFANA_ADMIN_PASSWORD"

# Production Jaeger
helm upgrade --install jaeger jaegertracing/jaeger \
  --namespace $NAMESPACE \
  --set query.enabled=true \
  --set collector.enabled=true \
  --set memory.maxTraces=100000 \
  --set elasticsearch.enabled=true \
  --set elasticsearch.resources.requests.memory=2Gi \
  --set elasticsearch.resources.limits.memory=4Gi \
  --set elasticsearch.volumeClaimTemplate.resources.requests.storage=50Gi

# Deploy all alerts
kubectl apply -f monitoring/alert-rules.yaml -n $NAMESPACE

# Deploy AlertManager configuration
kubectl create secret generic alertmanager-config \
  --from-file=alertmanager.yml=monitoring/alertmanager-config.yaml \
  --namespace $NAMESPACE \
  --dry-run=client -o yaml | kubectl apply -f -

echo "Monitoring deployed to production environment!"

# Get access URLs
GRAFANA_URL=$(kubectl get svc kube-prometheus-stack-grafana -n $NAMESPACE -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
JAEGER_URL=$(kubectl get svc jaeger-query -n $NAMESPACE -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')

echo "Grafana: http://$GRAFANA_URL"
echo "Jaeger: http://$JAEGER_URL:16686"
echo "Prometheus: http://$(kubectl get svc kube-prometheus-stack-prometheus -n $NAMESPACE -o jsonpath='{.status.loadBalancer.ingress[0].hostname}'):9090"
```

## Troubleshooting

### Common Issues

#### Prometheus Not Scraping Targets

```bash
# Check ServiceMonitor
kubectl get servicemonitors -n monitoring
kubectl describe servicemonitor sovr-services -n monitoring

# Check Prometheus configuration
kubectl get configmap kube-prometheus-stack-prometheus -n monitoring -o yaml

# Check target status
kubectl port-forward svc/kube-prometheus-stack-prometheus 9090:9090 -n monitoring
curl http://localhost:9090/api/v1/targets

# Check logs
kubectl logs -f deployment/kube-prometheus-stack-prometheus -n monitoring
```

#### Grafana Dashboards Not Loading

```bash
# Check Grafana logs
kubectl logs -f deployment/grafana -n monitoring

# Check data source configuration
kubectl get configmap kube-prometheus-stack-grafana-datasources -n monitoring -o yaml

# Reset Grafana admin password
kubectl delete secret kube-prometheus-stack-grafana -n monitoring
kubectl create secret generic kube-prometheus-stack-grafana \
  --from-literal=admin-user=admin \
  --from-literal=admin-password=admin \
  --namespace monitoring
```

#### AlertManager Not Sending Alerts

```bash
# Check AlertManager configuration
kubectl describe configmap alertmanager-main -n monitoring

# Test AlertManager API
kubectl port-forward svc/alertmanager-main 9093:9093 -n monitoring
curl http://localhost:9093/api/v1/alerts

# Check alert rules
kubectl describe prometheusrule kube-prometheus-stack-prometheus-rule-groups -n monitoring

# Verify AlertManager pod
kubectl logs -f deployment/alertmanager-main -n monitoring
```

#### High Memory Usage

```bash
# Check Prometheus memory usage
kubectl top pods -n monitoring

# Reduce retention
kubectl patch configmap kube-prometheus-stack-prometheus -n monitoring \
  --patch '{"data":{"prometheus.yml":"global:\n  retention: 7d\n"}}'

# Scale down replicas if needed
kubectl scale deployment kube-prometheus-stack-prometheus --replicas=1 -n monitoring
```

## Best Practices

### Metrics Collection

1. **Instrumentation**: Add custom metrics to all critical paths
2. **Cardinality**: Keep metric cardinality low to prevent memory issues
3. **Naming**: Use consistent naming conventions
4. **Labels**: Use meaningful labels, avoid high-cardinality values
5. **Scrape Intervals**: Use appropriate scrape intervals for different metrics

### Alerting

1. **Alert Fatigue**: Avoid too many alerts, focus on actionable ones
2. **Severity Levels**: Use appropriate severity levels
3. **Escalation**: Implement proper escalation paths
4. **Testing**: Regularly test alert routes and notifications
5. **Documentation**: Document all alert rules and response procedures

### Dashboard Design

1. **User Journey**: Design dashboards from user perspective
2. **Key Metrics**: Focus on most important metrics
3. **Interactivity**: Make dashboards interactive with drill-downs
4. **Performance**: Optimize dashboard queries for performance
5. **Accessibility**: Ensure dashboards are accessible to all team members

---

*Last Updated: October 30, 2025*
*Version: 1.0.0*
