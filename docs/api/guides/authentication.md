# Authentication & Authorization Guide

## Overview

SOVR provides multiple authentication methods to support different integration scenarios, from simple API keys to sophisticated OAuth 2.0 flows. This guide covers all authentication options and security best practices.

## Authentication Methods

### API Key Authentication

#### Overview
API keys are the simplest form of authentication for server-to-server integrations.

#### Getting API Keys
1. Log into your SOVR dashboard
2. Navigate to "API Keys" in the settings menu
3. Click "Create New API Key"
4. Configure permissions and restrictions
5. Copy and securely store the key

#### Usage
```javascript
// HTTP Header
const response = await fetch('/api/payments', {
  method: 'POST',
  headers: {
    'X-API-Key': 'your_api_key_here',
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({ amount: 99.99, currency: 'USD' })
});

// JavaScript SDK
const sovhr = new SovhrClient({
  apiKey: 'your_api_key_here',
  environment: 'production'
});
```

#### Python SDK
```python
from sovhr import SovhrClient

client = SovhrClient(
    api_key='your_api_key_here',
    environment='production'
)
```

#### PHP
```php
<?php
$client = new SovhrClient([
    'api_key' => 'your_api_key_here',
    'environment' => 'production'
]);
```

#### cURL
```bash
curl -X POST https://api.sovhr.financial/v1/payments \
  -H "X-API-Key: your_api_key_here" \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 99.99,
    "currency": "USD"
  }'
```

#### API Key Restrictions
```json
{
  "restrictions": {
    "endpoints": [
      "/api/payments",
      "/api/payments/{id}"
    ],
    "methods": ["GET", "POST"],
    "rateLimit": {
      "requestsPerHour": 1000,
      "requestsPerDay": 10000
    },
    "allowedIPs": [
      "192.168.1.0/24",
      "203.0.113.42"
    ],
    "expiryDate": "2025-12-31T23:59:59Z",
    "description": "Production API key for payment processing"
  }
}
```

### JWT Token Authentication

#### Overview
JWT tokens provide secure, stateless authentication for user-specific operations.

#### Login Flow
```javascript
// Login to get JWT token
const loginResponse = await fetch('/auth/login', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    email: 'user@example.com',
    password: 'SecurePassword123!',
    twoFactorCode: '123456' // Optional: if 2FA is enabled
  })
});

const { accessToken, refreshToken, expiresIn } = await loginResponse.json();

// Store tokens securely
localStorage.setItem('accessToken', accessToken);
localStorage.setItem('refreshToken', refreshToken);
localStorage.setItem('expiresAt', Date.now() + (expiresIn * 1000));
```

#### Using JWT Tokens
```javascript
// Automatic token handling
class AuthenticatedClient {
  constructor(baseUrl, accessToken, refreshToken) {
    this.baseUrl = baseUrl;
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
  }
  
  async makeRequest(endpoint, options = {}) {
    // Check if token is expired
    if (this.isTokenExpired() && this.refreshToken) {
      await this.refreshToken();
    }
    
    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: {
        'Authorization': `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        ...options.headers
      }
    });
    
    if (response.status === 401 && this.refreshToken) {
      // Try refreshing token
      await this.refreshToken();
      return this.makeRequest(endpoint, options); // Retry
    }
    
    return response;
  }
  
  isTokenExpired() {
    const expiresAt = localStorage.getItem('expiresAt');
    return Date.now() >= parseInt(expiresAt);
  }
  
  async refreshToken() {
    const response = await fetch('/auth/refresh', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        refreshToken: this.refreshToken
      })
    });
    
    const { accessToken, expiresIn } = await response.json();
    
    this.accessToken = accessToken;
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('expiresAt', Date.now() + (expiresIn * 1000));
  }
}

// Usage
const client = new AuthenticatedClient(
  'https://api.sovhr.financial/v1',
  localStorage.getItem('accessToken'),
  localStorage.getItem('refreshToken')
);

const payments = await client.makeRequest('/payments');
```

#### Token Storage Best Practices
```javascript
// ❌ Don't store in localStorage (vulnerable to XSS)
localStorage.setItem('accessToken', token);

// ✅ Store in HTTP-only cookies (recommended)
document.cookie = `accessToken=${token}; Secure; HttpOnly; SameSite=Strict`;

