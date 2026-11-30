"use client"
import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  effectivePrice,
  productImages,
  supplierName,
  type Product,
  type Promotion,
} from "@/lib/data"
import { PriceTag } from "./Shared"
import { ProductGallery } from "./ProductGallery"
import { useStore } from "@/lib/store"
import { useCountdown } from "./OfferDeadline"

export function ProductCard({
  product,
  promotions,
  onAdd,
}: {
  product: Product
  promotions: Promotion[]
  onAdd: (p: Product) => void
}) {
  const router = useRouter()
  const { offerDeadline, suppliers, user } = useStore()
  const { ended: offerEnded } = useCountdown(offerDeadline)
  const price = effectivePrice(product, promotions)
  const photos = productImages(product)
  const [open, setOpen] = useState(false)
  const outOfStock = (product.stock ?? 0) <= 0
  const unavailable = outOfStock || offerEnded

  return (
    <>
      <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-panel transition-colors hover:border-muted">
        <button
          onClick={() => setOpen(true)}
          className="relative aspect-square overflow-hidden bg-panel-2 text-left"
          aria-label={`Ver fotos de ${product.name}`}
        >
          <img
            src={product.image}
            alt={product.name}
            className={`size-full object-cover transition-transform duration-500 group-hover:scale-105 ${
              outOfStock ? "opacity-55 grayscale-[35%]" : ""
            }`}
          />
          {photos.length > 1 && (
            <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-ink/80 px-2 py-0.5 font-mono text-[10px] text-fg backdrop-blur">
              <PhotoIcon />
              {photos.length}
            </span>
          )}
          {outOfStock ? (
            <span className="absolute left-2 top-2 rounded-full border border-red-400/50 bg-ink/85 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-red-400 backdrop-blur">
              Esgotado
            </span>
          ) : price.promo ? (
            <span className="absolute left-2 top-2 rounded-full bg-cyan px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
              −{price.promo.discountPct}% · {price.promo.title}
            </span>
          ) : (
            product.badge && (
              <span className="absolute left-2 top-2 rounded-full bg-ink/80 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-cyan backdrop-blur">
                {product.badge}
              </span>
            )
          )}
        </button>
        <div className="flex flex-1 flex-col p-3">
          <div className="flex items-start justify-between gap-2">
            <button
              onClick={() => setOpen(true)}
              className="line-clamp-2 text-left font-display text-sm font-bold leading-snug tracking-tight transition-colors hover:text-cyan sm:text-base"
            >
              {product.name}
            </button>
            <div className="shrink-0 text-sm">
              <PriceTag price={price} />
            </div>
          </div>
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
            {product.blurb}
          </p>
          <div className="mt-auto flex items-center justify-between gap-2 pt-3">
            <span className="truncate label text-[10px] text-muted">
              {supplierName(product.supplierId, suppliers)}
            </span>
            <button
              onClick={() => {
                if (unavailable) return
                if (!user) {
                  router.push("/login")
                  return
                }
                onAdd(product)
              }}
              disabled={unavailable}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                unavailable
                  ? "cursor-not-allowed border border-line bg-panel-2 text-muted"
                  : !user
                    ? "border border-cyan/40 bg-cyan/10 text-cyan hover:bg-cyan/20"
                    : "bg-cyan text-ink hover:bg-[#5cebf5]"
              }`}
            >
              {outOfStock
                ? "Esgotado"
                : offerEnded
                  ? "Prazo encerrado"
                  : !user
                    ? "Entrar"
                    : "Adicionar"}
            </button>
          </div>
        </div>
      </article>

      {open && (
        <ProductGallery
          product={product}
          promotions={promotions}
          onAdd={onAdd}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function PhotoIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.6-3.6a2 2 0 0 0-2.8 0L6 20" />
    </svg>
  )
}
