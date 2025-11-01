-- Grocery Orders Table Schema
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

-- Enable RLS
ALTER TABLE grocery_orders ENABLE ROW LEVEL SECURITY;

-- Policy for public read access to user's own orders
CREATE POLICY "Users can view own orders" ON grocery_orders
    FOR SELECT USING (auth.uid() = user_id);

-- Policy for inserting orders (including via edge functions)
CREATE POLICY "Allow order creation" ON grocery_orders
    FOR INSERT WITH CHECK (
        auth.role() = 'anon' OR auth.role() = 'service_role'
    );

-- Policy for updating orders
CREATE POLICY "Users can update own orders" ON grocery_orders
    FOR UPDATE USING (auth.uid() = user_id);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_grocery_orders_user_id ON grocery_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_grocery_orders_status ON grocery_orders(order_status);
CREATE INDEX IF NOT EXISTS idx_grocery_orders_created_at ON grocery_orders(created_at);
