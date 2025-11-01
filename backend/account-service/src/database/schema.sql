-- Account Management Service Database Schema
-- Version: 1.0.0
-- Description: Complete database schema for account management with event sourcing

-- Create extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create custom types
CREATE TYPE user_status AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION', 'LOCKED');
CREATE TYPE kyc_status AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED');
CREATE TYPE aml_status AS ENUM ('CLEAR', 'FLAGGED', 'UNDER_REVIEW', 'BLOCKED');
CREATE TYPE risk_level AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE supported_chain AS ENUM ('ethereum', 'polygon', 'bsc', 'arbitrum', 'optimism');
CREATE TYPE wallet_type AS ENUM ('EXTERNAL', 'HOT', 'COLD');
CREATE TYPE wallet_status AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'DELETED');
CREATE TYPE account_type AS ENUM ('CHECKING', 'SAVINGS', 'INVESTMENT', 'CUSTODIAL');
CREATE TYPE account_status AS ENUM ('ACTIVE', 'INACTIVE', 'FROZEN', 'CLOSED');
CREATE TYPE transaction_type AS ENUM ('TRANSFER', 'DEPOSIT', 'WITHDRAWAL', 'FEE', 'REWARD', 'AIRDROP');
CREATE TYPE transaction_status AS ENUM ('PENDING', 'CONFIRMING', 'CONFIRMED', 'FAILED', 'CANCELLED');
CREATE TYPE blockchain_event_type AS ENUM ('TRANSFER', 'APPROVAL', 'DEPOSIT', 'WITHDRAWAL');

-- Users table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    date_of_birth DATE,
    phone_number VARCHAR(20),
    kyc_status kyc_status NOT NULL DEFAULT 'PENDING',
    kyc_verified_at TIMESTAMP WITH TIME ZONE,
    aml_status aml_status NOT NULL DEFAULT 'CLEAR',
    aml_checked_at TIMESTAMP WITH TIME ZONE,
    sanctions_screened BOOLEAN NOT NULL DEFAULT FALSE,
    sanctions_screened_at TIMESTAMP WITH TIME ZONE,
    risk_score DECIMAL(5,2) DEFAULT 0,
    risk_level risk_level DEFAULT 'LOW',
    status user_status NOT NULL DEFAULT 'PENDING_VERIFICATION',
    last_login_at TIMESTAMP WITH TIME ZONE,
    login_attempts INTEGER DEFAULT 0,
    locked_until TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB DEFAULT '{}'
);

-- Wallets table
CREATE TABLE wallets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    address VARCHAR(42) NOT NULL,
    chain supported_chain NOT NULL,
    label VARCHAR(100) NOT NULL,
    type wallet_type NOT NULL,
    status wallet_status NOT NULL DEFAULT 'ACTIVE',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    balance_amount DECIMAL(78,18) DEFAULT 0,
    balance_decimals INTEGER DEFAULT 18,
    balance_currency VARCHAR(10) NOT NULL,
    balance_chain supported_chain NOT NULL,
    balance_last_updated TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    balance_confirmation_level INTEGER DEFAULT 0,
    balance_is_synced BOOLEAN DEFAULT FALSE,
    last_synced_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB DEFAULT '{}',
    UNIQUE(user_id, address, chain)
);

-- Accounts table
CREATE TABLE accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    account_number VARCHAR(50) UNIQUE NOT NULL,
    account_type account_type NOT NULL,
    status account_status NOT NULL DEFAULT 'ACTIVE',
    currency VARCHAR(10) NOT NULL,
    balance_amount DECIMAL(78,18) DEFAULT 0,
    balance_available DECIMAL(78,18) DEFAULT 0,
    balance_pending DECIMAL(78,18) DEFAULT 0,
    balance_reserved DECIMAL(78,18) DEFAULT 0,
    daily_limit DECIMAL(78,18),
    monthly_limit DECIMAL(78,18),
    yearly_limit DECIMAL(78,18),
    daily_used DECIMAL(78,18) DEFAULT 0,
    monthly_used DECIMAL(78,18) DEFAULT 0,
    yearly_used DECIMAL(78,18) DEFAULT 0,
    last_transaction_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB DEFAULT '{}'
);

