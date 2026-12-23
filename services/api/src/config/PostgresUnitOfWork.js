
export class PostgresUnitOfWork {
    constructor(pool) {
        this.pool = pool;
    }

    async execute(callback) {
        const client = await this.pool.connect();

        try {
            await client.query("BEGIN");

            const result = await callback(client);

            await client.query("COMMIT");

            return result;

        } catch (error) {
            await client.query("ROLLBACK");
            throw error;

        } finally {
            client.release();
        }
    }
}
