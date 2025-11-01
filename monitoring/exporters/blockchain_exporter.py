#!/usr/bin/env python3
"""
Blockchain Metrics Exporter for Prometheus
Collects and exposes blockchain-related metrics
"""

import os
import time
import logging
import requests
from prometheus_client import start_http_server, Gauge, Counter, Histogram, generate_latest
from flask import Flask, request, jsonify, Response
from prometheus_client import CONTENT_TYPE_LATEST
import web3
from web3 import Web3
import numpy as np
from datetime import datetime

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)

class BlockchainMetrics:
    def __init__(self):
        # Network metrics
        self.block_height = Gauge('blockchain_block_height', 'Current block height', ['network'])
        self.network_hash_rate = Gauge('blockchain_network_hash_rate', 'Network hash rate', ['network'])
        self.network_difficulty = Gauge('blockchain_network_difficulty', 'Network difficulty', ['network'])
        self.gas_price = Gauge('blockchain_gas_price_gwei', 'Gas price in Gwei', ['network'])
        self.avg_block_time = Gauge('blockchain_avg_block_time_seconds', 'Average block time', ['network'])
        
        # Transaction metrics
        self.transaction_count = Counter('blockchain_transactions_total', 'Total transactions', ['network', 'status'])
        self.transaction_fee = Histogram('blockchain_transaction_fee_eth', 'Transaction fee in ETH', ['network'])
        self.confirmation_time = Histogram('blockchain_confirmation_time_seconds', 'Confirmation time', ['network'])
        self.pending_transactions = Gauge('blockchain_pending_transactions', 'Pending transactions', ['network'])
        
        # Node metrics
        self.node_sync_height = Gauge('blockchain_node_sync_height', 'Node sync height', ['node_id', 'network'])
        self.node_peer_count = Gauge('blockchain_node_peer_count', 'Node peer count', ['node_id'])
        self.node_blockchain_size = Gauge('blockchain_node_blockchain_size_gb', 'Blockchain size in GB', ['node_id'])
        self.node_cpu_usage = Gauge('blockchain_node_cpu_usage_percentage', 'Node CPU usage', ['node_id'])
        self.node_memory_usage = Gauge('blockchain_node_memory_usage_mb', 'Node memory usage', ['node_id'])
        
        # Bridge metrics
        self.bridge_transfers = Counter('bridge_transfers_total', 'Bridge transfers', ['bridge_name', 'direction'])
        self.bridge_value_transferred = Gauge('bridge_value_transferred_usd', 'Value transferred via bridge', ['bridge_name'])
        self.bridge_latency = Histogram('bridge_transfer_latency_seconds', 'Bridge transfer latency', ['bridge_name'])
        self.bridge_failure_rate = Gauge('bridge_failure_rate_percentage', 'Bridge failure rate', ['bridge_name'])
        
        # Smart contract metrics
        self.contract_calls = Counter('contract_calls_total', 'Contract calls', ['contract_name', 'function'])
        self.contract_gas_used = Histogram('contract_gas_used', 'Gas used by contract calls', ['contract_name', 'function'])
        self.contract_event_count = Counter('contract_events_total', 'Contract events', ['contract_name', 'event_type'])
        self.contract_storage_usage = Gauge('contract_storage_bytes', 'Contract storage usage', ['contract_name'])
        
        # DeFi metrics
        self.tvl = Gauge('defi_tvl_usd', 'Total Value Locked', ['protocol_name'])
        self.apr = Gauge('defi_apr_percentage', 'Annual Percentage Rate', ['protocol_name', 'pool'])
        self.liquidity_pool_size = Gauge('defi_liquidity_pool_size_usd', 'Liquidity pool size', ['protocol_name', 'pool'])
        self.apy = Gauge('defi_apy_percentage', 'Annual Percentage Yield', ['protocol_name', 'pool'])
        
        # Oracle metrics
        self.price_accuracy = Gauge('oracle_price_accuracy_percentage', 'Price feed accuracy', ['asset'])
        self.price_staleness = Gauge('oracle_price_staleness_seconds', 'Price feed staleness', ['asset'])
        self.update_frequency = Gauge('oracle_update_frequency_per_hour', 'Update frequency', ['asset'])

