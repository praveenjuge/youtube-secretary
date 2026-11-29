import type {
  AuthStatus,
  Settings,
  Video,
  VideoPatch,
  NewVideoInput,
  ChannelInfo,
  AppEvent
} from './types'

/** Every method here is an IPC handler in the main process (src/main/ipc.ts). */
export interface Api {
  // Auth + settings
  authStatus(): Promise<AuthStatus>
  importGoogleClient(path?: string): Promise<AuthStatus>
  signIn(): Promise<AuthStatus>
  signOut(): Promise<AuthStatus>
  getSettings(): Promise<Settings>
  setSettings(patch: Partial<Settings>): Promise<Settings>
  pickFolder(): Promise<string | null>
  pickFile(filters: { name: string; extensions: string[] }[]): Promise<string | null>

  // Channel + videos
  getChannel(): Promise<ChannelInfo | null>
  syncChannel(): Promise<{ imported: number }>
  listVideos(): Promise<Video[]>
  getVideo(id: string): Promise<Video | null>
  createVideo(input: NewVideoInput): Promise<Video>
  updateVideo(id: string, patch: VideoPatch): Promise<Video>
  deleteVideo(id: string): Promise<void>
  openExternal(url: string): Promise<void>
  revealFile(path: string): Promise<void>
}

export type ApiMethod = keyof Api

export interface Bridge {
  invoke<K extends ApiMethod>(method: K, ...args: Parameters<Api[K]>): ReturnType<Api[K]>
  onEvent(cb: (e: AppEvent) => void): () => void
  fileUrl(path: string): string
}
