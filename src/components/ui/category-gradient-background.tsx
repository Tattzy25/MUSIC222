import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerFeature } from '../song';
import { pickHappyTriplet, type ColorTriplet } from '../../lib/colors';

type CategoryPalette = {
  category: string;
  colors: ColorTriplet;
};

type Props = {
  features: PlayerFeature[];
  className?: string;
  cycleMs?: number;
};

function buildCategoryPalettes(features: PlayerFeature[]): CategoryPalette[] {
  const byCategory = new Map<string, string[]>();

  for (const feature of features) {
    const rawColors = feature.metadata?.shaderColors;
    if (!Array.isArray(rawColors) || rawColors.length === 0) continue;
    const category = feature.metadata?.category?.trim() || 'All';
    const existing = byCategory.get(category) ?? [];
    for (const color of rawColors) {
      if (typeof color === 'string' && color.trim()) {
        existing.push(color.trim());
      }
    }
    byCategory.set(category, existing);
  }

  const palettes: CategoryPalette[] = [];
  let idx = 0;
  for (const [category, colors] of byCategory.entries()) {
    palettes.push({
      category,
      colors: pickHappyTriplet(colors, idx++),
    });
  }

  if (palettes.length === 0) {
    palettes.push({
      category: 'Sunny',
      colors: pickHappyTriplet(undefined, 0),
    });
  }

  return palettes;
}

function GradientLayer({ palette, visible }: { palette: CategoryPalette | null; visible: boolean }) {
  if (!palette) return null;
  const [c0, c1, c2] = palette.colors;

  return (
    <div
      style={{
        opacity: visible ? 1 : 0,
        background: `linear-gradient(135deg, ${c0}33 0%, ${c1}44 50%, ${c2}38 100%)`,
      }}
      className="pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-[1600ms] ease-in-out"
    >
      <div
        className="roast-orb roast-orb-a"
        style={{ background: `radial-gradient(circle, ${c0} 0%, transparent 66%)` }}
      />
      <div
        className="roast-orb roast-orb-b"
        style={{ background: `radial-gradient(circle, ${c1} 0%, transparent 66%)` }}
      />
      <div
        className="roast-orb roast-orb-c"
        style={{ background: `radial-gradient(circle, ${c2} 0%, transparent 66%)` }}
      />
    </div>
  );
}

export function CategoryGradientBackground({
  features,
  className = '',
  cycleMs = 6500,
}: Props) {
  const palettes = useMemo(() => buildCategoryPalettes(features), [features]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [layers, setLayers] = useState<[CategoryPalette | null, CategoryPalette | null]>([
    null,
    null,
  ]);
  const [frontLayer, setFrontLayer] = useState<0 | 1>(0);
  const frontLayerRef = useRef<0 | 1>(0);
  const lastKeyRef = useRef('');

  useEffect(() => {
    setActiveIndex(0);
  }, [palettes.length, palettes[0]?.category]);

  useEffect(() => {
    if (palettes.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % palettes.length);
    }, cycleMs);
    return () => window.clearInterval(timer);
  }, [palettes, cycleMs]);

  useEffect(() => {
    const next = palettes[activeIndex % Math.max(1, palettes.length)] ?? null;
    if (!next) return;
    const key = `${next.category}:${next.colors.join(',')}`;
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;

    const targetLayer: 0 | 1 = frontLayerRef.current === 0 ? 1 : 0;
    frontLayerRef.current = targetLayer;
    setLayers((prev) => (targetLayer === 0 ? [next, prev[1]] : [prev[0], next]));
    setFrontLayer(targetLayer);
  }, [palettes, activeIndex]);

  return (
    <div
      aria-hidden="true"
      className={`roast-gradient-bg pointer-events-none fixed inset-0 z-0 overflow-hidden ${className}`}
    >
      <GradientLayer palette={layers[0]} visible={frontLayer === 0} />
      <GradientLayer palette={layers[1]} visible={frontLayer === 1} />
    </div>
  );
}
