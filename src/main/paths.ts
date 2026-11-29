import { app } from 'electron'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Files in /resources: next to the app bundle's Resources when packaged, the repo folder in dev. */
export function resourcePath(name: string): string {
  return app.isPackaged ? join(process.resourcesPath, 'resources', name) : join(fileURLToPath(new URL('.', import.meta.url)), '../../resources', name)
}
