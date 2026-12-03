import app from './app.js';
import env from './config/env.js';
import { connectDatabase } from './config/db.js';
import { ensureDefaultBusinessRules } from './config/defaultRules.js';

async function startServer() {
  try {
    await connectDatabase();
    await ensureDefaultBusinessRules();

    app.listen(env.port, () => {
      console.log(`[Server] VendorFlow AI API running on http://localhost:${env.port}`);
    });
  } catch (err) {
    console.error('[Server] Startup failed:', err.message);
    process.exit(1);
  }
}

startServer();
