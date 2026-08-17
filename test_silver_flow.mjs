import http from 'http';

function request(options, data) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(body) });
        } catch (e) {
          resolve({ status: res.statusCode, data: body });
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(typeof data === 'string' ? data : JSON.stringify(data));
    req.end();
  });
}

async function runTests() {
  console.log('--- Testing Gold & Silver Full Workflow ---');

  // 1. Health check
  const health = await request({ hostname: 'localhost', port: 5000, path: '/api/health', method: 'GET' });
  console.log('1. Health Check:', health.status, health.data.status);

  // 2. Rates check
  const rates = await request({ hostname: 'localhost', port: 5000, path: '/api/rates', method: 'GET' });
  console.log('2. Rates Check:', {
    source: rates.data?.data?.source,
    rate24K: rates.data?.data?.gold?.purities?.['24K']?.rate_per_gram || rates.data?.data?.rates?.['24K'],
    rate22K: rates.data?.data?.gold?.purities?.['22K']?.rate_per_gram || rates.data?.data?.rates?.['22K'],
    rate999: rates.data?.data?.silver?.purities?.['999']?.rate_per_gram || rates.data?.data?.rates?.['999'] || rates.data?.data?.silver?.rate_per_gram,
    rate925: rates.data?.data?.silver?.purities?.['925']?.rate_per_gram || rates.data?.data?.rates?.['925']
  });

  // 3. User Login
  const loginRes = await request({
    hostname: 'localhost',
    port: 5000,
    path: '/api/auth/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'demo@goldtrack.com', password: 'DemoPass123' });
  
  const token = loginRes.data?.data?.token;
  console.log('3. Demo User Login:', token ? `SUCCESS (User: ${loginRes.data?.data?.user?.username})` : 'FAILED');

  if (token) {
    // 4. Add a Silver Asset
    const addSilverRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/assets',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      }
    }, {
      asset_type: 'SILVER',
      gold_name: 'Lakshmi 999 Fine Silver Bar',
      gold_purity: '999',
      weight: 100,
      purchase_rate: 98,
      purchase_date: '2026-08-14'
    });
    console.log('4. Add Silver Asset:', addSilverRes.status, addSilverRes.data?.message || 'Success');

    // 5. Get Assets (Ledger)
    const listRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/assets',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    console.log('5. Vault Assets Ledger Count:', listRes.data?.data?.purchases?.length);
    const lastItem = listRes.data?.data?.purchases?.[0];
    console.log('   Recent Item Details:', {
      name: lastItem?.gold_name,
      asset_type: lastItem?.asset_type,
      purity: lastItem?.gold_purity,
      weight: `${lastItem?.weight}g`,
      purchase_rate: `₹${lastItem?.purchase_rate}/g`,
      current_rate: `₹${lastItem?.current_rate}/g`,
      current_value: `₹${lastItem?.current_value}`,
      profit_loss: `₹${lastItem?.profit_loss}`
    });

    // 6. Portfolio Overview
    const portfolioRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/portfolio/overview',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    console.log('6. Consolidated Portfolio Breakdown:', portfolioRes.data?.data?.summary);
  }

  // 7. Admin Login & Rate Management
  const adminLogin = await request({
    hostname: 'localhost',
    port: 5000,
    path: '/api/auth/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { email: 'admin@goldtrack.com', password: 'AdminPass123' });
  const adminToken = adminLogin.data?.data?.token;
  console.log('7. Admin Login:', adminToken ? 'SUCCESS' : 'FAILED');

  if (adminToken) {
    const adminRates = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/admin/rates',
      method: 'GET',
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    console.log('8. Admin Metal Rates Ledger:', {
      status: adminRates.status,
      goldRates: adminRates.data?.data?.gold?.map(g => `${g.purity}: ₹${g.rate_per_gram}/g`),
      silverRates: adminRates.data?.data?.silver?.map(s => `${s.purity}: ₹${s.rate_per_gram}/g`)
    });

    // 9. Test Manual Metal Rate Calibration
    const updateRateRes = await request({
      hostname: 'localhost',
      port: 5000,
      path: '/api/admin/rates',
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`
      }
    }, {
      metal: 'SILVER',
      purity: '999',
      rate: 102.50,
      reason: 'Evening bullion close calibration'
    });
    console.log('9. Admin Calibrate Silver Rate:', updateRateRes.status, updateRateRes.data?.message);
  }
}

runTests().catch(console.error);
