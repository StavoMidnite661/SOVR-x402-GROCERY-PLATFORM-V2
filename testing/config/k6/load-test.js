import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { WebSocket } from 'k6/ws';

export const options = {
  stages: [
    { duration: '2m', target: 100 }, // Ramp up to 100 users
    { duration: '5m', target: 100 }, // Stay at 100 users
    { duration: '2m', target: 200 }, // Ramp up to 200 users
    { duration: '5m', target: 200 }, // Stay at 200 users
    { duration: '2m', target: 100 }, // Ramp down to 100 users
    { duration: '2m', target: 0 }, // Ramp down to 0 users
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'], // 95% requests under 500ms, 99% under 1s
    http_req_failed: ['rate<0.01'], // Error rate less than 1%
    checks: ['rate>0.95'], // Success rate greater than 95%
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const USERS = __ENV.TEST_USERS || '10';
const API_KEY = __ENV.API_KEY || 'test-api-key';

// Custom metrics
const loginCounter = Counter('successful_logins');
const transactionCounter = Counter('successful_transactions');
const errorRate = Rate('error_rate');
const responseTime = Trend('response_time');

export function setup() {
  console.log('Setting up load test...');
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Test Users: ${USERS}`);
  
  // Pre-initialize test data
  const testData = {
    users: [],
    wallets: [],
    transactions: [],
  };

  return testData;
}

export default function (data) {
  const scenario = __ITER % 4;
  
  switch (scenario) {
    case 0:
      loginScenario(data);
      break;
    case 1:
      accountOperationsScenario(data);
      break;
    case 2:
      walletOperationsScenario(data);
      break;
    case 3:
      transactionScenario(data);
      break;
  }
  
  sleep(1 + Math.random() * 2); // Random sleep between 1-3 seconds
}

function loginScenario(data) {
  const username = `loadtest_user_${Math.floor(Math.random() * parseInt(USERS))}`;
  const payload = {
    username: username,
    password: 'TestPassword123!',
  };

  const response = http.post(`${BASE_URL}/api/auth/login`, JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'login' },
  });

  const success = check(response, {
    'login status is 200': (r) => r.status === 200,
    'login response time < 200ms': (r) => r.timings.duration < 200,
  });

  if (success) {
    loginCounter.add(1);
  }
  
  errorRate.add(!success);
  responseTime.add(response.timings.duration);

  if (success && response.status === 200) {
    data.users.push({
      username,
      token: response.json('token'),
      loggedInAt: new Date(),
    });
  }
}

function accountOperationsScenario(data) {
  const user = data.users[Math.floor(Math.random() * data.users.length)];
  
  if (!user || !user.token) {
    return;
  }

  const endpoints = [
    { method: 'GET', path: '/api/accounts/profile', name: 'get_profile' },
    { method: 'GET', path: '/api/accounts/balance', name: 'get_balance' },
    { method: 'GET', path: '/api/accounts/transactions', name: 'get_transactions' },
  ];

  const endpoint = endpoints[Math.floor(Math.random() * endpoints.length)];
  
  const response = http.request(
    endpoint.method,
    `${BASE_URL}${endpoint.path}`,
    null,
    {
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      tags: { name: endpoint.name },
    }
  );

  const success = check(response, {
    [`${endpoint.name} status is 200`]: (r) => r.status === 200,
    [`${endpoint.name} response time < 300ms`]: (r) => r.timings.duration < 300,
  });

  errorRate.add(!success);
  responseTime.add(response.timings.duration);
}

function walletOperationsScenario(data) {
  const user = data.users[Math.floor(Math.random() * data.users.length)];
  
  if (!user || !user.token) {
    return;
  }

  const endpoints = [
    { method: 'GET', path: '/api/wallets', name: 'list_wallets' },
    { method: 'GET', path: '/api/wallets/balances', name: 'get_wallet_balances' },
  ];

  const endpoint = endpoints[Math.floor(Math.random() * endpoints.length)];
  
  const response = http.request(
    endpoint.method,
    `${BASE_URL}${endpoint.path}`,
    null,
    {
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      tags: { name: endpoint.name },
    }
  );

  const success = check(response, {
    [`${endpoint.name} status is 200`]: (r) => r.status === 200,
    [`${endpoint.name} response time < 400ms`]: (r) => r.timings.duration < 400,
  });

  errorRate.add(!success);
  responseTime.add(response.timings.duration);
}

function transactionScenario(data) {
  const user = data.users[Math.floor(Math.random() * data.users.length)];
  
  if (!user || !user.token) {
    return;
  }

  const transactions = [
    {
      method: 'GET',
      path: '/api/transactions',
      name: 'list_transactions',
    },
    {
      method: 'GET',
      path: '/api/transactions/pending',
      name: 'get_pending_transactions',
    },
  ];

  const transaction = transactions[Math.floor(Math.random() * transactions.length)];
  
  const response = http.request(
    transaction.method,
    `${BASE_URL}${transaction.path}`,
    null,
    {
      headers: {
        'Authorization': `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      tags: { name: transaction.name },
    }
  );

  const success = check(response, {
    [`${transaction.name} status is 200`]: (r) => r.status === 200,
    [`${transaction.name} response time < 500ms`]: (r) => r.timings.duration < 500,
  });

  if (success) {
    transactionCounter.add(1);
  }
  
  errorRate.add(!success);
  responseTime.add(response.timings.duration);
}

// WebSocket testing for real-time features
export function handleSummary(data) {
  console.log('=== LOAD TEST SUMMARY ===');
  console.log(`Total Requests: ${data.metrics.http_reqs.count}`);
  console.log(`Success Rate: ${(data.metrics.http_reqs.rate * 100).toFixed(2)}%`);
  console.log(`Error Rate: ${(data.metrics.error_rate.values.rate * 100).toFixed(2)}%`);
  console.log(`Average Response Time: ${data.metrics.http_req_duration.avg}ms`);
  console.log(`95th Percentile: ${data.metrics.http_req_duration.values['p(95)']}ms`);
  console.log(`99th Percentile: ${data.metrics.http_req_duration.values['p(99)']}ms`);
  
  return {
    'load-test-results.json': JSON.stringify(data),
    'load-test-summary.txt': textSummary(data, { indent: ' ', enableColors: true }),
  };
}

// Resource monitoring
export function teardown(data) {
  console.log('Cleaning up load test...');
  console.log(`Processed ${data.users.length} users`);
  console.log(`Total successful logins: ${loginCounter.count}`);
  console.log(`Total successful transactions: ${transactionCounter.count}`);
}
