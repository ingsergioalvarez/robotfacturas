import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { getFacturas, getFactura, patchFacturaStatus } from '../services/api.js';
import StatusBadge from '../components/StatusBadge.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import { Search, ChevronRight, AlertTriangle, X, Loader2 } from 'lucide-react';

const STATUSES = ['', 'recibida', 'validada', 'con_alerta', 'vobo_pendiente', 'vobo_aprobada', 'programada', 'pagada', 'rechazada', 'cancelada'];

function FacturaDetail({ id, onClose }) {
  const { data, isLoading } = useQuery({ queryKey: ['factura', id], queryFn: () => getFactura(id) });
  const qc = useQueryClient();
  const { mutate: changeStatus } = useMutation({
    mutationFn: ({ status }) => patchFacturaStatus(id, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['factura', id] });
      qc.invalidateQueries({ queryKey: ['facturas'] });
    },
  });

  if (isLoading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm">
        <Loader2 className="animate-spin text-white" size={32} />
      </div>
    );
  }
  if (!data) return null;

  const fmt = (n) => Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-xl flex-col overflow-hidden bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-brand-600/20 bg-gradient-to-r from-brand-600 to-brand-500 px-5 py-4 text-white">
          <h2 className="font-semibold">Detalle de factura</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-white/10">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-lg font-bold text-slate-900">{data.nombre_emisor}</p>
              <p className="font-mono text-xs text-slate-500">{data.rfc_emisor}</p>
            </div>
            <StatusBadge status={data.status} />
          </div>

          <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-100">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">UUID / Folio fiscal</p>
            <p className="mt-1 break-all font-mono text-xs text-slate-800">{data.uuid}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[
              ['Fecha emisión', data.fecha_emision],
              ['Fecha timbrado', data.fecha_timbrado?.slice(0, 10)],
              ['Subtotal', `${data.moneda} ${fmt(data.subtotal)}`],
              ['IVA', `${data.moneda} ${fmt(data.iva_trasladado)}`],
              data.retencion_isr > 0 ? ['Ret. ISR', `${data.moneda} ${fmt(data.retencion_isr)}`] : null,
              data.retencion_iva > 0 ? ['Ret. IVA', `${data.moneda} ${fmt(data.retencion_iva)}`] : null,
              ['Total', `${data.moneda} ${fmt(data.total)}`],
              ['Método pago', data.metodo_pago],
            ]
              .filter(Boolean)
              .map(([k, v]) => (
                <div key={k} className="rounded-xl border border-slate-100 bg-white p-3">
                  <p className="text-xs text-slate-500">{k}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-800">{v || '—'}</p>
                </div>
              ))}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Validación SAT</p>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={data.sat_status} />
              {data.retencion_valida === false && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-medium text-orange-700 ring-1 ring-orange-100">
                  <AlertTriangle size={12} /> Retención incorrecta
                </span>
              )}
            </div>
            {data.retencion_alerta && (
              <p className="mt-2 rounded-xl bg-orange-50 p-3 text-xs text-orange-800 ring-1 ring-orange-100">
                {data.retencion_alerta}
              </p>
            )}
          </div>

          {data.anomalias?.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Anomalías ({data.anomalias.length})
              </p>
              <div className="space-y-2">
                {data.anomalias.map((a, i) => (
                  <div
                    key={i}
                    className={`rounded-xl border-l-4 p-3 text-xs ${
                      a.severidad === 'critica'
                        ? 'border-rose-400 bg-rose-50 text-rose-800'
                        : a.severidad === 'alerta'
                          ? 'border-orange-400 bg-orange-50 text-orange-800'
                          : 'border-sky-300 bg-sky-50 text-sky-800'
                    }`}
                  >
                    <span className="font-bold uppercase">{a.tipo.replace(/_/g, ' ')}</span>: {a.descripcion}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Cambiar status
            </label>
            <select
              value={data.status}
              onChange={(e) => changeStatus({ status: e.target.value })}
              className="select"
            >
              {STATUSES.filter(Boolean).map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Facturas() {
  const [filters, setFilters] = useState({ status: '', rfc: '', page: 1 });
  const [selectedId, setSelectedId] = useState(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['facturas', filters],
    queryFn: () => getFacturas(filters),
    placeholderData: keepPreviousData,
  });

  const fmt = (n) => Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 });

  return (
    <div>
      <PageHeader
        title="Facturas"
        subtitle="Consulta, filtra y revisa el detalle de cada CFDI"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                placeholder="Buscar RFC…"
                value={filters.rfc}
                onChange={(e) => setFilters((f) => ({ ...f, rfc: e.target.value, page: 1 }))}
                className="input w-44 pl-9"
              />
            </div>
            <select
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
              className="select w-auto min-w-[160px]"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s ? s.replace(/_/g, ' ') : 'Todos los status'}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <div className="card overflow-hidden">
        {isError && (
          <div className="border-b border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            Error al cargar facturas. ¿Está el backend activo?
          </div>
        )}
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Proveedor</th>
                <th>RFC</th>
                <th>Fecha</th>
                <th className="text-right">Total</th>
                <th className="text-center">Status</th>
                <th className="text-center">SAT</th>
                <th className="text-center">Alertas</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Loader2 className="mx-auto mb-2 animate-spin" size={24} />
                    Cargando…
                  </td>
                </tr>
              )}
              {!isLoading && !data?.data?.length && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    Sin resultados
                  </td>
                </tr>
              )}
              {data?.data?.map((f) => (
                <tr
                  key={f.id}
                  className="cursor-pointer"
                  onClick={() => setSelectedId(f.id)}
                >
                  <td className="max-w-[200px] truncate font-medium text-slate-800">{f.nombre_emisor || '—'}</td>
                  <td className="font-mono text-xs text-slate-500">{f.rfc_emisor}</td>
                  <td className="text-slate-600">{f.fecha_emision?.slice(0, 10)}</td>
                  <td className="text-right font-semibold text-slate-800">
                    {f.moneda} {fmt(f.total)}
                  </td>
                  <td className="text-center">
                    <StatusBadge status={f.status} />
                  </td>
                  <td className="text-center">
                    <StatusBadge status={f.sat_status} />
                  </td>
                  <td className="text-center">
                    {f.anomalias_count > 0 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-orange-600">
                        <AlertTriangle size={12} />
                        {f.anomalias_count}
                      </span>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>
                  <td className="text-slate-300">
                    <ChevronRight size={18} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data?.total > 50 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <span>{data.total} facturas totales</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={filters.page <= 1}
                onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                className="btn-secondary px-3 py-1.5"
              >
                Anterior
              </button>
              <span className="flex items-center px-3">Página {filters.page}</span>
              <button
                type="button"
                disabled={filters.page * 50 >= data.total}
                onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                className="btn-secondary px-3 py-1.5"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}
      </div>

      {selectedId && <FacturaDetail id={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
