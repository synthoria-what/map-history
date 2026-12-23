import { loadEnv } from './env.js';
import { buildApp } from './app.js';
import { ensureBootstrapAdmin, printAdminStartupBanner } from './security/bootstrapAdmin.js';

const env = loadEnv();

const app = await buildApp(env);

try {
  const adminAccount = await ensureBootstrapAdmin(app.prisma, env);

  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`🏛️  Cultural Chelyabinsk API running at http://${env.HOST}:${env.PORT}`);

  printAdminStartupBanner({
    env,
    adminPath: app.adminPath,
    adminAccount,
  });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
