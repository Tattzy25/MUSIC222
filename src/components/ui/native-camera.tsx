import { useCallback, useEffect, useRef, useState } from 'react';
import { SwitchCamera } from 'lucide-react';

type FacingMode = 'environment' | 'user';

type NativeCameraProps = {
  open: boolean;
  remainingSlots: number;
  onCapture: (file: File) => void;
  onClose: () => void;
};

export function NativeCamera({ open, remainingSlots, onCapture, onClose }: NativeCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const activeDeviceIdRef = useRef<string | null>(null);
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [flipping, setFlipping] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    activeDeviceIdRef.current = null;
    setReady(false);
  }, []);

  const startStream = useCallback(
    async (mode: FacingMode, preferredDeviceId?: string, preferExactFacing = false) => {
      stopStream();
      setError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera is not available on this device.');
        return;
      }

      const constraintsList: MediaStreamConstraints[] = [];
      if (preferExactFacing) {
        constraintsList.push({
          video: { facingMode: { exact: mode } },
          audio: false,
        });
      }
      if (preferredDeviceId) {
        constraintsList.push({
          video: { deviceId: { exact: preferredDeviceId } },
          audio: false,
        });
      }
      constraintsList.push({
        video: { facingMode: { ideal: mode } },
        audio: false,
      });
      constraintsList.push({ video: true, audio: false });

      let lastErr: unknown = null;
      for (const constraints of constraintsList) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia(constraints);
          streamRef.current = stream;
          const track = stream.getVideoTracks()[0];
          activeDeviceIdRef.current = track?.getSettings().deviceId ?? null;

          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play().catch(() => {});
          }
          setReady(true);
          return;
        } catch (err) {
          lastErr = err;
        }
      }

      const message =
        lastErr instanceof DOMException && lastErr.name === 'NotAllowedError'
          ? 'Camera access was denied.'
          : 'Could not open camera.';
      setError(message);
    },
    [stopStream],
  );

  // Smooth open/close lifecycle so the camera fades in over the blurred backdrop.
  useEffect(() => {
    if (open) {
      setRendered(true);
      const frame = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => setVisible(true));
      });
      return () => window.cancelAnimationFrame(frame);
    }

    setVisible(false);
    stopStream();
    const timer = window.setTimeout(() => {
      setRendered(false);
      setError(null);
      setFacingMode('environment');
    }, 280);
    return () => window.clearTimeout(timer);
  }, [open, stopStream]);

  // Start camera stream while open.
  useEffect(() => {
    if (!open || !rendered) return;
    void startStream(facingMode);
    return () => {
      stopStream();
    };
  }, [open, rendered]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close cleanly on Escape.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleFlip = useCallback(async () => {
    if (flipping) return;
    setFlipping(true);
    const nextMode: FacingMode = facingMode === 'environment' ? 'user' : 'environment';

    try {
      let nextDeviceId: string | undefined;
      if (navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((device) => device.kind === 'videoinput');
        if (videoInputs.length > 1) {
          const currentIndex = videoInputs.findIndex(
            (device) => device.deviceId === activeDeviceIdRef.current,
          );
          if (currentIndex >= 0) {
            nextDeviceId = videoInputs[(currentIndex + 1) % videoInputs.length].deviceId;
          }
        }
      }
      setFacingMode(nextMode);
      await startStream(nextMode, nextDeviceId, true);
    } finally {
      setFlipping(false);
    }
  }, [facingMode, flipping, startStream]);

  const handleShutter = useCallback(() => {
    const video = videoRef.current;
    if (!video || !ready || video.videoWidth === 0 || video.videoHeight === 0) return;
    if (remainingSlots <= 0) {
      onClose();
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    setFlashing(true);
    window.setTimeout(() => setFlashing(false), 160);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `photo-${Date.now()}.jpg`, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        });
        onCapture(file);
        if (remainingSlots <= 1) {
          onClose();
        }
      },
      'image/jpeg',
      0.92,
    );
  }, [facingMode, onCapture, onClose, ready, remainingSlots]);

  if (!rendered) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Camera"
      onClick={onClose}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/35 backdrop-blur-2xl transition-opacity duration-300 ease-out ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className={`flex flex-col items-center transition-all duration-300 ease-out ${
          visible ? 'scale-100 opacity-100' : 'scale-[0.96] opacity-0'
        }`}
      >
        <div
          className={`relative overflow-hidden rounded-[28px] shadow-[0_24px_70px_rgba(0,0,0,0.45)] transition-opacity duration-200 ${
            ready || error ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`block h-auto w-auto max-h-[66svh] max-w-[min(90vw,56rem)] ${
              facingMode === 'user' ? '-scale-x-100' : ''
            }`}
          />

          <div
            aria-hidden
            className={`pointer-events-none absolute inset-0 bg-white transition-opacity duration-150 ${
              flashing ? 'opacity-75' : 'opacity-0'
            }`}
          />

          {error && (
            <div className="min-h-48 min-w-64 grid place-items-center bg-black/80 px-6 py-10 text-center text-sm font-medium text-white/90">
              {error}
            </div>
          )}
        </div>

        <div className="mt-7 flex items-center justify-center gap-7">
          <div className="size-14 shrink-0" aria-hidden />

          <button
            type="button"
            onClick={handleShutter}
            disabled={!ready || remainingSlots <= 0}
            aria-label="Take photo"
            className="grid size-[74px] shrink-0 cursor-pointer place-items-center rounded-full bg-white/95 shadow-[0_10px_30px_rgba(0,0,0,0.35)] transition-transform active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <span className="size-[60px] rounded-full border-2 border-black/15 bg-white" />
          </button>

          <button
            type="button"
            onClick={() => void handleFlip()}
            disabled={flipping}
            aria-label="Flip camera"
            className="wet-glass-bar grid size-14 shrink-0 cursor-pointer place-items-center rounded-full text-white transition-transform active:scale-90 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <SwitchCamera className="size-6" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