-- Transactions table
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    transaction_hash VARCHAR(66),
    block_number BIGINT,
    type transaction_type NOT NULL,
    amount DECIMAL(78,18) NOT NULL,
    fee DECIMAL(78,18) DEFAULT 0,
    currency VARCHAR(10) NOT NULL,
    chain supported_chain NOT NULL,
    status transaction_status NOT NULL DEFAULT 'PENDING',
    from_address VARCHAR(42) NOT NULL,
    to_address VARCHAR(42) NOT NULL,
    description TEXT,
    memo TEXT,
    confirmations INTEGER DEFAULT 0,
    required_confirmations INTEGER DEFAULT 12,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB DEFAULT '{}'
);

-- Balance snapshots table (for audit trail and analytics)
CREATE TABLE balance_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
    currency VARCHAR(10) NOT NULL,
    chain supported_chain NOT NULL,
    amount DECIMAL(78,18) NOT NULL,
    decimals INTEGER NOT NULL,
    block_number BIGINT NOT NULL,
    block_hash VARCHAR(66) NOT NULL,
    transaction_hash VARCHAR(66),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Blockchain events table (real-time event sourcing)
CREATE TABLE blockchain_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    block_number BIGINT NOT NULL,
    block_hash VARCHAR(66) NOT NULL,
    transaction_hash VARCHAR(66) NOT NULL,
    event_type blockchain_event_type NOT NULL,
    contract_address VARCHAR(42) NOT NULL,
    chain supported_chain NOT NULL,
    data JSONB NOT NULL,
    confirmations INTEGER DEFAULT 0,
    required_confirmations INTEGER DEFAULT 12,
    processed BOOLEAN NOT NULL DEFAULT FALSE,
    processed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Event store table (event sourcing)
CREATE TABLE event_store (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    aggregate_id UUID NOT NULL,
    aggregate_type VARCHAR(100) NOT NULL,
    event_type VARCHAR(100) NOT NULL,
    version INTEGER NOT NULL,
    data JSONB NOT NULL,
    metadata JSONB DEFAULT '{}',
    user_id UUID REFERENCES users(id),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Snapshots table (event sourcing optimization)
CREATE TABLE snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    aggregate_id UUID NOT NULL,
    aggregate_type VARCHAR(100) NOT NULL,
    version INTEGER NOT NULL,
    data JSONB NOT NULL,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Compliance checks table
CREATE TABLE compliance_checks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    check_type VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL,
    result JSONB,
    checked_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE,
    metadata JSONB DEFAULT '{}'
);

-- WebSocket connections table
CREATE TABLE websocket_connections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    connection_id VARCHAR(100) UNIQUE NOT NULL,
    wallet_ids UUID[] DEFAULT '{}',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_heartbeat TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMP WITH TIME ZONE
);

-- Rate limiting table
CREATE TABLE rate_limits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    identifier VARCHAR(255) NOT NULL,
    endpoint VARCHAR(255) NOT NULL,
    requests INTEGER DEFAULT 1,
    window_start TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(identifier, endpoint, window_start)
);

-- Create indexes for performance optimization
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_kyc_status ON users(kyc_status);
CREATE INDEX idx_users_aml_status ON users(aml_status);
CREATE INDEX idx_users_risk_level ON users(risk_level);
CREATE INDEX idx_users_status ON users(status);

CREATE INDEX idx_wallets_user_id ON wallets(user_id);
CREATE INDEX idx_wallets_address ON wallets(address);
CREATE INDEX idx_wallets_chain ON wallets(chain);
CREATE INDEX idx_wallets_status ON wallets(status);
CREATE INDEX idx_wallets_is_default ON wallets(user_id, is_default) WHERE is_default = TRUE;

CREATE INDEX idx_accounts_user_id ON accounts(user_id);
CREATE INDEX idx_accounts_wallet_id ON accounts(wallet_id);
CREATE INDEX idx_accounts_account_number ON accounts(account_number);
CREATE INDEX idx_accounts_status ON accounts(status);
CREATE INDEX idx_accounts_currency ON accounts(currency);

CREATE INDEX idx_transactions_account_id ON transactions(account_id);
CREATE INDEX idx_transactions_wallet_id ON transactions(wallet_id);
CREATE INDEX idx_transactions_hash ON transactions(transaction_hash);
CREATE INDEX idx_transactions_block_number ON transactions(block_number);
CREATE INDEX idx_transactions_status ON transactions(status);
CREATE INDEX idx_transactions_type ON transactions(type);
CREATE INDEX idx_transactions_created_at ON transactions(created_at);
CREATE INDEX idx_transactions_currency ON transactions(currency);
CREATE INDEX idx_transactions_chain ON transactions(chain);

