# Error Codes & Troubleshooting Guide

## Overview

This guide provides comprehensive information about SOVR API error codes, common issues, and troubleshooting steps. Understanding these errors will help you build more resilient applications and resolve issues quickly.

## Error Response Format

All errors follow a consistent JSON format:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message",
    "details": {
      "field": "Additional context about the error",
      "reason": "Detailed explanation"
    },
    "requestId": "req_1234567890",
    "timestamp": "2024-01-01T12:00:00Z"
  }
}
```

## Authentication Errors

### AUTHENTICATION_REQUIRED (401)
**HTTP Status:** 401 Unauthorized

**Description:** Missing or invalid authentication credentials.

**Common Causes:**
- No API key provided
- Expired access token
- Invalid API key format
- Missing Authorization header

**Example:**
```json
{
  "error": {
    "code": "AUTHENTICATION_REQUIRED",
    "message": "Valid API key required",
    "details": {
      "reason": "Missing X-API-Key header",
      "hint": "Add your API key to the X-API-Key header"
    }
  }
}
```

**Troubleshooting:**
```javascript
// ✅ Correct
const response = await fetch('/api/payments', {
  headers: {
    'X-API-Key': 'your_api_key_here',
    'Content-Type': 'application/json'
  }
});

// ❌ Incorrect - missing API key
const response = await fetch('/api/payments', {
  headers: {
    'Content-Type': 'application/json'
  }
});
```

### TOKEN_EXPIRED (401)
**HTTP Status:** 401 Unauthorized

**Description:** JWT access token has expired.

**Common Causes:**
- Access token lifetime has passed
- System clock out of sync
- Token not refreshed properly

**Solution:**
```javascript
// Refresh expired token
async function refreshToken(refreshToken) {
  const response = await fetch('/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken })
  });
  
  const { accessToken, expiresIn } = await response.json();
  
  // Update stored token
  localStorage.setItem('accessToken', accessToken);
  
  return accessToken;
}

// Usage
try {
  const result = await makeAuthenticatedRequest();
} catch (error) {
  if (error.code === 'TOKEN_EXPIRED') {
    const newToken = await refreshToken(refreshToken);
    // Retry with new token
    return makeAuthenticatedRequest(newToken);
  }
}
```

### INSUFFICIENT_PERMISSIONS (403)
**HTTP Status:** 403 Forbidden

**Description:** Authenticated user lacks required permissions.

**Common Causes:**
- User role doesn't allow the operation
- API key scope is too restrictive
- Account is suspended or restricted

**Example:**
```json
{
  "error": {
    "code": "INSUFFICIENT_PERMISSIONS",
    "message": "User lacks permission to access this resource",
    "details": {
      "requiredRole": "admin",
      "userRole": "merchant",
      "operation": "compliance.reports.generate"
    }
  }
}
```

**Solution:**
- Upgrade user permissions
- Use appropriate API key with required scopes
- Contact support to grant access

## Validation Errors

### VALIDATION_ERROR (400)
**HTTP Status:** 400 Bad Request

**Description:** Request data failed validation rules.

**Common Causes:**
- Missing required fields
- Invalid data format
- Out-of-range values
- Invalid enum values

**Example:**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid payment request",
    "details": {
      "field": "amount",
      "reason": "Must be greater than 0.01",
      "value": 0,
      "constraint": "minimum: 0.01"
    }
  }
}
```

**Common Validation Issues:**

#### Amount Validation
```javascript
// ✅ Valid amounts
99.99
1000
0.01

// ❌ Invalid amounts
0 (must be > 0.01)
-50 (cannot be negative)
"100" (should be number, not string)
100.999 (more than 2 decimal places)
```

#### Currency Codes
```javascript
// ✅ Valid currency codes (ISO 4217)
"USD"
"EUR"
"GBP"
"JPY"

// ❌ Invalid
"US" (not a currency code)
"usd" (not uppercase)
"USD123" (contains invalid characters)
```

