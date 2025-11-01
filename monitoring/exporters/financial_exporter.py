#!/usr/bin/env python3
"""
Financial Metrics Exporter for Prometheus
Collects and exposes financial and business metrics
"""

import os
import time
import logging
import json
import requests
from prometheus_client import start_http_server, Gauge, Counter, Histogram, generate_latest
from flask import Flask, request, jsonify, Response
from prometheus_client import CONTENT_TYPE_LATEST
import psycopg2
from redis import Redis
import numpy as np
from datetime import datetime, timedelta

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)

# Prometheus Metrics
class FinancialMetrics:
    def __init__(self):
        # Account metrics
        self.account_balance = Gauge('account_balance_usd', 'Account balance in USD', ['account_id', 'account_type'])
        self.account_count = Gauge('account_count_total', 'Total number of accounts', ['account_type'])
        self.account_change = Gauge('account_balance_change_rate', 'Account balance change rate', ['account_id'])
        
        # Transaction metrics
        self.transaction_amount = Histogram('transaction_amount_usd', 'Transaction amount in USD', ['currency', 'type'])
        self.transaction_count = Counter('transaction_count_total', 'Total transaction count', ['status', 'currency'])
        self.transaction_failures = Counter('transaction_failures_total', 'Failed transactions', ['failure_reason'])
        self.transaction_volume = Gauge('transaction_volume_usd', 'Transaction volume in USD', ['timeframe'])
        
        # Revenue metrics
        self.revenue = Gauge('revenue_usd', 'Total revenue', ['timeframe'])
        self.revenue_rate = Gauge('revenue_rate_usd_per_hour', 'Revenue rate per hour')
        self.transaction_fees = Gauge('transaction_fees_usd', 'Transaction fees collected', ['timeframe'])
        
        # Compliance metrics
        self.kyc_completed = Counter('kyc_completed_total', 'KYC completions', ['country'])
        self.kyc_failed = Counter('kyc_failed_total', 'KYC failures', ['failure_reason'])
        self.compliance_flags = Counter('compliance_flags_total', 'Compliance flags', ['flag_type'])
        self.sanctions_screening = Counter('sanctions_screening_total', 'Sanctions screening results', ['result'])
        
        # Risk metrics
        self.fraud_score = Gauge('fraud_score', 'Average fraud score', ['account_id'])
        self.risk_alerts = Counter('risk_alerts_total', 'Risk alerts', ['risk_level'])
        self.suspicious_transactions = Counter('suspicious_transactions_total', 'Suspicious transactions', ['suspicion_type'])
        
        # Blockchain metrics
        self.blockchain_transaction_cost = Gauge('blockchain_transaction_cost_eth', 'Blockchain transaction cost in ETH', ['network'])
        self.confirmation_time = Histogram('blockchain_confirmation_time_seconds', 'Blockchain confirmation time', ['network'])
        self.gas_price = Gauge('blockchain_gas_price_gwei', 'Gas price in Gwei', ['network'])
        self.block_height = Gauge('blockchain_block_height', 'Current block height', ['network'])
        
        # Performance metrics
        self.latency = Histogram('api_request_latency_seconds', 'API request latency')
        self.throughput = Gauge('api_requests_per_second', 'API requests per second')
        self.error_rate = Gauge('api_error_rate_percentage', 'API error rate percentage')
        
        # Cache metrics
        self.cache_hit_rate = Gauge('cache_hit_rate_percentage', 'Cache hit rate percentage')
        self.cache_misses = Counter('cache_misses_total', 'Cache misses', ['cache_type'])
        
        # WebSocket metrics
        self.websocket_connections = Gauge('websocket_connections_active', 'Active WebSocket connections')
        self.message_queue_depth = Gauge('message_queue_depth', 'Message queue depth')
        
        # Queue metrics
        self.queue_size = Gauge('queue_size', 'Queue size', ['queue_name'])
        self.queue_processing_time = Histogram('queue_processing_time_seconds', 'Queue processing time', ['queue_name'])
        
        # Resource metrics
        self.cpu_usage = Gauge('application_cpu_usage_percentage', 'Application CPU usage')
        self.memory_usage = Gauge('application_memory_usage_mb', 'Application memory usage')
        self.database_connections = Gauge('database_connections_active', 'Active database connections')
        
        # Security metrics
        self.failed_login_attempts = Counter('failed_login_attempts_total', 'Failed login attempts', ['ip_address'])
        self.suspicious_ips = Gauge('suspicious_ips_count', 'Number of suspicious IPs')
        self.security_scan_attempts = Counter('security_scan_attempts_total', 'Security scan attempts')
        
        # Custom business metrics
        self.active_users = Gauge('active_users_count', 'Number of active users', ['timeframe'])
        self.user_acquisition_rate = Gauge('user_acquisition_rate', 'User acquisition rate')
        self.retention_rate = Gauge('user_retention_rate', 'User retention rate', ['cohort'])
        self.customer_lifetime_value = Gauge('customer_lifetime_value_usd', 'Customer lifetime value', ['customer_segment'])

