const express = require('express');
const cors = require('cors');
const WebSocket = require('ws');
const http = require('http');

// Create Express app
const app = express();
app.use(cors());
app.use(express.json());

// Create HTTP server
const server = http.createServer(app);

// Create WebSocket server
const wss = new WebSocket.Server({ server });

// WebSocket connection handling
wss.on('connection', (ws) => {
  console.log('WebSocket client connected');
  
  ws.send(JSON.stringify({ type: 'connection', payload: { status: 'connected' } }));
  
  // Send periodic updates
  const interval = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      // Send random transaction update
      ws.send(JSON.stringify({
        type: 'transaction_update',
        payload: {
          id: Math.random().toString(36).substr(2, 9),
          status: 'confirmed',
          timestamp: Date.now()
        }
      }));
    }
  }, 30000); // Every 30 seconds
  
  ws.on('close', () => {
    console.log('WebSocket client disconnected');
    clearInterval(interval);
  });
});

// Mock data generators
const generateTransactions = (count = 20) => {
  const transactions = [];
  const types = ['send', 'receive', 'swap', 'payment'];
  const statuses = ['confirmed', 'pending', 'failed'];
  const tokens = ['ETH', 'USDC', 'USDT', 'DAI'];
  
  for (let i = 0; i < count; i++) {
    const type = types[Math.floor(Math.random() * types.length)];
    const amount = (Math.random() * 10).toFixed(4);
    
    transactions.push({
      id: Math.random().toString(36).substr(2, 9),
      hash: '0x' + Math.random().toString(36).substr(2, 64),
      from: '0x' + Math.random().toString(36).substr(2, 40),
      to: '0x' + Math.random().toString(36).substr(2, 40),
      amount,
      token: tokens[Math.floor(Math.random() * tokens.length)],
      status: i < 3 ? statuses[1] : statuses[0], // First 3 pending
      timestamp: Date.now() - (i * 3600000), // Spread over hours
      type,
      fee: (Math.random() * 0.01).toFixed(6),
      blockNumber: 19000000 + i
    });
  }
  
  return transactions;
};

const generateWalletBalances = () => {
  return {
    ETH: {
      balance: (Math.random() * 10 + 1).toFixed(4),
      usdValue: (Math.random() * 20000 + 2000).toFixed(2),
      chainId: 84532,
      network: 'Base Sepolia'
    },
    USDC: {
      balance: (Math.random() * 5000 + 500).toFixed(2),
      usdValue: (Math.random() * 5000 + 500).toFixed(2),
      chainId: 84532,
      network: 'Base Sepolia'
    },
    USDT: {
      balance: (Math.random() * 3000 + 300).toFixed(2),
      usdValue: (Math.random() * 3000 + 300).toFixed(2),
      chainId: 84532,
      network: 'Base Sepolia'
    }
  };
};

const generateComplianceChecks = () => {
  return [
    { id: '1', type: 'kyc', status: 'passed', timestamp: Date.now() - 86400000, details: 'KYC verification completed' },
    { id: '2', type: 'aml', status: 'passed', timestamp: Date.now() - 82800000, details: 'AML screening clear' },
    { id: '3', type: 'ofac', status: 'passed', timestamp: Date.now() - 79200000, details: 'OFAC sanctions check passed' },
    { id: '4', type: 'pci', status: 'review', timestamp: Date.now() - 3600000, details: 'PCI DSS compliance review in progress' },
  ];
};

const generatePayments = () => {
  return [
    {
      id: 'pay_1',
      amount: '1250.00',
      currency: 'USD',
      status: 'completed',
      method: 'crypto',
      recipient: '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb',
      timestamp: Date.now() - 7200000,
      metadata: { orderId: 'ORD-12345' }
    },
    {
      id: 'pay_2',
      amount: '750.50',
      currency: 'USD',
      status: 'processing',
      method: 'card',
      recipient: 'Acme Corp',
      timestamp: Date.now() - 3600000,
      metadata: { invoiceId: 'INV-67890' }
    },
    {
      id: 'pay_3',
      amount: '2300.00',
      currency: 'USD',
      status: 'completed',
      method: 'bank',
      recipient: 'Tech Solutions Inc',
      timestamp: Date.now() - 10800000,
      metadata: { reference: 'REF-001' }
    }
  ];
};

// API Routes

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: Date.now() });
});

