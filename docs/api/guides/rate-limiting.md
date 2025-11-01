# Rate Limiting & Quota Documentation

## Overview

SOVR implements comprehensive rate limiting and quota management to ensure fair API usage, prevent abuse, and maintain system stability. Understanding these limits is crucial for building reliable applications.

## Rate Limit Tiers

### Free Tier
- **Requests per hour**: 100
- **Requests per day**: 1,000
- **Concurrent connections**: 2
- **Monthly quota**: 10,000 requests

### Starter Tier
- **Requests per hour**: 1,000
- **Requests per day**: 10,000
- **Concurrent connections**: 10
- **Monthly quota**: 100,000 requests

### Professional Tier
- **Requests per hour**: 10,000
- **Requests per day**: 100,000
- **Concurrent connections**: 50
- **Monthly quota**: 1,000,000 requests

### Enterprise Tier
- **Requests per hour**: 100,000
- **Requests per day**: 1,000,000
- **Concurrent connections**: 500
- **Monthly quota**: 10,000,000 requests

### Custom Tier
- **Requests per hour**: Configurable
- **Requests per day**: Configurable
- **Concurrent connections**: Configurable
- **Monthly quota**: Configurable

## Rate Limit Headers

All API responses include rate limit information:

### Standard Headers
```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 999
X-RateLimit-Reset: 1640995200
X-RateLimit-Window: 3600
```

### Burst Headers (for burst limits)
```
X-RateLimit-Burst-Limit: 100
X-RateLimit-Burst-Remaining: 99
X-RateLimit-Burst-Reset: 1640995200
```

### Headers Explanation
- **X-RateLimit-Limit**: Maximum requests allowed in current window
- **X-RateLimit-Remaining**: Requests remaining in current window
- **X-RateLimit-Reset**: Unix timestamp when limit resets
- **X-RateLimit-Window**: Window size in seconds (3600 = 1 hour)
- **X-RateLimit-Burst-Limit**: Burst requests allowed
- **X-RateLimit-Burst-Remaining**: Burst requests remaining
- **X-RateLimit-Burst-Reset**: Unix timestamp when burst limit resets

## Endpoint-Specific Limits

### Authentication Endpoints
```
POST /auth/login: 10 requests/minute
POST /auth/refresh: 100 requests/minute
POST /auth/logout: 100 requests/minute
```

### Payment Endpoints
```
POST /payments: 1,000 requests/minute
GET /payments: 10,000 requests/minute
PUT /payments/{id}: 1,000 requests/minute
POST /payments/{id}/cancel: 100 requests/minute
```

### Compliance Endpoints
```
POST /compliance/validate: 500 requests/minute
GET /compliance/violations: 2,000 requests/minute
GET /compliance/reports: 100 requests/minute
```

### Web3 Endpoints
```
GET /web3/balance: 5,000 requests/minute
POST /web3/transaction: 100 requests/minute
GET /web3/transaction/{id}: 2,000 requests/minute
```

### Integration Endpoints
```
POST /integrations/ecommerce: 50 requests/minute
GET /integrations: 1,000 requests/minute
POST /integrations/{id}/sync: 10 requests/minute
```

### Webhook Endpoints
```
GET /webhooks/events: 5,000 requests/minute
POST /webhooks/test: 10 requests/minute
```

## Rate Limit Response

### 429 Too Many Requests
When rate limit is exceeded:

```json
{
  "success": false,
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Rate limit exceeded. Please try again later.",
    "details": {
      "limit": 1000,
      "window": 3600,
      "resetTime": 1640995200,
      "retryAfter": 1800,
      "retryAt": "2024-01-01T12:30:00Z"
    }
  }
}
```

### Response Headers
```
HTTP/1.1 429 Too Many Requests
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1640995200
Retry-After: 1800
X-RateLimit-Retry-After: 1800
```

## Rate Limit Calculation

### Token Bucket Algorithm

SOVR uses a token bucket algorithm for rate limiting:

```
Bucket Capacity = Rate Limit
Refill Rate = Rate Limit / Window Size
Tokens Required = 1 (per request)
```

### Example Calculation
For 1,000 requests/hour:
- **Bucket Capacity**: 1,000 tokens
- **Refill Rate**: 1,000 / 3,600 = 0.278 tokens/second
- **Initial Tokens**: 1,000 tokens

