import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  createAutoproxyInstance,
  createDevice,
  createGatewaysocksInstance,
  createStunnelInstance,
  deleteAutoproxyInstance,
  deleteDevice,
  deleteGatewaysocksInstance,
  deleteStunnelInstance,
  getAutoproxyInstance,
  getGatewaysocksInstance,
  getInventory,
  getStunnelInstance,
  StoreError,
  updateAutoproxyInstance,
  updateDevice,
  updateGatewaysocksInstance,
  updateStunnelInstance,
} from './store';

/**
 * Grid's BFF as a pure fetch handler. The DSH Host half mounts it under
 * `/plugin-grid`; the standalone `serve()` entry and static file serving stay
 * out of the plugin.
 */
export const app = new Hono();

async function readJson(c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await c.req.json();
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('not object');
    return value as Record<string, unknown>;
  } catch {
    throw new StoreError(400, 'bad_request', '请求体必须是 JSON 对象');
  }
}

app.get('/api/health', (c) => c.json({ status: 'ok' }));

app.get('/api/inventory', async (c) => {
  return c.json(await getInventory());
});

app.get('/api/autoproxy/instances', async (c) => {
  const inventory = await getInventory();
  return c.json({ instances: inventory.autoproxyInstances });
});

app.post('/api/devices', async (c) => {
  const body = await readJson(c);
  const device = await createDevice(body);
  return c.json({ device }, 201);
});

app.put('/api/devices/:id', async (c) => {
  const body = await readJson(c);
  const device = await updateDevice(c.req.param('id'), body);
  return c.json({ device });
});

app.delete('/api/devices/:id', async (c) => {
  await deleteDevice(c.req.param('id'));
  return c.body(null, 204);
});

app.post('/api/autoproxy/instances', async (c) => {
  const body = await readJson(c);
  const instance = await createAutoproxyInstance(body);
  return c.json({ instance }, 201);
});

app.put('/api/autoproxy/instances/:id', async (c) => {
  const body = await readJson(c);
  const instance = await updateAutoproxyInstance(c.req.param('id'), body);
  return c.json({ instance });
});

app.delete('/api/autoproxy/instances/:id', async (c) => {
  await deleteAutoproxyInstance(c.req.param('id'));
  return c.body(null, 204);
});

app.get('/api/gatewaysocks/instances', async (c) => {
  const inventory = await getInventory();
  return c.json({ instances: inventory.gatewaysocksInstances });
});

app.post('/api/gatewaysocks/instances', async (c) => {
  const body = await readJson(c);
  const instance = await createGatewaysocksInstance(body);
  return c.json({ instance }, 201);
});

app.put('/api/gatewaysocks/instances/:id', async (c) => {
  const body = await readJson(c);
  const instance = await updateGatewaysocksInstance(c.req.param('id'), body);
  return c.json({ instance });
});

app.delete('/api/gatewaysocks/instances/:id', async (c) => {
  await deleteGatewaysocksInstance(c.req.param('id'));
  return c.body(null, 204);
});

app.get('/api/stunnel/instances', async (c) => {
  const inventory = await getInventory();
  return c.json({ instances: inventory.stunnelInstances });
});

app.post('/api/stunnel/instances', async (c) => {
  const body = await readJson(c);
  const instance = await createStunnelInstance(body);
  return c.json({ instance }, 201);
});

app.put('/api/stunnel/instances/:id', async (c) => {
  const body = await readJson(c);
  const instance = await updateStunnelInstance(c.req.param('id'), body);
  return c.json({ instance });
});

app.delete('/api/stunnel/instances/:id', async (c) => {
  await deleteStunnelInstance(c.req.param('id'));
  return c.body(null, 204);
});

const PROXY_PATH_PATTERN = /^\/api\/instances\/([^/]+)\/proxy(\/.*)$/;