blockchain_metrics = BlockchainMetrics()

class BlockchainConnector:
    def __init__(self):
        # Ethereum mainnet
        self.eth_w3 = Web3(Web3.HTTPProvider(os.getenv('ETH_RPC_URL', 'https://mainnet.infura.io/v3/YOUR_KEY')))
        
        # Polygon
        self.polygon_w3 = Web3(Web3.HTTPProvider(os.getenv('POLYGON_RPC_URL', 'https://polygon-rpc.com')))
        
        # BSC
        self.bsc_w3 = Web3(Web3.HTTPProvider(os.getenv('BSC_RPC_URL', 'https://bsc-dataseed.binance.org')))
        
        # Solana
        self.solana_url = os.getenv('SOLANA_RPC_URL', 'https://api.mainnet-beta.solana.com')
        
        # Cache for metrics
        self.metrics_cache = {}
        self.cache_ttl = 60  # 60 seconds
    
    def get_ethereum_metrics(self):
        """Get Ethereum blockchain metrics"""
        try:
            # Block height
            latest_block = self.eth_w3.eth.block_number
            blockchain_metrics.block_height.labels(network='ethereum').set(latest_block)
            
            # Gas price
            gas_price = self.eth_w3.eth.gas_price / 1e9  # Convert to Gwei
            blockchain_metrics.gas_price.labels(network='ethereum').set(gas_price)
            
            # Average block time
            recent_blocks = []
            for i in range(10):
                block = self.eth_w3.eth.get_block(latest_block - i)
                recent_blocks.append(block.timestamp)
            
            if len(recent_blocks) > 1:
                avg_block_time = (recent_blocks[0] - recent_blocks[-1]) / (len(recent_blocks) - 1)
                blockchain_metrics.avg_block_time.labels(network='ethereum').set(avg_block_time)
            
            # Pending transactions
            pending_count = self.eth_w3.eth.get_transaction_count('0x0000000000000000000000000000000000000000', 'pending')
            blockchain_metrics.pending_transactions.labels(network='ethereum').set(pending_count)
            
        except Exception as e:
            logger.error(f"Error getting Ethereum metrics: {e}")
    
    def get_polygon_metrics(self):
        """Get Polygon blockchain metrics"""
        try:
            latest_block = self.polygon_w3.eth.block_number
            blockchain_metrics.block_height.labels(network='polygon').set(latest_block)
            
            gas_price = self.polygon_w3.eth.gas_price / 1e9
            blockchain_metrics.gas_price.labels(network='polygon').set(gas_price)
            
            # Get recent blocks for average time calculation
            recent_blocks = []
            for i in range(10):
                block = self.polygon_w3.eth.get_block(latest_block - i)
                recent_blocks.append(block.timestamp)
            
            if len(recent_blocks) > 1:
                avg_block_time = (recent_blocks[0] - recent_blocks[-1]) / (len(recent_blocks) - 1)
                blockchain_metrics.avg_block_time.labels(network='polygon').set(avg_block_time)
                
        except Exception as e:
            logger.error(f"Error getting Polygon metrics: {e}")
    
    def get_bsc_metrics(self):
        """Get BSC blockchain metrics"""
        try:
            latest_block = self.bsc_w3.eth.block_number
            blockchain_metrics.block_height.labels(network='bsc').set(latest_block)
            
            gas_price = self.bsc_w3.eth.gas_price / 1e9
            blockchain_metrics.gas_price.labels(network='bsc').set(gas_price)
            
        except Exception as e:
            logger.error(f"Error getting BSC metrics: {e}")
    
    def get_solana_metrics(self):
        """Get Solana blockchain metrics"""
        try:
            response = requests.post(self.solana_url, json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "getSlot"
            })
            
            if response.status_code == 200:
                slot = response.json()['result']
                blockchain_metrics.block_height.labels(network='solana').set(slot)
                
        except Exception as e:
            logger.error(f"Error getting Solana metrics: {e}")
    
    def get_defi_metrics(self):
        """Get DeFi protocol metrics"""
        try:
            # This would integrate with various DeFi protocol APIs
            # For demonstration, we'll simulate some metrics
            
            # Uniswap V3 TVL
            uniswap_tvl = 5.2e9  # $5.2B
            blockchain_metrics.tvl.labels(protocol_name='uniswap_v3').set(uniswap_tvl)
            
            # Aave V3 TVL
            aave_tvl = 8.7e9  # $8.7B
            blockchain_metrics.tvl.labels(protocol_name='aave_v3').set(aave_tvl)
            
            # Compound III TVL
            compound_tvl = 3.1e9  # $3.1B
            blockchain_metrics.tvl.labels(protocol_name='compound_v3').set(compound_tvl)
            
        except Exception as e:
            logger.error(f"Error getting DeFi metrics: {e}")
    
    def get_bridge_metrics(self):
        """Get cross-chain bridge metrics"""
        try:
            # Simulate bridge metrics
            blockchain_metrics.bridge_transfers.labels(
                bridge_name='arbitrum_bridge', 
                direction='eth_to_arbitrum'
            ).inc(156)
            
            blockchain_metrics.bridge_transfers.labels(
                bridge_name='polygon_bridge', 
                direction='eth_to_polygon'
            ).inc(243)
            
            blockchain_metrics.bridge_value_transferred.labels(
                bridge_name='arbitrum_bridge'
            ).set(2.5e6)
            
            blockchain_metrics.bridge_value_transferred.labels(
                bridge_name='polygon_bridge'
            ).set(1.8e6)
            
        except Exception as e:
            logger.error(f"Error getting bridge metrics: {e}")

