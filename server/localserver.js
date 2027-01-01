const { newDb } = require('pg-mem');
const crypto = require('crypto');
(async () => {
  const db = newDb({ autoCreateForeignKeyIndices: true });
  db.public.registerFunction({ name:'gen_random_uuid', returns:'uuid', implementation:()=>crypto.randomUUID(), impure:true });
  db.public.registerFunction({ name:'now', returns:'timestamptz', implementation:()=>new Date(), impure:true });
  const pg = db.adapters.createPg();
  require.cache[require.resolve('pg')] = { id: require.resolve('pg'), filename: require.resolve('pg'), loaded: true, exports: pg };
  process.env.ADMIN_PASSWORD = 'testpass123';
  const mod = require('./index.js');
  await mod.initDb(); await mod.seedContent();
  // one demo account so the table isn't empty
  await mod.app.listen(8099, () => console.log('local server on 8099'));
})();
