import type { Video } from '@shared/types'

export function VideoThumb({ video }: { video: Video }): React.JSX.Element {
  const cls = video.kind === 'short' && !video.thumbnailUrl ? 'thumb short' : 'thumb'
  if (!video.thumbnailUrl) return <div className={cls} />
  return <img className={cls} src={video.thumbnailUrl} alt="" loading="lazy" />
}
