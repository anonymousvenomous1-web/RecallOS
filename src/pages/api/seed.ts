import type { APIRoute } from 'astro';
import { errorResponse, jsonResponse, optionsResponse } from '../../lib/cors';
import { seedDatabase } from '../../lib/seed-service';

export const OPTIONS: APIRoute = () => optionsResponse();

export const POST: APIRoute = async () => {
  try {
    const counts = await seedDatabase();
    return jsonResponse({ seeded: true, counts });
  } catch (err) {
    console.error('POST /api/seed failed:', err);
    return errorResponse('Failed to seed database', 500);
  }
};
