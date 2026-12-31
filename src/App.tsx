import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, ImagePlus, Loader2, Search, X } from 'lucide-react';
import { JellyGlass, type JellyItem } from './components/ui/jelly-glass';
import { CategoryGradientBackground } from './components/ui/category-gradient-background';
import { NativeCamera } from './components/ui/native-camera';
import { ActivityViewport, type ActivityViewHandle } from './components/ui/activity';
import { showSong, songState, type PlayerFeature } from './components/song';
import { fetchFeature, listFeatures, searchFeatures } from './lib/features';
import { pickHappyTriplet } from './lib/colors';
import './home.css';

const MAX_IMAGES = 10;

type AttachedImage = {
  id: string;
  file: File;
  url: string;
};

type GeneratedAudio = {
  url: string;
  mimeType: string;
  coverUrl: string | null;
  lyrics: string;
  title: string;
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Failed to read image file.'));
        return;
      }
      const commaIndex = reader.result.indexOf(',');
      resolve(commaIndex >= 0 ? reader.result.slice(commaIndex + 1) : reader.result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [features, setFeatures] = useState<PlayerFeature[]>([]);
  const [allFeatures, setAllFeatures] = useState<PlayerFeature[]>([]);
  const [selectedFeature, setSelectedFeature] = useState<PlayerFeature | null>(null);
  const [clickedId, setClickedId] = useState<string | null>(null);
  const [images, setImages] = useState<AttachedImage[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [fetchingFeature, setFetchingFeature] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatedAudio, setGeneratedAudio] = useState<GeneratedAudio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const fetchIdRef = useRef(0);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const imagesRef = useRef<AttachedImage[]>([]);
  const generatedUrlRef = useRef<string | null>(null);
  const coverUrlRef = useRef<string | null>(null);
  const songHandleRef = useRef<ActivityViewHandle | null>(null);

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => {
    return () => {
      imagesRef.current.forEach((img) => URL.revokeObjectURL(img.url));
      if (generatedUrlRef.current) {
        URL.revokeObjectURL(generatedUrlRef.current);
      }
      if (coverUrlRef.current) {
        URL.revokeObjectURL(coverUrlRef.current);
      }
      songHandleRef.current?.dismiss();
      songHandleRef.current = null;
    };
  }, []);

  const addImages = useCallback((files: File[]) => {
    const incoming = files.filter((file) => file.type.startsWith('image/'));
    if (incoming.length === 0) return;

    setImages((prev) => {
      const remaining = MAX_IMAGES - prev.length;
      if (remaining <= 0) {
        setError(`Maximum of ${MAX_IMAGES} images allowed.`);
        return prev;
      }
      if (incoming.length > remaining) {
        setError(`Only ${remaining} more image${remaining === 1 ? '' : 's'} can be added (max ${MAX_IMAGES}).`);
      } else {
        setError(null);
      }
      const next = incoming.slice(0, remaining).map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        url: URL.createObjectURL(file),
      }));
      return [...prev, ...next];
    });
  }, []);

  const handleFilesSelected = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const selected = event.target.files;
      if (!selected || selected.length === 0) return;
      addImages(Array.from(selected));
      event.target.value = '';
    },
    [addImages],
  );

  const handleCameraCapture = useCallback(
    (file: File) => {
      addImages([file]);
    },
    [addImages],
  );

  const handleRemoveImage = useCallback((id: string) => {
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((img) => img.id !== id);
    });
    setError(null);
  }, []);

  // 1. Page load — fetch all features and metadata directly from Cloudflare Worker.
  useEffect(() => {
    const controller = new AbortController();

    listFeatures(controller.signal)
      .then((valid) => {
        setError(null);
        setAllFeatures(valid);
        setFeatures(valid);
        if (valid[0]) {
          setSelectedFeature((current) => current ?? valid[0]);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err instanceof Error ? err.message : '/range failed.');
      })
      .finally(() => {
        setInitialLoading(false);
      });

    return () => controller.abort();
  }, []);

  // 2. Search features directly via Cloudflare Worker.
  const runSearch = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      const currentRequest = ++requestIdRef.current;

      if (!trimmed) {
        setSearching(false);
        setError(null);
        setFeatures(allFeatures);
        return;
      }

      setSearching(true);
      setError(null);
      try {
        const valid = await searchFeatures(trimmed);
        if (currentRequest !== requestIdRef.current) return;
        setFeatures(valid);
      } catch (err) {
        if (currentRequest !== requestIdRef.current) return;
        setError(err instanceof Error ? err.message : '/query-data failed.');
      } finally {
        if (currentRequest === requestIdRef.current) {
          setSearching(false);
        }
      }
    },
    [allFeatures],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      ++requestIdRef.current;
      setSearching(false);
      setFeatures(allFeatures);
      return;
    }

    const timer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [query, allFeatures, runSearch]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runSearch(query);
  };

  // 3. Retrieve chosen feature and its full generation prompt directly.
  const fetchFeatureById = useCallback(async (id: string, fallbackFeature?: PlayerFeature) => {
    const currentFetch = ++fetchIdRef.current;
    if (fallbackFeature) {
      setSelectedFeature(fallbackFeature);
    }
    setFetchingFeature(true);
    setError(null);

    try {
      const record = await fetchFeature(id);
      if (currentFetch !== fetchIdRef.current) return;
      if (record) {
        setSelectedFeature(record);
      }
    } catch (err) {
      if (currentFetch !== fetchIdRef.current) return;
      setError(err instanceof Error ? err.message : '/fetch failed.');
    } finally {
      if (currentFetch === fetchIdRef.current) {
        setFetchingFeature(false);
      }
    }
  }, []);

  const handleSelect = useCallback(
    (item: JellyItem) => {
      if (!item.id) return;
      setClickedId(item.id);
      const match = features.find((feature) => feature.id === item.id);
      void fetchFeatureById(item.id, match);
    },
    [features, fetchFeatureById],
  );

  const handleDismissAudio = useCallback(() => {
    if (generatedUrlRef.current) {
      URL.revokeObjectURL(generatedUrlRef.current);
      generatedUrlRef.current = null;
    }
    if (coverUrlRef.current) {
      URL.revokeObjectURL(coverUrlRef.current);
      coverUrlRef.current = null;
    }
    setGeneratedAudio(null);
    songHandleRef.current?.dismiss();
    songHandleRef.current = null;
  }, []);

  const openSongPlayer = useCallback(() => {
    if (!songHandleRef.current) {
      songHandleRef.current = showSong(() => {
        songHandleRef.current = null;
        if (generatedUrlRef.current) {
          URL.revokeObjectURL(generatedUrlRef.current);
          generatedUrlRef.current = null;
        }
        if (coverUrlRef.current) {
          URL.revokeObjectURL(coverUrlRef.current);
          coverUrlRef.current = null;
        }
        setGeneratedAudio(null);
      });
    }
    return songHandleRef.current;
  }, []);

  const handleGenerate = useCallback(async () => {
    if (generating || !clickedId) return;

    setGenerating(true);
    const handle = openSongPlayer();
    handle.collapse();
    try {
      let feature = selectedFeature?.id === clickedId ? selectedFeature : null;
      if (!feature || typeof feature.data !== 'string' || !feature.data.trim()) {
        feature = await fetchFeature(clickedId);
        if (feature) {
          setSelectedFeature(feature);
        }
      }

      const prompt = typeof feature?.data === 'string' ? feature.data.trim() : '';
      if (!feature || !prompt) {
        console.error('Generate aborted: selected feature has no prompt data.');
        return;
      }

      const sourceImages = imagesRef.current.slice(0, MAX_IMAGES);
      const coverFile = sourceImages[0]?.file ?? null;

      const encodedImages = await Promise.all(
        sourceImages.map(async (img) => ({
          mime_type: img.file.type,
          data: await fileToBase64(img.file),
        })),
      );

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: prompt,
          images: encodedImages,
        }),
      });

      const payload = (await res.json()) as {
        steps?: Array<{
          type?: string;
          content?: Array<{
            type?: string;
            text?: string;
            mime_type?: string;
            data?: string;
          }>;
        }>;
      };

      if (!res.ok) {
        console.error('/api/generate failed:', res.status, payload);
        return;
      }

      const lyrics: string[] = [];
      let audioBlock: { mime_type: string; data: string } | null = null;

      for (const step of payload.steps ?? []) {
        if (step.type === 'model_output') {
          for (const contentBlock of step.content || []) {
            if (contentBlock.type === 'audio' && contentBlock.data) {
              audioBlock = {
                mime_type: contentBlock.mime_type || 'audio/mpeg',
                data: contentBlock.data,
              };
            } else if (contentBlock.type === 'text' && contentBlock.text) {
              lyrics.push(contentBlock.text);
            }
          }
        }
      }

      if (!audioBlock) {
        console.error('/api/generate returned no audio block.');
        return;
      }

      const binary = atob(audioBlock.data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }

      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: audioBlock.mime_type }));
      if (generatedUrlRef.current) {
        URL.revokeObjectURL(generatedUrlRef.current);
      }
      generatedUrlRef.current = blobUrl;

      const nextCoverUrl = coverFile ? URL.createObjectURL(coverFile) : null;
      if (coverUrlRef.current) {
        URL.revokeObjectURL(coverUrlRef.current);
      }
      coverUrlRef.current = nextCoverUrl;

      setGeneratedAudio({
        url: blobUrl,
        mimeType: audioBlock.mime_type,
        coverUrl: nextCoverUrl,
        lyrics: lyrics.join('\n'),
        title: feature.metadata.name,
      });
      handle.expand();
    } catch (err) {
      console.error('/api/generate error:', err);
    } finally {
      setGenerating(false);
      if (!generatedUrlRef.current) {
        handle.dismiss();
        songHandleRef.current = null;
      }
    }
  }, [clickedId, generating, openSongPlayer, selectedFeature]);

  // Push live feature, generation, audio, cover, and lyrics updates into SongActivity.
  useEffect(() => {
    songState.set({
      feature: selectedFeature,
      loading: initialLoading || fetchingFeature,
      generating,
      audioUrl: generatedAudio?.url ?? null,
      audioMimeType: generatedAudio?.mimeType ?? null,
      coverUrl: generatedAudio?.coverUrl ?? null,
      lyrics: generatedAudio?.lyrics ?? '',
      error,
      onClose: handleDismissAudio,
    });
  }, [selectedFeature, initialLoading, fetchingFeature, generating, generatedAudio, error, handleDismissAudio]);

  const galleryItems = useMemo<JellyItem[]>(
    () =>
      features.map((feature, index) => ({
        id: feature.id,
        colors: pickHappyTriplet(feature.metadata.shaderColors, index),
        alt: feature.metadata.description || feature.metadata.name,
        label: feature.metadata.name,
      })),
    [features],
  );

  const leftImages = images.slice(0, 5);
  const rightImages = images.slice(5, 10);

  return (
    <main className="roast-app">
      <CategoryGradientBackground features={features} />
      <JellyGlass
        items={galleryItems}
        rows={2}
        wobble={0.4}
        curve={1}
        selectedId={clickedId}
        onSelect={handleSelect}
        className="roast-gallery"
      />

      {error && (
        <div
          role="alert"
          className="wet-glass-bar fixed top-15 left-1/2 z-40 max-w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 rounded-full px-3 py-1.5 text-xs font-medium text-red-200"
        >
          {error}
        </div>
      )}

      {clickedId && selectedFeature?.id === clickedId && selectedFeature.metadata.description && (
        <p
          key={selectedFeature.id}
          aria-live="polite"
          className="pointer-events-none fixed top-14 left-1/2 z-30 w-[min(44rem,calc(100vw-2rem))] -translate-x-1/2 text-center text-balance text-[19px] font-semibold leading-[1.12] tracking-[-0.025em] text-[#0b0b0e] [text-shadow:0_1px_2px_rgba(0,0,0,0.22)] sm:text-[21px] lg:top-3 lg:w-[min(54rem,calc(100vw-40rem))] lg:text-[20px] xl:text-[22px]"
        >
          {selectedFeature.metadata.description}
        </p>
      )}

      <form
        onSubmit={handleSubmit}
        role="search"
        className="fixed top-3 left-4 z-40 w-[min(18rem,calc(100vw-2rem))]"
      >
        <div className="wet-glass-bar flex h-9 items-center gap-2 rounded-full px-3 text-white transition-shadow focus-within:ring-2 focus-within:ring-white/40">
          {searching ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin text-white/80" aria-hidden />
          ) : (
            <Search className="size-3.5 shrink-0 text-white/75" aria-hidden />
          )}
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search…"
            aria-label="Search features"
            autoComplete="off"
            spellCheck={false}
            className="w-full min-w-0 bg-transparent p-0 text-sm font-medium leading-none tracking-[-0.01em] text-white placeholder:text-white/60 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="grid size-6 shrink-0 place-items-center rounded-full text-white/55 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </form>

      {leftImages.length > 0 && (
        <div
          aria-label="Selected images left"
          className="pointer-events-none fixed top-16 bottom-28 left-3 z-30 flex flex-col items-start justify-center gap-2.5 sm:left-4"
        >
          {leftImages.map((image) => (
            <div
              key={image.id}
              className="pointer-events-auto relative w-fit max-w-[min(9rem,28vw)] shrink-0 overflow-hidden rounded-2xl shadow-[0_10px_28px_rgba(0,0,0,0.3)] sm:max-w-[10.5rem]"
            >
              <img
                src={image.url}
                alt={image.file.name}
                className="block h-auto w-auto max-w-full max-h-[min(7.75rem,calc((100svh-13.5rem)/5))] sm:max-h-[min(8.5rem,calc((100svh-14rem)/5))]"
              />
              <button
                type="button"
                onClick={() => handleRemoveImage(image.id)}
                aria-label={`Remove ${image.file.name}`}
                className="absolute top-1.5 right-1.5 grid size-6 cursor-pointer place-items-center rounded-full bg-black/70 text-white backdrop-blur-sm transition-colors hover:bg-black"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {rightImages.length > 0 && (
        <div
          aria-label="Selected images right"
          className="pointer-events-none fixed top-16 bottom-28 right-3 z-30 flex flex-col items-end justify-center gap-2.5 sm:right-4"
        >
          {rightImages.map((image) => (
            <div
              key={image.id}
              className="pointer-events-auto relative w-fit max-w-[min(9rem,28vw)] shrink-0 overflow-hidden rounded-2xl shadow-[0_10px_28px_rgba(0,0,0,0.3)] sm:max-w-[10.5rem]"
            >
              <img
                src={image.url}
                alt={image.file.name}
                className="block h-auto w-auto max-w-full max-h-[min(7.75rem,calc((100svh-13.5rem)/5))] sm:max-h-[min(8.5rem,calc((100svh-14rem)/5))]"
              />
              <button
                type="button"
                onClick={() => handleRemoveImage(image.id)}
                aria-label={`Remove ${image.file.name}`}
                className="absolute top-1.5 right-1.5 grid size-6 cursor-pointer place-items-center rounded-full bg-black/70 text-white backdrop-blur-sm transition-colors hover:bg-black"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFilesSelected}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      <NativeCamera
        open={cameraOpen}
        remainingSlots={MAX_IMAGES - images.length}
        onCapture={handleCameraCapture}
        onClose={() => setCameraOpen(false)}
      />

      <ActivityViewport
        position="bottom-center"
        layout="single"
        className="bottom-[7rem] [--activity-width:min(26rem,calc(100vw-2rem))]"
      />

      <div className="fixed bottom-2.5 left-1/2 z-40 flex -translate-x-1/2 items-end gap-3.5">
        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          disabled={images.length >= MAX_IMAGES}
          aria-label="Open camera"
          className="wet-glass-bar grid size-22 shrink-0 cursor-pointer place-items-center rounded-[24px] text-white transition-transform active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <Camera className="size-10" aria-hidden />
        </button>

        <button
          type="button"
          onClick={() => void handleGenerate()}
          disabled={!clickedId || generating}
          className="wet-glass-bar flex h-11 w-[min(11rem,calc(50vw-1rem))] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full px-5 text-sm font-medium tracking-[-0.01em] text-white transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          {generating && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {generating ? 'Generating…' : 'Generate'}
        </button>

        <button
          type="button"
          onClick={() => uploadInputRef.current?.click()}
          disabled={images.length >= MAX_IMAGES}
          aria-label="Upload images"
          className="wet-glass-bar grid size-22 shrink-0 cursor-pointer place-items-center rounded-[24px] text-white transition-transform active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <ImagePlus className="size-10" aria-hidden />
        </button>
      </div>
    </main>
  );
}
