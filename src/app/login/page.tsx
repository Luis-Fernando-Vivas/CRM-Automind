"use client";

import { motion } from "framer-motion";
import { ArrowRight, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Logo } from "@/components/app/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { motionEnter } from "@/lib/motion";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setError(body.error ?? `No se pudo iniciar sesión (error ${res.status} del servidor). Revisa /api/health`);
      setLoading(false);
      return;
    }
    const next = params.get("next");
    router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/leads");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-[13px] text-fg-muted">Email</label>
        <Input id="email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@automind.ca" className="h-9" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-[13px] text-fg-muted">Contraseña</label>
        <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-9" />
      </div>
      {error && (
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">
          {error}
        </motion.p>
      )}
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading || !email || !password}>
        {loading ? <Loader2 className="animate-spin" /> : <>Entrar <ArrowRight /></>}
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={motionEnter} className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <Logo size={24} />
          <span className="text-[16px] font-medium">Automind</span>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-md">
          <h1 className="text-[20px] font-medium">Iniciar sesión</h1>
          <p className="mb-6 mt-1 text-[14px] text-fg-muted">CRM de prospección de negocios en Canadá y otros países</p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </motion.div>
    </div>
  );
}
