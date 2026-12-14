'use client';
import { createContext, useContext, useState, ReactNode, useCallback } from 'react';

const Ctx = createContext<(msg: string, type?: 'ok' | 'err') => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; type: string; id: number } | null>(null);
  const show = useCallback((msg: string, type: 'ok' | 'err' = 'ok') => {
    const id = Date.now(); setT({ msg, type, id });
    setTimeout(() => setT((c) => (c?.id === id ? null : c)), 2800);
  }, []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {t && (
        <div key={t.id} className={`fixed bottom-28 md:bottom-6 left-1/2 z-[100] flex animate-toast items-center gap-3 rounded-full px-6 py-3 text-sm font-medium text-white shadow-2xl ${t.type === 'err' ? 'bg-red-600' : 'bg-neutral-900'}`}>
          <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${t.type === 'err' ? 'bg-white/20' : 'bg-brand-accent'}`}>{t.type === 'err' ? '!' : '✓'}</span>
          {t.msg}
        </div>
      )}
    </Ctx.Provider>
  );
}
export const useToast = () => useContext(Ctx);
