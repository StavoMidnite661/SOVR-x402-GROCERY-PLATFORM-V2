-- Migration 01: Setup InstaCart x402 Grocery Payment Processor Database
-- This migration creates all necessary tables, policies, and storage configuration

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Create grocery_orders table
CREATE TABLE IF NOT EXISTS grocery_orders (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    instacart_order_id VARCHAR(255) NOT NULL,
    store_name VARCHAR(255) NOT NULL,
    store_address TEXT NOT NULL,
    total_amount DECIMAL(10,2) NOT NULL,
    currency VARCHAR(10) DEFAULT 'USD',
    order_status VARCHAR(50) DEFAULT 'pending',
    x402_payment_id VARCHAR(255),
    payment_method VARCHAR(100),
    delivery_address JSONB,
    order_items JSONB,
    transaction_hash VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE
);

-- Create payment_transactions table
CREATE TABLE IF NOT EXISTS payment_transactions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    order_id UUID REFERENCES grocery_orders(id) ON DELETE CASCADE,
    x402_transaction_id VARCHAR(255) UNIQUE NOT NULL,
    from_address VARCHAR(255),
    to_address VARCHAR(255),
    token_address VARCHAR(255) DEFAULT '0xA0b86a33E6441dcc9d1e32A8b9eF7b8F9F8F8F8F',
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

-- Create user_analytics table
CREATE TABLE IF NOT EXISTS user_analytics (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    total_orders INTEGER DEFAULT 0,
    total_spent DECIMAL(12,2) DEFAULT 0,
    favorite_stores JSONB DEFAULT '[]',
    food_categories JSONB DEFAULT '{}',
    monthly_order_count INTEGER DEFAULT 0,
    x402_success_rate DECIMAL(5,2) DEFAULT 0,
    last_order_date TIMESTAMP WITH TIME ZONE,
    grocery_purchase_power DECIMAL(12,2) DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable Row Level Security
ALTER TABLE grocery_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_analytics ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for grocery_orders
CREATE POLICY "Users can view own orders" ON grocery_orders
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Allow order creation" ON grocery_orders
    FOR INSERT WITH CHECK (
        auth.role() = 'anon' OR auth.role() = 'service_role'
    );

CREATE POLICY "Users can update own orders" ON grocery_orders
    FOR UPDATE USING (auth.uid() = user_id);

-- Create RLS policies for payment_transactions
CREATE POLICY "Users can view own transactions" ON payment_transactions
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM grocery_orders go 
            WHERE go.id = payment_transactions.order_id 
            AND go.user_id = auth.uid()
        )
    );

CREATE POLICY "Allow transaction creation" ON payment_transactions
    FOR INSERT WITH CHECK (
        auth.role() = 'anon' OR auth.role() = 'service_role'
    );

-- Create RLS policies for user_analytics
CREATE POLICY "Users can view own analytics" ON user_analytics
    FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Allow analytics updates" ON user_analytics
    FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Allow analytics creation" ON user_analytics
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Create performance indexes
CREATE INDEX IF NOT EXISTS idx_grocery_orders_user_id ON grocery_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_grocery_orders_status ON grocery_orders(order_status);
CREATE INDEX IF NOT EXISTS idx_grocery_orders_created_at ON grocery_orders(created_at);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_order_id ON payment_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_hash ON payment_transactions(transaction_hash);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_status ON payment_transactions(status);

CREATE INDEX IF NOT EXISTS idx_user_analytics_user_id ON user_analytics(user_id);

-- Create storage bucket for grocery receipts
INSERT INTO storage.buckets (id, name, public) VALUES ('grocery-receipts', 'grocery-receipts', true);

-- Create storage policies
CREATE POLICY "Public read access for grocery receipts" ON storage.objects
    FOR SELECT USING (bucket_id = 'grocery-receipts');

CREATE POLICY "Allow receipt uploads" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'grocery-receipts' 
        AND (auth.role() = 'anon' OR auth.role() = 'service_role')
    );

CREATE POLICY "Service role can delete receipts" ON storage.objects
    FOR DELETE USING (
        bucket_id = 'grocery-receipts' 
        AND auth.role() = 'service_role'
    );
