/**
 * voiceRecorder.ts — shared browser audio capture helpers for Gemini speech-to-text.
 */

export function canRecordAudio(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  )
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return ''
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ]
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || ''
}

export function normalizeAudioMimeType(rawMime: string | undefined): string {
  const base = (rawMime || '').split(';', 1)[0].trim().toLowerCase()
  if (!base) return 'audio/webm'
  if (base === 'video/webm') return 'audio/webm'
  if (base === 'video/mp4') return 'audio/mp4'
  if (base === 'video/ogg') return 'audio/ogg'
  return base.startsWith('audio/') ? base : 'audio/webm'
}

export async function requestAudioStream(): Promise<MediaStream> {
  if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      throw Object.assign(new Error('Microphone requires HTTPS or localhost.'), { name: 'SecurityError' })
    }
    throw Object.assign(new Error('Microphone recording is unavailable in this browser.'), {
      name: 'NotSupportedError',
    })
  }

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
  } catch (err) {
    const errName = err instanceof Error ? err.name : ''
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
      throw err
    }
    // Fallback for virtual mics/drivers that reject constrained audio objects.
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  }

  const audioTracks = stream.getAudioTracks()
  if (!audioTracks.length || audioTracks.every((track) => track.readyState === 'ended')) {
    for (const track of stream.getTracks()) track.stop()
    throw Object.assign(new Error('No active microphone audio track was detected.'), {
      name: 'NotFoundError',
    })
  }
  return stream
}

export function createSafeMediaRecorder(stream: MediaStream): MediaRecorder {
  const mimeType = pickSupportedAudioMimeType()
  if (mimeType) {
    try {
      return new MediaRecorder(stream, { mimeType })
    } catch {
      // Some Chromium/WebView builds throw on explicit codec hints despite isTypeSupported=true.
    }
  }
  return new MediaRecorder(stream)
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const comma = reader.result.indexOf(',')
        resolve(comma >= 0 ? reader.result.slice(comma + 1) : reader.result)
      } else {
        reject(new Error('Could not encode audio recording.'))
      }
    }
    reader.onerror = () => reject(new Error('Could not encode audio recording.'))
    reader.readAsDataURL(blob)
  })
}

export function describeMicAccessError(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  if (name === 'SecurityError') {
    return 'Microphone recording requires HTTPS or localhost. Open the HTTPS deployment or type below.'
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. Enable mic access in your browser settings or type below.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is busy in another app or tab. Close the other mic session and try again.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No working microphone was detected on this device. Connect a mic or type below.'
  }
  return 'Could not access microphone on this browser. Type your message below.'
}

export function formatRecordingDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}