### Burst Limits
Some endpoints support burst limits for short periods:

```
Burst Limit: 100 requests
Burst Window: 10 seconds
Burst Refill: 10 requests/second
```

## Implementation Patterns

### Client-Side Rate Limiting

#### JavaScript Implementation
```javascript
class RateLimiter {
  constructor(options = {}) {
    this.limit = options.limit || 1000;
    this.window = options.window || 3600000; // 1 hour in ms
    this.requests = [];
    this.queue = [];
  }
  
  async acquire() {
    return new Promise((resolve, reject) => {
      const attemptRequest = () => {
        const now = Date.now();
        
        // Remove old requests outside window
        this.requests = this.requests.filter(
          time => now - time < this.window
        );
        
        if (this.requests.length < this.limit) {
          this.requests.push(now);
          resolve();
        } else {
          // Calculate wait time
          const oldestRequest = Math.min(...this.requests);
          const waitTime = this.window - (now - oldestRequest);
          
          // Schedule retry
          setTimeout(() => {
            attemptRequest();
          }, waitTime);
        }
      };
      
      attemptRequest();
    });
  }
}

// Usage
const rateLimiter = new RateLimiter({
  limit: 1000,
  window: 3600000 // 1 hour
});

async function makeApiRequest(url, options) {
  await rateLimiter.acquire();
  
  const response = await fetch(url, options);
  
  if (response.status === 429) {
    const retryAfter = parseInt(response.headers.get('Retry-After')) || 60;
    await new Promise(resolve => setTimeout(resolve, retryAfter * 1000));
    return makeApiRequest(url, options); // Retry
  }
  
  return response;
}
```

#### Python Implementation
```python
import time
from datetime import datetime, timedelta
from collections import deque

class RateLimiter:
    def __init__(self, limit=1000, window=3600):
        self.limit = limit
        self.window = window  # seconds
        self.requests = deque()
        self.queue = []
    
    def acquire(self):
        now = datetime.now()
        
        # Remove old requests outside window
        while self.requests and now - self.requests[0] > timedelta(seconds=self.window):
            self.requests.popleft()
        
        if len(self.requests) < self.limit:
            self.requests.append(now)
            return True
        
        # Calculate wait time
        oldest_request = self.requests[0]
        wait_time = self.window - (now - oldest_request).total_seconds()
        
        time.sleep(wait_time)
        return self.acquire()

# Usage
limiter = RateLimiter(limit=1000, window=3600)

def make_api_request(url, data=None):
    limiter.acquire()
    
    response = requests.post(url, json=data)
    
    if response.status_code == 429:
        retry_after = int(response.headers.get('Retry-After', 60))
        time.sleep(retry_after)
        return make_api_request(url, data)  # Retry
    
    return response
```

#### PHP Implementation
```php
<?php
class RateLimiter {
    private $limit;
    private $window;
    private $requests = [];
    private $queue = [];
    
    public function __construct($limit = 1000, $window = 3600) {
        $this->limit = $limit;
        $this->window = $window;
    }
    
    public function acquire() {
        $now = time();
        
        // Remove old requests outside window
        $this->requests = array_filter($this->requests, function($timestamp) use ($now) {
            return ($now - $timestamp) < $this->window;
        });
        
        if (count($this->requests) < $this->limit) {
            $this->requests[] = $now;
            return true;
        }
        
        // Calculate wait time
        $oldestRequest = min($this->requests);
        $waitTime = $this->window - ($now - $oldestRequest);
        
        sleep($waitTime);
        return $this->acquire();
    }
    
    public function makeRequest($url, $data = null) {
        $this->acquire();
        
        $options = [
            'http' => [
                'header' => 'Content-Type: application/json',
                'method' => 'POST',
                'content' => json_encode($data)
            ]
        ];
        
        $context = stream_context_create($options);
        $response = file_get_contents($url, false, $context);
        
        if ($http_response_header[0] === 'HTTP/1.1 429 Too Many Requests') {
            preg_match('/Retry-After: (\d+)/', implode("\n", $http_response_header), $matches);
            $retryAfter = isset($matches[1]) ? intval($matches[1]) : 60;
            sleep($retryAfter);
            return $this->makeRequest($url, $data); // Retry
        }
        
        return json_decode($response, true);
    }
}
```

