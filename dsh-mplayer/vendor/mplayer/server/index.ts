import os from 'node:os';
import { createApp } from './app.js';
import { parseConfig } from './config.js';

function getLanAddresses(): string[] {
  const ifaces = os.networkInterfaces();
  const addrs: string[] = [];
  for (const list of Object.values(ifaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        addrs.push(info.address);
      }
    }
  }
  return addrs;
}

async function main(): Promise<void> {
  const config = parseConfig();
  const { app, registry } = createApp(config);

  const server = app.listen(config.port, config.host, async () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : config.port;
    const { roots } = await registry.getPublicRootsAndShortcuts();

    console.log('');
    console.log('  mplayer web server running');
    console.log(`  Local:   http://localhost:${actualPort}`);
    if (config.host === '0.0.0.0' || config.host === '::') {
      for (const ip of getLanAddresses()) {
        console.log(`  Network: http://${ip}:${actualPort}`);
      }
    } else {
      console.log(`  Listen:  http://${config.host}:${actualPort}`);
    }
    console.log(`  Root:    ${config.rootDir}`);
    const volumes = roots.filter((r) => r.kind !== 'home');
    if (volumes.length > 0) {
      console.log(`  Mounts:  ${volumes.map((v) => v.name).join(', ')}`);
    }
    console.log('');
  });

  const shutdown = () => {
    server.closeAllConnections();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start mplayer server:', err);
  process.exit(1);
});
