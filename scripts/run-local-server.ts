import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServices, startLocalWireServer, type SecurityPlaneConfig } from '../dist/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.resolve(__dirname, '../config/default.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as SecurityPlaneConfig;
const port = Number(process.env.PORT ?? 4190);

const services = createServices(config, {
  onAudit: (record) => console.log(JSON.stringify({ audit: record })),
});

const handle = await startLocalWireServer(services, port);
console.log(`openclient-security-plane wire server listening at ${handle.baseUrl}`);
