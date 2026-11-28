import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { isAbsolute, join } from 'node:path';
import type { FinishInteractionOptions, Raindrop } from 'raindrop-ai';

function debug(message: string) {
  if (process.env.RAINDROP_DEBUG === '1') console.error('[raindrop]', message);
}

/** Start one planning interaction when the operator has configured monitoring. */
export function createPlanningTelemetry(batch: { state: string; questions: string[] }) {
  const writeKey = process.env.RAINDROP_WRITE_KEY?.trim();
  const userId = process.env.RAINDROP_USER_ID?.trim();
  if (!writeKey || !userId) return;

  const eventId = randomUUID();
  let client: Raindrop;
  try {
    const directory = process.env.RAINDROP_SDK_DIRECTORY;
    if (directory && !isAbsolute(directory)) throw new Error('Expected absolute SDK directory');
    const requireSdk = createRequire(directory ? join(directory, 'package.json') : import.meta.url);
    const sdk: typeof import('raindrop-ai') = requireSdk('raindrop-ai');
    // The SDK's verbose mode prints event bodies on stdout. Report lifecycle details on stderr.
    client = new sdk.Raindrop({ writeKey, redactPii: true, redactTracePii: true, appGit: false, localWorkshopUrl: false });
    const interaction = client.begin({ eventId, event: 'planning_judgment', userId, input: JSON.stringify(batch) });
    debug('Started planning_judgment ' + eventId);

    return {
      async attempt<T>(provider: string, operation: () => T | Promise<T>): Promise<T> {
        // Keep the provider outcome even if span recording fails before or after the call.
        let execution: Promise<T> | undefined;
        const executeOnce = () => execution ??= Promise.resolve().then(operation);
        try {
          await interaction.withSpan({ name: provider, properties: { provider }, traceContent: false }, async () => {
            await executeOnce();
          });
        } catch {
          if (!execution) debug('Could not start provider span');
        }
        return executeOnce();
      },
      async finish(result: FinishInteractionOptions) {
        try {
          await interaction.finish(result);
        } catch {
          debug('Could not finish planning_judgment ' + eventId);
        }
        try {
          const flush = await client.close();
          debug('Closed ' + eventId + ' (queued=' + flush.queued + ', dropped=' + flush.dropped + ')');
        } catch {
          debug('Could not flush planning_judgment ' + eventId);
        }
      },
    };
  } catch {
    debug('Could not initialize planning telemetry. Check the SDK directory and installation.');
  }
}