#### Email Format
```javascript
// ✅ Valid emails
"user@example.com"
"test.email+tag@domain.co.uk"

// ❌ Invalid
"user@domain" (missing TLD)
"@domain.com" (missing local part)
"user.." (double dots not allowed)
```

### INVALID_TOKEN (400)
**HTTP Status:** 400 Bad Request

**Description:** Payment method token is invalid or expired.

**Common Causes:**
- Token has expired
- Token format is incorrect
- Token was already used (one-time use)
- Token doesn't belong to your account

**Solution:**
```javascript
// Refresh payment token
async function refreshPaymentToken() {
  const { token } = await sovhr.tokens.create({
    paymentMethod: {
      type: 'card',
      cardNumber: '4242424242424242',
      expMonth: 12,
      expYear: 2025,
      cvc: '123'
    }
  });
  
  return token;
}
```

## Payment Errors

### PAYMENT_DECLINED (402)
**HTTP Status:** 402 Payment Required

**Description:** Payment was declined by the processor.

**Common Decline Reasons:**
- `card_declined` - Card was declined by the bank
- `insufficient_funds` - Not enough funds on card/account
- `expired_card` - Card has expired
- `incorrect_cvc` - Security code doesn't match
- `processing_error` - Temporary processing issue

**Example:**
```json
{
  "error": {
    "code": "PAYMENT_DECLINED",
    "message": "Payment was declined",
    "details": {
      "declineCode": "card_declined",
      "reason": "Your card was declined by the issuing bank",
      "processorMessage": "Do not honor",
      "canRetry": false
    }
  }
}
```

**Handling Decline Codes:**
```javascript
async function handlePaymentDecline(error) {
  const { declineCode, reason, canRetry } = error.details;
  
  switch (declineCode) {
    case 'insufficient_funds':
      // Suggest retry later or different payment method
      showMessage("Insufficient funds. Please try a different payment method.");
      break;
      
    case 'expired_card':
      // Ask user to update card details
      showMessage("Your card has expired. Please update your payment information.");
      break;
      
    case 'processing_error':
      // Can retry immediately
      if (canRetry) {
        showMessage("Temporary processing issue. Retrying...");
        await retryPayment();
      }
      break;
      
    default:
      // Generic decline message
      showMessage("Payment was declined. Please try a different payment method.");
  }
}
```

### PAYMENT_NOT_FOUND (404)
**HTTP Status:** 404 Not Found

**Description:** The requested payment doesn't exist.

**Common Causes:**
- Payment ID is incorrect
- Payment was deleted
- Payment ID belongs to different account

**Solution:**
```javascript
async function verifyPaymentExists(paymentId) {
  try {
    const payment = await sovhr.payments.get(paymentId);
    return payment;
  } catch (error) {
    if (error.code === 'PAYMENT_NOT_FOUND') {
      throw new Error(`Payment ${paymentId} not found. Please verify the payment ID.`);
    }
    throw error;
  }
}
```

## Compliance Errors

### COMPLIANCE_VIOLATION (451)
**HTTP Status:** 451 Unavailable For Legal Reasons

**Description:** Transaction violates compliance rules and is blocked.

**Common Causes:**
- Transaction exceeds AML thresholds
- Sanctioned entity involved
- Suspicious activity pattern detected
- Missing required documentation

**Example:**
```json
{
  "error": {
    "code": "COMPLIANCE_VIOLATION",
    "message": "Transaction blocked due to compliance violation",
    "details": {
      "violations": [
        {
          "framework": "AML_BSA",
          "ruleId": "AML-001",
          "severity": "high",
          "title": "Large transaction threshold exceeded",
          "description": "Transaction amount exceeds $10,000 reporting threshold"
        }
      ],
      "requiredActions": [
        "Provide additional customer information",
        "Submit enhanced due diligence documentation"
      ],
      "canRetry": false
    }
  }
}
```

