import pg from "pg";
import "dotenv/config";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URLD2,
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

    const roleId = await pool.query(`select id from roles where name = 'SUPER_ADMIN';`);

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
