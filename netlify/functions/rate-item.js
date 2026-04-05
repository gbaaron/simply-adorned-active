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
        const { productId, stars } = JSON.parse(event.body);

        if (!productId || !stars || stars < 1 || stars > 5 || !Number.isInteger(stars)) {
            return { statusCode: 400, headers, body: JSON.stringify({ error: 'Valid productId and stars (1-5 integer) required' }) };
        }

        const base = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY }).base(process.env.AIRTABLE_BASE_ID);

        const existingRatings = await base('Ratings').select({
            filterByFormula: `AND({UserID} = '${decoded.userId}', {ProductID} = '${productId}')`,
            maxRecords: 1
        }).firstPage();

        const now = new Date().toISOString();

        if (existingRatings.length > 0) {
            await base('Ratings').update([{
                id: existingRatings[0].id,
                fields: { Stars: stars, UpdatedAt: now }
            }]);
        } else {
            await base('Ratings').create([{
                fields: {
                    RatingID: `${decoded.userId}-${productId}`,
                    UserID: [decoded.userId],
                    ProductID: productId,
                    Stars: stars,
                    CreatedAt: now,
                    UpdatedAt: now
                }
            }], { typecast: true });
        }

        const allRatings = await base('Ratings').select({
            filterByFormula: `{ProductID} = '${productId}'`
        }).all();

        const totalStars = allRatings.reduce((sum, r) => sum + (r.get('Stars') || 0), 0);
        const ratingCount = allRatings.length;
        const avgRating = ratingCount > 0 ? Math.round((totalStars / ratingCount) * 100) / 100 : 0;

        await base('Products').update([{
            id: productId,
            fields: { AvgRating: avgRating, RatingCount: ratingCount }
        }]);

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ success: true, avgRating, ratingCount, userRating: stars })
        };

    } catch (error) {
        console.error('Rate item error:', error);
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to submit rating' }) };
    }
};
