import mysql from 'mysql2/promise';

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
});

export async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

export async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] ?? null;
}

export async function testConnection() {
  try {
    await query('SELECT 1');
    return true;
  } catch (e) {
    const host = process.env.DB_HOST || '(sin DB_HOST)';
    const db = process.env.DB_NAME || '(sin DB_NAME)';
    console.error(
      `[MySQL] No se pudo conectar a ${host}:${process.env.DB_PORT || 3306}/${db} — ${e.message}`
    );
    if (host === 'mysql') {
      console.error('[MySQL] En desarrollo local usa DB_HOST=localhost en backend/.env');
    }
    return false;
  }
}

export default pool;