CREATE INDEX idx_balance_snapshots_wallet_id ON balance_snapshots(wallet_id);
CREATE INDEX idx_balance_snapshots_currency ON balance_snapshots(currency);
CREATE INDEX idx_balance_snapshots_chain ON balance_snapshots(chain);
CREATE INDEX idx_balance_snapshots_created_at ON balance_snapshots(created_at);
CREATE INDEX idx_balance_snapshots_block_number ON balance_snapshots(block_number);

CREATE INDEX idx_blockchain_events_block_number ON blockchain_events(block_number);
CREATE INDEX idx_blockchain_events_transaction_hash ON blockchain_events(transaction_hash);
CREATE INDEX idx_blockchain_events_chain ON blockchain_events(chain);
CREATE INDEX idx_blockchain_events_processed ON blockchain_events(processed);
CREATE INDEX idx_blockchain_events_created_at ON blockchain_events(created_at);

CREATE INDEX idx_event_store_aggregate_id ON event_store(aggregate_id);
CREATE INDEX idx_event_store_aggregate_type ON event_store(aggregate_type);
CREATE INDEX idx_event_store_event_type ON event_store(event_type);
CREATE INDEX idx_event_store_user_id ON event_store(user_id);
CREATE INDEX idx_event_store_timestamp ON event_store(timestamp);

CREATE INDEX idx_snapshots_aggregate_id ON snapshots(aggregate_id);
CREATE INDEX idx_snapshots_aggregate_type ON snapshots(aggregate_type);
CREATE INDEX idx_snapshots_timestamp ON snapshots(timestamp);

CREATE INDEX idx_compliance_checks_user_id ON compliance_checks(user_id);
CREATE INDEX idx_compliance_checks_check_type ON compliance_checks(check_type);
CREATE INDEX idx_compliance_checks_status ON compliance_checks(status);
CREATE INDEX idx_compliance_checks_checked_at ON compliance_checks(checked_at);

CREATE INDEX idx_websocket_connections_user_id ON websocket_connections(user_id);
CREATE INDEX idx_websocket_connections_connection_id ON websocket_connections(connection_id);
CREATE INDEX idx_websocket_connections_is_active ON websocket_connections(is_active);

CREATE INDEX idx_rate_limits_identifier ON rate_limits(identifier);
CREATE INDEX idx_rate_limits_endpoint ON rate_limits(endpoint);
CREATE INDEX idx_rate_limits_window_start ON rate_limits(window_start);

-- Create composite indexes for common query patterns
CREATE INDEX idx_transactions_account_status_created ON transactions(account_id, status, created_at);
CREATE INDEX idx_wallets_user_chain_status ON wallets(user_id, chain, status);
CREATE INDEX idx_balance_snapshots_wallet_currency_created ON balance_snapshots(wallet_id, currency, created_at);
CREATE INDEX idx_event_store_aggregate_version ON event_store(aggregate_id, version);

-- Create unique constraints
ALTER TABLE wallets ADD CONSTRAINT uk_wallet_user_address_chain UNIQUE(user_id, address, chain);
ALTER TABLE accounts ADD CONSTRAINT uk_account_account_number UNIQUE(account_number);
ALTER TABLE transactions ADD CONSTRAINT uk_transaction_hash UNIQUE(transaction_hash) WHERE transaction_hash IS NOT NULL;

-- Create partial indexes for performance
CREATE INDEX idx_transactions_pending ON transactions(account_id, created_at) WHERE status = 'PENDING';
CREATE INDEX idx_blockchain_events_unprocessed ON blockchain_events(chain, created_at) WHERE processed = FALSE;
CREATE INDEX idx_users_active ON users(id, status) WHERE status = 'ACTIVE';
CREATE INDEX idx_accounts_active ON accounts(id, status) WHERE status = 'ACTIVE';

-- Create triggers for updated_at timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_wallets_updated_at BEFORE UPDATE ON wallets
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_accounts_updated_at BEFORE UPDATE ON accounts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_transactions_updated_at BEFORE UPDATE ON transactions
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Create function to generate account numbers
CREATE OR REPLACE FUNCTION generate_account_number()
RETURNS TEXT AS $$
DECLARE
    timestamp_part TEXT;
    random_part TEXT;
    account_number TEXT;
