#!/usr/bin/env python3
import json
import random
import time
import threading
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn
from urllib.parse import urlparse, parse_qs
import string

class CORSRequestHandler(BaseHTTPRequestHandler):
    def _set_headers(self, status_code=200, content_type='application/json'):
        self.send_response(status_code)
        self.send_header('Content-type', content_type)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.end_headers()
    
    def do_OPTIONS(self):
        self._set_headers()
    
    def do_GET(self):
        parsed_path = urlparse(self.path)
        path = parsed_path.path
        
        # Health check
        if path == '/health':
            self._set_headers()
            response = {'status': 'healthy', 'timestamp': int(time.time() * 1000)}
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Account balance
        if path.startswith('/api/accounts/') and path.endswith('/balance'):
            self._set_headers()
            response = {
                'success': True,
                'data': {
                    'ETH': {
                        'balance': f'{random.uniform(1, 10):.4f}',
                        'usdValue': f'{random.uniform(2000, 20000):.2f}',
                        'chainId': 84532,
                        'network': 'Base Sepolia'
                    },
                    'USDC': {
                        'balance': f'{random.uniform(500, 5000):.2f}',
                        'usdValue': f'{random.uniform(500, 5000):.2f}',
                        'chainId': 84532,
                        'network': 'Base Sepolia'
                    },
                    'USDT': {
                        'balance': f'{random.uniform(300, 3000):.2f}',
                        'usdValue': f'{random.uniform(300, 3000):.2f}',
                        'chainId': 84532,
                        'network': 'Base Sepolia'
                    }
                }
            }
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Account info
        if path.startswith('/api/accounts/'):
            self._set_headers()
            address = path.split('/')[-1]
            response = {
                'success': True,
                'data': {
                    'address': address,
                    'isVerified': True,
                    'kycStatus': 'verified',
                    'created': int(time.time() * 1000) - 2592000000,
                    'lastActive': int(time.time() * 1000)
                }
            }
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Transactions
        if path == '/api/transactions':
            self._set_headers()
            transactions = []
            for i in range(20):
                tx_type = random.choice(['send', 'receive', 'swap', 'payment'])
                transactions.append({
                    'id': ''.join(random.choices(string.ascii_lowercase + string.digits, k=9)),
                    'hash': '0x' + ''.join(random.choices(string.hexdigits.lower(), k=64)),
                    'from': '0x' + ''.join(random.choices(string.hexdigits.lower(), k=40)),
                    'to': '0x' + ''.join(random.choices(string.hexdigits.lower(), k=40)),
                    'amount': f'{random.uniform(0.1, 10):.4f}',
                    'token': random.choice(['ETH', 'USDC', 'USDT', 'DAI']),
                    'status': 'pending' if i < 3 else 'confirmed',
                    'timestamp': int(time.time() * 1000) - (i * 3600000),
                    'type': tx_type,
                    'fee': f'{random.uniform(0.0001, 0.01):.6f}',
                    'blockNumber': 19000000 + i
                })
            response = {
                'success': True,
                'data': transactions,
                'pagination': {
                    'page': 1,
                    'limit': 50,
                    'total': len(transactions),
                    'totalPages': 1
                }
            }
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Wallet info
        if path.startswith('/api/wallets/'):
            if path.endswith('/tokens'):
                self._set_headers()
                tokens = []
                for symbol in ['ETH', 'USDC', 'USDT']:
                    tokens.append({
                        'symbol': symbol,
                        'balance': f'{random.uniform(1, 1000):.4f}',
                        'usdValue': f'{random.uniform(1000, 10000):.2f}',
                        'chainId': 84532,
                        'network': 'Base Sepolia',
                        'address': '0x' + ''.join(random.choices(string.hexdigits.lower(), k=40))
                    })
                response = {'success': True, 'data': tokens}
                self.wfile.write(json.dumps(response).encode())
                return
            else:
                self._set_headers()
                response = {
                    'success': True,
                    'data': {
                        'address': path.split('/')[-1],
                        'networks': ['Ethereum', 'Base Sepolia', 'Polygon']
                    }
                }
                self.wfile.write(json.dumps(response).encode())
                return
        
        # Compliance status
        if path.startswith('/api/compliance/status/'):
            self._set_headers()
            response = {
                'success': True,
                'data': {
                    'kycStatus': 'verified',
                    'amlStatus': 'passed',
                    'complianceScore': 98,
                    'checks': [
                        {'id': '1', 'type': 'kyc', 'status': 'passed', 'timestamp': int(time.time() * 1000) - 86400000},
                        {'id': '2', 'type': 'aml', 'status': 'passed', 'timestamp': int(time.time() * 1000) - 82800000},
                        {'id': '3', 'type': 'ofac', 'status': 'passed', 'timestamp': int(time.time() * 1000) - 79200000},
                        {'id': '4', 'type': 'pci', 'status': 'review', 'timestamp': int(time.time() * 1000) - 3600000},
                    ]
                }
            }
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Payments
        if path == '/api/payments':
            self._set_headers()
            payments = [
                {
                    'id': 'pay_1',
                    'amount': '1250.00',
                    'currency': 'USD',
                    'status': 'completed',
                    'method': 'crypto',
                    'recipient': '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb',
                    'timestamp': int(time.time() * 1000) - 7200000
                },
                {
                    'id': 'pay_2',
                    'amount': '750.50',
                    'currency': 'USD',
                    'status': 'processing',
                    'method': 'card',
                    'recipient': 'Acme Corp',
                    'timestamp': int(time.time() * 1000) - 3600000
                }
            ]
            response = {'success': True, 'data': payments}
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Analytics dashboard
        if path == '/api/analytics/dashboard':
            self._set_headers()
            response = {
                'success': True,
                'data': {
                    'totalBalance': 245678.90,
                    'totalTransactions': 1247,
                    'monthlyVolume': 45230.50,
                    'complianceScore': 98,
                    'activePayments': 3,
                    'transactionData': [
                        {'time': '00:00', 'volume': 1200, 'count': 15},
                        {'time': '04:00', 'volume': 800, 'count': 8},
                        {'time': '08:00', 'volume': 2100, 'count': 25},
                        {'time': '12:00', 'volume': 3200, 'count': 40},
                        {'time': '16:00', 'volume': 2800, 'count': 35},
                        {'time': '20:00', 'volume': 1900, 'count': 20}
                    ]
                }
            }
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Default 404
        self._set_headers(404)
        self.wfile.write(json.dumps({'error': 'Not found'}).encode())
    
    def do_POST(self):
        content_length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_length) if content_length > 0 else b'{}'
        
        try:
            data = json.loads(body.decode()) if body else {}
        except:
            data = {}
        
        path = urlparse(self.path).path
        
        # Create transaction
        if path == '/api/transactions':
            self._set_headers(201)
            response = {
                'success': True,
                'data': {
                    'id': ''.join(random.choices(string.ascii_lowercase + string.digits, k=9)),
                    'hash': '0x' + ''.join(random.choices(string.hexdigits.lower(), k=64)),
                    'from': data.get('from', ''),
                    'to': data.get('to', ''),
                    'amount': data.get('amount', ''),
                    'token': data.get('token', 'ETH'),
                    'status': 'pending',
                    'timestamp': int(time.time() * 1000),
                    'type': 'send'
                }
            }
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Compliance check
        if path == '/api/compliance/check':
            self._set_headers()
            response = {
                'success': True,
                'data': {
                    'id': ''.join(random.choices(string.ascii_lowercase + string.digits, k=9)),
                    'type': data.get('type', 'kyc'),
                    'status': 'passed',
                    'timestamp': int(time.time() * 1000),
                    'details': f'{data.get("type", "").upper()} check completed successfully'
                }
            }
            self.wfile.write(json.dumps(response).encode())
            return
        
        # Create payment
        if path == '/api/payments':
            self._set_headers(201)
            response = {
                'success': True,
                'data': {
                    'id': 'pay_' + ''.join(random.choices(string.ascii_lowercase + string.digits, k=9)),
                    'amount': data.get('amount', ''),
                    'currency': 'USD',
                    'status': 'processing',
                    'method': data.get('method', 'crypto'),
                    'recipient': data.get('recipient', ''),
                    'timestamp': int(time.time() * 1000)
                }
            }
            self.wfile.write(json.dumps(response).encode())
            return
        
        self._set_headers(404)
        self.wfile.write(json.dumps({'error': 'Not found'}).encode())
    
    def log_message(self, format, *args):
        print(f"[{self.log_date_time_string()}] {format % args}")

class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    """Handle requests in a separate thread."""

if __name__ == '__main__':
    PORT = 3001
    server = ThreadedHTTPServer(('0.0.0.0', PORT), CORSRequestHandler)
    print(f'Mock Backend Server running on port {PORT}')
    print(f'HTTP API: http://localhost:{PORT}')
    print('\nAvailable endpoints:')
    print('  GET  /health')
    print('  GET  /api/accounts/:address')
    print('  GET  /api/accounts/:address/balance')
    print('  GET  /api/transactions')
    print('  POST /api/transactions')
    print('  GET  /api/wallets/:address')
    print('  GET  /api/compliance/status/:address')
    print('  GET  /api/payments')
    print('  GET  /api/analytics/dashboard')
    print('\nPress Ctrl+C to stop...\n')
    
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nShutting down server...')
        server.shutdown()
