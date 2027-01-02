import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import bcrypt from 'bcrypt'

assert.equal(process.env.DEMO_SEED, 'fictional-only')
if (process.env.DATABASE_URL !== 'postgresql://demo:local_demo_only@db:5432/omnilend_demo')
  throw new Error('Refusing any database except the isolated Compose demo')

const {default:app} = await import('../src/app.js')
const {pool} = await import('../src/config/database.js')
const {organizationPolicyService} = await import('../src/modules/organization-policies/index.js')
const sql = async (text, params=[]) => (await pool.query(text, params)).rows
const password = 'Fable!Demo4270'
const email = name => name + '@omnilend.test'
const tenant = randomUUID()
const administrator = 'admin'
const branches = [
  {code:'LHR', city:'Lahore', manager:'Mira Noor', operator:'Amal Zia', agent:'Hadi Raza'},
  {code:'RWP', city:'Rawalpindi', manager:'Zara Amin', operator:'Rafi Shah', agent:'Ayla Khan'}
]
let base

async function request(token, path, body, method = 'POST') {
  const headers = {'Content-Type':'application/json', 'Idempotency-Key':randomUUID()}
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(base + path, {method, headers, body:JSON.stringify(body)})
  const result = await response.json()
  if (!response.ok) throw new Error(method+' '+path+' '+response.status+' '+(result.message ?? 'failed'))
  return result.data
}

async function login(name) {
  const session = await request(null, '/auth/login', {email:email(name),password})
  assert.ok(session.accessToken && !session.mustChangePassword)
  return session.accessToken
}

async function user(name, role, type, employee=null) {
  const hash = await bcrypt.hash(password, 12)
  const [row] = await sql(`INSERT INTO users(tenant_id,email,password_hash,account_type,role_id,employee_id)
    SELECT $1,$2,$3,$4,id,$5 FROM roles WHERE name=$6 RETURNING id`,
    [role==='SUPER_ADMIN'?null:tenant,email(name),hash,type,employee,role])
  return row.id
}

async function bootstrap() {
  // Equivalent to the platform grants in database/seeds/005, without its external connection.
  for (const action of ['create','view','update','delete','activate','suspend','payment']) {
    const code = 'tenant:'+action
    await sql('INSERT INTO permissions(code,description) VALUES($1,$2) ON CONFLICT DO NOTHING',[code,'Tenant '+action])
    await sql(`INSERT INTO role_permissions(role_id,permission_id)
      SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
      WHERE r.name='SUPER_ADMIN' AND p.code=$1 ON CONFLICT DO NOTHING`,[code])
  }
  await sql(`INSERT INTO tenants(id,business_name,owner_name,email,owner_phone,owner_cnic,head_office_address,package_type,subscription_due)
    VALUES($1,'Fable Home Appliances','Sana Noor',$2,'03000000001','9000000000001','Demo Avenue, Lahore','BASIC',CURRENT_DATE+365)`,
    [tenant,email('owner')])
  const ownerId = await user('owner','OWNER','tenant_owner')
  for (const [i,b] of branches.entries()) {
    b.suffix = i ? '2' : ''
    const [branch] = await sql(`INSERT INTO branches(tenant_id,branch_name,code,branch_address,branch_phone,opening_date)
      VALUES($1,$2,$3,$4,$5,CURRENT_DATE) RETURNING id`,
      [tenant,b.city+' Central',b.code,'Market Road, '+b.city,'0300000001'+i])
    for (const [j,[role,designation,salary]] of [
      ['manager','BRANCH_MANAGER',85000],['operator','DATA_OPERATOR',50000],['agent','RECOVERY_AGENT',45000]
    ].entries()) {
      const name = role+b.suffix
      const [person] = await sql(`INSERT INTO employees(tenant_id,branch_id,name,role,designation_id,email,phone,cnic,salary,joining_date)
        SELECT $1,$2,$3,$4,id,$5,$6,$7,$8,CURRENT_DATE FROM employee_designations
        WHERE tenant_id=$1 AND system_code=$9 RETURNING id`,
        [tenant,branch.id,b[role],role,email(name),'030000002'+i+j,'90000000002'+i+j,salary,designation])
      b[role+'Id'] = person.id
      if (role!=='agent') await user(name, role==='manager'?'MANAGER':'DATA_OPERATOR',
        role==='manager'?'tenant_manager':'tenant_user',person.id)
    }
  }
  const histories = [
    ['branch','branch_id,effective_from','branch_id,now()'],
    ['employment','new_status,effective_at','employment_status,now()'],
    ['designation','branch_id,new_designation_id','branch_id,designation_id'],
    ['salary','branch_id,new_salary,policy_source',"branch_id,salary,'system'"]
  ]
  for (const [kind,columns,values] of histories)
    await sql(`INSERT INTO employee_${kind}_history(tenant_id,employee_id,changed_by,reason,${columns})
      SELECT tenant_id,id,$2,'Demo onboarding',${values} FROM employees WHERE tenant_id=$1`, [tenant,ownerId])
}

