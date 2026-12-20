import { defineCloudflareConfig } from '@opennextjs/cloudflare';
// Enable R2 incremental cache for ISR once you create an R2 bucket and add the binding in wrangler.jsonc:
// import r2IncrementalCache from '@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache';

export default defineCloudflareConfig({
  // incrementalCache: r2IncrementalCache,
});