**Handling Compliance Violations:**
```javascript
async function handleComplianceError(error) {
  const { violations, requiredActions } = error.details;
  
  // Log compliance violation
  console.error('Compliance violation detected:', violations);
  
  // Put transaction on hold
  await updateTransactionStatus(transactionId, 'on_hold');
  
  // Notify compliance team
  await notifyComplianceTeam(violations);
  
  // If auto-resolvable, attempt resolution
  if (canAutoResolve(violations)) {
    await attemptAutoResolution(violations);
  } else {
    // Manual review required
    await requestManualReview(transactionId, violations);
  }
}

function canAutoResolve(violations) {
  return violations.every(violation => 
    violation.severity === 'low' && 
    violation.autoResolvable === true
  );
}
```

## Rate Limiting Errors

### RATE_LIMIT_EXCEEDED (429)
**HTTP Status:** 429 Too Many Requests

**Description:** API rate limit has been exceeded.

**Response Headers:**
```
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1640995200
X-RateLimit-Window: 3600
```

**Example:**
```json
{
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Rate limit exceeded. Please try again later.",
    "details": {
      "limit": 1000,
      "window": 3600,
      "resetTime": 1640995200,
      "retryAfter": 1800
    }
  }
}
```

**Handling Rate Limits:**
```javascript
class RateLimitHandler {
  constructor() {
    this.retryQueue = [];
    this.lastReset = Date.now();
  }
  
  async makeRequest(request, maxRetries = 3) {
    let lastError;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(request);
        
        if (response.status === 429) {
          const retryAfter = parseInt(response.headers.get('retry-after')) || 60;
          const delay = retryAfter * 1000;
          
          console.log(`Rate limited. Retrying in ${delay}ms...`);
          await this.delay(delay);
          continue;
        }
        
        return response;
      } catch (error) {
        lastError = error;
        
        if (attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 1000; // Exponential backoff
          await this.delay(delay);
        }
      }
    }
    
    throw lastError;
  }
  
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Usage
const rateLimitHandler = new RateLimitHandler();

async function makeApiCall() {
  const response = await rateLimitHandler.makeRequest({
    url: '/api/payments',
    method: 'POST',
    body: JSON.stringify(paymentData)
  });
  
  return response.json();
}
```

## Web3 Errors

### INSUFFICIENT_GAS (400)
**HTTP Status:** 400 Bad Request

**Description:** Insufficient gas for blockchain transaction.

**Example:**
```json
{
  "error": {
    "code": "INSUFFICIENT_GAS",
    "message": "Insufficient gas for transaction",
    "details": {
      "required": "21000",
      "provided": "20000",
      "gasPrice": "20000000000",
      "suggestedGasPrice": "25000000000"
    }
  }
}
```

**Solution:**
```javascript
async function estimateAndSetGas(transaction) {
  const gasEstimate = await sovhr.web3.estimateGas(transaction);
  
  // Add 20% buffer
  const gasWithBuffer = Math.floor(gasEstimate * 1.2);
  
  return {
    ...transaction,
    gasLimit: gasWithBuffer,
    gasPrice: await getOptimalGasPrice()
  };
}
```

### INVALID_ADDRESS (400)
**HTTP Status:** 400 Bad Request

**Description:** Invalid blockchain address format.

**Solution:**
```javascript
const { isAddress } = require('ethers').utils;

function validateAddress(address) {
  if (!address || !isAddress(address)) {
    throw new Error(`Invalid Ethereum address: ${address}`);
  }
  return true;
}
```

### NETWORK_CONGESTION (503)
**HTTP Status:** 503 Service Unavailable

**Description:** Blockchain network is congested, transaction may take longer.

