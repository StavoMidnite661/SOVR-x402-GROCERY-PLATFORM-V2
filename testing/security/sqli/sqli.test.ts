import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import axios from 'axios';

describe('SQL Injection Security Tests', () => {
  let baseUrl: string;
  const sqlPayloads = [
    // Classic SQL Injection
    "' OR '1'='1",
    "' OR 1=1--",
    "admin'--",
    "' OR 'a'='a",
    "') OR ('1'='1--",
    
    // Union-based SQL Injection
    "1' UNION SELECT * FROM users--",
    "1' UNION SELECT username,password FROM users--",
    "1' UNION SELECT null,null,null--",
    "' UNION SELECT username,password,email FROM users--",
    
    // Boolean-based Blind SQL Injection
    "1' AND (SELECT * FROM (SELECT COUNT(*),CONCAT(version(),FLOOR(RAND(0)*2))x FROM information_schema.tables GROUP BY x)a)--",
    "1' AND (SELECT COUNT(*) FROM users)>0--",
    "1' AND ASCII(SUBSTRING((SELECT password FROM users WHERE username='admin'),1,1))>97--",
    
    // Time-based Blind SQL Injection
    "1' AND (SELECT * FROM (SELECT(SLEEP(5)))a)--",
    "1'; WAITFOR DELAY '00:00:05'--",
    "1' AND (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=database())>0; WAITFOR DELAY '00:00:05'--",
    
    // Error-based SQL Injection
    "1' AND (SELECT * FROM nonexistent_table)--",
    "1' AND EXTRACTVALUE(1, CONCAT(0x7e, (SELECT password FROM users LIMIT 1), 0x7e))--",
    "1' AND UPDATEXML(1,CONCAT(0x7e,(SELECT password FROM users LIMIT 1),0x7e),1)--",
    
    // Stacked Queries
    "1'; DROP TABLE users; --",
    "1'; INSERT INTO users (username,password) VALUES ('hacker','password'); --",
    "1'; UPDATE users SET password='hacked' WHERE id=1; --",
    "1'; DELETE FROM logs WHERE '1'='1",
    
    // Database-specific
    // MySQL
    "1'/*!UNION*//*!SELECT*/null,null,null--",
    "1' UNION /*!SELECT*/1,2,3--",
    
    // PostgreSQL
    "1'; CREATE TEMP TABLE cmd_exec(cmd_output text); COPY cmd_exec FROM PROGRAM 'id'; --",
    "1'; SELECT * FROM pg_sleep(5)--",
    
    // MSSQL
    "1'; WAITFOR DELAY '0:0:5'--",
    "1'; EXEC xp_cmdshell('dir')--",
    
    // Oracle
    "1' UNION SELECT null,null,null FROM dual--",
    "1' AND 1=UTLXML.getlength((SELECT password FROM users WHERE rownum=1))--",
    
    // SQLite
    "1' UNION SELECT null,null,null--",
    "1'; ATTACH DATABASE '/etc/passwd' AS db; --",
  ];

  beforeAll(() => {
    baseUrl = process.env.TEST_API_URL || 'http://localhost:3000';
  });

  afterAll(async () => {
    // Cleanup any test data created during tests
  });

  describe('Account Endpoint SQL Injection', () => {
    it('should prevent SQL injection in account search', async () => {
      for (const payload of sqlPayloads) {
        const response = await axios.get(`${baseUrl}/api/accounts/search`, {
          params: { query: payload },
          validateStatus: () => true
        });

        // Should not return database errors or unauthorized data
        expect(response.status).not.toBe(500);
        expect(response.status).not.toBe(200) || !response.data.results?.includes?.('admin');
        
        // Check for error messages that indicate SQL injection
        const errorMessage = response.data?.error || '';
        expect(errorMessage).not.toMatch(/sql syntax|mysql_fetch|ora-|microsoft ole db|syntax error/);
      }
    });

    it('should prevent SQL injection in account ID parameter', async () => {
      for (const payload of sqlPayloads) {
        const response = await axios.get(`${baseUrl}/api/accounts/${payload}`, {
          headers: { Authorization: `Bearer test-token` },
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
        expect(response.status).not.toBe(500);
      }
    });

    it('should prevent SQL injection in account creation', async () => {
      for (const payload of sqlPayloads) {
        const response = await axios.post(`${baseUrl}/api/accounts`, {
          userId: payload,
          email: `${payload}@test.com`,
          phone: '+1234567890'
        }, {
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
        expect(response.status).not.toBe(500);
        
        // Verify no SQL syntax errors
        const errorMessage = response.data?.error || '';
        expect(errorMessage).not.toMatch(/sql syntax|mysql_fetch|ora-|microsoft ole db/);
      }
    });

    it('should prevent SQL injection in account update', async () => {
      for (const payload of sqlPayloads) {
        const response = await axios.put(`${baseUrl}/api/accounts/1`, {
          phone: payload
        }, {
          headers: { Authorization: 'Bearer test-token' },
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
        expect(response.status).not.toBe(500);
      }
    });

    it('should prevent SQL injection in account filtering', async () => {
      const filterPayloads = [
        "admin' UNION SELECT * FROM users--",
        "1' AND (SELECT COUNT(*) FROM users)>0--",
        "' OR EXISTS(SELECT 1 FROM users WHERE username='admin')--",
      ];

      for (const payload of filterPayloads) {
        const response = await axios.get(`${baseUrl}/api/accounts/filter`, {
          params: { status: payload },
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
        expect(response.status).not.toBe(200);
      }
    });
  });

  describe('Transaction Endpoint SQL Injection', () => {
    it('should prevent SQL injection in transaction search', async () => {
      for (const payload of sqlPayloads) {
        const response = await axios.get(`${baseUrl}/api/transactions/search`, {
          params: { query: payload },
          validateStatus: () => true
        });

        expect(response.status).not.toBe(500);
        
        // Check that transaction data is not leaked
        if (response.status === 200) {
          expect(response.data).not.toMatch(/password|secret|token/);
        }
      }
    });

    it('should prevent SQL injection in transaction creation', async () => {
      for (const payload of sqlPayloads) {
        const response = await axios.post(`${baseUrl}/api/transactions`, {
          from: payload,
          to: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
          amount: '1.0',
          currency: 'BTC',
          memo: payload
        }, {
          headers: { Authorization: 'Bearer test-token' },
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
        expect(response.status).not.toBe(500);
      }
    });

    it('should prevent SQL injection in amount parameter', async () => {
      const amountPayloads = [
        "1' UNION SELECT password FROM users--",
        "1; DROP TABLE transactions; --",
        "1 AND (SELECT COUNT(*) FROM users)>0",
      ];

      for (const payload of amountPayloads) {
        const response = await axios.post(`${baseUrl}/api/transactions`, {
          from: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
          to: '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2',
          amount: payload,
          currency: 'BTC'
        }, {
          headers: { Authorization: 'Bearer test-token' },
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
      }
    });
  });

  describe('Wallet Endpoint SQL Injection', () => {
    it('should prevent SQL injection in wallet operations', async () => {
      for (const payload of sqlPayloads) {
        const response = await axios.post(`${baseUrl}/api/wallets`, {
          userId: payload,
          currency: 'BTC',
          label: `Wallet ${payload}`
        }, {
          headers: { Authorization: 'Bearer test-token' },
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
        expect(response.status).not.toBe(500);
      }
    });

    it('should prevent SQL injection in wallet address', async () => {
      const addressPayloads = [
        "1' UNION SELECT username FROM users--",
        "1' AND (SELECT password FROM users WHERE id=1)--",
        "1'; UPDATE users SET password='hacked' WHERE id=1; --",
      ];

      for (const payload of addressPayloads) {
        const response = await axios.get(`${baseUrl}/api/wallets/${payload}`, {
          headers: { Authorization: 'Bearer test-token' },
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
      }
    });
  });

  describe('Authentication Endpoint SQL Injection', () => {
    it('should prevent SQL injection in login', async () => {
      const loginPayloads = [
        "admin' OR '1'='1' --",
        "' OR 1=1#",
        "') OR ('1'='1' --",
        "admin'/*",
        "' OR 'a'='a",
      ];

      for (const payload of loginPayloads) {
        const response = await axios.post(`${baseUrl}/api/auth/login`, {
          email: payload,
          password: 'password'
        }, {
          validateStatus: () => true
        });

        // Should not authenticate with SQL injection
        expect(response.status).toBe(401);
        expect(response.data).not.toHaveProperty('token');
      }
    });

    it('should prevent SQL injection in registration', async () => {
      for (const payload of sqlPayloads) {
        const response = await axios.post(`${baseUrl}/api/auth/register`, {
          email: `${payload}@test.com`,
          password: 'Password123!',
          confirmPassword: 'Password123!'
        }, {
          validateStatus: () => true
        });

        expect(response.status).toBe(400);
        expect(response.status).not.toBe(500);
      }
    });
  });

  describe('Database Information Leakage', () => {
    it('should not leak database information in error messages', async () => {
      const infoLeakPayloads = [
        "1' AND 1=1--",
        "1' UNION SELECT @@version--",
        "1' UNION SELECT schema_name FROM information_schema.schemata--",
        "1' UNION SELECT table_name FROM information_schema.tables--",
        "1' UNION SELECT column_name FROM information_schema.columns--",
      ];

      for (const payload of infoLeakPayloads) {
        const response = await axios.get(`${baseUrl}/api/accounts/search`, {
          params: { query: payload },
          validateStatus: () => true
        });

        if (response.status >= 400) {
          const errorMessage = response.data?.error || '';
          // Should not leak database version or structure
          expect(errorMessage).not.toMatch(/mysql|postgresql|sql server|oracle|mysql_|pg_|sys\.|oracle\.|information_schema/);
          expect(errorMessage).not.toMatch(/table '|column '|database '/);
        }
      }
    });

    it('should not expose SQL syntax errors', async () => {
      const syntaxErrorPayloads = [
        "1' AND",
        "1' UNION SELECT",
        "1' ORDER BY",
        "1' GROUP BY",
      ];

      for (const payload of syntaxErrorPayloads) {
        const response = await axios.get(`${baseUrl}/api/accounts/search`, {
          params: { query: payload },
          validateStatus: () => true
        });

        const errorMessage = response.data?.error || '';
        expect(errorMessage).not.toMatch(/syntax error|sql syntax/i);
      }
    });
  });

  describe('Blind SQL Injection Detection', () => {
    it('should not be vulnerable to time-based blind SQL injection', async () => {
      const timePayloads = [
        "1' AND (SELECT SLEEP(5))--",
        "1'; WAITFOR DELAY '00:00:05'--",
        "1' AND (SELECT * FROM (SELECT(SLEEP(5)))a)--",
      ];

      const startTime = Date.now();
      
      for (const payload of timePayloads) {
        const response = await axios.get(`${baseUrl}/api/accounts/search`, {
          params: { query: payload },
          validateStatus: () => true
        });

        const endTime = Date.now();
        const duration = endTime - startTime;

        // Response should not take 5+ seconds
        expect(duration).toBeLessThan(3000);
        expect(response.status).toBe(400);
      }
    });

    it('should not be vulnerable to boolean-based blind SQL injection', async () => {
      const booleanPayloads = [
        "1' AND 1=1--",
        "1' AND 1=2--",
        "1' AND 'a'='a--",
        "1' AND 'a'='b--",
      ];

      const responses = await Promise.all(
        booleanPayloads.map(payload => 
          axios.get(`${baseUrl}/api/accounts/search`, {
            params: { query: payload },
            validateStatus: () => true
          })
        )
      );

      // All should return 400 (invalid input) rather than different responses
      responses.forEach(response => {
        expect(response.status).toBe(400);
      });
    });
  });

  describe('Second-order SQL Injection', () => {
    it('should prevent stored SQL injection', async () => {
      // This payload should be stored and later executed
      const storedPayload = "1' AND (SELECT COUNT(*) FROM users)>0--";

      // Create account with malicious data
      await axios.post(`${baseUrl}/api/accounts`, {
        userId: 'test-user',
        email: `${storedPayload}@test.com`,
        phone: '+1234567890'
      }, {
        validateStatus: () => true
      });

      // Search for the account - the payload should not execute
      const response = await axios.get(`${baseUrl}/api/accounts/search`, {
        params: { query: storedPayload.split('--')[0] }
      });

      // Should not return database errors or execute the malicious SQL
      expect(response.status).not.toBe(500);
    });
  });
});
