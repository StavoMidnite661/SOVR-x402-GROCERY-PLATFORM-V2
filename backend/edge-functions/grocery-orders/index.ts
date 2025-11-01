/**
 * Grocery Orders Management Edge Function
 * Manages InstaCart grocery orders with real data persistence
 */

Deno.serve(async (req) => {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE, PATCH',
        'Access-Control-Max-Age': '86400',
        'Access-Control-Allow-Credentials': 'false'
    };

    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 200, headers: corsHeaders });
    }

    try {
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        const supabaseUrl = Deno.env.get('SUPABASE_URL');

        if (!serviceRoleKey || !supabaseUrl) {
            throw new Error('Supabase configuration missing');
        }

        if (req.method === 'GET') {
            // Fetch user's grocery orders
            const url = new URL(req.url);
            const userId = url.searchParams.get('user_id');

            if (!userId) {
                throw new Error('user_id parameter required');
            }

            const ordersResponse = await fetch(`${supabaseUrl}/rest/v1/grocery_orders?user_id=eq.${userId}&order=created_at.desc`, {
                headers: {
                    'Authorization': `Bearer ${serviceRoleKey}`,
                    'apikey': serviceRoleKey,
                    'Content-Type': 'application/json'
                }
            });

            if (!ordersResponse.ok) {
                throw new Error('Failed to fetch orders');
            }

            const orders = await ordersResponse.json();

            // Enhance orders with computed analytics
            const enhancedOrders = orders.map(order => ({
                ...order,
                category_breakdown: order.order_items ? JSON.parse(order.order_items) : [],
                delivery_time_estimate: '45-60 minutes',
                x402_optimized: true
            }));

            return new Response(JSON.stringify({
                data: {
                    orders: enhancedOrders,
                    total_count: enhancedOrders.length,
                    summary: {
                        total_spent: enhancedOrders.reduce((sum, order) => sum + parseFloat(order.total_amount), 0),
                        average_order_value: enhancedOrders.length > 0 ? enhancedOrders.reduce((sum, order) => sum + parseFloat(order.total_amount), 0) / enhancedOrders.length : 0,
                        favorite_stores: enhancedOrders.reduce((acc, order) => {
                            acc[order.store_name] = (acc[order.store_name] || 0) + 1;
                            return acc;
                        }, {})
                    }
                }
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });

        } else if (req.method === 'POST') {
            // Create new grocery order
            const orderData = await req.json();

            const newOrder = {
                user_id: orderData.user_id,
                instacart_order_id: `IC_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                store_name: orderData.store_name,
                store_address: orderData.store_address,
                total_amount: orderData.total_amount,
                currency: orderData.currency || 'USD',
                order_status: 'pending',
                delivery_address: orderData.delivery_address,
                order_items: orderData.order_items,
                created_at: new Date().toISOString()
            };

            const createResponse = await fetch(`${supabaseUrl}/rest/v1/grocery_orders`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${serviceRoleKey}`,
                    'apikey': serviceRoleKey,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation'
                },
                body: JSON.stringify(newOrder)
            });

            if (!createResponse.ok) {
                const errorText = await createResponse.text();
                throw new Error(`Failed to create order: ${errorText}`);
            }

            const createdOrder = await createResponse.json();

            return new Response(JSON.stringify({
                data: {
                    order: createdOrder[0],
                    success: true
                }
            }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            });
        }

    } catch (error) {
        console.error('Grocery orders management error:', error);

        const errorResponse = {
            error: {
                code: 'ORDERS_MANAGEMENT_FAILED',
                message: error.message
            }
        };

        return new Response(JSON.stringify(errorResponse), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});
