export function getYouTubeVideoId(rawUrl: string | null): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  try {
    const parsed = new URL(trimmed)
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase()

    let videoId: string | null = null
    if (host === 'youtu.be') {
      videoId = parsed.pathname.slice(1).split('/')[0] || null
    } else if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || null
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || null
      } else {
        videoId = parsed.searchParams.get('v')
      }
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return videoId
    }
    return null
  } catch {
    return null
  }
}

export function getYouTubeEmbedUrl(rawUrl: string | null): string | null {
  const id = getYouTubeVideoId(rawUrl)
  return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null
}

export function getYouTubeThumbnailUrl(rawUrl: string | null): string | null {
  const id = getYouTubeVideoId(rawUrl)
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null
}