**Solution:**
```javascript
async function sendTransactionWithRetry(tx, maxRetries = 5) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await sovhr.web3.sendTransaction(tx);
    } catch (error) {
      if (error.code === 'NETWORK_CONGESTION' && attempt < maxRetries) {
        const delay = attempt * 60000; // Increase delay with each retry
        console.log(`Network congested. Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw error;
    }
  }
}
```

## Integration Errors

### INTEGRATION_NOT_FOUND (404)
**HTTP Status:** 404 Not Found

**Description:** Specified integration doesn't exist.

**Solution:**
```javascript
async function verifyIntegrationExists(integrationId) {
  try {
    return await sovhr.integrations.get(integrationId);
  } catch (error) {
    if (error.code === 'INTEGRATION_NOT_FOUND') {
      throw new Error(`Integration ${integrationId} not found. Please check the integration ID.`);
    }
    throw error;
  }
}
```

### INTEGRATION_INVALID_CREDENTIALS (401)
**HTTP Status:** 401 Unauthorized

**Description:** Integration credentials are invalid or expired.

**Common Causes:**
- API keys have been revoked
- Credentials are incorrect
- OAuth tokens have expired
- Permissions have been changed

**Solution:**
```javascript
async function refreshIntegrationCredentials(integrationId) {
  try {
    // Attempt to refresh OAuth tokens
    const refreshed = await sovhr.integrations.refreshCredentials(integrationId);
    
    if (refreshed.success) {
      return refreshed;
    }
  } catch (error) {
    // Manual re-authentication required
    console.error('Auto-refresh failed:', error.message);
  }
  
  // Redirect user to re-authenticate
  return {
    requiresReauth: true,
    authUrl: await sovhr.integrations.getAuthUrl(integrationId)
  };
}
```

## System Errors

### INTERNAL_ERROR (500)
**HTTP Status:** 500 Internal Server Error

**Description:** Unexpected server error occurred.

**Common Causes:**
- Database connection issues
- Third-party service failures
- Code bugs
- Resource exhaustion

**Response:**
```json
{
  "error": {
    "code": "INTERNAL_ERROR",
    "message": "An unexpected error occurred",
    "details": {
      "requestId": "req_1234567890",
      "component": "payment_processor",
      "canRetry": true,
      "contactSupport": true
    }
  }
}
```

**Handling Internal Errors:**
```javascript
async function handleInternalError(error, requestData) {
  const { requestId, component, canRetry } = error.details;
  
  // Log error for debugging
  console.error(`Internal error [${requestId}] in ${component}:`, error);
  
  // Alert monitoring system
  await alertMonitoringSystem({
    requestId,
    component,
    error: error.message,
    requestData,
    timestamp: new Date().toISOString()
  });
  
  // Retry if allowed
  if (canRetry) {
    console.log('Retrying request after internal error...');
    await delay(5000); // Wait 5 seconds
    return retryRequest(requestData);
  }
  
  throw error;
}
```

### SERVICE_UNAVAILABLE (503)
**HTTP Status:** 503 Service Unavailable

**Description:** Service is temporarily unavailable.

**Common Causes:**
- Planned maintenance
- System overload
- Third-party service outage

**Solution:**
```javascript
async function handleServiceUnavailable(error) {
  const { service, estimatedDowntime } = error.details;
  
  // Log outage
  console.error(`Service ${service} unavailable. ETA: ${estimatedDowntime}`);
  
  // Implement circuit breaker
  circuitBreaker.recordFailure();
  
  // Switch to backup service if available
  if (backupService) {
    console.log('Switching to backup service...');
    return await backupService.makeRequest(requestData);
  }
  
  // Queue request for retry
  await requestQueue.add(requestData, {
    delay: estimatedDowntime * 1000
  });
}
```

## Debugging Tools

### Request/Response Logging
```javascript
class APILogger {
  constructor() {
    this.requests = new Map();
  }
  
  logRequest(requestId, method, url, headers, body) {
    this.requests.set(requestId, {
      timestamp: new Date().toISOString(),
      method,
      url,
      headers: this.sanitizeHeaders(headers),
      body: this.sanitizeBody(body),
      status: null,
      responseTime: null
    });
  }
  