### Exponential Backoff

```javascript
class ExponentialBackoffRateLimiter {
  constructor(options = {}) {
    this.baseDelay = options.baseDelay || 1000;
    this.maxDelay = options.maxDelay || 60000;
    this.maxRetries = options.maxRetries || 5;
  }
  
  async makeRequest(requestFn, ...args) {
    let lastError;
    
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await requestFn(...args);
      } catch (error) {
        lastError = error;
        
        if (error.status !== 429) {
          // Not a rate limit error, throw immediately
          throw error;
        }
        
        if (attempt === this.maxRetries) {
          throw new Error(`Max retries exceeded: ${error.message}`);
        }
        
        // Calculate exponential backoff delay
        const delay = Math.min(
          this.baseDelay * Math.pow(2, attempt),
          this.maxDelay
        );
        
        console.log(`Rate limited. Retrying in ${delay}ms...`);
        await this.delay(delay);
      }
    }
    
    throw lastError;
  }
  
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Usage
const rateLimiter = new ExponentialBackoffRateLimiter({
  baseDelay: 1000,
  maxDelay: 60000,
  maxRetries: 5
});

const response = await rateLimiter.makeRequest(
  makeApiRequest,
  '/api/payments',
  { amount: 99.99, currency: 'USD' }
);
```

### Distributed Rate Limiting

#### Redis-Based Implementation
```javascript
const Redis = require('ioredis');

class DistributedRateLimiter {
  constructor(redis, options = {}) {
    this.redis = redis;
    this.limit = options.limit || 1000;
    this.window = options.window || 3600;
    this.key = options.key || 'api:rate_limit';
  }
  
  async acquire(identifier = 'default') {
    const now = Math.floor(Date.now() / 1000);
    const windowKey = `${this.key}:${identifier}:${now}`;
    
    // Use Redis pipeline for atomic operations
    const pipeline = this.redis.pipeline();
    
    pipeline.incr(windowKey);
    pipeline.expire(windowKey, this.window);
    
    const results = await pipeline.exec();
    const current = results[0][1];
    
    if (current > this.limit) {
      throw new Error(`Rate limit exceeded: ${current}/${this.limit}`);
    }
    
    return true;
  }
  
  async getRemaining(identifier = 'default') {
    const now = Math.floor(Date.now() / 1000);
    const keys = await this.redis.keys(`${this.key}:${identifier}:${now}*`);
    
    if (keys.length === 0) {
      return this.limit;
    }
    
    const counts = await this.redis.mget(keys);
    const current = counts.reduce((sum, count) => sum + parseInt(count || 0), 0);
    
    return Math.max(0, this.limit - current);
  }
}

// Usage
const redis = new Redis(process.env.REDIS_URL);
const rateLimiter = new DistributedRateLimiter(redis, {
  limit: 1000,
  window: 3600
});

async function makeApiRequest(userId, request) {
  await rateLimiter.acquire(userId);
  return fetch('/api/payments', {
    method: 'POST',
    headers: {
      'X-User-ID': userId,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(request)
  });
}
```

## Quota Management