// Account APIs (Port 3002)
app.get('/api/accounts/:address', (req, res) => {
  res.json({
    success: true,
    data: {
      address: req.params.address,
      isVerified: true,
      kycStatus: 'verified',
      created: Date.now() - 2592000000, // 30 days ago
      lastActive: Date.now()
    }
  });
});

app.get('/api/accounts/:address/balance', (req, res) => {
  res.json({
    success: true,
    data: generateWalletBalances()
  });
});

// Transaction APIs (Port 3004)
app.get('/api/transactions', (req, res) => {
  const transactions = generateTransactions();
  res.json({
    success: true,
    data: transactions,
    pagination: {
      page: 1,
      limit: 50,
      total: transactions.length,
      totalPages: 1
    }
  });
});

app.get('/api/transactions/:id', (req, res) => {
  const transactions = generateTransactions();
  res.json({
    success: true,
    data: transactions[0]
  });
});

app.post('/api/transactions', (req, res) => {
  const { from, to, amount, token } = req.body;
  
  const newTx = {
    id: Math.random().toString(36).substr(2, 9),
    hash: '0x' + Math.random().toString(36).substr(2, 64),
    from,
    to,
    amount,
    token: token || 'ETH',
    status: 'pending',
    timestamp: Date.now(),
    type: 'send',
    fee: (Math.random() * 0.01).toFixed(6)
  };
  
  res.json({ success: true, data: newTx });
});

// Wallet APIs (Port 3003)
app.get('/api/wallets/:address', (req, res) => {
  res.json({
    success: true,
    data: {
      address: req.params.address,
      balances: generateWalletBalances(),
      networks: ['Ethereum', 'Base Sepolia', 'Polygon']
    }
  });
});

app.get('/api/wallets/:address/tokens', (req, res) => {
  res.json({
    success: true,
    data: Object.entries(generateWalletBalances()).map(([symbol, data]) => ({
      symbol,
      ...data,
      address: '0x' + Math.random().toString(36).substr(2, 40)
    }))
  });
});

// Compliance APIs (Port 3005)
app.get('/api/compliance/status/:address', (req, res) => {
  res.json({
    success: true,
    data: {
      address: req.params.address,
      kycStatus: 'verified',
      amlStatus: 'passed',
      complianceScore: 98,
      checks: generateComplianceChecks()
    }
  });
});

app.post('/api/compliance/check', (req, res) => {
  const { address, type } = req.body;
  
  res.json({
    success: true,
    data: {
      id: Math.random().toString(36).substr(2, 9),
      type,
      status: 'passed',
      timestamp: Date.now(),
      details: `${type.toUpperCase()} check completed successfully`
    }
  });
});

// Payment APIs
app.get('/api/payments', (req, res) => {
  res.json({
    success: true,
    data: generatePayments()
  });
});

app.post('/api/payments', (req, res) => {
  const { amount, method, recipient } = req.body;
  
  res.json({
    success: true,
    data: {
      id: 'pay_' + Math.random().toString(36).substr(2, 9),
      amount,
      currency: 'USD',
      status: 'processing',
      method,
      recipient,
      timestamp: Date.now()
    }
  });
});

// Analytics APIs
app.get('/api/analytics/dashboard', (req, res) => {
  res.json({
    success: true,
    data: {
      totalBalance: 245678.90,
      totalTransactions: 1247,
      monthlyVolume: 45230.50,
      complianceScore: 98,
      activePayments: 3,
      transactionData: [
        { time: '00:00', volume: 1200, count: 15 },
        { time: '04:00', volume: 800, count: 8 },
        { time: '08:00', volume: 2100, count: 25 },
        { time: '12:00', volume: 3200, count: 40 },
        { time: '16:00', volume: 2800, count: 35 },
        { time: '20:00', volume: 1900, count: 20 }
      ]
    }
  });
});

// Start server on port 3001 (API Gateway)
const PORT = 3001;
server.listen(PORT, () => {
  console.log(`Mock Backend Server running on port ${PORT}`);
  console.log(`HTTP API: http://localhost:${PORT}`);
  console.log(`WebSocket: ws://localhost:${PORT}`);
  console.log('\nAvailable endpoints:');
  console.log('  GET  /health');
  console.log('  GET  /api/accounts/:address');
  console.log('  GET  /api/accounts/:address/balance');
  console.log('  GET  /api/transactions');
  console.log('  POST /api/transactions');
  console.log('  GET  /api/wallets/:address');
  console.log('  GET  /api/compliance/status/:address');
  console.log('  GET  /api/payments');
  console.log('  GET  /api/analytics/dashboard');
});