// ✅ Use secure storage mechanisms
const secureStorage = {
  set(key, value) {
    // Encrypt and store
    const encrypted = encrypt(value, process.env.REACT_APP_ENCRYPTION_KEY);
    sessionStorage.setItem(key, encrypted);
  },
  
  get(key) {
    const encrypted = sessionStorage.getItem(key);
    return decrypt(encrypted, process.env.REACT_APP_ENCRYPTION_KEY);
  }
};
```

### OAuth 2.0 Authentication

#### Overview
OAuth 2.0 is recommended for partner integrations and third-party applications.

#### OAuth 2.0 Flow
```javascript
// Step 1: Redirect to authorization URL
function initiateOAuth() {
  const params = new URLSearchParams({
    client_id: 'your_client_id',
    redirect_uri: 'https://yourapp.com/callback',
    scope: 'payments.read payments.write compliance.read',
    state: generateRandomState(),
    response_type: 'code'
  });
  
  window.location.href = `https://api.sovhr.financial/oauth/authorize?${params}`;
}

// Step 2: Handle callback
app.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  
  // Verify state parameter
  if (state !== storedState) {
    return res.status(400).send('Invalid state parameter');
  }
  
  // Exchange code for tokens
  const tokenResponse = await fetch('/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: 'your_client_id',
      client_secret: 'your_client_secret',
      code: code,
      redirect_uri: 'https://yourapp.com/callback'
    })
  });
  
  const tokens = await tokenResponse.json();
  
  // Store tokens securely
  await storeTokens(tokens);
  
  res.redirect('/dashboard');
});
```

#### Refresh Token Flow
```javascript
async function refreshOAuthToken(refreshToken) {
  const response = await fetch('/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: 'your_client_id',
      client_secret: 'your_client_secret',
      refresh_token: refreshToken
    })
  });
  
  return await response.json();
}
```

## Authorization & Permissions

### Permission Scopes

#### Payment Scope
- `payments.read` - Read payment information
- `payments.write` - Create and modify payments
- `payments.delete` - Cancel and refund payments

#### Compliance Scope
- `compliance.read` - Read compliance data
- `compliance.write` - Modify compliance settings
- `compliance.admin` - Full compliance administration

#### Web3 Scope
- `web3.read` - Read blockchain data
- `web3.write` - Initiate blockchain transactions
- `web3.admin` - Full Web3 administration

#### Integration Scope
- `integrations.read` - Read integration status
- `integrations.write` - Configure integrations
- `integrations.admin` - Full integration management

#### User Management Scope
- `users.read` - Read user information
- `users.write` - Modify user data
- `users.admin` - Full user administration

### Role-Based Access Control (RBAC)

#### User Roles
```json
{
  "roles": {
    "admin": {
      "description": "Full system access",
      "permissions": ["*"],
      "scopes": ["*"]
    },
    "merchant": {
      "description": "Merchant operations",
      "permissions": [
        "payments.read",
        "payments.write",
        "compliance.read",
        "integrations.read"
      ],
      "scopes": [
        "payments.read",
        "payments.write",
        "compliance.read",
        "integrations.read"
      ]
    },
    "analyst": {
      "description": "Read-only access for analysis",
      "permissions": [
        "payments.read",
        "compliance.read",
        "reports.read"
      ],
      "scopes": [
        "payments.read",
        "compliance.read",
        "reports.read"
      ]
    },
    "viewer": {
      "description": "Basic read access",
      "permissions": [
        "payments.read"
      ],
      "scopes": [
        "payments.read"
      ]
    }
  }
}
```

#### Permission Checking
```javascript
function checkPermission(user, requiredPermission) {
  // Admin role has all permissions
  if (user.role === 'admin') {
    return true;
  }
  
  // Check specific permission
  return user.permissions.includes(requiredPermission) ||
         user.permissions.includes('*');
}

// Middleware example
function requirePermission(permission) {
  return (req, res, next) => {
    if (!checkPermission(req.user, permission)) {
      return res.status(403).json({
        error: {
          code: 'INSUFFICIENT_PERMISSIONS',
          message: 'Insufficient permissions',
          details: {
            required: permission,
            userRole: req.user.role,
            userPermissions: req.user.permissions
          }
        }
      });
    }
    
    next();
  };
}

// Usage
app.get('/payments', requirePermission('payments.read'), (req, res) => {
  // Handle request
});
```

### Fine-Grained Permissions
```javascript
class PermissionChecker {
  constructor(user) {
    this.user = user;
  }
  