### Monthly Quota Usage
```javascript
class QuotaTracker {
  constructor(redis, options = {}) {
    this.redis = redis;
    this.monthKey = options.monthKey || 'api:quota:monthly';
    this.yearKey = options.yearKey || 'api:quota:yearly';
    this.monthlyLimit = options.monthlyLimit || 100000;
    this.yearlyLimit = options.yearlyLimit || 1000000;
  }
  
  async trackUsage(identifier = 'default', amount = 1) {
    const now = new Date();
    const monthKey = `${this.monthKey}:${identifier}:${now.getFullYear()}-${now.getMonth()}`;
    const yearKey = `${this.yearKey}:${identifier}:${now.getFullYear()}`;
    
    const pipeline = this.redis.pipeline();
    
    pipeline.incrby(monthKey, amount);
    pipeline.incrby(yearKey, amount);
    pipeline.expire(monthKey, 30 * 24 * 60 * 60); // 30 days
    pipeline.expire(yearKey, 365 * 24 * 60 * 60); // 365 days
    
    const results = await pipeline.exec();
    const monthlyUsage = results[0][1];
    const yearlyUsage = results[1][1];
    
    return {
      monthly: {
        used: monthlyUsage,
        limit: this.monthlyLimit,
        remaining: Math.max(0, this.monthlyLimit - monthlyUsage),
        percentage: (monthlyUsage / this.monthlyLimit) * 100
      },
      yearly: {
        used: yearlyUsage,
        limit: this.yearlyLimit,
        remaining: Math.max(0, this.yearlyLimit - yearlyUsage),
        percentage: (yearlyUsage / this.yearlyLimit) * 100
      }
    };
  }
  
  async getUsage(identifier = 'default') {
    const now = new Date();
    const monthKey = `${this.monthKey}:${identifier}:${now.getFullYear()}-${now.getMonth()}`;
    const yearKey = `${this.yearKey}:${identifier}:${now.getFullYear()}`;
    
    const [monthlyUsage, yearlyUsage] = await this.redis.mget(monthKey, yearKey);
    
    return {
      monthly: {
        used: parseInt(monthlyUsage || 0),
        limit: this.monthlyLimit,
        remaining: Math.max(0, this.monthlyLimit - parseInt(monthlyUsage || 0))
      },
      yearly: {
        used: parseInt(yearlyUsage || 0),
        limit: this.yearlyLimit,
        remaining: Math.max(0, this.yearlyLimit - parseInt(yearlyUsage || 0))
      }
    };
  }
}

// Usage
const quotaTracker = new QuotaTracker(redis, {
  monthlyLimit: 100000,
  yearlyLimit: 1000000
});

const usage = await quotaTracker.trackUsage('user_123', 1);

if (usage.monthly.percentage > 90) {
  console.warn(`Monthly quota at ${usage.monthly.percentage}%`);
  
  if (usage.monthly.percentage > 100) {
    throw new Error('Monthly quota exceeded');
  }
}
```

### Quota Alerts
```javascript
class QuotaAlerts {
  constructor(options = {}) {
    this.thresholds = options.thresholds || [50, 75, 90, 100];
    this.notificationService = options.notificationService;
  }
  
  async checkQuota(userId, currentUsage) {
    for (const threshold of this.thresholds) {
      const percentage = (currentUsage.used / currentUsage.limit) * 100;
      
      if (percentage >= threshold) {
        await this.sendAlert(userId, threshold, currentUsage);
      }
    }
  }
  
  async sendAlert(userId, threshold, usage) {
    const alert = {
      userId,
      threshold,
      percentage: (usage.used / usage.limit) * 100,
      used: usage.used,
      limit: usage.limit,
      remaining: usage.limit - usage.used,
      timestamp: new Date().toISOString()
    };
    
    // Send notifications based on threshold
    if (threshold === 50) {
      // Soft warning - log only
      console.log(`Quota usage at 50%:`, alert);
    } else if (threshold === 75) {
      // Warning - email notification
      await this.notificationService.sendEmail(userId, 'quota_75', alert);
    } else if (threshold === 90) {
      // Critical - email and SMS
      await Promise.all([
        this.notificationService.sendEmail(userId, 'quota_90', alert),
        this.notificationService.sendSMS(userId, 'quota_90', alert)
      ]);
    } else if (threshold === 100) {
      // Quota exceeded - all notifications
      await Promise.all([
        this.notificationService.sendEmail(userId, 'quota_exceeded', alert),
        this.notificationService.sendSMS(userId, 'quota_exceeded', alert),
        this.notificationService.sendSlack(userId, 'quota_exceeded', alert)
      ]);
    }
  }
}
```

## Monitoring & Analytics