financial_metrics = FinancialMetrics()

class DatabaseConnector:
    def __init__(self):
        self.postgres_url = os.getenv('POSTGRES_URL', 'postgresql://postgres:password@postgres:5432/fintech')
        self.redis_url = os.getenv('REDIS_URL', 'redis://redis:6379/0')
    
    def get_db_connection(self):
        try:
            return psycopg2.connect(self.postgres_url)
        except Exception as e:
            logger.error(f"Database connection error: {e}")
            return None
    
    def get_redis_connection(self):
        try:
            return Redis.from_url(self.redis_url)
        except Exception as e:
            logger.error(f"Redis connection error: {e}")
            return None

db_connector = DatabaseConnector()

class MetricsCollector:
    def __init__(self):
        self.db_conn = db_connector.get_db_connection()
        self.redis_conn = db_connector.get_redis_connection()
    
    def collect_account_metrics(self):
        """Collect account-related metrics"""
        try:
            with self.db_conn.cursor() as cur:
                # Get account balances
                cur.execute("""
                    SELECT account_id, account_type, balance_usd
                    FROM accounts
                    WHERE updated_at > NOW() - INTERVAL '1 hour'
                """)
                accounts = cur.fetchall()
                
                for account_id, account_type, balance in accounts:
                    financial_metrics.account_balance.labels(
                        account_id=account_id, 
                        account_type=account_type
                    ).set(balance)
                
                # Get account count by type
                cur.execute("""
                    SELECT account_type, COUNT(*) as count
                    FROM accounts
                    GROUP BY account_type
                """)
                for account_type, count in cur.fetchall():
                    financial_metrics.account_count.labels(account_type=account_type).set(count)
                    
        except Exception as e:
            logger.error(f"Error collecting account metrics: {e}")
    
    def collect_transaction_metrics(self):
        """Collect transaction-related metrics"""
        try:
            with self.db_conn.cursor() as cur:
                # Get transaction statistics
                cur.execute("""
                    SELECT 
                        status, 
                        currency, 
                        COUNT(*) as count,
                        AVG(amount_usd) as avg_amount,
                        SUM(amount_usd) as total_volume
                    FROM transactions 
                    WHERE created_at > NOW() - INTERVAL '1 hour'
                    GROUP BY status, currency
                """)
                
                for status, currency, count, avg_amount, total_volume in cur.fetchall():
                    financial_metrics.transaction_count.labels(
                        status=status, 
                        currency=currency
                    ).inc(count)
                    
                    if avg_amount:
                        financial_metrics.transaction_amount.labels(
                            currency=currency, 
                            type=status
                        ).observe(avg_amount)
                
                # Get transaction volume by timeframe
                cur.execute("""
                    SELECT 
                        DATE_TRUNC('hour', created_at) as hour,
                        SUM(amount_usd) as volume
                    FROM transactions
                    WHERE created_at > NOW() - INTERVAL '24 hours'
                    GROUP BY DATE_TRUNC('hour', created_at)
                    ORDER BY hour
                """)
                
                for hour, volume in cur.fetchall():
                    financial_metrics.transaction_volume.labels(
                        timeframe=hour.isoformat()
                    ).set(volume or 0)
                    
        except Exception as e:
            logger.error(f"Error collecting transaction metrics: {e}")
    
    def collect_revenue_metrics(self):
        """Collect revenue-related metrics"""
        try:
            with self.db_conn.cursor() as cur:
                # Daily revenue
                cur.execute("""
                    SELECT 
                        DATE(created_at) as date,
                        SUM(fee_amount_usd) as revenue
                    FROM transactions
                    WHERE created_at > NOW() - INTERVAL '30 days'
                    GROUP BY DATE(created_at)
                    ORDER BY date
                """)
                
                daily_revenue = {}
                for date, revenue in cur.fetchall():
                    daily_revenue[date.isoformat()] = revenue or 0
                    financial_metrics.revenue.labels(timeframe='daily').set(revenue or 0)
                
                # Hourly revenue rate
                cur.execute("""
                    SELECT 
                        DATE_TRUNC('hour', created_at) as hour,
                        SUM(fee_amount_usd) as revenue
                    FROM transactions
                    WHERE created_at > NOW() - INTERVAL '24 hours'
                    GROUP BY DATE_TRUNC('hour', created_at)
                """)
                
                total_hourly_revenue = sum(revenue or 0 for _, revenue in cur.fetchall())
                financial_metrics.revenue_rate.set(total_hourly_revenue)
                
        except Exception as e:
            logger.error(f"Error collecting revenue metrics: {e}")
    
    def collect_compliance_metrics(self):
        """Collect compliance-related metrics"""
        try:
            with self.db_conn.cursor() as cur:
                # KYC metrics
                cur.execute("""
                    SELECT country, COUNT(*) as completed
                    FROM kyc_records
                    WHERE status = 'completed' AND completed_at > NOW() - INTERVAL '24 hours'
                    GROUP BY country
                """)
                
                for country, completed in cur.fetchall():
                    financial_metrics.kyc_completed.labels(country=country).inc(completed)
                
                # Compliance flags
                cur.execute("""
                    SELECT flag_type, COUNT(*) as count
                    FROM compliance_flags
                    WHERE created_at > NOW() - INTERVAL '24 hours'
                    GROUP BY flag_type
                """)
                
                for flag_type, count in cur.fetchall():
                    financial_metrics.compliance_flags.labels(flag_type=flag_type).inc(count)
                    
        except Exception as e:
            logger.error(f"Error collecting compliance metrics: {e}")
    
    def collect_performance_metrics(self):
        """Collect application performance metrics"""
        try:
            # Get performance data from Redis
            if self.redis_conn:
                latency_data = self.redis_conn.lrange('api_latency', 0, -1)
                if latency_data:
                    latencies = [float(x) for x in latency_data]
                    if latencies:
                        financial_metrics.latency.observe(np.mean(latencies))
                
                # Cache hit rate
                hits = self.redis_conn.get('cache_hits')
                misses = self.redis_conn.get('cache_misses')
                
                if hits and misses:
                    hit_rate = int(hits) / (int(hits) + int(misses)) * 100
                    financial_metrics.cache_hit_rate.set(hit_rate)
                
                # WebSocket connections
                ws_connections = self.redis_conn.get('websocket_connections')
                if ws_connections:
                    financial_metrics.websocket_connections.set(int(ws_connections))
                    
        except Exception as e:
            logger.error(f"Error collecting performance metrics: {e}")
    
    def collect_all_metrics(self):
        """Collect all metrics"""
        logger.info("Starting metrics collection")
        
        self.collect_account_metrics()
        self.collect_transaction_metrics()
        self.collect_revenue_metrics()
        self.collect_compliance_metrics()
        self.collect_performance_metrics()
        
        logger.info("Metrics collection completed")

