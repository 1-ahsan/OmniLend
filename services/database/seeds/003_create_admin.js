import pg from "pg";
import "dotenv/config";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

async function seed() {
  try {
    const query = `
      INSERT INTO users (
        email,
        password_hash,
        account_type,
        status,
        last_login_at,
        role_id
      )
      VALUES ($1, $2, $3, $4, $5, $6)
    `;

    const { rows } = await pool.query(`select id from roles where name = 'SUPER_ADMIN';`);
    if (rows.length === 0) {
      throw new Error('Role "SUPER_ADMIN" not found.');
    }
    const roleId = rows[0].id;

    const values = [
      "ahsanabbas@gmail.com",
      "$2a$10$$2a$12$ytd19JoRaLN5msryoQPxkuSBsOdBLGzbhhiUM0pDYUBqf8ZRnEjpW", // $2a$12$ytd19JoRaLN5msryoQPxkuSBsOdBLGzbhhiUM0pDYUBqf8ZRnEjpW - 1234
      "platform_admin",
      "active",
      null,
      roleId
    ];

    const result = await pool.query(query, values);

    if (result.rowCount === 0) {
      console.log("Admin already exists.");
    } else {
      console.log("Admin seed completed.");
    }

  } catch (error) {
    console.error("Admin seed failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();
