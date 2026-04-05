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
        if (!user.get('IsAdmin')) {
            return { statusCode: 403, headers, body: JSON.stringify({ error: 'Admin access required' }) };
        }

        const statusFilter = event.queryStringParameters?.status;
        const options = {
            sort: [{ field: 'OrderDate', direction: 'desc' }]
        };

        if (statusFilter && ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].includes(statusFilter)) {
            options.filterByFormula = `{Status} = '${statusFilter}'`;
        }

        const records = await base('Orders').select(options).all();

        const orders = records.map(record => {
            const userIds = record.get('UserID') || [];
            const customerName = record.get('Name (from UserID)') ? record.get('Name (from UserID)')[0] : 'Guest';
            const customerEmail = record.get('Email (from UserID)') ? record.get('Email (from UserID)')[0] : '';

            return {
                id: record.id,
                orderNumber: record.get('OrderID') || '',
                orderDate: record.get('OrderDate'),
                shippingAddress: record.get('ShippingAddress'),
                items: record.get('ItemsList'),
                subtotal: record.get('Subtotal'),
                tax: record.get('Tax'),
                shippingCost: record.get('ShippingCost'),
                total: record.get('Total'),
                pointsEarned: record.get('PointsEarned'),
                status: record.get('Status') || 'Pending',
                trackingNumber: record.get('TrackingNumber') || '',
                customerName,
                customerEmail,
                isGuest: !userIds || userIds.length === 0
            };
        });

        return { statusCode: 200, headers, body: JSON.stringify({ orders }) };

    } catch (error) {
        console.error('Admin get orders error:', error);
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to fetch orders' }) };
    }
};
