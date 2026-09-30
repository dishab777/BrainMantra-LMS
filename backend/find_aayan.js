import pool from './db.js';

async function findStudent() {
  const { rows } = await pool.query(
    `SELECT id, name, level FROM students WHERE LOWER(name) LIKE '%aya%' OR LOWER(name) LIKE '%aayan%' ORDER BY name`
  );
  console.log('Students matching "aya":', rows);
  await pool.end();
}
findStudent();
