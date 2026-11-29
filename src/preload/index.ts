import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Bridge } from '@shared/api'
import type { AppEvent } from '@shared/types'

const bridge: Bridge = {
  invoke: ((method: string, ...args: unknown[]) => ipcRenderer.invoke('api', method, ...args)) as Bridge['invoke'],
  onEvent(cb) {
    const listener = (_: unknown, e: AppEvent): void => cb(e)
    ipcRenderer.on('app-event', listener)
    return () => ipcRenderer.removeListener('app-event', listener)
  },
  pathForFile: (file) => webUtils.getPathForFile(file),
  fileUrl: (path) => `media://local${path.split('/').map(encodeURIComponent).join('/')}`
}

contextBridge.exposeInMainWorld('bridge', bridge)
