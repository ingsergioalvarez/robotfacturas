import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, FileText, Users, CheckSquare,
  RefreshCw, Play, Menu, X, Zap,
} from 'lucide-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { triggerPipeline, getVobosPendientes } from '../services/api.js';
import { ToastProvider, useToast } from './ui/Toast.jsx';
import clsx from 'clsx';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/facturas', label: 'Facturas', icon: FileText },
  { to: '/proveedores', label: 'Proveedores', icon: Users },
  { to: '/vobo', label: 'VoBo', icon: CheckSquare, badge: true },
  { to: '/reconciliacion', label: 'Conciliación', icon: RefreshCw },
];

const PAGE_TITLES = {
  '/': 'Dashboard',
  '/facturas': 'Facturas',
  '/proveedores': 'Proveedores',
  '/vobo': 'VoBo',
  '/reconciliacion': 'Conciliación',
};

function LayoutShell({ children }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { showToast } = useToast();

  const { data: vobos } = useQuery({
    queryKey: ['vobo-pendientes'],
    queryFn: getVobosPendientes,
    refetchInterval: 60_000,
  });
  const pendientes = vobos?.length ?? 0;

  const { mutate: runPipeline, isPending } = useMutation({
    mutationFn: triggerPipeline,
    onSuccess: () => showToast('Pipeline iniciado — revisando correos', 'success'),
    onError: (err) => showToast(String(err), 'error'),
  });

  const pageTitle = PAGE_TITLES[location.pathname] || 'Robot Pago';

  return (
    <div className="flex min-h-screen bg-surface">
      {/* Sidebar */}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-50 flex w-[270px] flex-col bg-gradient-to-b from-brand-700 via-brand-600 to-brand-800 text-white shadow-sidebar transition-transform duration-200 md:static md:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
            <Zap size={20} className="text-amber-300" />
          </div>
          <div>
            <p className="font-bold leading-tight">Robot Pago</p>
            <p className="text-xs text-white/60">Proveedores MX</p>
          </div>
          <button type="button" className="ml-auto md:hidden" onClick={() => setOpen(false)} aria-label="Cerrar menú">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV.map(({ to, label, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-white/20 text-white shadow-sm'
                    : 'text-white/75 hover:bg-white/10 hover:text-white',
                )
              }
            >
              <Icon size={18} strokeWidth={2} />
              <span className="flex-1">{label}</span>
              {badge && pendientes > 0 && (
                <span className="min-w-[22px] rounded-full bg-rose-500 px-2 py-0.5 text-center text-xs font-bold text-white">
                  {pendientes}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <button
            type="button"
            onClick={() => runPipeline()}
            disabled={isPending}
            className="btn-success w-full shadow-md"
          >
            <Play size={16} />
            {isPending ? 'Procesando…' : 'Procesar correos'}
          </button>
        </div>
      </aside>

      {open && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm md:hidden"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}

      {/* Contenido principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-4 border-b border-slate-200/80 bg-white/90 px-4 py-3.5 backdrop-blur-md md:px-8">
          <button
            type="button"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
            onClick={() => setOpen(true)}
            aria-label="Abrir menú"
          >
            <Menu size={22} />
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-brand-500 hidden sm:block">
              Robot Pago Proveedores
            </p>
            <h2 className="truncate text-lg font-bold text-slate-900">{pageTitle}</h2>
          </div>
          {pendientes > 0 && location.pathname !== '/vobo' && (
            <NavLink
              to="/vobo"
              className="hidden sm:flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 border border-amber-200 hover:bg-amber-100"
            >
              <CheckSquare size={14} />
              {pendientes} VoBo{pendientes !== 1 ? 's' : ''} pendiente{pendientes !== 1 ? 's' : ''}
            </NavLink>
          )}
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}

export default function Layout({ children }) {
  return (
    <ToastProvider>
      <LayoutShell>{children}</LayoutShell>
    </ToastProvider>
  );
}