BEGIN
    -- Format: ACC-YYYYMMDD-XXXXXXXX (16 digits total)
    timestamp_part := TO_CHAR(NOW(), 'YYYYMMDD');
    random_part := LPAD(EXTRACT(EPOCH FROM NOW())::TEXT, 8, '0');
    account_number := 'ACC-' || timestamp_part || '-' || random_part;
    
    -- Ensure uniqueness
    WHILE EXISTS (SELECT 1 FROM accounts WHERE account_number = account_number) LOOP
        random_part := LPAD(FLOOR(RANDOM() * 100000000)::TEXT, 8, '0');
        account_number := 'ACC-' || timestamp_part || '-' || random_part;
    END LOOP;
    
    RETURN account_number;
END;
$$ LANGUAGE plpgsql;

-- Create function to create default wallet and account for new user
CREATE OR REPLACE FUNCTION create_user_wallet_and_account()
RETURNS TRIGGER AS $$
DECLARE
    wallet_id UUID;
    account_id UUID;
    ethereum_wallet RECORD;
BEGIN
    -- Create default Ethereum wallet
    INSERT INTO wallets (
        user_id,
        address,
        chain,
        label,
        type,
        status,
        is_default,
        balance_currency,
        balance_chain
    ) VALUES (
        NEW.id,
        '0x0000000000000000000000000000000000000000',
        'ethereum',
        'Default Ethereum Wallet',
        'HOT',
        'ACTIVE',
        TRUE,
        'ETH',
        'ethereum'
    ) RETURNING id INTO wallet_id;

    -- Create default account
    INSERT INTO accounts (
        user_id,
        wallet_id,
        account_number,
        account_type,
        status,
        currency,
        daily_limit,
        monthly_limit,
        yearly_limit
    ) VALUES (
        NEW.id,
        wallet_id,
        generate_account_number(),
        'CHECKING',
        'ACTIVE',
        'USD',
        1000000.00, -- $1M daily limit
        25000000.00, -- $25M monthly limit
        100000000.00 -- $100M yearly limit
    ) RETURNING id INTO account_id;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically create wallet and account for new users
CREATE TRIGGER create_user_wallet_and_account_trigger
    AFTER INSERT ON users
    FOR EACH ROW EXECUTE FUNCTION create_user_wallet_and_account();

-- Create view for account summaries with balance information
CREATE VIEW account_summaries AS
SELECT 
    a.id,
    a.user_id,
    a.account_number,
    a.account_type,
    a.status,
    a.currency,
    a.balance_available,
    a.balance_pending,
    a.balance_reserved,
    a.daily_limit,
    a.monthly_limit,
    a.yearly_limit,
    a.daily_used,
    a.monthly_used,
    a.yearly_used,
    a.last_transaction_at,
    u.email,
    u.first_name,
    u.last_name,
    u.kyc_status,
    u.aml_status,
    u.risk_level,
    w.address as wallet_address,
    w.chain,
    w.label as wallet_label,
    a.created_at,
    a.updated_at
FROM accounts a
JOIN users u ON a.user_id = u.id
JOIN wallets w ON a.wallet_id = w.id;

-- Grant permissions (adjust as needed for your setup)
-- GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO account_service_user;
-- GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO account_service_user;
-- GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO account_service_user;

-- Add comments for documentation
COMMENT ON TABLE users IS 'User accounts with KYC/AML status tracking';
COMMENT ON TABLE wallets IS 'Blockchain wallets linked to users';
COMMENT ON TABLE accounts IS 'Financial accounts linked to wallets';
COMMENT ON TABLE transactions IS 'Transaction history with blockchain integration';
COMMENT ON TABLE balance_snapshots IS 'Historical balance snapshots for audit trail';
COMMENT ON TABLE blockchain_events IS 'Real-time blockchain events for synchronization';
COMMENT ON TABLE event_store IS 'Event sourcing store for all domain events';
COMMENT ON TABLE snapshots IS 'Aggregate snapshots for performance optimization';
COMMENT ON TABLE compliance_checks IS 'Compliance check results and status';
COMMENT ON TABLE websocket_connections IS 'Active WebSocket connections for real-time updates';
COMMENT ON TABLE rate_limits IS 'Rate limiting tracking for API endpoints';
