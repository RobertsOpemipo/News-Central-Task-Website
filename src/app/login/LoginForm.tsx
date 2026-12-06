"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { demoLogin, login } from "@/app/actions/auth";
import { Radio, Lock, Mail, Loader2, ArrowRight, Sparkles } from "lucide-react";
import type { DemoAccountRole } from "@/lib/demo";

export interface DemoOption {
  role: DemoAccountRole;
  name: string;
  label: string;
  blurb: string;
}

interface LoginFormProps {
  demoOptions: DemoOption[];
  notice?: string | null;
}

export function LoginForm({ demoOptions, notice }: LoginFormProps) {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [pendingDemo, setPendingDemo] = useState<DemoAccountRole | null>(null);

  const handleDemo = (role: DemoAccountRole) => {
    setErrorMsg(null);
    setPendingDemo(role);
    startTransition(async () => {
      const res = await demoLogin(role);
      if (res && !res.success) {
        setErrorMsg(res.message);
      }
      setPendingDemo(null);
    });
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const res = await login(formData);
      if (res && !res.success) {
        setErrorMsg(res.message);
      }
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 antialiased">
      <div className="w-full max-w-sm space-y-6">
        {/* Brand */}
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-2xl bg-blue-600 text-white flex items-center justify-center mx-auto shadow-sm">
            <Radio className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Sign in to TaskDeck
          </h1>
          <p className="text-xs text-slate-500 font-mono">
            Newsroom Terminal & Telecast Access
          </p>
        </div>

        {/* Card Form */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs space-y-4">
          {notice && !errorMsg && (
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl">
              {errorMsg}
            </div>
          )}

          {demoOptions.length > 0 && (
            <div className="space-y-2 pb-4 border-b border-slate-100">
              <p className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                Exploring the project? Try a demo role in one click.
              </p>
              <div className="grid gap-2">
                {demoOptions.map((option) => (
                  <button
                    key={option.role}
                    type="button"
                    disabled={isPending}
                    onClick={() => handleDemo(option.role)}
                    className="w-full text-left p-2.5 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/50 transition-colors disabled:opacity-50 flex items-center justify-between gap-3"
                  >
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-slate-900">
                        {option.label} <span className="font-normal text-slate-500">· {option.name}</span>
                      </span>
                      <span className="block text-[11px] text-slate-500 truncate">{option.blurb}</span>
                    </span>
                    {pendingDemo === option.role ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400 font-mono">Demo data resets nightly.</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="login-email" className="text-xs font-medium text-slate-700 block mb-1">
                Newsroom Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="reporter@newshour.internal"
                  className="w-full text-xs rounded-xl border border-slate-200 pl-9 p-2.5 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="text-xs font-medium text-slate-700 block mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  className="w-full text-xs rounded-xl border border-slate-200 pl-9 p-2.5 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors disabled:opacity-50 mt-2"
            >
              {isPending && !pendingDemo ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>Authenticate Terminal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Register link */}
        <p className="text-center text-xs text-slate-500">
          New correspondent?{" "}
          <Link href="/register" className="text-blue-600 hover:underline font-medium">
            Register station credentials
          </Link>
        </p>
      </div>
    </div>
  );
}