/**
 * Database initialization and schema setup for Wallet Management Service
 */

import { Pool } from 'pg';

const pool = new Pool({
  host: process.env.DATABASE_HOST || 'localhost',
  port: parseInt(process.env.DATABASE_PORT || '5432'),
  database: process.env.DATABASE_NAME || 'wallet_db',
  user: process.env.DATABASE_USER || 'user',
  password: process.env.DATABASE_PASSWORD || 'password',
});

export class DatabaseInitializer {
  public static async initialize(): Promise<void> {
    try {
      console.log('Initializing database schema...');
      
      await this.createExtensions();
      await this.createTables();
      await this.createIndexes();
      await this.createTriggers();
      
      console.log('Database initialization completed successfully');
      
    } catch (error) {
      console.error('Database initialization failed:', error);
      throw error;
    }
  }

  private static async createExtensions(): Promise<void> {
    const client = await pool.connect();
    
    try {
      await client.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";');
      await client.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto";');
      await client.query('CREATE EXTENSION IF NOT EXISTS "hstore";');
      
      console.log('Extensions created successfully');
    } finally {
      client.release();
    }
  }

  private static async createTables(): Promise<void> {
    const client = await pool.connect();
    
    try {
      // Wallets table
      await client.query(`
        CREATE TABLE IF NOT EXISTS wallets (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          user_id VARCHAR(255) NOT NULL,
          type VARCHAR(50) NOT NULL CHECK (type IN ('custodial', 'non_custodial')),
          status VARCHAR(50) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended', 'deleted')),
          encrypted_data TEXT NOT NULL,
          metadata JSONB DEFAULT '{}',
          tags TEXT[] DEFAULT '{}',
          version INTEGER NOT NULL DEFAULT 1,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(id, user_id)
        );
      `);

      // Wallet addresses table
      await client.query(`
        CREATE TABLE IF NOT EXISTS wallet_addresses (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
          address VARCHAR(255) NOT NULL,
          blockchain VARCHAR(50) NOT NULL,
          network VARCHAR(20) NOT NULL,
          derivation_path VARCHAR(255),
          public_key TEXT,
          is_active BOOLEAN DEFAULT true,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(wallet_id, address, blockchain, network)
        );
      `);

      // Transactions table
      await client.query(`
        CREATE TABLE IF NOT EXISTS transactions (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
          hash VARCHAR(255) UNIQUE NOT NULL,
          blockchain VARCHAR(50) NOT NULL,
          network VARCHAR(20) NOT NULL,
          from_address VARCHAR(255) NOT NULL,
          to_address VARCHAR(255) NOT NULL,
          value VARCHAR(255) NOT NULL,
          data TEXT,
          gas_used VARCHAR(50),
          gas_price VARCHAR(50),
          block_number BIGINT,
          status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'failed', 'cancelled')),
          confirmations INTEGER DEFAULT 0,
          fees VARCHAR(50),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Balances table
      await client.query(`
        CREATE TABLE IF NOT EXISTS balances (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          wallet_address VARCHAR(255) NOT NULL,
          wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
          blockchain VARCHAR(50) NOT NULL,
          network VARCHAR(20) NOT NULL,
          native_balance VARCHAR(255) NOT NULL DEFAULT '0',
          token_balances JSONB DEFAULT '[]',
          usd_value DECIMAL(18,8),
          last_updated TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(wallet_address, blockchain, network)
        );
      `);

      // Key management table
      await client.query(`
        CREATE TABLE IF NOT EXISTS key_management (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
          key_id VARCHAR(255) NOT NULL,
          key_type VARCHAR(50) NOT NULL,
          algorithm VARCHAR(100) NOT NULL,
          status VARCHAR(50) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'rotated', 'expired', 'revoked')),
          encrypted_key_data TEXT,
          metadata JSONB DEFAULT '{}',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          expires_at TIMESTAMP WITH TIME ZONE,
          last_used TIMESTAMP WITH TIME ZONE,
          UNIQUE(wallet_id, key_id)
        );
      `);

      // Audit logs table
      await client.query(`
        CREATE TABLE IF NOT EXISTS audit_logs (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          user_id VARCHAR(255),
          wallet_id UUID REFERENCES wallets(id) ON DELETE SET NULL,
          action VARCHAR(100) NOT NULL,
          resource VARCHAR(100) NOT NULL,
          operation VARCHAR(100) NOT NULL,
          status VARCHAR(50) NOT NULL CHECK (status IN ('success', 'failure')),
          ip_address INET,
          user_agent TEXT,
          details JSONB DEFAULT '{}',
          metadata JSONB DEFAULT '{}',
          timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Security events table
      await client.query(`
        CREATE TABLE IF NOT EXISTS security_events (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          event_type VARCHAR(100) NOT NULL,
          severity VARCHAR(50) NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
          source VARCHAR(100) NOT NULL,
          description TEXT NOT NULL,
          user_id VARCHAR(255),
          wallet_id UUID REFERENCES wallets(id) ON DELETE SET NULL,
          resolved BOOLEAN DEFAULT false,
          resolved_by VARCHAR(255),
          resolved_at TIMESTAMP WITH TIME ZONE,
          resolution_notes TEXT,
          metadata JSONB DEFAULT '{}',
          timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Session management table
      await client.query(`
        CREATE TABLE IF NOT EXISTS sessions (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          user_id VARCHAR(255) NOT NULL,
          session_token VARCHAR(255) UNIQUE NOT NULL,
          wallet_ids UUID[] DEFAULT '{}',
          metadata JSONB DEFAULT '{}',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
          last_activity TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Webhook subscriptions table
      await client.query(`
        CREATE TABLE IF NOT EXISTS webhook_subscriptions (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          user_id VARCHAR(255) NOT NULL,
          wallet_id UUID REFERENCES wallets(id) ON DELETE CASCADE,
          event_type VARCHAR(100) NOT NULL,
          endpoint_url TEXT NOT NULL,
          secret_key VARCHAR(255),
          is_active BOOLEAN DEFAULT true,
          retry_count INTEGER DEFAULT 0,
          last_delivery TIMESTAMP WITH TIME ZONE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Key rotation schedule table
      await client.query(`
        CREATE TABLE IF NOT EXISTS key_rotation_schedule (
          id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
          wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
          key_id VARCHAR(255) NOT NULL,
          rotation_date TIMESTAMP WITH TIME ZONE NOT NULL,
          status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'failed')),
          old_key_id VARCHAR(255),
          new_key_id VARCHAR(255),
          created_by VARCHAR(255),
          approved_by VARCHAR(255),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          completed_at TIMESTAMP WITH TIME ZONE,
          notes TEXT
        );
      `);

      console.log('Tables created successfully');
    } finally {
      client.release();
    }
  }

  private static async createIndexes(): Promise<void> {
    const client = await pool.connect();
    
    try {
      // Indexes for performance
      await client.query('CREATE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_wallets_type ON wallets(type);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_wallets_status ON wallets(status);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_wallets_created_at ON wallets(created_at);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_wallet_addresses_wallet_id ON wallet_addresses(wallet_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_wallet_addresses_address ON wallet_addresses(address);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_wallet_addresses_blockchain ON wallet_addresses(blockchain);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_transactions_wallet_id ON transactions(wallet_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_transactions_hash ON transactions(hash);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_transactions_from ON transactions(from_address);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_transactions_to ON transactions(to_address);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_transactions_blockchain ON transactions(blockchain);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_balances_wallet_address ON balances(wallet_address);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_balances_wallet_id ON balances(wallet_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_balances_blockchain ON balances(blockchain);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_balances_last_updated ON balances(last_updated);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_key_management_wallet_id ON key_management(wallet_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_key_management_key_id ON key_management(key_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_key_management_status ON key_management(status);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_audit_logs_wallet_id ON audit_logs(wallet_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_audit_logs_status ON audit_logs(status);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_security_events_user_id ON security_events(user_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_security_events_wallet_id ON security_events(wallet_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_security_events_event_type ON security_events(event_type);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_security_events_severity ON security_events(severity);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_security_events_resolved ON security_events(resolved);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_security_events_timestamp ON security_events(timestamp);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(session_token);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_webhook_subscriptions_user_id ON webhook_subscriptions(user_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_webhook_subscriptions_wallet_id ON webhook_subscriptions(wallet_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_webhook_subscriptions_event_type ON webhook_subscriptions(event_type);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_webhook_subscriptions_active ON webhook_subscriptions(is_active);');

      await client.query('CREATE INDEX IF NOT EXISTS idx_key_rotation_wallet_id ON key_rotation_schedule(wallet_id);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_key_rotation_date ON key_rotation_schedule(rotation_date);');
      await client.query('CREATE INDEX IF NOT EXISTS idx_key_rotation_status ON key_rotation_schedule(status);');

      console.log('Indexes created successfully');
    } finally {
      client.release();
    }
  }

  private static async createTriggers(): Promise<void> {
    const client = await pool.connect();
    
    try {
      // Function to update updated_at timestamp
      await client.query(`
        CREATE OR REPLACE FUNCTION update_updated_at_column()
        RETURNS TRIGGER AS $$
        BEGIN
          NEW.updated_at = CURRENT_TIMESTAMP;
          RETURN NEW;
        END;
        $$ language 'plpgsql';
      `);

      // Triggers for updated_at columns
      await client.query(`
        CREATE TRIGGER update_wallets_updated_at 
        BEFORE UPDATE ON wallets 
        FOR EACH ROW 
        EXECUTE FUNCTION update_updated_at_column();
      `);

      await client.query(`
        CREATE TRIGGER update_transactions_updated_at 
        BEFORE UPDATE ON transactions 
        FOR EACH ROW 
        EXECUTE FUNCTION update_updated_at_column();
      `);

      await client.query(`
        CREATE TRIGGER update_webhook_subscriptions_updated_at 
        BEFORE UPDATE ON webhook_subscriptions 
        FOR EACH ROW 
        EXECUTE FUNCTION update_updated_at_column();
      `);

      // Function to clean up expired sessions
      await client.query(`
        CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
        RETURNS void AS $$
        BEGIN
          DELETE FROM sessions WHERE expires_at < CURRENT_TIMESTAMP;
        END;
        $$ language 'plpgsql';
      `);

      // Function to archive old audit logs
      await client.query(`
        CREATE OR REPLACE FUNCTION archive_old_audit_logs()
        RETURNS void AS $$
        DECLARE
          cutoff_date TIMESTAMP WITH TIME ZONE;
        BEGIN
          cutoff_date := CURRENT_TIMESTAMP - INTERVAL '90 days';
          DELETE FROM audit_logs WHERE timestamp < cutoff_date;
        END;
        $$ language 'plpgsql';
      `);

      // Schedule automatic cleanup jobs (requires pg_cron extension)
      await client.query(`
        CREATE EXTENSION IF NOT EXISTS pg_cron;
      `);

      // Run cleanup every hour
      await client.query(`
        SELECT cron.schedule('cleanup-expired-sessions', '0 * * * *', 'SELECT cleanup_expired_sessions();');
      `);

      // Run audit log archiving daily at 2 AM
      await client.query(`
        SELECT cron.schedule('archive-audit-logs', '0 2 * * *', 'SELECT archive_old_audit_logs();');
      `);

      console.log('Triggers created successfully');
    } finally {
      client.release();
    }
  }

  public static async verifyConnection(): Promise<boolean> {
    try {
      const client = await pool.connect();
      await client.query('SELECT 1');
      client.release();
      return true;
    } catch (error) {
      console.error('Database connection failed:', error);
      return false;
    }
  }

  public static async close(): Promise<void> {
    await pool.end();
  }
}

export default DatabaseInitializer;