import React from 'react';
import clsx from 'clsx';

const CONFIG = {
  recibida: { label: 'Recibida', color: 'bg-slate-100 text-slate-700 ring-slate-200' },
  validada: { label: 'Validada', color: 'bg-blue-50 text-blue-700 ring-blue-100' },
  con_alerta: { label: 'Con alerta', color: 'bg-orange-50 text-orange-700 ring-orange-100' },
  vobo_pendiente: { label: 'VoBo pendiente', color: 'bg-amber-50 text-amber-800 ring-amber-100' },
  vobo_aprobada: { label: 'VoBo aprobado', color: 'bg-teal-50 text-teal-700 ring-teal-100' },
  programada: { label: 'Programada', color: 'bg-indigo-50 text-indigo-700 ring-indigo-100' },
  pagada: { label: 'Pagada', color: 'bg-emerald-50 text-emerald-700 ring-emerald-100' },
  rechazada: { label: 'Rechazada', color: 'bg-rose-50 text-rose-700 ring-rose-100' },
  cancelada: { label: 'Cancelada', color: 'bg-slate-100 text-slate-400 line-through ring-slate-200' },
  vigente: { label: 'Vigente SAT', color: 'bg-emerald-50 text-emerald-700 ring-emerald-100' },
  cancelado: { label: 'Cancelado SAT', color: 'bg-rose-50 text-rose-700 ring-rose-100' },
  no_encontrado: { label: 'No en SAT', color: 'bg-orange-50 text-orange-700 ring-orange-100' },
  sin_validar: { label: 'Sin validar SAT', color: 'bg-slate-100 text-slate-500 ring-slate-200' },
};

export default function StatusBadge({ status, className }) {
  const cfg = CONFIG[status] || { label: status?.replace(/_/g, ' ') || '—', color: 'bg-slate-100 text-slate-600 ring-slate-200' };
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset whitespace-nowrap',
        cfg.color,
        className,
      )}
    >
      {cfg.label}
    </span>
  );
}