  canPerformAction(action, resource, context = {}) {
    // Check role-based permissions
    if (!this.hasRolePermission(action, resource)) {
      return false;
    }
    
    // Check resource ownership
    if (this.requiresOwnership(resource) && !this.ownsResource(resource, context)) {
      return false;
    }
    
    // Check time-based restrictions
    if (this.hasTimeRestrictions(resource) && !this.isWithinTimeRestrictions(context)) {
      return false;
    }
    
    // Check amount-based restrictions
    if (this.hasAmountRestrictions(resource) && !this.isWithinAmountLimits(context)) {
      return false;
    }
    
    return true;
  }
  
  hasRolePermission(action, resource) {
    const rolePermissions = {
      admin: ['*'],
      merchant: [
        'payments.*',
        'compliance.read',
        'integrations.read'
      ],
      analyst: [
        'payments.read',
        'compliance.read',
        'reports.read'
      ],
      viewer: [
        'payments.read'
      ]
    };
    
    const userPermissions = rolePermissions[this.user.role] || [];
    
    // Check exact match or wildcard
    return userPermissions.some(permission => 
      permission === `${action}.${resource}` ||
      permission === `${action}.*` ||
      permission === '*'
    );
  }
  
  ownsResource(resource, context) {
    if (resource === 'payment') {
      return context.payment.merchantId === this.user.merchantId;
    }
    
    if (resource === 'report') {
      return context.report.ownerId === this.user.id;
    }
    
    return false;
  }
}

// Usage
const checker = new PermissionChecker(req.user);

if (!checker.canPerformAction('delete', 'payment', { payment })) {
  throw new Error('Permission denied');
}
```

## Multi-Factor Authentication (MFA)

### TOTP (Time-based One-Time Password)
```javascript
const speakeasy = require('speakeasy');

// Generate secret for user
function generateMFASecret(email) {
  const secret = speakeasy.generateSecret({
    name: `SOVR (${email})`,
    issuer: 'SOVR Financial Platform'
  });
  
  return {
    base32: secret.base32,
    otpauth_url: secret.otpauth_url
  };
}

// Verify TOTP token
function verifyTOTP(token, secret) {
  return speakeasy.totp.verify({
    secret: secret,
    encoding: 'base32',
    token: token,
    window: 2 // Allow 2 time steps tolerance
  });
}

// Enable MFA
app.post('/mfa/enable', authenticate, async (req, res) => {
  const { token, secret } = req.body;
  
  if (!verifyTOTP(token, secret)) {
    return res.status(400).json({
      error: {
        code: 'INVALID_MFA_TOKEN',
        message: 'Invalid MFA token'
      }
    });
  }
  
  // Store encrypted secret
  await storeMFASecret(req.user.id, encrypt(secret));
  
  // Update user record
  await updateUser(req.user.id, { mfaEnabled: true });
  
  res.json({ success: true });
});
```

### SMS-based MFA
```javascript
const twilio = require('twilio');

class SMSMFA {
  async sendVerificationCode(phoneNumber) {
    const code = Math.floor(100000 + Math.random() * 900000);
    
    // Store code with expiration (10 minutes)
    await this.storeVerificationCode(phoneNumber, code, 10 * 60);
    
    // Send SMS
    await twilio.messages.create({
      body: `Your SOVR verification code is: ${code}`,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: phoneNumber
    });
    
    return { sent: true };
  }
  
  async verifyCode(phoneNumber, code) {
    const stored = await this.getVerificationCode(phoneNumber);
    
    if (!stored || stored.code !== code || stored.expiresAt < Date.now()) {
      throw new Error('Invalid or expired verification code');
    }
    
    // Remove used code
    await this.removeVerificationCode(phoneNumber);
    
    return true;
  }
}

// Usage
app.post('/mfa/send-sms', authenticate, async (req, res) => {
  const { phoneNumber } = req.body;
  
  await smsMFA.sendVerificationCode(phoneNumber);
  
  res.json({ sent: true });
});
```

### Hardware Security Key (WebAuthn)
```javascript
// WebAuthn registration
async function registerSecurityKey(user, challenge) {
  const publicKeyCredential = await navigator.credentials.create({
    publicKey: {
      challenge: challenge,
      rp: {
        name: 'SOVR Financial Platform',
        id: 'sovhr.financial'
      },
      user: {
        id: user.id,
        name: user.email,
        displayName: user.name
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 }
      ],
      authenticatorSelection: {
        userVerification: 'required',
        residentKey: 'preferred',
        authenticatorAttachment: 'cross-platform'
      },
      attestation: 'direct'
    }
  });
  
  return publicKeyCredential;
}

