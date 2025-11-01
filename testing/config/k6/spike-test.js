import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';

export const options = {
  stages: [
    { duration: '10s', target: 50 },  // Low baseline load
    { duration: '20s', target: 50 },  // Stabilize at baseline
    { duration: '5s', target: 1000 }, // Sudden spike to 1000 users
    { duration: '30s', target: 1000 }, // Maintain spike
    { duration: '5s', target: 50 },   // Drop back to baseline
    { duration: '20s', target: 50 },  // Verify recovery
  ],
  thresholds: {
    http_req_duration: ['p(95)<1500'], // Allow higher latency during spike
    http_req_failed: ['rate<0.10'], // Allow higher error rate during spike
    checks: ['rate>0.85'], // Minimum 85% success during spike
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

// Custom metrics for spike testing
const spikeCounter = Counter('spike_operations');
const spikeErrorRate = Rate('spike_error_rate');
const spikeResponseTime = Trend('spike_response_time');
const recoveryRate = Rate('recovery_rate');

export default function () {
  // Simulate burst of API calls during spike
  for (let burst = 0; burst < 5; burst++) {
    const burstOperations = [
      burstLogin,
      burstAccount,
      burstWallet,
      burstTransaction,
      burstCompliance,
    ];

    // Run multiple operations concurrently in burst
    burstOperations.forEach(operation => {
      operation();
    });
    
    sleep(0.01); // Minimal sleep between burst operations
  }
}

function burstLogin() {
  const payload = {
    username: `spike_user_${Math.floor(Math.random() * 500)}`,
    password: 'SpikeTest123!',
  };

  const response = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'spike_login' },
    timeout: '3s',
  });

  const success = check(response, {
    'spike login success': (r) => r.status === 200 || r.status === 401,
    'spike login timely': (r) => r.status !== 0,
  });

  spikeErrorRate.add(!success);
  spikeResponseTime.add(response.timings.duration);
}

function burstAccount() {
  const response = http.get(`${BASE_URL}/api/accounts/profile`, {
    headers: { 'Authorization': 'Bearer spike-token' },
    tags: { name: 'spike_account_get' },
    timeout: '2s',
  });

  const success = check(response, {
    'spike account get success': (r) => r.status === 200 || r.status === 401,
    'spike account get timely': (r) => r.status !== 0,
  });

  spikeErrorRate.add(!success);
  spikeResponseTime.add(response.timings.duration);
}

function burstWallet() {
  const response = http.get(`${BASE_URL}/api/wallets/balance`, {
    headers: { 'Authorization': 'Bearer spike-token' },
    tags: { name: 'spike_wallet_balance' },
    timeout: '2s',
  });

  const success = check(response, {
    'spike wallet balance success': (r) => r.status === 200 || r.status === 401,
    'spike wallet balance timely': (r) => r.status !== 0,
  });

  spikeErrorRate.add(!success);
  spikeResponseTime.add(response.timings.duration);
}

function burstTransaction() {
  const response = http.get(`${BASE_URL}/api/transactions`, {
    headers: { 'Authorization': 'Bearer spike-token' },
    tags: { name: 'spike_transaction_list' },
    timeout: '3s',
  });

  const success = check(response, {
    'spike transaction list success': (r) => r.status === 200 || r.status === 401,
    'spike transaction list timely': (r) => r.status !== 0,
  });

  spikeErrorRate.add(!success);
  spikeResponseTime.add(response.timings.duration);
}

function burstCompliance() {
  const payload = {
    checkType: 'velocity',
    accountId: `spike_account_${Math.floor(Math.random() * 100)}`,
  };

  const response = http.post(`${BASE_URL}/api/compliance/check`, JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer spike-token' },
    tags: { name: 'spike_compliance_check' },
    timeout: '2s',
  });

  const success = check(response, {
    'spike compliance success': (r) => r.status === 200 || r.status === 400,
    'spike compliance timely': (r) => r.status !== 0,
  });

  spikeErrorRate.add(!success);
  spikeResponseTime.add(response.timings.duration);
}

// Recovery testing
export function teardown(data) {
  console.log('=== SPIKE TEST CLEANUP ===');
  
  // Test system recovery after spike
  const recoveryStart = Date.now();
  const recoveryCheck = http.get(`${BASE_URL}/api/health`, {
    headers: { 'Authorization': 'Bearer recovery-token' },
    tags: { name: 'recovery_check' },
  });

  const recoveryEnd = Date.now();
  const recoveryTime = recoveryEnd - recoveryStart;

  const recovered = check(recoveryCheck, {
    'system recovery success': (r) => r.status === 200,
    'recovery within 2 seconds': (r) => recoveryTime < 2000,
  });

  recoveryRate.add(recovered);
  
  console.log(`Recovery Time: ${recoveryTime}ms`);
  console.log(`Recovery Success: ${recovered ? 'YES' : 'NO'}`);
}

// Final summary
export function handleSummary(data) {
  console.log('=== SPIKE TEST SUMMARY ===');
  console.log(`Total Spike Operations: ${data.metrics.spike_operations.count}`);
  console.log(`Error Rate During Spike: ${(data.metrics.spike_error_rate.values.rate * 100).toFixed(2)}%`);
  console.log(`Average Response Time: ${data.metrics.spike_response_time.avg}ms`);
  console.log(`95th Percentile: ${data.metrics.spike_response_time.values['p(95)']}ms`);
  console.log(`Max Response Time: ${data.metrics.spike_response_time.max}ms`);
  
  // Recovery metrics
  if (data.metrics.recovery_rate.values) {
    console.log(`Recovery Rate: ${(data.metrics.recovery_rate.values.rate * 100).toFixed(2)}%`);
  }
  
  // Analyze spike impact
  const avgDuration = data.metrics.spike_response_time.avg;
  const p95Duration = data.metrics.spike_response_time.values['p(95)'];
  const errorRate = data.metrics.spike_error_rate.values.rate;
  
  console.log('\n=== SPIKE ANALYSIS ===');
  console.log(`System handled spike: ${errorRate < 0.10 ? 'YES' : 'NO'}`);
  console.log(`Average response time acceptable: ${avgDuration < 1000 ? 'YES' : 'NO'}`);
  console.log(`95th percentile acceptable: ${p95Duration < 1500 ? 'YES' : 'NO'}`);
  
  return {
    'spike-test-results.json': JSON.stringify(data),
    'spike-test-summary.txt': textSummary(data, { indent: ' ', enableColors: true }),
  };
}
