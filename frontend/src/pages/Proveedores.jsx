import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getProveedores, createProveedor, updateProveedor } from '../services/api.js';
import PageHeader from '../components/ui/PageHeader.jsx';
import { useToast } from '../components/ui/Toast.jsx';
import { Plus, X, Save, Users } from 'lucide-react';

const EMPTY = { rfc: '', nombre: '', email: '', area: '', email_aprobador: '', regimen_fiscal: '', notas: '' };

const REGIMENES = [
  { value: '', label: '— Seleccionar —' },
  { value: '601', label: '601 - General Ley Personas Morales' },
  { value: '603', label: '603 - Personas Morales sin fines lucrativos' },
  { value: '606', label: '606 - Arrendamiento' },
  { value: '612', label: '612 - Actividades Empresariales y Profesionales (PF)' },
  { value: '616', label: '616 - Sin obligaciones fiscales' },
  { value: '621', label: '621 - Incorporación Fiscal' },
  { value: '625', label: '625 - Plataformas Tecnológicas' },
  { value: '626', label: '626 - Régimen Simplificado de Confianza' },
];

function ProveedorForm({ initial, onClose }) {
  const [form, setForm] = useState(initial || EMPTY);
  const qc = useQueryClient();
  const { showToast } = useToast();
  const isEdit = !!initial?.id;

  const { mutate, isPending, error } = useMutation({
    mutationFn: isEdit ? (data) => updateProveedor(initial.id, data) : createProveedor,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['proveedores'] });
      showToast(isEdit ? 'Proveedor actualizado' : 'Proveedor creado', 'success');
      onClose();
    },
    onError: (err) => showToast(String(err), 'error'),
  });

  const field = (name, label, type = 'text', required = false) => (
    <div>
      <label className="mb-1 block text-xs font-semibold text-slate-600">
        {label}
        {required && ' *'}
      </label>
      <input
        type={type}
        value={form[name]}
        onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
        required={required}
        className="input"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-brand-600/20 bg-gradient-to-r from-brand-600 to-brand-500 px-5 py-4 text-white">
          <h2 className="font-semibold">{isEdit ? 'Editar proveedor' : 'Nuevo proveedor'}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-white/10">
            <X size={20} />
          </button>
        </div>
        <form
          className="space-y-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            mutate(form);
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field('rfc', 'RFC', 'text', true)}
            {field('nombre', 'Nombre / razón social', 'text', true)}
          </div>
          {field('email', 'Email del proveedor', 'email')}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field('area', 'Área responsable')}
            {field('email_aprobador', 'Email aprobador VoBo', 'email')}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Régimen fiscal SAT</label>
            <select
              value={form.regimen_fiscal}
              onChange={(e) => setForm((f) => ({ ...f, regimen_fiscal: e.target.value }))}
              className="select"
            >
              {REGIMENES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Notas</label>
            <textarea
              value={form.notas}
              onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))}
              rows={2}
              className="input resize-none"
            />
          </div>
          {error && <p className="text-xs text-rose-600">{String(error)}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={isPending} className="btn-primary">
              <Save size={16} />
              {isPending ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Proveedores() {
  const [showForm, setShowForm] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const { data = [], isLoading } = useQuery({ queryKey: ['proveedores'], queryFn: getProveedores });
  const fmt = (n) => Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 0 });

  return (
    <div>
      <PageHeader
        title="Proveedores"
        subtitle="Catálogo de proveedores y aprobadores VoBo"
        action={
          <button
            type="button"
            onClick={() => {
              setEditItem(null);
              setShowForm(true);
            }}
            className="btn-primary"
          >
            <Plus size={16} /> Nuevo proveedor
          </button>
        }
      />

      <div className="card overflow-hidden">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Proveedor</th>
                <th>RFC</th>
                <th>Área</th>
                <th>Aprobador VoBo</th>
                <th>Régimen</th>
                <th className="text-right">Facturas</th>
                <th className="text-right">Monto</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    Cargando…
                  </td>
                </tr>
              )}
              {!isLoading && !data.length && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <Users size={32} className="mx-auto mb-2 opacity-40" />
                    No hay proveedores registrados
                  </td>
                </tr>
              )}
              {data.map((p) => (
                <tr key={p.id}>
                  <td className="font-medium text-slate-800">{p.nombre}</td>
                  <td className="font-mono text-xs text-slate-500">{p.rfc}</td>
                  <td className="text-slate-600">{p.area || '—'}</td>
                  <td className="text-xs text-slate-600">{p.email_aprobador || '—'}</td>
                  <td className="text-xs text-slate-500">{p.regimen_fiscal || '—'}</td>
                  <td className="text-right">{p.total_facturas || 0}</td>
                  <td className="text-right font-semibold">${fmt(p.monto_total)}</td>
                  <td className="text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditItem(p);
                        setShowForm(true);
                      }}
                      className="text-sm font-semibold text-brand-500 hover:text-brand-600"
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <ProveedorForm initial={editItem} onClose={() => { setShowForm(false); setEditItem(null); }} />
      )}
    </div>
  );
}