  logResponse(requestId, status, headers, body, responseTime) {
    const request = this.requests.get(requestId);
    if (request) {
      request.status = status;
      request.responseHeaders = this.sanitizeHeaders(headers);
      request.responseBody = this.sanitizeBody(body);
      request.responseTime = responseTime;
    }
  }
  
  sanitizeHeaders(headers) {
    const sanitized = { ...headers };
    delete sanitized.authorization;
    delete sanitized['x-api-key'];
    return sanitized;
  }
  
  sanitizeBody(body) {
    if (typeof body === 'string') {
      return body.replace(/api_key[^"]*"[^"]*"/gi, 'api_key":"***"');
    }
    return body;
  }
  
  getRequestDetails(requestId) {
    return this.requests.get(requestId);
  }
}

// Usage
const logger = new APILogger();

async function makeRequest(url, options) {
  const requestId = generateRequestId();
  
  try {
    logger.logRequest(requestId, options.method, url, options.headers, options.body);
    
    const startTime = Date.now();
    const response = await fetch(url, options);
    const responseTime = Date.now() - startTime;
    
    const responseBody = await response.text();
    logger.logResponse(requestId, response.status, response.headers, responseBody, responseTime);
    
    return JSON.parse(responseBody);
  } catch (error) {
    logger.logResponse(requestId, 'error', {}, error.message, Date.now() - startTime);
    throw error;
  }
}
```

### Error Analysis Tool
```javascript
class ErrorAnalyzer {
  analyzeError(error, context = {}) {
    const analysis = {
      category: this.categorizeError(error.code),
      severity: this.determineSeverity(error.code),
      isRetryable: this.isRetryable(error.code),
      suggestedActions: [],
      preventionTips: []
    };
    
    // Generate suggestions based on error type
    switch (error.code) {
      case 'VALIDATION_ERROR':
        analysis.suggestedActions.push('Check API documentation for required fields');
        analysis.preventionTips.push('Validate request data before sending');
        break;
        
      case 'RATE_LIMIT_EXCEEDED':
        analysis.suggestedActions.push('Implement exponential backoff');
        analysis.preventionTips.push('Monitor API usage to avoid hitting limits');
        break;
        
      case 'PAYMENT_DECLINED':
        analysis.suggestedActions.push('Suggest alternative payment method');
        analysis.preventionTips.push('Validate payment details before processing');
        break;
    }
    
    return analysis;
  }
  
  categorizeError(code) {
    if (code.includes('AUTH') || code.includes('TOKEN')) return 'authentication';
    if (code.includes('VALIDATION') || code.includes('INVALID')) return 'validation';
    if (code.includes('PAYMENT')) return 'payment';
    if (code.includes('COMPLIANCE')) return 'compliance';
    if (code.includes('RATE_LIMIT')) return 'rate_limiting';
    return 'system';
  }
  
  determineSeverity(code) {
    if (code.includes('INTERNAL') || code.includes('SERVICE_UNAVAILABLE')) return 'high';
    if (code.includes('COMPLIANCE') || code.includes('PAYMENT_DECLINED')) return 'medium';
    return 'low';
  }
  
  isRetryable(code) {
    const retryableCodes = [
      'RATE_LIMIT_EXCEEDED',
      'INTERNAL_ERROR',
      'SERVICE_UNAVAILABLE',
      'NETWORK_TIMEOUT'
    ];
    
    return retryableCodes.includes(code);
  }
}
```

## Support

For additional support:
- **Email**: support@sovhr.financial
- **Documentation**: https://docs.sovhr.financial/errors
- **Status Page**: https://status.sovhr.financial
- **Community Forum**: https://community.sovhr.financial
- **GitHub Issues**: https://github.com/sovhr/api/issues

Include in support requests:
- Request ID from error response
- Complete error message
- API endpoint being called
- Request payload (sanitized)
- Timestamp of the request