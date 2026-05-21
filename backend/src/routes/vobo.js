import { Router } from 'express';
import { query, queryOne } from '../config/db.js';

const router = Router();

// Listar VoBos pendientes
router.get('/', async (req, res) => {
  const rows = await query(
    `SELECT vs.*, f.uuid, f.nombre_emisor, f.rfc_emisor, f.total, f.moneda, f.fecha_emision
     FROM vobo_solicitudes vs
     JOIN facturas f ON f.id = vs.factura_id
     WHERE vs.status = 'enviada'
     ORDER BY vs.fecha_envio DESC`
  );
  res.json(rows);
});

// Procesar respuesta VoBo (desde panel o email)
router.post('/responder', async (req, res) => {
  const { token, decision, comentarios } = req.body;
  if (!['aprobada', 'rechazada'].includes(decision)) {
    return res.status(400).json({ error: 'Decisión debe ser aprobada o rechazada' });
  }

  const solicitud = await queryOne(
    'SELECT id, factura_id, status FROM vobo_solicitudes WHERE token = ?', [token]
  );
  if (!solicitud) return res.status(404).json({ error: 'Token inválido' });
  if (solicitud.status !== 'enviada') return res.json({ ok: true, msg: 'Ya procesado' });

  await Promise.all([
    query(
      'UPDATE vobo_solicitudes SET status=?, fecha_respuesta=NOW(), comentarios=? WHERE id=?',
      [decision, comentarios, solicitud.id]
    ),
    query(
      'UPDATE facturas SET status=? WHERE id=?',
      [decision === 'aprobada' ? 'vobo_aprobada' : 'rechazada', solicitud.factura_id]
    ),
  ]);

  res.json({ ok: true });
});

// Historial VoBos de una factura
router.get('/factura/:facturaId', async (req, res) => {
  const rows = await query(
    'SELECT * FROM vobo_solicitudes WHERE factura_id = ? ORDER BY fecha_envio DESC',
    [req.params.facturaId]
  );
  res.json(rows);
});

export default router;
