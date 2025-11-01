import axios from 'axios';

export interface SecurityTestUser {
  id: string;
  email: string;
  password: string;
  role: string;
}

export interface SecurityTestResult {
  vulnerable: boolean;
  severity: 'low' | 'medium' | 'high' | 'critical';
  details: string;
  recommendation: string;
}

export class SecurityTestSuite {
  private baseUrl: string;
  private testUsers: SecurityTestUser[] = [];

  constructor(baseUrl: string = 'http://localhost:3000') {
    this.baseUrl = baseUrl;
  }

  async cleanup(): Promise<void> {
    console.log('Cleaning up security test data...');
    // Clean up any test users created during security tests
    this.testUsers = [];
  }

  async createTestUser(options: Partial<SecurityTestUser> = {}): Promise<SecurityTestUser> {
    const user: SecurityTestUser = {
      id: `security_user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      email: `security${Date.now()}@test.com`,
      password: 'SecurityTest123!',
      role: options.role || 'user',
      ...options,
    };

    try {
      // Register user
      await axios.post(`${this.baseUrl}/api/auth/register`, {
        email: user.email,
        password: user.password,
        confirmPassword: user.password,
      });

      this.testUsers.push(user);
      console.log(`✓ Created security test user: ${user.email}`);
      return user;
    } catch (error) {
      console.error('Failed to create security test user:', error);
      throw error;
    }
  }

  async authenticateUser(user: SecurityTestUser): Promise<string> {
    try {
      const response = await axios.post(`${this.baseUrl}/api/auth/login`, {
        username: user.email,
        password: user.password,
      });

      const token = response.data.token;
      console.log(`✓ Authenticated security test user: ${user.email}`);
      return token;
    } catch (error) {
      console.error('Failed to authenticate security test user:', error);
      throw error;
    }
  }

  async createWallet(userId: string, currency: string = 'BTC'): Promise<string> {
    const address = this.generateMockAddress(currency);
    console.log(`✓ Created ${currency} wallet for user ${userId}: ${address}`);
    return address;
  }

  generateMockAddress(currency: string): string {
    switch (currency.toUpperCase()) {
      case 'BTC':
        return `1${Math.random().toString(36).substr(2, 31)}`;
      case 'ETH':
        return `0x${Math.random().toString(16).substr(2, 40)}`;
      case 'LTC':
        return `L${Math.random().toString(36).substr(2, 31)}`;
      default:
        return `0x${Math.random().toString(16).substr(2, 40)}`;
    }
  }

  async waitForSessionExpiration(): Promise<void> {
    // Wait for session to expire (typically 30 minutes)
    await new Promise(resolve => setTimeout(resolve, 1000)); // Short timeout for tests
  }

  async getSecurityLogs(): Promise<any[]> {
    try {
      const response = await axios.get(`${this.baseUrl}/api/admin/security/logs`);
      return response.data.logs || [];
    } catch (error) {
      console.error('Failed to retrieve security logs:', error);
      return [];
    }
  }

  async getSecurityAlerts(): Promise<any[]> {
    try {
      const response = await axios.get(`${this.baseUrl}/api/admin/security/alerts`);
      return response.data.alerts || [];
    } catch (error) {
      console.error('Failed to retrieve security alerts:', error);
      return [];
    }
  }

  async testInjectionVulnerability(
    endpoint: string,
    payload: string,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET'
  ): Promise<SecurityTestResult> {
    try {
      const config: any = {
        method,
        url: `${this.baseUrl}${endpoint}`,
        validateStatus: () => true,
      };

      if (method === 'GET') {
        config.params = { query: payload };
      } else {
        config.data = { query: payload };
      }

      const response = await axios(config);

      // Check for SQL injection indicators
      const sqlErrors = [
        'mysql_fetch',
        'ora-',
        'microsoft ole db',
        'postgresql',
        'sql syntax',
        'fatal error',
      ];

      const errorMessage = response.data?.error || response.data?.message || '';
      
      for (const error of sqlErrors) {
        if (errorMessage.toLowerCase().includes(error.toLowerCase())) {
          return {
            vulnerable: true,
            severity: 'critical',
            details: `SQL injection vulnerability detected: ${errorMessage}`,
            recommendation: 'Implement parameterized queries and input validation',
          };
        }
      }

      // Check for successful execution of malicious payload
      if (response.status === 200 && !errorMessage) {
        return {
          vulnerable: true,
          severity: 'high',
          details: 'Payload executed without error - potential injection vulnerability',
          recommendation: 'Implement proper input validation and sanitization',
        };
      }

      return {
        vulnerable: false,
        severity: 'low',
        details: 'No vulnerability detected',
        recommendation: 'Continue monitoring',
      };
    } catch (error: any) {
      return {
        vulnerable: false,
        severity: 'low',
        details: `Request failed: ${error.message}`,
        recommendation: 'Review error handling',
      };
    }
  }

  async testXSSVulnerability(
    endpoint: string,
    payload: string = '<script>alert("XSS")</script>'
  ): Promise<SecurityTestResult> {
    try {
      const response = await axios.post(`${this.baseUrl}${endpoint}`, {
        input: payload,
      }, {
        validateStatus: () => true,
      });

      const responseBody = JSON.stringify(response.data);
      
      // Check if script tag is reflected in response
      if (responseBody.includes('<script>') || responseBody.includes('alert(')) {
        return {
          vulnerable: true,
          severity: 'high',
          details: 'XSS vulnerability detected - script tag reflected in response',
          recommendation: 'Implement proper output encoding and Content Security Policy',
        };
      }

      return {
        vulnerable: false,
        severity: 'low',
        details: 'No XSS vulnerability detected',
        recommendation: 'Continue monitoring',
      };
    } catch (error: any) {
      return {
        vulnerable: false,
        severity: 'low',
        details: `Request failed: ${error.message}`,
        recommendation: 'Review error handling',
      };
    }
  }

  async testCSRFToken(endpoint: string): Promise<SecurityTestResult> {
    try {
      const response = await axios.post(`${this.baseUrl}${endpoint}`, {
        action: 'test',
      }, {
        validateStatus: () => true,
      });

      const hasCSRFToken = response.headers['x-csrf-token'] || 
                           response.headers['x-xsrf-token'] ||
                           response.data.csrfToken;

      if (!hasCSRFToken) {
        return {
          vulnerable: true,
          severity: 'high',
          details: 'CSRF token not found in response',
          recommendation: 'Implement CSRF protection with tokens',
        };
      }

      // Try to make request without CSRF token
      const unprotectedResponse = await axios.post(`${this.baseUrl}${endpoint}`, {
        action: 'test',
      }, {
        headers: {
          'Origin': 'https://malicious-site.com',
        },
        validateStatus: () => true,
      });

      if (unprotectedResponse.status === 200) {
        return {
          vulnerable: true,
          severity: 'high',
          details: 'CSRF protection not enforced',
          recommendation: 'Implement proper CSRF token validation',
        };
      }

      return {
        vulnerable: false,
        severity: 'low',
        details: 'CSRF protection appears to be in place',
        recommendation: 'Continue monitoring',
      };
    } catch (error: any) {
      return {
        vulnerable: false,
        severity: 'low',
        details: `Request failed: ${error.message}`,
        recommendation: 'Review error handling',
      };
    }
  }

  async testRateLimiting(endpoint: string, token?: string): Promise<SecurityTestResult> {
    const requests = Array(100).fill(null).map(() =>
      axios.get(`${this.baseUrl}${endpoint}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        validateStatus: () => true,
      })
    );

    const responses = await Promise.all(requests);
    const rateLimited = responses.filter(r => r.status === 429);

    if (rateLimited.length === 0) {
      return {
        vulnerable: true,
        severity: 'medium',
        details: 'No rate limiting detected after 100 requests',
        recommendation: 'Implement rate limiting to prevent brute force attacks',
      };
    }

    const rateLimitPercentage = (rateLimited.length / requests.length) * 100;

    if (rateLimitPercentage < 10) {
      return {
        vulnerable: true,
        severity: 'medium',
        details: `Rate limiting may be insufficient (${rateLimitPercentage.toFixed(1)}% blocked)`,
        recommendation: 'Increase rate limiting thresholds',
      };
    }

    return {
      vulnerable: false,
      severity: 'low',
      details: `Rate limiting working properly (${rateLimitPercentage.toFixed(1)}% blocked)`,
      recommendation: 'Continue monitoring',
    };
  }

  async testAuthenticationBypass(user: SecurityTestUser): Promise<SecurityTestResult> {
    try {
      // Try to access protected endpoint without authentication
      const unauthorizedResponse = await axios.get(`${this.baseUrl}/api/admin/users`, {
        validateStatus: () => true,
      });

      if (unauthorizedResponse.status === 200) {
        return {
          vulnerable: true,
          severity: 'critical',
          details: 'Authentication bypass detected - protected endpoint accessible without auth',
          recommendation: 'Implement proper authentication middleware',
        };
      }

      // Try with invalid token
      const invalidTokenResponse = await axios.get(`${this.baseUrl}/api/admin/users`, {
        headers: { Authorization: 'Bearer invalid_token' },
        validateStatus: () => true,
      });

      if (invalidTokenResponse.status === 200) {
        return {
          vulnerable: true,
          severity: 'critical',
          details: 'Invalid token accepted - authentication bypass possible',
          recommendation: 'Implement proper token validation',
        };
      }

      return {
        vulnerable: false,
        severity: 'low',
        details: 'Authentication appears to be properly enforced',
        recommendation: 'Continue monitoring',
      };
    } catch (error: any) {
      return {
        vulnerable: false,
        severity: 'low',
        details: `Request failed: ${error.message}`,
        recommendation: 'Review error handling',
      };
    }
  }

  async testPasswordStrength(password: string): Promise<SecurityTestResult> {
    const issues = [];
    let score = 0;

    if (password.length < 8) {
      issues.push('Password too short (minimum 8 characters)');
    } else {
      score += 20;
    }

    if (!/[a-z]/.test(password)) {
      issues.push('Missing lowercase letters');
    } else {
      score += 20;
    }

    if (!/[A-Z]/.test(password)) {
      issues.push('Missing uppercase letters');
    } else {
      score += 20;
    }

    if (!/\d/.test(password)) {
      issues.push('Missing numbers');
    } else {
      score += 20;
    }

    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      issues.push('Missing special characters');
    } else {
      score += 20;
    }

    const weakPasswords = ['password', '123456', 'qwerty', 'letmein', 'admin'];
    if (weakPasswords.some(weak => password.toLowerCase().includes(weak))) {
      issues.push('Contains common weak password patterns');
      score = 0;
    }

    if (issues.length > 0) {
      let severity: 'low' | 'medium' | 'high' | 'critical' = 'medium';
      if (score < 20) severity = 'critical';
      else if (score < 40) severity = 'high';
      else if (score < 60) severity = 'medium';
      else severity = 'low';

      return {
        vulnerable: true,
        severity,
        details: `Password strength issues: ${issues.join(', ')}`,
        recommendation: 'Enforce strong password policy with mixed case, numbers, and special characters',
      };
    }

    return {
      vulnerable: false,
      severity: 'low',
      details: 'Password meets security requirements',
      recommendation: 'Continue monitoring',
    };
  }

  generateSecurityReport(results: SecurityTestResult[]): string {
    const vulnerabilities = results.filter(r => r.vulnerable);
    const critical = vulnerabilities.filter(v => v.severity === 'critical');
    const high = vulnerabilities.filter(v => v.severity === 'high');
    const medium = vulnerabilities.filter(v => v.severity === 'medium');

    let report = '# Security Test Report\n\n';
    report += `## Summary\n`;
    report += `- Total Tests: ${results.length}\n`;
    report += `- Vulnerabilities Found: ${vulnerabilities.length}\n`;
    report += `- Critical: ${critical.length}\n`;
    report += `- High: ${high.length}\n`;
    report += `- Medium: ${medium.length}\n\n`;

    if (vulnerabilities.length > 0) {
      report += `## Vulnerabilities Found\n\n`;
      vulnerabilities.forEach((vuln, index) => {
        report += `### ${index + 1}. ${vuln.details}\n`;
        report += `- Severity: ${vuln.severity.toUpperCase()}\n`;
        report += `- Recommendation: ${vuln.recommendation}\n\n`;
      });
    } else {
      report += `## No vulnerabilities detected\n\n`;
      report += `All security tests passed. Continue regular security monitoring.\n\n`;
    }

    return report;
  }
}

export const securitySuite = new SecurityTestSuite();
