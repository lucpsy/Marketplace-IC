"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { ColdStartNotice } from "@/components/Skeleton";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, authResolved } = useStore();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!authResolved) return;
    if (!user) {
      const target = pathname || "/admin/loja";
      router.replace(`/login?redirect=${encodeURIComponent(target)}`);
      return;
    }
    if (user.role !== "admin") {
      router.replace("/");
    }
  }, [authResolved, user, router, pathname]);

  if (!authResolved) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-16">
        <div className="flex flex-col items-center justify-center gap-4 py-12">
          <div className="size-8 animate-spin rounded-full border-2 border-line border-t-cyan" />
          <p className="font-mono text-xs text-muted">
            Verificando permissões de acesso...
          </p>
          <ColdStartNotice loading={!authResolved} />
        </div>
      </section>
    );
  }

  if (!user || user.role !== "admin") {
    return null;
  }

  return <>{children}</>;
}
