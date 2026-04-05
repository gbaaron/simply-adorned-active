const Airtable = require('airtable');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'simply-adorned-secret-change-in-production';
const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Content-Type': 'application/json'
};

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }
    if (event.httpMethod !== 'GET') {
        return { statusCode: 405, headers, body: 'Method Not Allowed' };
    }

    try {
        const token = event.headers.authorization?.replace('Bearer ', '');
        if (!token) {
            return { statusCode: 401, headers, body: JSON.stringify({ error: 'No authorization token' }) };
        }

        const decoded = jwt.verify(token, JWT_SECRET);
        const base = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY }).base(process.env.AIRTABLE_BASE_ID);

        const user = await base('Users').find(decoded.userId);
        const orderIds = user.get('Orders') || [];

        if (orderIds.length === 0) {
            return { statusCode: 200, headers, body: JSON.stringify({ active: [], past: [] }) };
        }

        const orderPromises = orderIds.map(id => base('Orders').find(id));
        const orders = await Promise.all(orderPromises);

        const active = [];
        const past = [];

        orders.forEach(order => {
            const orderData = {
                id: order.id,
                orderNumber: order.get('OrderID') || '',
                orderDate: order.get('OrderDate'),
                shippingAddress: order.get('ShippingAddress'),
                items: order.get('ItemsList'),
                itemsJson: order.get('ItemsJSON'),
                subtotal: order.get('Subtotal'),
                tax: order.get('Tax'),
                shippingCost: order.get('ShippingCost'),
                total: order.get('Total'),
                pointsEarned: order.get('PointsEarned'),
                status: order.get('Status'),
                trackingNumber: order.get('TrackingNumber') || ''
            };

            if (['Pending', 'Processing', 'Shipped'].includes(orderData.status)) {
                active.push(orderData);
            } else {
                past.push(orderData);
            }
        });

        active.sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));
        past.sort((a, b) => new Date(b.orderDate) - new Date(a.orderDate));

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ active, past: past.slice(0, 10) })
        };

    } catch (error) {
        console.error('Get orders error:', error);
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to get orders' }) };
    }
};