// WebAuthn authentication
async function authenticateWithSecurityKey(user, challenge) {
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: challenge,
      rpId: 'sovhr.financial',
      userVerification: 'required',
      allowCredentials: user.credentials.map(cred => ({
        type: 'public-key',
        id: cred.credentialID
      }))
    }
  });
  
  return assertion;
}
```

## Session Management

### Session Cookies
```javascript
function setSessionCookie(res, sessionData) {
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    path: '/'
  };
  
  res.cookie('session', JSON.stringify(sessionData), cookieOptions);
}

function getSessionCookie(req) {
  const sessionCookie = req.cookies.session;
  
  if (!sessionCookie) {
    return null;
  }
  
  try {
    return JSON.parse(sessionCookie);
  } catch (error) {
    return null;
  }
}

// Clear session
function clearSession(res) {
  res.clearCookie('session', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/'
  });
}
```

### Session Storage Strategies
```javascript
// Redis-based session storage
const session = require('express-session');
const RedisStore = require('connect-redis')(session);
const redis = require('redis');

const redisClient = redis.createClient(process.env.REDIS_URL);

app.use(session({
  store: new RedisStore({ client: redisClient }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 24 * 60 * 60 * 1000 // 24 hours
  }
}));

// Usage in route
app.post('/login', async (req, res) => {
  // Authenticate user
  const user = await authenticateUser(req.body);
  
  // Store user in session
  req.session.userId = user.id;
  req.session.userRole = user.role;
  
  res.json({ success: true, user: { id: user.id, role: user.role } });
});

app.get('/profile', (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  
  res.json({ userId: req.session.userId });
});
```

## Security Best Practices

### Token Security
```javascript
// ❌ Don't expose tokens in URLs
// Bad: https://api.sovhr.financial/v1/payments?token=abc123

// ✅ Use headers
// Good: Authorization: Bearer abc123

// ❌ Don't log sensitive data
console.log('Token:', accessToken); // Never do this

// ✅ Use secure logging
logger.info('Authenticated request', {
  userId: user.id,
  endpoint: req.path,
  userAgent: req.headers['user-agent']
  // Don't log tokens or sensitive data
});
```

### HTTPS Enforcement
```javascript
// Force HTTPS in production
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production' && !req.secure && req.get('x-forwarded-proto') !== 'https') {
    return res.redirect(301, 'https://' + req.get('host') + req.url);
  }
  next();
});

// Security headers
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    }
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  }
}));
```

### API Key Rotation
```javascript
class APIKeyManager {
  async rotateAPIKey(oldKeyId) {
    // Create new key
    const newKey = await this.createAPIKey({
      description: `Rotated key from ${oldKeyId}`,
      permissions: await this.getKeyPermissions(oldKeyId)
    });
    
    // Schedule old key deactivation
    setTimeout(async () => {
      await this.deactivateAPIKey(oldKeyId);
    }, 24 * 60 * 60 * 1000); // 24 hours
    
    return newKey;
  }
  
  async validateAPIKey(apiKey) {
    const keyData = await this.getKeyData(apiKey);
    
    if (!keyData) {
      throw new Error('Invalid API key');
    }
    
    if (keyData.expiresAt && keyData.expiresAt < Date.now()) {
      throw new Error('API key has expired');
    }
    
    if (keyData.revoked) {
      throw new Error('API key has been revoked');
    }
    
    // Update last used
    await this.updateLastUsed(apiKey);
    
    return keyData;
  }
}
```

### Request Signing (Webhook Security)
```javascript
class RequestSigner {
  constructor(secret) {
    this.secret = secret;
  }
  
  signRequest(payload, timestamp) {
    const stringToSign = `${timestamp}.${payload}`;
    const signature = crypto
      .createHmac('sha256', this.secret)
      .update(stringToSign)
      .digest('hex');
    
    return {
      timestamp,
      signature,
      headers: {
        'X-SOVR-Signature': `sha256=${signature}`,
        'X-SOVR-Timestamp': timestamp.toString()
      }
    };
  }
  
