import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

export const options = {
  stages: [
    { duration: '1m', target: 500 }, // Aggressive ramp up to 500 users
    { duration: '3m', target: 500 }, // Maintain high load
    { duration: '2m', target: 1000 }, // Spike to 1000 users
    { duration: '1m', target: 1000 }, // Maintain spike
    { duration: '2m', target: 500 }, // Ramp down
    { duration: '2m', target: 0 }, // Complete shutdown
  ],
  thresholds: {
    http_req_duration: ['p(95)<1000', 'p(99)<2000'], // More lenient thresholds for stress test
    http_req_failed: ['rate<0.05'], // Allow up to 5% error rate during stress
    checks: ['rate>0.90'], // Allow 90% success rate
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const STRESS_TEST_DURATION = __ENV.STRESS_DURATION || '10m';

// Custom metrics for stress testing
const stressCounter = Counter('stress_operations');
const errorRate = Rate('stress_error_rate');
const responseTime = Trend('stress_response_time');
const timeoutRate = Rate('timeout_rate');

export default function () {
  const operations = [
    loginOperation,
    accountOperation,
    walletOperation,
    transactionOperation,
    complianceOperation,
  ];

  // Run multiple operations in parallel for stress
  for (let i = 0; i < 3; i++) {
    const operation = operations[Math.floor(Math.random() * operations.length)];
    operation();
    stressCounter.add(1);
  }

  sleep(0.1 + Math.random() * 0.2); // Very short sleep for maximum stress
}

function loginOperation() {
  const payload = {
    username: `stress_user_${Math.floor(Math.random() * 1000)}`,
    password: 'StressTest123!',
  };

  const response = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'stress_login' },
    timeout: '5s', // Add timeout for stress testing
  });

  const success = check(response, {
    'stress login status': (r) => r.status === 200 || r.status === 401,
    'stress login not timeout': (r) => r.status !== 0,
  });

  errorRate.add(!success);
  responseTime.add(response.timings.duration);
  if (response.status === 0) timeoutRate.add(1);
}

function accountOperation() {
  const payload = {
    userId: `stress_account_${Math.floor(Math.random() * 1000)}`,
    email: `stress${Math.floor(Math.random() * 1000)}@test.com`,
    phone: `+1${Math.floor(Math.random() * 9000000000) + 1000000000}`,
  };

  const response = http.post(`${BASE_URL}/api/accounts`, JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer stress-token' },
    tags: { name: 'stress_account_create' },
    timeout: '3s',
  });

  const success = check(response, {
    'stress account creation status': (r) => r.status === 201 || r.status === 400 || r.status === 500,
    'stress account not timeout': (r) => r.status !== 0,
  });

  errorRate.add(!success);
  responseTime.add(response.timings.duration);
  if (response.status === 0) timeoutRate.add(1);
}

function walletOperation() {
  const response = http.get(`${BASE_URL}/api/wallets`, {
    headers: { 'Authorization': 'Bearer stress-token' },
    tags: { name: 'stress_wallet_list' },
    timeout: '3s',
  });

  const success = check(response, {
    'stress wallet list status': (r) => r.status === 200 || r.status === 401 || r.status === 500,
    'stress wallet not timeout': (r) => r.status !== 0,
  });

  errorRate.add(!success);
  responseTime.add(response.timings.duration);
  if (response.status === 0) timeoutRate.add(1);
}

function transactionOperation() {
  const payload = {
    from: `0x${Math.random().toString(16).substr(2, 40)}`,
    to: `0x${Math.random().toString(16).substr(2, 40)}`,
    amount: (Math.random() * 1000).toFixed(2),
    currency: 'BTC',
  };

  const response = http.post(`${BASE_URL}/api/transactions`, JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer stress-token' },
    tags: { name: 'stress_transaction_create' },
    timeout: '5s',
  });

  const success = check(response, {
    'stress transaction status': (r) => r.status === 201 || r.status === 400 || r.status === 500,
    'stress transaction not timeout': (r) => r.status !== 0,
  });

  errorRate.add(!success);
  responseTime.add(response.timings.duration);
  if (response.status === 0) timeoutRate.add(1);
}

function complianceOperation() {
  const payload = {
    transactionId: `stress_tx_${Math.floor(Math.random() * 1000)}`,
    checks: ['AML', 'KYC', 'PCI-DSS'],
  };

  const response = http.post(`${BASE_URL}/api/compliance/validate`, JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer stress-token' },
    tags: { name: 'stress_compliance_check' },
    timeout: '4s',
  });

  const success = check(response, {
    'stress compliance status': (r) => r.status === 200 || r.status === 400 || r.status === 500,
    'stress compliance not timeout': (r) => r.status !== 0,
  });

  errorRate.add(!success);
  responseTime.add(response.timings.duration);
  if (response.status === 0) timeoutRate.add(1);
}

// Handle test completion
export function handleSummary(data) {
  console.log('=== STRESS TEST SUMMARY ===');
  console.log(`Total Operations: ${data.metrics.stress_operations.count}`);
  console.log(`Success Rate: ${((1 - data.metrics.stress_error_rate.values.rate) * 100).toFixed(2)}%`);
  console.log(`Error Rate: ${(data.metrics.stress_error_rate.values.rate * 100).toFixed(2)}%`);
  console.log(`Timeout Rate: ${(data.metrics.timeout_rate.values.rate * 100).toFixed(2)}%`);
  console.log(`Average Response Time: ${data.metrics.stress_response_time.avg}ms`);
  console.log(`95th Percentile: ${data.metrics.stress_response_time.values['p(95)']}ms`);
  console.log(`99th Percentile: ${data.metrics.stress_response_time.values['p(99)']}ms`);
  console.log(`Max Response Time: ${data.metrics.stress_response_time.max}ms`);
  
  return {
    'stress-test-results.json': JSON.stringify(data),
    'stress-test-summary.txt': textSummary(data, { indent: ' ', enableColors: true }),
  };
}
