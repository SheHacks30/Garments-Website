import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const requiredInProduction = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'MONGODB_URI'];
if (process.env.NODE_ENV === 'production') {
  for (const key of requiredInProduction) {
    if (!process.env[key] || process.env[key].startsWith('dev_')) {
      throw new Error(`Missing or insecure required environment variable: ${key}`);
    }
  }
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/automora_atelier',
  accessSecret: process.env.JWT_ACCESS_SECRET || 'dev_atelier_access_secret',
  refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_atelier_refresh_secret',
  accessTtl: process.env.ACCESS_TOKEN_TTL || '30m',
  refreshTtl: process.env.REFRESH_TOKEN_TTL || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  seedPassword: process.env.SEED_DEMO_PASSWORD || 'Automora@2026',
  isProduction: process.env.NODE_ENV === 'production',
};
