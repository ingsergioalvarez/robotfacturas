import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getVobosPendientes, responderVobo } from '../services/api.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { useToast } from '../components/ui/Toast.jsx';
import { CheckCircle, XCircle, Clock, Loader2 } from 'lucide-react';

export default function VoBo() {
  const qc = useQueryClient();
  const { showToast } = useToast();
  const [processingToken, setProcessingToken] = useState(null);

  const { data = [], isLoading } = useQuery({
    queryKey: ['vobo-pendientes'],
    queryFn: getVobosPendientes,
    refetchInterval: 30_000,
  });

  const { mutate: responder } = useMutation({
    mutationFn: ({ token, decision, comentarios }) => responderVobo(token, decision, comentarios),
    onMutate: ({ token }) => setProcessingToken(token),
    onSuccess: (_, { decision }) => {
      showToast(decision === 'aprobada' ? 'VoBo aprobado' : 'VoBo rechazado', 'success');
      qc.invalidateQueries({ queryKey: ['vobo-pendientes'] });
    },
    onError: (err) => showToast(String(err), 'error'),
    onSettled: () => setProcessingToken(null),
  });

  const [comentarios, setComentarios] = useState({});
  const fmt = (n) => Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 });

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-slate-400">
        <Loader2 size={24} className="animate-spin" />
        Cargando VoBos…
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="VoBo pendientes"
        subtitle="Aprueba o rechaza facturas que requieren autorización"
        badge={
          data.length > 0 ? (
            <span className="rounded-full bg-rose-500 px-2.5 py-0.5 text-xs font-bold text-white">
              {data.length}
            </span>
          ) : null
        }
      />

      {!data.length ? (
        <EmptyState
          icon={CheckCircle}
          title="Sin VoBos pendientes"
          description="Todas las solicitudes de aprobación están al día."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.map((v) => {
            const busy = processingToken === v.token;
            return (
              <div key={v.id} className="card overflow-hidden">
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-slate-50/80 px-5 py-4">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-slate-900">{v.nombre_emisor}</p>
                    <p className="font-mono text-xs text-slate-500">{v.rfc_emisor}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xl font-bold text-slate-900">
                      {v.moneda} {fmt(v.total)}
                    </p>
                    <p className="mt-0.5 flex items-center justify-end gap-1 text-xs text-slate-400">
                      <Clock size={12} />
                      {v.fecha_envio?.slice(0, 16)}
                    </p>
                  </div>
                </div>

                <div className="space-y-4 p-5">
                  <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                      <p className="text-xs text-slate-500">Fecha emisión</p>
                      <p className="font-medium text-slate-800">{v.fecha_emision?.slice(0, 10)}</p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                      <p className="text-xs text-slate-500">UUID</p>
                      <p className="truncate font-mono text-xs text-slate-700">{v.uuid}</p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
                      <p className="text-xs text-slate-500">Aprobador</p>
                      <p className="truncate text-xs font-medium text-slate-800">{v.email_aprobador}</p>
                    </div>
                  </div>

                  <textarea
                    placeholder="Comentarios (opcional)…"
                    value={comentarios[v.token] || ''}
                    onChange={(e) => setComentarios((c) => ({ ...c, [v.token]: e.target.value }))}
                    rows={2}
                    className="input resize-none"
                  />

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      disabled={!!processingToken}
                      onClick={() =>
                        responder({
                          token: v.token,
                          decision: 'aprobada',
                          comentarios: comentarios[v.token] || '',
                        })
                      }
                      className="btn-success flex-1"
                    >
                      {busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />}
                      Aprobar
                    </button>
                    <button
                      type="button"
                      disabled={!!processingToken}
                      onClick={() =>
                        responder({
                          token: v.token,
                          decision: 'rechazada',
                          comentarios: comentarios[v.token] || '',
                        })
                      }
                      className="btn-danger flex-1"
                    >
                      {busy ? <Loader2 size={16} className="animate-spin" /> : <XCircle size={16} />}
                      Rechazar
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