app.all('/api/instances/:instanceId/proxy/*', async (c) => {
  const instanceId = c.req.param('instanceId');
  const instance = await getAutoproxyInstance(instanceId);
  const rawUrl = new URL(c.req.url);
  const match = rawUrl.pathname.match(PROXY_PATH_PATTERN);
  const path = match?.[2] || '/';

  if (path !== '/healthz' && path !== '/readyz' && !path.startsWith('/api/v1/')) {
    return c.json(
      {
        code: 'proxy_path_not_allowed',
        message: `不允许代理路径 ${path}`,
      },
      403
    );
  }

  const method = c.req.method;
  const headers = new Headers();
  for (const name of ['content-type', 'accept', 'if-match', 'if-none-match']) {
    const value = c.req.header(name);
    if (value) headers.set(name, value);
  }
  if (!headers.has('accept')) headers.set('accept', 'application/json');

  const isLarge = path.endsWith('/upload') || path.endsWith('/import');
  const isProbe =
    path === '/healthz' ||
    path === '/readyz' ||
    path === '/api/v1/status' ||
    path === '/api/v1/meta';
  const timeoutMs = isLarge ? 300_000 : isProbe ? 8_000 : 45_000;
  const target = `${instance.endpoint}${path}${rawUrl.search}`;

  const init: RequestInit & { duplex?: 'half' } = {
    method,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  };

  if (method !== 'GET' && method !== 'HEAD') {
    const body = c.req.raw.body;
    if (body) {
      init.body = body;
      init.duplex = 'half';
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(target, init);
  } catch (error) {
    const isTimeout =
      error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError');
    return c.json(
      {
        code: isTimeout ? 'upstream_timeout' : 'upstream_unreachable',
        message: isTimeout
          ? `连接 AutoProxy 超时：${instance.endpoint}`
          : `无法连接 AutoProxy：${instance.endpoint}。请检查服务是否启动、Admin 监听地址和端口。`,
      },
      isTimeout ? 504 : 502
    );
  }

  const responseHeaders = new Headers();
  for (const name of [
    'content-type',
    'content-disposition',
    'etag',
    'x-config-revision',
    'cache-control',
  ]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }

  const hasBody = method !== 'HEAD' && upstream.status !== 204 && upstream.status !== 304;
  return new Response(hasBody ? upstream.body : null, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
});

/**
 * Gatewaysocks only exposes read-only JSON endpoints. The BFF always asks for
 * JSON and returns the upstream payload unchanged, so the browser never needs
 * to know the device address.
 */
async function proxyGatewaysocks(c: Context, upstreamPath: string): Promise<Response> {
  const instance = await getGatewaysocksInstance(c.req.param('instanceId') ?? '');
  const target = `${instance.endpoint}${upstreamPath}?format=json`;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      headers: { accept: 'application/json', 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    const isTimeout =
      error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return c.json(
      {
        code: isTimeout ? 'upstream_timeout' : 'upstream_unreachable',
        message: isTimeout
          ? `连接 Gatewaysocks 超时：${instance.endpoint}`
          : `无法连接 Gatewaysocks：${instance.endpoint}。请检查实例是否启动，以及 --netstat 是否监听在 BFF 可访问的地址。`,
      },
      isTimeout ? 504 : 502
    );
  }

  let text: string;
  try {
    text = await upstream.text();
  } catch {
    return c.json(
      {
        code: 'gatewaysocks_upstream_error',
        message: `读取 Gatewaysocks 响应失败：${instance.endpoint}`,
      },
      502
    );
  }

  if (!upstream.ok) {
    const detail = text.trim().slice(0, 200);
    const hint =
      upstream.status === 404
        ? '（该端口可能不是 Gatewaysocks 的 netstat API，或实例版本过旧）'
        : '';
    return c.json(
      {
        code: 'gatewaysocks_upstream_error',
        message: `Gatewaysocks 返回 HTTP ${upstream.status}${hint}${detail ? `：${detail}` : ''}`,
      },
      502
    );
  }

  try {
    JSON.parse(text);
  } catch {
    return c.json(
      {
        code: 'gatewaysocks_invalid_response',
        message:
          'Gatewaysocks 返回的不是 JSON。请确认该实例运行的是支持 ?format=json 的新版本。',
      },
      502
    );
  }

  return c.body(text, 200, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
}

app.get('/api/gatewaysocks/instances/:instanceId/meta', (c) =>
  proxyGatewaysocks(c, '/meta')
);
app.get('/api/gatewaysocks/instances/:instanceId/netstat', (c) =>
  proxyGatewaysocks(c, '/netstat')
);
app.get('/api/gatewaysocks/instances/:instanceId/netstat/tcp', (c) =>
  proxyGatewaysocks(c, '/netstat/tcp')
);
app.get('/api/gatewaysocks/instances/:instanceId/netstat/udp', (c) =>
  proxyGatewaysocks(c, '/netstat/udp')
);

/**
 * STunnel only exposes read-only JSON endpoints (`/meta` and `/status`).
 */
async function proxyStunnel(c: Context, upstreamPath: '/meta' | '/status'): Promise<Response> {
  const instance = await getStunnelInstance(c.req.param('instanceId') ?? '');
  const target = `${instance.endpoint}${upstreamPath}`;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      headers: { accept: 'application/json', 'cache-control': 'no-cache' },
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    const isTimeout =
      error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return c.json(
      {
        code: isTimeout ? 'upstream_timeout' : 'upstream_unreachable',
        message: isTimeout
          ? `连接 STunnel 超时：${instance.endpoint}`
          : `无法连接 STunnel：${instance.endpoint}。请检查实例是否启动，以及 [admin] listen 是否监听在 BFF 可访问的地址。`,
      },
      isTimeout ? 504 : 502
    );
  }

  let text: string;
  try {
    text = await upstream.text();
  } catch {
    return c.json(
      {
        code: 'stunnel_upstream_error',
        message: `读取 STunnel 响应失败：${instance.endpoint}`,
      },
      502
    );
  }

  if (!upstream.ok) {
    const detail = text.trim().slice(0, 200);
    const hint =
      upstream.status === 404
        ? '（该端口可能不是 STunnel 的管理 API，或版本未启用 [admin]）'
        : '';
    return c.json(
      {
        code: 'stunnel_upstream_error',
        message: `STunnel 返回 HTTP ${upstream.status}${hint}${detail ? `：${detail}` : ''}`,
      },
      502
    );
  }

  try {
    JSON.parse(text);
  } catch {
    return c.json(
      {
        code: 'stunnel_invalid_response',
        message: 'STunnel 返回的不是有效 JSON。请确认端口对应的是 STunnel 管理 API。',
      },
      502
    );
  }

  return c.body(text, 200, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
}

app.get('/api/stunnel/instances/:instanceId/meta', (c) => proxyStunnel(c, '/meta'));
app.get('/api/stunnel/instances/:instanceId/status', (c) => proxyStunnel(c, '/status'));

app.all('/api/*', (c) =>
  c.json({ code: 'not_found', message: `API 不存在：${c.req.path}` }, 404)
);

app.onError((error, c) => {
  if (error instanceof StoreError) {
    return c.json(
      {
        code: error.code,
        message: error.message,
        ...(error.fields ? { errors: error.fields } : {}),
        ...(error.usedBy ? { usedBy: error.usedBy } : {}),
      },
      error.status as ContentfulStatusCode
    );
  }
  console.error(error);
  return c.json({ code: 'internal_error', message: '控制台内部错误' }, 500);
});
