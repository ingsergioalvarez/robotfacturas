import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { getResumen } from '../services/api.js';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { DollarSign, FileText, AlertTriangle, CheckCircle, Loader2 } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader.jsx';

const STATUS_COLORS = {
  recibida: '#94a3b8',
  validada: '#3b82f6',
  con_alerta: '#f97316',
  vobo_pendiente: '#eab308',
  vobo_aprobada: '#14b8a6',
  programada: '#6366f1',
  pagada: '#22c55e',
  rechazada: '#ef4444',
  cancelada: '#cbd5e1',
};

function StatCard({ icon: Icon, label, value, sub, iconClass }) {
  return (
    <div className="stat-card">
      <div>
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
        {sub && <p className="mt-0.5 text-xs text-slate-400">{sub}</p>}
      </div>
      <div className={iconClass}>
        <Icon size={22} className="text-white" />
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { data, isLoading, isError } = useQuery({ queryKey: ['resumen'], queryFn: getResumen });

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center gap-2 text-slate-400">
        <Loader2 size={24} className="animate-spin" />
        Cargando dashboard…
      </div>
    );
  }

  if (isError) {
    return (
      <div className="card p-8 text-center text-rose-600">
        No se pudo cargar el resumen. Verifica que el backend esté en ejecución.
      </div>
    );
  }

  const byStatus = data?.byStatus || [];
  const pendiente = Number(data?.pendiente ?? 0);
  const total = byStatus.reduce((s, r) => s + Number(r.count), 0);
  const alertas = byStatus.find((r) => r.status === 'con_alerta')?.count ?? 0;
  const pagadas = byStatus.find((r) => r.status === 'pagada')?.count ?? 0;

  const chartData = byStatus.map((r) => ({
    name: r.status.replace(/_/g, ' '),
    facturas: Number(r.count),
    fill: STATUS_COLORS[r.status] || '#94a3b8',
  }));

  const fmt = (n) =>
    Number(n).toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 0 });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resumen general"
        subtitle="Vista consolidada de facturas y pagos a proveedores"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={FileText} label="Total facturas" value={total} iconClass="stat-icon bg-blue-500" />
        <StatCard
          icon={DollarSign}
          label="Monto pendiente"
          value={fmt(pendiente)}
          sub="recibidas + en proceso"
          iconClass="stat-icon bg-indigo-500"
        />
        <StatCard
          icon={AlertTriangle}
          label="Con alertas"
          value={alertas}
          sub="requieren revisión"
          iconClass="stat-icon bg-orange-500"
        />
        <StatCard
          icon={CheckCircle}
          label="Pagadas (mes)"
          value={pagadas}
          iconClass="stat-icon bg-emerald-500"
        />
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="font-semibold text-slate-800">Facturas por status</h2>
        </div>
        <div className="card-body pt-2">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}
                  formatter={(v) => [`${v} facturas`, '']}
                />
                <Bar dataKey="facturas" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {chartData.map((entry, i) => (
                    <Cell key={i} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-12 text-center text-sm text-slate-400">Sin datos para mostrar</p>
          )}
        </div>
      </div>

      {data?.topProveedores?.length > 0 && (
        <div className="card overflow-hidden">
          <div className="card-header">
            <h2 className="font-semibold text-slate-800">Top proveedores (mes actual)</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Proveedor</th>
                  <th>RFC</th>
                  <th className="text-right">Facturas</th>
                  <th className="text-right">Monto</th>
                </tr>
              </thead>
              <tbody>
                {data.topProveedores.map((p, i) => (
                  <tr key={i}>
                    <td className="font-medium text-slate-800">{p.nombre_emisor || '—'}</td>
                    <td className="font-mono text-xs text-slate-500">{p.rfc_emisor}</td>
                    <td className="text-right">{p.count}</td>
                    <td className="text-right font-semibold text-slate-800">{fmt(p.monto)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
