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
        const base = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY }).base(process.env.AIRTABLE_BASE_ID);

        const user = await base('Users').find(decoded.userId);
        if (!user.get('IsAdmin')) {
            return { statusCode: 403, headers, body: JSON.stringify({ error: 'Admin access required' }) };
        }

        const { orderId, status, trackingNumber } = JSON.parse(event.body);

        if (!['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].includes(status)) {
            return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid status' }) };
        }

        const fields = { Status: status };
        if (trackingNumber !== undefined) {
            fields.TrackingNumber = trackingNumber;
        }

        await base('Orders').update([{ id: orderId, fields }], { typecast: true });

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ success: true, message: `Order status updated to ${status}` })
        };

    } catch (error) {
        console.error('Admin update order error:', error);
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to update order status' }) };
    }
};