async function configure() {
  const owner = await login('owner')
  const publish = (kind,body) => request(owner,'/organization-policies/'+kind,body)
  await publish('commercial-pricing',{minimumCashMarkupPercent:10,minimumInstallmentMarkupPercent:20,minimumDownPaymentPercent:10})
  await publish('installment-duration',{minimumMonths:2,maximumMonths:12})
  await request(owner,'/policies/sale-approval',{minimumGuarantors:1,dueDay:10},'PUT')
  const effectiveFrom = await organizationPolicyService.getTenantBusinessDate(tenant)
  await publish('bonus-policies',{automatic:true,name:'Sales referral',effectiveFrom,
    bonusType:'SALES',calculationType:'PERCENTAGE',percentage:'5.0000'})
  await publish('bonus-policies',{automatic:true,name:'Recovery reward',effectiveFrom,
    bonusType:'RECOVERY',calculationType:'FIXED_AMOUNT',fixedAmount:'100.00'})
}

async function trade(b,i,products) {
  const manager = await login('manager'+b.suffix)
  const operator = await login('operator'+b.suffix)
  const purchase = await request(manager,'/purchases',{
    vendor:{name:b.city+' Appliance Supply',phone:'0300000030'+i,contactPerson:'Ari',address:b.city},
    items:products.map(({id},j)=>({productId:id,unitCost:'50000.00',quantity:6,
      units:Array.from({length:6},(_,k)=>({serialNumber:b.code+'-FH-'+j+'-'+k}))}))
  })
  const [unit] = await sql(`SELECT id AS "inventoryUnitId",product_id AS "productId" FROM inventory_units
    WHERE tenant_id=$1 AND purchase_id=$2 AND product_id=$3 ORDER BY id LIMIT 1`,[tenant,purchase.id,products[i].id])
  const profile = (name,j) => ({name,cnic:'90000000003'+i+j,phone:'030000003'+i+j,address:'Demo Road, '+b.city})
  const draft = await request(operator,'/sale-drafts',{
    buyer:profile(i?'Umair Ali':'Hina Iqbal',1),guarantors:[profile(i?'Sami Haq':'Nida Mir',2)]})
  const path = '/sale-drafts/'+draft.id
  await request(operator,path+'/commercial',{version:1,mode:'installment',months:6,downPayment:'12000.00',items:[unit]},'PUT')
  const sale = await request(manager,path+'/approve',{version:2,recoveryAgentId:b.agentId,referringEmployeeId:b.operatorId})
  for (const amount of ['12000.00','8000.00']) {
    const payment = await request(operator,'/payments',{saleId:sale.id,amount})
    await request(operator,'/payments/'+payment.id+'/confirm',{})
  }
  const detail = await request(manager,'/sales/'+sale.id,undefined,'GET')
  assert.equal(detail.installments.length,6)
  assert.equal(detail.outstanding,'40000.00')
  const handover = await request(operator,'/cash-handovers',{managerId:b.managerId,amount:'15000.00'})
  await request(manager,'/cash-handovers/'+handover.id+'/decide',{countedAmount:'15000.00'})
  console.log(b.city,'sale, installments, payments and handover complete')
}

const lock = await pool.connect()
let server
try {
  await lock.query('SELECT pg_advisory_lock(427077)')
  const [state] = await sql(`SELECT EXISTS(SELECT FROM users WHERE email=$1 AND account_type='platform_admin') AS complete,
    EXISTS(SELECT FROM tenants UNION ALL SELECT FROM users) AS occupied`,[email(administrator)])
  if (state.complete) console.log('Demo already initialized. No writes.')
  else {
    assert.ok(!state.occupied,'Refusing nonempty or incomplete demo. See DEMO-SETUP.md.')
    server = app.listen(0,'127.0.0.1')
    await once(server,'listening')
    base = 'http://127.0.0.1:'+server.address().port+'/api'
    await bootstrap()
    await configure()
    const products = await sql(`INSERT INTO products(tenant_id,name,company,model)
      VALUES($1,'Refrigerator','Fable','North 320'),($1,'Washing Machine','Fable','Wave 8') RETURNING id`,[tenant])
    for (const [i,b] of branches.entries()) await trade(b,i,products)
    const [{n}] = await sql('SELECT count(distinct bonus_type)::int n FROM bonus_entries WHERE tenant_id=$1',[tenant])
    assert.equal(n,2)
    // The last bootstrap account also marks a fully seeded volume.
    await user(administrator,'SUPER_ADMIN','platform_admin')
    console.log('Fictional demo ready')
  }
} finally {
  server?.close()
  lock.release(true)
  await pool.end()
}
