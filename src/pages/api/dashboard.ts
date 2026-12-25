import type { APIRoute } from 'astro';
import { errorResponse, jsonResponse, optionsResponse } from '../../lib/cors';
import { getDashboardData } from '../../lib/dashboard-service';

export const OPTIONS: APIRoute = () => optionsResponse();

export const GET: APIRoute = async () => {
  try {
    const data = await getDashboardData();
    return jsonResponse(data);
  } catch (err) {
    console.error('GET /api/dashboard failed:', err);
    return errorResponse('Failed to load dashboard data', 500);
  }
};