@app.route('/metrics')
def metrics():
    """Prometheus metrics endpoint"""
    blockchain_collector.collect_all_metrics()
    return Response(generate_latest(), mimetype=CONTENT_TYPE_LATEST)

@app.route('/health')
def health():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'networks': ['ethereum', 'polygon', 'bsc', 'solana'],
        'timestamp': datetime.utcnow().isoformat(),
        'version': '1.0.0'
    })

@app.route('/network/<network>/metrics')
def network_metrics(network):
    """Get metrics for specific network"""
    try:
        if network == 'ethereum':
            blockchain_collector.get_ethereum_metrics()
        elif network == 'polygon':
            blockchain_collector.get_polygon_metrics()
        elif network == 'bsc':
            blockchain_collector.get_bsc_metrics()
        elif network == 'solana':
            blockchain_collector.get_solana_metrics()
        else:
            return jsonify({'error': 'Unknown network'}), 400
            
        return jsonify({'status': f'{network} metrics updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

class BlockchainMetricsCollector:
    def __init__(self):
        self.blockchain_connector = BlockchainConnector()
    
    def collect_all_metrics(self):
        """Collect all blockchain metrics"""
        logger.info("Starting blockchain metrics collection")
        
        self.blockchain_connector.get_ethereum_metrics()
        self.blockchain_connector.get_polygon_metrics()
        self.blockchain_connector.get_bsc_metrics()
        self.blockchain_connector.get_solana_metrics()
        self.blockchain_connector.get_defi_metrics()
        self.blockchain_connector.get_bridge_metrics()
        
        logger.info("Blockchain metrics collection completed")

if __name__ == '__main__':
    # Initialize collector
    blockchain_collector = BlockchainMetricsCollector()
    
    # Start Prometheus metrics server
    port = int(os.getenv('BLOCKCHAIN_METRICS_PORT', 8081))
    start_http_server(port)
    
    logger.info(f"Blockchain metrics exporter started on port {port}")
    
    # Main collection loop
    while True:
        blockchain_collector.collect_all_metrics()
        time.sleep(60)  # Collect metrics every minute
