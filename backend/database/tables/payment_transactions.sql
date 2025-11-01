-- Payment Transactions Table Schema
CREATE TABLE IF NOT EXISTS payment_transactions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    order_id UUID REFERENCES grocery_orders(id) ON DELETE CASCADE,
    x402_transaction_id VARCHAR(255) UNIQUE NOT NULL,
    from_address VARCHAR(255),
    to_address VARCHAR(255),
    token_address VARCHAR(255) DEFAULT '0xA0b86a33E6441dcc9d1e32A8b9eF7b8F9F8F8F8F', -- USDC on Base
    amount DECIMAL(18,8) NOT NULL,
    currency VARCHAR(20) DEFAULT 'USDC',
    network VARCHAR(50) DEFAULT 'base',
    gas_fee DECIMAL(18,8) DEFAULT 0,
    transaction_hash VARCHAR(255),
    block_number BIGINT,
    status VARCHAR(50) DEFAULT 'pending',
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    confirmed_at TIMESTAMP WITH TIME ZONE
);

-- Enable RLS
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;

-- Policy for viewing transactions related to user's orders
CREATE POLICY "Users can view own transactions" ON payment_transactions
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM grocery_orders go 
            WHERE go.id = payment_transactions.order_id 
            AND go.user_id = auth.uid()
        )
    );

-- Policy for inserting transactions
CREATE POLICY "Allow transaction creation" ON payment_transactions
    FOR INSERT WITH CHECK (
        auth.role() = 'anon' OR auth.role() = 'service_role'
    );

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_payment_transactions_order_id ON payment_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_hash ON payment_transactions(transaction_hash);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_status ON payment_transactions(status);
