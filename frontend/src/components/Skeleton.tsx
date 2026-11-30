"use client";

import { useEffect, useState } from "react";

export function SkeletonBox({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-panel-2 ${className}`}
    />
  );
}

/**
 * Exibe um aviso discreto apenas quando o carregamento ultrapassa `delayMs`
 * (ex.: cold start de ~30-50s no plano gratuito do Render).
 */
export function ColdStartNotice({
  loading,
  delayMs = 4500,
}: {
  loading: boolean;
  delayMs?: number;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!loading) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [loading, delayMs]);

  if (!loading || !visible) return null;

  return (
    <div
      role="status"
      className="mt-6 flex items-center gap-3 rounded-2xl border border-cyan/30 bg-cyan/5 px-4 py-3 text-xs text-muted"
    >
      <span className="size-2 shrink-0 animate-ping rounded-full bg-cyan" />
      <span>
        Conectando ao servidor — o primeiro acesso após inatividade pode levar
        alguns segundos.
      </span>
    </div>
  );
}

export function ProductGridSkeleton({
  count = 6,
  aspect = "square",
}: {
  count?: number;
  aspect?: "square" | "video";
}) {
  return (
    <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex flex-col overflow-hidden rounded-xl border border-line bg-panel"
        >
          <div
            className={`w-full animate-pulse bg-panel-2 ${
              aspect === "video" ? "aspect-video" : "aspect-square"
            }`}
          />
          <div className="flex flex-1 flex-col gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <SkeletonBox className="h-5 w-2/3" />
              <SkeletonBox className="h-5 w-16" />
            </div>
            <SkeletonBox className="h-3.5 w-1/2" />
            <div className="mt-auto pt-2">
              <SkeletonBox className="h-9 w-full rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function StatGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-line bg-panel p-4">
          <SkeletonBox className="h-3 w-20" />
          <SkeletonBox className="mt-3 h-7 w-28" />
        </div>
      ))}
    </div>
  );
}

export function TableRowsSkeleton({
  rows = 5,
  cols = 6,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r} className="border-b border-line/60 bg-panel/40 last:border-0">
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c} className="px-4 py-3.5">
              <SkeletonBox
                className={`h-4 ${
                  c === 0
                    ? "w-20"
                    : c === cols - 1
                      ? "ml-auto w-16"
                      : c % 2 === 0
                        ? "w-40"
                        : "w-24"
                }`}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function OrderCardsSkeleton({ count = 2 }: { count?: number }) {
  return (
    <div className="mt-10 space-y-6">
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="space-y-2">
          <SkeletonBox className="h-6 w-44" />
          <SkeletonBox className="h-3.5 w-56" />
        </div>
        <SkeletonBox className="h-4 w-16" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="space-y-4 rounded-2xl border border-line bg-panel p-5"
          >
            <div className="flex items-center justify-between">
              <SkeletonBox className="h-5 w-24" />
              <SkeletonBox className="h-5 w-28 rounded-full" />
            </div>
            <SkeletonBox className="h-10 w-full rounded-xl" />
            <div className="space-y-2 pt-1">
              <SkeletonBox className="h-4 w-3/4" />
              <SkeletonBox className="h-4 w-1/2" />
            </div>
            <div className="flex items-center justify-between border-t border-line pt-3">
              <SkeletonBox className="h-8 w-32 rounded-lg" />
              <SkeletonBox className="h-5 w-20" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListCardsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="mt-8 space-y-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-line bg-panel p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2.5">
              <SkeletonBox className="h-6 w-48" />
              <SkeletonBox className="h-4 w-64" />
            </div>
            <div className="flex gap-2">
              <SkeletonBox className="h-8 w-24 rounded-xl" />
              <SkeletonBox className="h-8 w-24 rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
