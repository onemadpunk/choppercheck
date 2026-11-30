import { handle, type Env } from './relay';
export { FlightPool } from './flightPool';

declare const caches: { default: { match(key: string): Promise<Response | undefined>; put(key: string, r: Response): Promise<void> } };

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const poolRequest = async (path: string): Promise<Response> => {
      if (!env.FLIGHT_POOL) return Response.json({ error: 'Flight coordinator not configured' }, { status: 503,
        headers: { 'Access-Control-Allow-Origin': '*', 'Retry-After': '60' } });
      try {
        return await env.FLIGHT_POOL.get(env.FLIGHT_POOL.idFromName('all-regions-v1')).fetch(new Request('https://flight-pool' + path));
      } catch {
        return Response.json({ error: 'Flight coordinator unavailable' }, { status: 503,
          headers: { 'Access-Control-Allow-Origin': '*', 'Retry-After': '10' } });
      }
    };
    return handle(request, env, { fetch: (input, init) => fetch(input, init), cache: caches.default,
      collectFlights: region => poolRequest('/api/flights?regions=' + region),
      collectSchedule: query => poolRequest('/api/schedules?' + query),
      flightHealth: async () => {
        const response = await poolRequest('/health');
        return response.ok ? response.json() : { available: false, status: response.status };
      },
    });
  },
};
