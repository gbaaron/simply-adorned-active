const Airtable = require('airtable');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'simply-adorned-secret-change-in-production';
const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
};

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers, body: 'Method Not Allowed' };
    }

    try {
        const token = event.headers.authorization?.replace('Bearer ', '');
        if (!token) {
            return { statusCode: 401, headers, body: JSON.stringify({ error: 'No authorization token' }) };
        }

        const decoded = jwt.verify(token, JWT_SECRET);
        const { items, shippingAddress, subtotal, tax, shippingCost, total, pointsEarned, pointsRedeemed, paymentMethod } = JSON.parse(event.body);

        const base = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY }).base(process.env.AIRTABLE_BASE_ID);

        const orderFields = {
            OrderID: 'SA-' + Date.now().toString(36).toUpperCase(),
            UserID: [decoded.userId],
            OrderDate: new Date().toISOString(),
            ShippingAddress: shippingAddress || '',
            ItemsList: items.map(item => {
                let label = `${item.name} (${item.quantity})`;
                if (item.size) label += ` - ${item.size}`;
                if (item.color) label += ` / ${item.color}`;
                return label;
            }).join(', '),
            ItemsJSON: JSON.stringify(items),
            Subtotal: subtotal,
            Tax: tax,
            ShippingCost: shippingCost || 0,
            Total: total,
            PointsEarned: pointsEarned,
            PointsRedeemed: pointsRedeemed || 0,
            PaymentMethod: paymentMethod || 'money',
            Status: 'Pending'
        };

        const order = await base('Orders').create([{ fields: orderFields }], { typecast: true });

        // Update user points and total spent
        const user = await base('Users').find(decoded.userId);
        const currentPoints = user.get('Points') || 0;
        const currentSpent = user.get('TotalSpent') || 0;
        const newPoints = currentPoints + pointsEarned - (pointsRedeemed || 0);

        let newTier = 'Bronze';
        if (newPoints >= 1500) {
            newTier = 'Gold';
        } else if (newPoints >= 500) {
            newTier = 'Silver';
        }

        await base('Users').update([{
            id: decoded.userId,
            fields: {
                Points: newPoints,
                TotalSpent: currentSpent + total,
                TierLevel: newTier
            }
        }], { typecast: true });

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                success: true,
                orderId: order[0].id,
                orderNumber: orderFields.OrderID,
                pointsEarned,
                newPointsTotal: newPoints,
                newTier
            })
        };

    } catch (error) {
        console.error('Create order error:', error);
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to create order' }) };
    }
};