  verifyRequest(payload, signature, timestamp, tolerance = 300) {
    const expectedSignature = crypto
      .createHmac('sha256', this.secret)
      .update(`${timestamp}.${payload}`)
      .digest('hex');
    
    const providedSignature = signature.replace('sha256=', '');
    
    // Constant-time comparison
    const isValid = crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'hex'),
      Buffer.from(providedSignature, 'hex')
    );
    
    // Check timestamp tolerance
    const now = Math.floor(Date.now() / 1000);
    const timeDiff = Math.abs(now - timestamp);
    
    return isValid && timeDiff <= tolerance;
  }
}
```

## Audit Logging

### Authentication Events
```javascript
class AuthAuditLogger {
  async logLoginAttempt(userId, email, success, ip, userAgent) {
    await this.auditLog('login_attempt', {
      userId,
      email,
      success,
      ip,
      userAgent,
      timestamp: new Date().toISOString(),
      eventType: 'authentication'
    });
  }
  
  async logPermissionDenied(userId, action, resource, ip) {
    await this.auditLog('permission_denied', {
      userId,
      action,
      resource,
      ip,
      timestamp: new Date().toISOString(),
      severity: 'warning',
      eventType: 'authorization'
    });
  }
  
  async logTokenRefresh(userId, success, ip) {
    await this.auditLog('token_refresh', {
      userId,
      success,
      ip,
      timestamp: new Date().toISOString(),
      eventType: 'authentication'
    });
  }
  
  async auditLog(event, data) {
    const logEntry = {
      event,
      ...data,
      id: generateUUID(),
      correlationId: generateCorrelationId()
    };
    
    // Store in audit database
    await this.storeAuditLog(logEntry);
    
    // Send to SIEM
    if (data.severity === 'critical' || data.severity === 'warning') {
      await this.sendToSIEM(logEntry);
    }
  }
}

// Usage
const auditLogger = new AuthAuditLogger();

app.post('/login', async (req, res) => {
  try {
    const user = await authenticateUser(req.body);
    
    await auditLogger.logLoginAttempt(
      user.id,
      req.body.email,
      true,
      req.ip,
      req.get('User-Agent')
    );
    
    res.json({ success: true, token: user.token });
  } catch (error) {
    await auditLogger.logLoginAttempt(
      null,
      req.body.email,
      false,
      req.ip,
      req.get('User-Agent')
    );
    
    throw error;
  }
});
```

## Troubleshooting

### Common Authentication Issues

#### 401 Unauthorized
```json
{
  "error": {
    "code": "AUTHENTICATION_REQUIRED",
    "message": "Valid API key required",
    "details": {
      "reason": "Missing or invalid authentication",
      "hint": "Add X-API-Key header with valid API key"
    }
  }
}
```

**Solutions:**
- Verify API key is correct
- Check if API key has expired
- Ensure proper header format: `X-API-Key: your_key`
- Verify API key permissions

#### 403 Forbidden
```json
{
  "error": {
    "code": "INSUFFICIENT_PERMISSIONS",
    "message": "User lacks permission to access this resource",
    "details": {
      "requiredRole": "admin",
      "userRole": "merchant",
      "operation": "user.create"
    }
  }
}
```

**Solutions:**
- Upgrade user role
- Request additional permissions
- Verify scope configuration
- Check resource ownership

#### 400 Bad Request - Invalid Token
```json
{
  "error": {
    "code": "INVALID_TOKEN",
    "message": "JWT token is malformed or invalid",
    "details": {
      "reason": "Token format is incorrect"
    }
  }
}
```

**Solutions:**
- Verify JWT token structure
- Check token encoding
- Ensure token hasn't been tampered with
- Regenerate token if necessary

#### Token Expiration
```javascript
function handleTokenExpiration(error) {
  if (error.code === 'TOKEN_EXPIRED') {
    // Refresh token automatically
    return refreshToken().then(newToken => {
      // Retry original request with new token
      return makeRequestWithToken(newToken);
    });
  }
  
  throw error;
}
```

## Support

For authentication and authorization support:
- **Email**: auth-support@sovhr.financial
- **Documentation**: https://docs.sovhr.financial/auth
- **Security Contact**: security@sovhr.financial
- **Status Page**: https://status.sovhr.financial

### Security Reporting
If you discover a security vulnerability:
- **Email**: security@sovhr.financial
- **PGP Key**: Available on our security page
- **Response Time**: We acknowledge within 24 hours
- **Resolution**: We aim to resolve critical issues within 72 hours

Please include:
- Description of the vulnerability
- Steps to reproduce
- Potential impact assessment
- Your contact information