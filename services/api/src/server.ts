import { app } from './app';
import { config } from './config';

const server = app.listen(config.port, () => {
  console.log(JSON.stringify({ level: 'info', msg: `EnterpriseX API listening on port ${config.port}` }));
});

function shutdown(signal: string) {
  console.log(JSON.stringify({ level: 'info', msg: `Received ${signal}, shutting down gracefully` }));
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
