export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-jwt-secret-change-in-production-32chars',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-only-refresh-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  aiEnabled: (process.env.AI_ENABLED ?? 'true').toLowerCase() === 'true',
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 5000),
  promptVersion: process.env.PROMPT_VERSION || 'v1.2.0',
};
