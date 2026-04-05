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

        const { name, category, price, description, imageUrl, sizes, colors, bonusPoints, sortOrder } = JSON.parse(event.body);

        if (!name || !category || !price) {
            return { statusCode: 400, headers, body: JSON.stringify({ error: 'Name, category, and price are required' }) };
        }

        const newItem = await base('Products').create([{
            fields: {
                Name: name,
                Category: category,
                Price: price,
                Description: description || '',
                ImageURL: imageUrl || '',
                Sizes: sizes || 'XS, S, M, L, XL',
                Colors: colors || '',
                BonusPoints: bonusPoints || 0,
                IsAvailable: true,
                AvgRating: 0,
                RatingCount: 0,
                SortOrder: sortOrder || 0
            }
        }], { typecast: true });

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                success: true,
                item: { id: newItem[0].id, name, category, price }
            })
        };

    } catch (error) {
        console.error('Admin add item error:', error);
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to add product' }) };
    }
};
