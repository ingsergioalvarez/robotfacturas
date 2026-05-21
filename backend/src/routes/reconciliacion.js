import { Router } from 'express';
import multer from 'multer';
import { readFileSync } from 'fs';
import * as XLSX from 'xlsx';
import { query, queryOne } from '../config/db.js';
import logger from '../config/logger.js';

const router = Router();
const upload = multer({ dest: '/tmp/uploads/' });

// Columnas esperadas de One Facture (aliases)
const COL_UUID = ['UUID', 'Folio Fiscal', 'folio_fiscal', 'uuid'];
const COL_STATUS = ['Estatus', 'Status', 'Estado', 'estatus'];
const COL_TOTAL = ['Total', 'Importe Total', 'total'];
const COL_REF = ['Referencia', 'No. Pago', 'referencia'];

router.post('/cargar', upload.single('archivo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Archivo requerido' });

  try {
    const wb = XLSX.readFile(req.file.path);
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

    if (!rows.length) return res.status(400).json({ error: 'Archivo vacío' });

    const cols = Object.keys(rows[0]);
    const findCol = (aliases) => aliases.find(a => cols.includes(a));

    const colUuid = findCol(COL_UUID);
    const colStatus = findCol(COL_STATUS);
    const colTotal = findCol(COL_TOTAL);
    const colRef = findCol(COL_REF);

    if (!colUuid) return res.status(400).json({ error: `No se encontró columna UUID. Disponibles: ${cols.join(', ')}` });

    const stats = { total: rows.length, conciliadas: 0, no_en_db: 0, diferencias: 0 };
    const fechaReporte = new Date().toISOString().slice(0, 10);

    for (const row of rows) {
      const uuid = String(row[colUuid] || '').toUpperCase().trim();
      if (!uuid) continue;

      const factura = await queryOne('SELECT id, total, status FROM facturas WHERE uuid = ?', [uuid]);
      if (!factura) { stats.no_en_db++; continue; }

      const ofStatus = String(row[colStatus] || '').trim();
      const ofTotal = parseFloat(String(row[colTotal] || '0').replace(/,/g, ''));
      const ofRef = String(row[colRef] || '');
      const diferencia = Math.abs(ofTotal - Number(factura.total));

      if (diferencia > 1) stats.diferencias++;

      await query(
        `INSERT INTO conciliaciones (factura_id, one_facture_status, one_facture_ref, fecha_archivo, diferencia_total)
         VALUES (?,?,?,?,?)
         ON DUPLICATE KEY UPDATE one_facture_status=VALUES(one_facture_status), diferencia_total=VALUES(diferencia_total)`,
        [factura.id, ofStatus, ofRef, fechaReporte, diferencia]
      );

      const nuevoStatus = mapOfStatus(ofStatus, factura.status);
      if (nuevoStatus) await query('UPDATE facturas SET status=? WHERE id=?', [nuevoStatus, factura.id]);

      stats.conciliadas++;
    }

    logger.info(`Conciliación One Facture: ${JSON.stringify(stats)}`);
    res.json(stats);
  } catch (e) {
    logger.error(`Error en conciliación: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

function mapOfStatus(ofStatus, current) {
  const s = ofStatus.toLowerCase();
  if (s.includes('pagad')) return 'pagada';
  if (s.includes('program') && current !== 'pagada') return 'programada';
  if (s.includes('cancel')) return 'cancelada';
  return null;
}

export default router;