### Rate Limit Dashboard Data
```javascript
class RateLimitMonitor {
  constructor(redis) {
    this.redis = redis;
    this.prefix = 'api:monitor:';
  }
  
  async recordRequest(endpoint, userId, responseTime, statusCode) {
    const now = Math.floor(Date.now() / 1000);
    const minuteKey = `${this.prefix}requests:${now}`;
    
    const pipeline = this.redis.pipeline();
    
    // Record request
    pipeline.incr(minuteKey);
    pipeline.incr(`${minuteKey}:${statusCode}`);
    pipeline.incr(`${minuteKey}:endpoint:${endpoint}`);
    pipeline.incr(`${minuteKey}:user:${userId}`);
    
    // Record response time
    pipeline.lpush(`${minuteKey}:response_times`, responseTime);
    pipeline.ltrim(`${minuteKey}:response_times`, 0, 999); // Keep last 1000
    pipeline.expire(minuteKey, 3600); // 1 hour
    
    await pipeline.exec();
  }
  
  async getMetrics(timeRange = '1h') {
    const now = Math.floor(Date.now() / 1000);
    const windowSeconds = this.parseTimeRange(timeRange);
    
    let totalRequests = 0;
    const statusCodes = {};
    const endpoints = {};
    const responseTimes = [];
    
    for (let i = 0; i < windowSeconds; i += 60) {
      const key = `${this.prefix}requests:${now - i}`;
      
      const [count, statusCodeData, endpointData, responseTimeData] = await Promise.all([
        this.redis.get(key),
        this.redis.get(`${key}:status_codes`),
        this.redis.get(`${key}:endpoints`),
        this.redis.lrange(`${key}:response_times`, 0, -1)
      ]);
      
      totalRequests += parseInt(count || 0);
      
      // Parse response times
      responseTimeData.forEach(time => {
        responseTimes.push(parseInt(time));
      });
    }
    
    // Calculate statistics
    const avgResponseTime = responseTimes.length > 0 
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;
    
    const p95ResponseTime = this.calculatePercentile(responseTimes, 95);
    const p99ResponseTime = this.calculatePercentile(responseTimes, 99);
    
    return {
      totalRequests,
      averageResponseTime: avgResponseTime,
      p95ResponseTime,
      p99ResponseTime,
      timeRange
    };
  }
  
  calculatePercentile(values, percentile) {
    if (values.length === 0) return 0;
    
    const sorted = [...values].sort((a, b) => a - b);
    const index = Math.ceil((percentile / 100) * sorted.length) - 1;
    
    return sorted[index];
  }
  
  parseTimeRange(timeRange) {
    const units = {
      's': 1,
      'm': 60,
      'h': 3600,
      'd': 86400
    };
    
    const match = timeRange.match(/^(\d+)([smhd])$/);
    if (!match) throw new Error('Invalid time range format');
    
    const amount = parseInt(match[1]);
    const unit = match[2];
    
    return amount * units[unit];
  }
}

// Usage
const monitor = new RateLimitMonitor(redis);

app.use(async (req, res, next) => {
  const startTime = Date.now();
  
  res.on('finish', async () => {
    const responseTime = Date.now() - startTime;
    
    await monitor.recordRequest(
      req.route?.path || req.path,
      req.user?.id || 'anonymous',
      responseTime,
      res.statusCode
    );
  });
  
  next();
});
```

## Best Practices

### Rate Limit Handling
1. **Always check rate limit headers** before making requests
2. **Implement exponential backoff** for retries
3. **Monitor rate limit usage** to optimize API calls
4. **Cache frequently accessed data** to reduce API calls
5. **Use batch endpoints** when available

### Quota Management
1. **Track quota usage** across your application
2. **Set up alerts** for quota thresholds
3. **Plan for quota increases** before hitting limits
4. **Implement fallback mechanisms** when quotas are exceeded

### Monitoring
1. **Monitor rate limit violations** in your logs
2. **Track response times** and error rates
3. **Set up dashboards** for real-time monitoring
4. **Alert on unusual patterns** or potential abuse

### Optimization
1. **Use appropriate rate limits** for your use case
2. **Implement client-side rate limiting** to prevent API abuse
3. **Optimize API calls** to minimize requests
4. **Consider different tiers** based on usage patterns

## Support

For rate limiting and quota support:
- **Email**: rate-limiting@sovhr.financial
- **Documentation**: https://docs.sovhr.financial/rate-limiting
- **Dashboard**: https://dashboard.sovhr.financial/usage
- **Support Portal**: https://support.sovhr.financial

Include in support requests:
- Current rate limit tier
- Request ID from rate limit response
- Application ID
- Expected usage patterns
- Peak usage requirements