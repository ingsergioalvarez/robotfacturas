import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 30_000,
});

api.interceptors.response.use(
  r => r.data,
  err => Promise.reject(err.response?.data?.error || err.message)
);

// Facturas
export const getFacturas = (params) => api.get('/facturas', { params });
export const getFactura = (id) => api.get(`/facturas/${id}`);
export const patchFacturaStatus = (id, status) => api.patch(`/facturas/${id}/status`, { status });
export const getResumen = () => api.get('/facturas/stats/resumen');

// Proveedores
export const getProveedores = () => api.get('/proveedores');
export const getProveedor = (id) => api.get(`/proveedores/${id}`);
export const createProveedor = (data) => api.post('/proveedores', data);
export const updateProveedor = (id, data) => api.put(`/proveedores/${id}`, data);

// VoBo
export const getVobosPendientes = () => api.get('/vobo');
export const responderVobo = (token, decision, comentarios) =>
  api.post('/vobo/responder', { token, decision, comentarios });

// Conciliación
export const cargarReconciliacion = (file) => {
  const form = new FormData();
  form.append('archivo', file);
  return api.post('/reconciliacion/cargar', form);
};

// Pipeline
export const triggerPipeline = () => api.post('/pipeline/run');
