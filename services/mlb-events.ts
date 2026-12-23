interface Env {
  EVENTS: {
    writeDataPoint(point: { blobs: string[]; doubles: number[] }): void;
  };
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    const reject = () => new Response(null, { status: 404 });
    if (
      url.pathname !== '/events' ||
      url.search ||
      request.method !== 'POST' ||
      request.headers.get('Origin') !== url.origin ||
      request.headers.get('Content-Type') !== 'application/json' ||
      !/^[1-9]\d?$/.test(request.headers.get('Content-Length') ?? '')
    )
      return reject();
    const data: unknown = await request.json().catch(() => null);
    if (!Array.isArray(data) || data.length !== 3) return reject();
    const [event, year, value] = data;
    if (
      !Number.isInteger(year) ||
      year < 2000 ||
      year > 2025 ||
      !Number.isInteger(value)
    )
      return reject();
    switch (event) {
      case 'start':
      case 'share':
        if (value !== 0) return reject();
        break;
      case 'pick':
        if (value < 1 || value > 9) return reject();
        break;
      case 'season':
      case 'repeat':
        if (value < 0 || value > 162) return reject();
        break;
      default:
        return reject();
    }
    env.EVENTS.writeDataPoint({ blobs: [event], doubles: [year, value] });
    return new Response(null, { status: 204 });
  },
};
