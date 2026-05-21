import { Router } from 'express';
import { query, queryOne } from '../config/db.js';

const router = Router();

router.get('/', async (req, res) => {
  const rows = await query(
    `SELECT p.*, COUNT(f.id) AS total_facturas, SUM(f.total) AS monto_total
     FROM proveedores p
     LEFT JOIN facturas f ON f.proveedor_id = p.id
     WHERE p.activo = 1
     GROUP BY p.id ORDER BY p.nombre`
  );
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const proveedor = await queryOne('SELECT * FROM proveedores WHERE id = ?', [req.params.id]);
  if (!proveedor) return res.status(404).json({ error: 'No encontrado' });
  const facturas = await query(
    'SELECT id, uuid, fecha_emision, total, status FROM facturas WHERE proveedor_id = ? ORDER BY fecha_emision DESC LIMIT 20',
    [req.params.id]
  );
  res.json({ ...proveedor, facturas });
});

router.post('/', async (req, res) => {
  const { rfc, nombre, email, area, email_aprobador, regimen_fiscal, notas } = req.body;
  if (!rfc || !nombre) return res.status(400).json({ error: 'RFC y nombre requeridos' });

  const [result] = await query(
    'INSERT INTO proveedores (rfc, nombre, email, area, email_aprobador, regimen_fiscal, notas) VALUES (?,?,?,?,?,?,?)',
    [rfc.toUpperCase(), nombre, email, area, email_aprobador, regimen_fiscal, notas]
  );
  res.status(201).json({ id: result.insertId });
});

router.put('/:id', async (req, res) => {
  const { nombre, email, area, email_aprobador, regimen_fiscal, notas, activo } = req.body;
  await query(
    'UPDATE proveedores SET nombre=?, email=?, area=?, email_aprobador=?, regimen_fiscal=?, notas=?, activo=? WHERE id=?',
    [nombre, email, area, email_aprobador, regimen_fiscal, notas, activo ?? 1, req.params.id]
  );
  res.json({ ok: true });
});

export default router;
