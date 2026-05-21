import React, { useState, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { cargarReconciliacion } from '../services/api.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import { useToast } from '../components/ui/Toast.jsx';
import { Upload, CheckCircle, AlertTriangle, FileText, Loader2 } from 'lucide-react';
import clsx from 'clsx';

export default function Reconciliacion() {
  const inputRef = useRef();
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState(null);
  const [fileError, setFileError] = useState(null);
  const { showToast } = useToast();

  const { mutate, isPending, error } = useMutation({
    mutationFn: cargarReconciliacion,
    onSuccess: (data) => {
      setResult(data);
      setFileError(null);
      showToast('Conciliación completada', 'success');
    },
    onError: (err) => showToast(String(err), 'error'),
  });

  const handleFile = (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['xlsx', 'xls', 'csv'].includes(ext)) {
      setFileError('Solo se aceptan archivos Excel (.xlsx, .xls) o CSV.');
      return;
    }
    setFileError(null);
    setResult(null);
    mutate(file);
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files[0]);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Conciliación One Facture"
        subtitle="Carga el reporte exportado para actualizar estatus en la base de datos"
      />

      <div className="card">
        <div className="card-body space-y-5">
          <p className="text-sm leading-relaxed text-slate-600">
            Carga el reporte Excel o CSV exportado de <strong className="text-slate-800">One Facture</strong>.
            El sistema identificará cada factura por UUID y actualizará el status automáticamente.
          </p>

          <div
            className={clsx(
              'cursor-pointer rounded-2xl border-2 border-dashed p-12 text-center transition-all',
              dragging
                ? 'border-brand-400 bg-brand-50'
                : 'border-slate-200 hover:border-brand-300 hover:bg-slate-50/80',
            )}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
          >
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-500">
              <Upload size={28} />
            </div>
            <p className="font-semibold text-slate-700">Arrastra el archivo aquí</p>
            <p className="mt-1 text-sm text-slate-400">o haz clic para seleccionarlo</p>
            <p className="mt-2 text-xs text-slate-400">.xlsx · .xls · .csv</p>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => handleFile(e.target.files[0])}
            />
          </div>

          {fileError && (
            <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-100">
              <AlertTriangle size={16} />
              {fileError}
            </div>
          )}

          {isPending && (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500">
              <Loader2 size={18} className="animate-spin" />
              Procesando conciliación…
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-100">
              <AlertTriangle size={16} />
              {String(error)}
            </div>
          )}

          {result && (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5">
              <div className="flex items-center gap-2 font-semibold text-emerald-800">
                <CheckCircle size={20} />
                Conciliación completada
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  ['Total en reporte', result.total],
                  ['Conciliadas', result.conciliadas],
                  ['No encontradas en DB', result.no_en_db],
                  ['Diferencias de monto', result.diferencias],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-emerald-100 bg-white p-4">
                    <p className="text-xs text-slate-500">{k}</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">{v}</p>
                  </div>
                ))}
              </div>
              {result.no_en_db > 0 && (
                <p className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-100">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  {result.no_en_db} UUIDs del reporte no existen en la base de datos. Verifica el período del reporte.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="flex items-center gap-2 font-semibold text-slate-800">
            <FileText size={18} />
            Columnas esperadas
          </h2>
        </div>
        <div className="card-body space-y-3 text-sm">
          {[
            ['UUID / Folio Fiscal', 'Identificador único del CFDI (obligatorio)'],
            ['Estatus / Status', 'Estado: Pagado, Programado, Cancelado, etc.'],
            ['Total / Importe Total', 'Monto total del comprobante'],
            ['Referencia / No. Pago', 'Número de referencia del pago (opcional)'],
          ].map(([col, desc]) => (
            <div key={col} className="flex flex-col gap-1 sm:flex-row sm:gap-3">
              <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-medium text-slate-700">
                {col}
              </span>
              <span className="text-slate-500">{desc}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
