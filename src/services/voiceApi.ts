// Голосове розпізнавання:
// 1) OpenRouter openai/gpt-4o-mini-transcribe (ключ sk-or-v1-..., чистий 16kHz PCM WAV)
// 2) OpenAI gpt-4o-mini-transcribe (ключ sk-..., чистий 16kHz PCM WAV)
// 3) Вбудований безкоштовний Web Speech API (SpeechRecognition) при відсутності ключа

export const CHEAP_VOICE_MODEL = 'gpt-4o-mini-transcribe';
export const OPENROUTER_VOICE_MODEL = 'openai/gpt-4o-mini-transcribe';

export interface VoiceTranscriptionResult {
  text: string;
  engine: 'openai/gpt-4o-mini-transcribe' | 'gpt-4o-mini-transcribe' | 'Web Speech API';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeMonoPcm16Wav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true); // NumChannels = 1 (Mono)
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate = SampleRate * 1 * 2
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (const sample of samples) {
    const s = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

/**
 * Конвертує будь-який браузерний MediaRecorder Blob (webm/opus, ogg, mp4)
 * у стандартний валідний 16 kHz Mono 16-bit PCM WAV, який 100% підтримує OpenRouter / OpenAI STT.
 */
async function convertBlobToPcmWav(audioBlob: Blob): Promise<ArrayBuffer> {
  const rawBuffer = await audioBlob.arrayBuffer();
  if (rawBuffer.byteLength < 200) {
    throw new Error('Запис порожній — натисніть мікрофон, промовте фразу і натисніть ще раз.');
  }

  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return rawBuffer;
  }

  const audioCtx = new AudioCtx();
  try {
    const decoded = await audioCtx.decodeAudioData(rawBuffer.slice(0));
    if (decoded.duration < 0.25) {
      throw new Error('Запис занадто короткий — скажіть фразу (хоча б 0.5 сек) і зупиніть запис.');
    }

    const targetRate = 16000;
    const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
    if (typeof OfflineAudioContext !== 'undefined') {
      const offlineCtx = new OfflineAudioContext(1, frameCount, targetRate);
      const source = offlineCtx.createBufferSource();
      source.buffer = decoded;
      source.connect(offlineCtx.destination);
      source.start(0);
      const rendered = await offlineCtx.startRendering();
      return encodeMonoPcm16Wav(rendered.getChannelData(0), targetRate);
    }

    return encodeMonoPcm16Wav(decoded.getChannelData(0), decoded.sampleRate);
  } finally {
    await audioCtx.close().catch(() => undefined);
  }
}

export async function transcribeAudioWithGpt(params: {
  audioBlob: Blob;
  apiKey?: string;
  language?: string;
  supabaseAccessToken?: string;
}): Promise<VoiceTranscriptionResult> {
  const cleanKey = params.apiKey?.trim() ?? '';
  const wavBuffer = await convertBlobToPcmWav(params.audioBlob);

  const isNative =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:');
  const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');

  // 1. OpenRouter (серверний ключ Render/.env або sk-or-...) -> JSON із валідним 16kHz PCM WAV (base64)
  if (!cleanKey || cleanKey.startsWith('sk-or-')) {
    const endpoint = isNative
      ? 'https://openrouter.ai/api/v1/audio/transcriptions'
      : `${apiBase}/api/openrouter-transcribe`;
    const base64Audio = arrayBufferToBase64(wavBuffer);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (cleanKey) {
      headers.Authorization = `Bearer ${cleanKey}`;
    }
    if (!isNative && params.supabaseAccessToken) {
      headers['x-supabase-token'] = params.supabaseAccessToken;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: OPENROUTER_VOICE_MODEL,
        input_audio: {
          data: base64Audio,
          format: 'wav',
        },
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Помилка ${OPENROUTER_VOICE_MODEL} (${response.status}): ${errText.slice(0, 140)}`);
    }

    const data = (await response.json()) as { text?: string };
    const text = data.text?.trim() ?? '';
    if (!text) {
      throw new Error('Модель не почула слів у записі. Спробуйте говорити ближче до мікрофона.');
    }

    return {
      text,
      engine: 'openai/gpt-4o-mini-transcribe',
    };
  }

  // 2. Прямий OpenAI (sk-...) -> multipart FormData з валідним .wav
  const endpoint = isNative ? 'https://api.openai.com/v1/audio/transcriptions' : '/api/transcribe';
  const wavBlob = new Blob([wavBuffer], { type: 'audio/wav' });
  const formData = new FormData();
  formData.append('file', wavBlob, 'voice.wav');
  formData.append('model', CHEAP_VOICE_MODEL);
  if (params.language) {
    formData.append('language', params.language);
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cleanKey}`,
    },
    body: formData,
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Помилка ${CHEAP_VOICE_MODEL} (${response.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await response.json()) as { text?: string };
  const text = data.text?.trim() ?? '';
  if (!text) {
    throw new Error('Модель не почула слів у записі. Спробуйте ще раз.');
  }

  return {
    text,
    engine: 'gpt-4o-mini-transcribe',
  };
}

interface SpeechRecognitionAlt {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlt;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function getBrowserSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function resolveVoiceApiKey(voiceApiKey: string, mainApiKey: string): string {
  const explicit = voiceApiKey.trim();
  if (explicit) return explicit;
  const main = mainApiKey.trim();
  if (main.startsWith('sk-or-')) {
    return main;
  }
  if (main.startsWith('sk-') && !main.startsWith('sk-ant-')) {
    return main;
  }
  return '';
}
