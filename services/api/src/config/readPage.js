// Preserve PostgreSQL numeric strings and return an accurate count even beyond the last page.
export async function readPage(repo,{page,limit,offset},query,args) {
    const rows=await repo.rows(`WITH filtered AS MATERIALIZED (${query})
        SELECT counts.total_count,results.* FROM (SELECT count(*)::int total_count FROM filtered) counts
        LEFT JOIN LATERAL (SELECT * FROM filtered LIMIT $${args.length+2} OFFSET $${args.length+3}) results ON true`,
        [...args,limit,offset]);
    const total=rows[0].total_count;
    const data=rows.filter(row=>row.id).map(({total_count,...item})=>item);
    return {data,pagination:{page,limit,total,totalPages:Math.ceil(total/limit)}};
}