@app.route('/metrics')
def metrics():
    """Prometheus metrics endpoint"""
    metrics_collector.collect_all_metrics()
    return Response(generate_latest(), mimetype=CONTENT_TYPE_LATEST)

@app.route('/health')
def health():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'timestamp': datetime.utcnow().isoformat(),
        'version': '1.0.0'
    })

@app.route('/metrics/summary')
def metrics_summary():
    """Get metrics summary"""
    return jsonify({
        'accounts_tracked': len(financial_metrics.account_balance._metrics),
        'transaction_count': financial_metrics.transaction_count._value,
        'revenue_rate': financial_metrics.revenue_rate._value,
        'last_update': datetime.utcnow().isoformat()
    })

@app.route('/reset')
def reset_metrics():
    """Reset all metrics (for testing)"""
    try:
        # This would typically be protected
        financial_metrics.account_balance._metrics.clear()
        financial_metrics.transaction_count._value = 0
        financial_metrics.compliance_flags._value = 0
        return jsonify({'status': 'reset'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    # Initialize metrics collector
    metrics_collector = MetricsCollector()
    
    # Start Prometheus metrics server
    port = int(os.getenv('METRICS_PORT', 8080))
    start_http_server(port)
    
    logger.info(f"Financial metrics exporter started on port {port}")
    
    # Main collection loop
    while True:
        metrics_collector.collect_all_metrics()
        time.sleep(30)  # Collect metrics every 30 seconds
