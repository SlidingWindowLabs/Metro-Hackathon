'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import {
  CheckCircle2,
  Languages,
  Mic,
  MicOff,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  BUYER_VOICE_SAMPLES,
  SUPPLIER_VOICE_SAMPLES,
  VOICE_LANGUAGES,
  parseBuyerVoiceTranscript,
  parseSupplierVoiceTranscript,
  type ParsedBuyerVoice,
  type ParsedSupplierVoice,
  type VoiceLang,
} from '@/lib/voice-procurement';

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

type VoiceProcurementBarProps =
  | {
      mode: 'buyer';
      onParsed: (parsed: ParsedBuyerVoice) => void;
    }
  | {
      mode: 'supplier';
      onParsed: (parsed: ParsedSupplierVoice) => void;
    };

export function VoiceProcurementBar(props: VoiceProcurementBarProps) {
  const [lang, setLang] = useState<VoiceLang>('hi-IN');
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<
    Array<{ label: string; value: string }>
  >([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported = useSyncExternalStore(
    () => () => {},
    () => {
      const w = window as SpeechWindow;
      return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
    },
    () => false,
  );

  function applyTranscript(text: string) {
    const clean = text.trim();
    if (!clean) return;
    setVoiceError(null);
    if (props.mode === 'buyer') {
      const parsed = parseBuyerVoiceTranscript(clean);
      setExtracted(parsed.extractedFields);
      props.onParsed(parsed);
    } else {
      const parsed = parseSupplierVoiceTranscript(clean);
      setExtracted(parsed.extractedFields);
      props.onParsed(parsed);
    }
  }

  function handleToggleMic() {
    setVoiceError(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as SpeechWindow;
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setVoiceError(
        'Browser speech recognition is unavailable here. Type or tap "Try sample phrase" below.',
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = false;
      rec.interimResults = true;
      let latestText = '';

      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i]?.[0]?.transcript ?? '';
        }
        latestText = combined.trim();
        setTranscript(latestText);
      };

      rec.onerror = (event) => {
        setListening(false);
        if (event.error === 'not-allowed') {
          setVoiceError('Microphone permission denied. Type or try a sample phrase.');
        } else if (event.error !== 'no-speech') {
          setVoiceError('Could not capture audio. Try again or type below.');
        }
      };

      rec.onend = () => {
        setListening(false);
        if (latestText) {
          applyTranscript(latestText);
        }
      };

      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setVoiceError('Could not start microphone. Type or use a sample phrase.');
    }
  }

  function handleTrySample() {
    const sample =
      props.mode === 'buyer'
        ? BUYER_VOICE_SAMPLES[lang]
        : SUPPLIER_VOICE_SAMPLES[lang];
    setTranscript(sample);
    applyTranscript(sample);
  }

  return (
    <div
      data-testid={`voice-agent-${props.mode}`}
      className="rounded-xl border border-brand/25 bg-selected/40 p-3.5 sm:p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-white shadow-xs">
            <Mic className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-ink">
                {props.mode === 'buyer'
                  ? 'Voice-First Procurement Agent'
                  : 'Dictate Your Stock Quote'}
              </h2>
              <Badge
                variant="secondary"
                className="border border-brand/20 bg-raised text-brand text-[10px]"
              >
                <Languages className="h-3 w-3" aria-hidden="true" />
                Hindi · Marathi · English
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {props.mode === 'buyer'
                ? 'Speak naturally in Hinglish, Marathi, or English — auto-fills part code, quantity, machine, and urgency.'
                : 'Speak stock availability, price, ready-by time, and pickup/delivery — fills the confirmation form below.'}
            </p>
          </div>
        </div>

        {/* Language Selector */}
        <div className="flex flex-wrap items-center gap-1">
          {VOICE_LANGUAGES.map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => setLang(item.code)}
              className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                lang === item.code
                  ? 'border-brand bg-brand text-white'
                  : 'border-hairline bg-raised text-muted-foreground hover:text-ink'
              }`}
            >
              {item.nativeLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Controls + Transcript */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="flex flex-wrap gap-2 sm:flex-col sm:w-44 shrink-0">
          <Button
            type="button"
            size="sm"
            variant={listening ? 'destructive' : 'default'}
            onClick={handleToggleMic}
            data-testid="voice-mic-btn"
            className="min-h-10 flex-1 sm:w-full"
          >
            {listening ? (
              <>
                <MicOff className="h-4 w-4 animate-pulse" aria-hidden="true" />
                <span>Listening… Stop</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>{speechSupported ? 'Tap to Speak' : 'Voice Input'}</span>
              </>
            )}
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={handleTrySample}
            data-testid="voice-sample-btn"
            className="min-h-8 flex-1 bg-raised sm:w-full"
          >
            <Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            <span>Try {lang === 'hi-IN' ? 'Hinglish' : lang === 'mr-IN' ? 'Marathi' : 'English'} sample</span>
          </Button>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <Textarea
            rows={2}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder={
              props.mode === 'buyer'
                ? 'e.g. "Bhai, press machine ka bearing kharab ho gaya hai. 6205 ka hai, rubber seal wala. Do piece chahiye, ek ghante ke andar."'
                : 'e.g. "Haan hai, 5 piece new sealed stock mein hai. Price 480 rupay per piece, 30 minute mein pickup ready."'
            }
            aria-label="Voice transcript"
            className="bg-raised text-xs leading-relaxed"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {voiceError ? (
              <span className="text-[11px] font-medium text-amber-800">
                {voiceError}
              </span>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                Edit transcript if needed, then extract into form fields.
              </span>
            )}
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={!transcript.trim()}
              onClick={() => applyTranscript(transcript)}
              data-testid="voice-extract-btn"
              className="bg-raised"
            >
              <Wand2 className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              <span>Extract &amp; Fill Form</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Extracted Field Chips */}
      {extracted.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-2 text-[11px]">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-900">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            Filled into form:
          </span>
          {extracted.map((field) => (
            <span
              key={`${field.label}-${field.value}`}
              className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 text-emerald-950"
            >
              <span className="text-muted-foreground">{field.label}:</span>{' '}
              <strong className="font-mono">{field.value}</strong>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
