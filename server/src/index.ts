import 'dotenv/config';
import { createApp } from './app.js';
import { readConfig } from './config/env.js';
const config = readConfig(); const production = process.argv.includes('--production');
const service = createApp(config, fetch, production);
const server = service.app.listen(config.apiPort, '127.0.0.1', () => { console.log(`LiveDub ${production ? 'app' : 'API'}: http://127.0.0.1:${config.apiPort}`); if (config.invalid) console.log('Configuration requires repair. Run npm run doctor.'); });
server.on('error', (error: NodeJS.ErrnoException) => { console.error(error.code === 'EADDRINUSE' ? 'API port is occupied. Change API_PORT and run npm run doctor.' : 'Local server failed. Run npm run doctor.'); process.exitCode = 1; });
for (const event of ['SIGINT', 'SIGTERM'] as const) process.on(event, () => { service.stop(); server.close(() => process.exit(0)); });
