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
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Microphone permission was denied. Enable mic access in your browser settings or type below.'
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
