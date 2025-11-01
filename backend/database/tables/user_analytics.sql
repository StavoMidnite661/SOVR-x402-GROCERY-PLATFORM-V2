-- User Analytics Table Schema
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

-- Enable RLS
ALTER TABLE user_analytics ENABLE ROW LEVEL SECURITY;

-- Policy for users to view their own analytics
CREATE POLICY "Users can view own analytics" ON user_analytics
    FOR SELECT USING (auth.uid() = user_id);

-- Policy for updating analytics
CREATE POLICY "Allow analytics updates" ON user_analytics
    FOR UPDATE USING (auth.uid() = user_id);

-- Policy for inserting analytics
CREATE POLICY "Allow analytics creation" ON user_analytics
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Index for performance
CREATE INDEX IF NOT EXISTS idx_user_analytics_user_id ON user_analytics(user_id);
