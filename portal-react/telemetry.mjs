import {readFile} from 'node:fs/promises';
import mysql from 'mysql2/promise';

const catalog = JSON.parse(await readFile(new URL('./queries.json',import.meta.url)));
const periods = {'10m':600,'1h':3600,'24h':86400,'7d':604800,'30d':2592000,'90d':7776000};
export const databaseConfigured = Boolean(process.env.PORTAL_DB_CONFIG);
let pool;
function bad(message,status=400){return Object.assign(new Error(message),{status})}

async function connect(){
  if (!databaseConfigured) throw bad('A fonte de telemetria do portal está desconectada.',503);
  if (!pool){
    const config=JSON.parse(await readFile(process.env.PORTAL_DB_CONFIG,'utf8'));
    const ca=await readFile(config.ca,'utf8');
    pool ??= mysql.createPool({host:config.host,database:config.database,user:config.user,password:config.password,
      ssl:{ca,rejectUnauthorized:true,verifyIdentity:true},timezone:'Z',decimalNumbers:true,
      connectionLimit:5,queueLimit:10,connectTimeout:5000});
  }
  return pool.getConnection();
}

// Only macros from the checked-in catalogue can select SQL structure. All values are bound.
export function bindQuery(sql,params){
  const args=[];
  const macros={'${__from}':params.start,'${__to}':params.end,'${cabine:sqlstring}':params.cabin,
    '${sensor:sqlstring}':params.sensor,'${fase:sqlstring}':params.phase,'${metrica:sqlstring}':params.sensor};
  const template=sql.replace(/\$__timeGroupAlias\(coletado_em,'\$__interval',NULL\)/g,
    'FLOOR(UNIX_TIMESTAMP(coletado_em)/BUCKET_SECONDS)*BUCKET_SECONDS AS time')
    .replaceAll('$__timeFilter(coletado_em)','(coletado_em >= FROM_UNIXTIME(${__from}/1000) AND coletado_em < FROM_UNIXTIME(${__to}/1000))')
    .replace(/\$\{[^}]+\}|BUCKET_SECONDS/g,token=>{
      if(token==='BUCKET_SECONDS') args.push(params.bucket);
      else if(Object.hasOwn(macros,token)) args.push(macros[token]);
      else throw Error('Macro desconhecida no catálogo.');
      return '?';
    });
  if(template.includes('$__'))throw Error('Macro desconhecida no catálogo.');
  return [template,args];
}

export async function readBoard(view,search){
  const range=search.get('range')||'10m',cabin=search.get('cab')||catalog.cabins[0];
  const sensor=search.get('sensor')||'temperatura',phase=search.get('phase')||'A';
  if(!Object.hasOwn(catalog.queries,view)||!Object.hasOwn(periods,range)||!catalog.cabins.includes(cabin)||
     !['corrente','temperatura'].includes(sensor)||!['A','B','C'].includes(phase))throw bad('Filtros inválidos.');
  const end=Date.now(),start=end-periods[range]*1000,bucket=Math.max(1,Math.ceil(periods[range]/160));
  const data={},params={start,end,cabin,bucket,sensor,phase};
  let connection;
  try { connection=await connect() }
  catch(err){ if(err.status)throw err; throw bad('Fonte de telemetria indisponível. Confira a conexão com o banco.',503) }
  try {
    await connection.query("SET SESSION time_zone='+00:00', SESSION max_execution_time=15000");
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    for(const [name,sql] of Object.entries(catalog.queries[view])){
      const [rows]=await connection.execute(...bindQuery(sql,params));
      data[name]=rows;
    }
    await connection.commit();
    return {view,cabin,range,start,end,bucket,policy:catalog.revision,cabins:catalog.cabins,
      rules:catalog.rules.filter(r=>r.cabin===cabin),data};
  }catch(err){
    try{await connection.rollback()}catch{connection.destroy()}
    throw bad('Não foi possível concluir a leitura. Tente um período menor ou atualize novamente.',503);
  }finally{connection.release()}
}
