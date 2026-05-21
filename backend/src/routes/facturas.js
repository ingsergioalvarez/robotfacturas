import { Router } from 'express';
import { query, queryOne } from '../config/db.js';

const router = Router();

// GET /api/facturas — lista con filtros y paginación
router.get('/', async (req, res) => {
  const { status, rfc, desde, hasta, page = 1, limit = 50 } = req.query;
  const conditions = [];
  const params = [];

  if (status) { conditions.push('f.status = ?'); params.push(status); }
  if (rfc) { conditions.push('f.rfc_emisor LIKE ?'); params.push(`%${rfc}%`); }
  if (desde) { conditions.push('f.fecha_emision >= ?'); params.push(desde); }
  if (hasta) { conditions.push('f.fecha_emision <= ?'); params.push(hasta); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (Number(page) - 1) * Number(limit);

  const [rows, [{ total }]] = await Promise.all([
    query(
      `SELECT f.*, p.area, p.email_aprobador,
              vs.status AS vobo_status,
              c.one_facture_status,
              (SELECT COUNT(*) FROM anomalias a WHERE a.factura_id = f.id AND a.resuelta = 0) AS anomalias_count
       FROM facturas f
       LEFT JOIN proveedores p ON f.proveedor_id = p.id
       LEFT JOIN vobo_solicitudes vs ON vs.factura_id = f.id
       LEFT JOIN conciliaciones c ON c.factura_id = f.id
       ${where}
       ORDER BY f.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, Number(limit), offset]
    ),
    query(`SELECT COUNT(*) AS total FROM facturas f ${where}`, params),
  ]);

  res.json({ data: rows, total, page: Number(page), limit: Number(limit) });
});

// GET /api/facturas/:id
router.get('/:id', async (req, res) => {
  const factura = await queryOne(
    `SELECT f.*, p.area, p.email_aprobador, p.email AS proveedor_email
     FROM facturas f LEFT JOIN proveedores p ON f.proveedor_id = p.id
     WHERE f.id = ?`,
    [req.params.id]
  );
  if (!factura) return res.status(404).json({ error: 'No encontrada' });

  const [anomalias, vobo, conciliacion] = await Promise.all([
    query('SELECT * FROM anomalias WHERE factura_id = ? ORDER BY created_at DESC', [req.params.id]),
    queryOne('SELECT * FROM vobo_solicitudes WHERE factura_id = ? ORDER BY fecha_envio DESC LIMIT 1', [req.params.id]),
    queryOne('SELECT * FROM conciliaciones WHERE factura_id = ?', [req.params.id]),
  ]);

  res.json({ ...factura, anomalias, vobo, conciliacion });
});

// PATCH /api/facturas/:id/status
router.patch('/:id/status', async (req, res) => {
  const { status } = req.body;
  const allowed = ['recibida','validada','con_alerta','vobo_pendiente','vobo_aprobada','programada','pagada','rechazada','cancelada'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Status inválido' });

  await query('UPDATE facturas SET status = ? WHERE id = ?', [status, req.params.id]);
  res.json({ ok: true });
});

// GET /api/facturas/stats/resumen
router.get('/stats/resumen', async (req, res) => {
  const [byStatus, totales, recientes] = await Promise.all([
    query('SELECT status, COUNT(*) AS count, SUM(total) AS monto FROM facturas GROUP BY status'),
    query('SELECT SUM(total) AS pendiente FROM facturas WHERE status IN ("recibida","vobo_pendiente","vobo_aprobada","programada")'),
    query('SELECT nombre_emisor, rfc_emisor, COUNT(*) AS count, SUM(total) AS monto FROM facturas WHERE MONTH(fecha_emision) = MONTH(NOW()) GROUP BY rfc_emisor ORDER BY monto DESC LIMIT 5'),
  ]);
  res.json({ byStatus, pendiente: totales[0]?.pendiente ?? 0, topProveedores: recientes });
});

export default router;
