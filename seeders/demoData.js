import bcrypt from 'bcryptjs';
import { User, GoldPurchase, GoldRate, SystemSetting, Payment, AuditLog } from '../models/index.js';

export const seedDemoData = async () => {
  try {
    // 1. Seed / verify Gold Rates
    const rateCount = await GoldRate.count();
    if (rateCount === 0) {
      await GoldRate.bulkCreate([
        {
          gold_purity: '22K',
          rate_per_gram: 12175.25,
        },
        {
          gold_purity: '24K',
          rate_per_gram: 13282.09,
        },
        {
          gold_purity: '18K',
          rate_per_gram: 9961.57,
        },
      ]);
    }

    // 2. Seed / verify System Settings (Current Paid Version Price)
    let priceSetting = await SystemSetting.findOne({ where: { setting_key: 'paid_version_price' } });
    if (!priceSetting) {
      priceSetting = await SystemSetting.create({
        setting_key: 'paid_version_price',
        setting_value: '999',
        setting_type: 'number',
        description: 'Current price for the Paid / Premium Gold Vault Version (INR)',
      });
      console.log('[Seeder] Default paid_version_price set to ₹999');
    }

    // 3. Seed / verify Administrator Account
    let adminUser = await User.findOne({ where: { email: 'admin@goldtrack.com' } });
    if (!adminUser) {
      const adminPasswordHash = await bcrypt.hash('AdminPass123', 10);
      adminUser = await User.create({
        username: 'Admin Manager',
        email: 'admin@goldtrack.com',
        phone: '+91 98401 23456',
        role: 'admin',
        is_active: true,
        plan: 'paid',
        password_hash: adminPasswordHash,
        preferred_city: 'Chennai',
        preferred_state: 'Tamil Nadu',
        preferred_country: 'India',
        last_login_at: new Date(),
      });
      console.log('[Seeder] Created default Administrator: admin@goldtrack.com / AdminPass123');

      await AuditLog.create({
        admin_id: adminUser.id,
        action: 'SYSTEM_INITIALIZATION',
        target_type: 'System',
        target_id: '1',
        description: 'System initialized with default administrator and pricing configuration.',
      });
    } else {
      if (adminUser.role !== 'admin') {
        adminUser.role = 'admin';
        await adminUser.save();
      }
    }

    // 4. Ensure demo user Poonjothi exists & has paid plan and payment record
    let demoUser = await User.findOne({ where: { email: 'demo@goldtrack.com' } });
    if (!demoUser) {
      const password_hash = await bcrypt.hash('DemoPass123', 10);
      demoUser = await User.create({
        username: 'Poonjothi',
        email: 'demo@goldtrack.com',
        phone: '+91 94432 10987',
        role: 'user',
        is_active: true,
        plan: 'paid',
        password_hash,
        preferred_city: 'Coimbatore',
        preferred_state: 'Tamil Nadu',
        preferred_country: 'India',
        last_login_at: new Date(),
      });
      console.log('[Seeder] Created demo user: demo@goldtrack.com (Poonjothi)');
    } else {
      demoUser.plan = 'paid';
      demoUser.phone = demoUser.phone || '+91 94432 10987';
      await demoUser.save();
    }

    const demoPaymentCount = await Payment.count({ where: { user_id: demoUser.id } });
    if (demoPaymentCount === 0) {
      await Payment.create({
        user_id: demoUser.id,
        amount: 999,
        currency: 'INR',
        status: 'paid',
        plan_name: 'Premium Vault Pro',
        transaction_id: 'TXN_POONJOTHI_999',
        payment_method: 'UPI',
        payment_date: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        expiry_date: new Date(Date.now() + 335 * 24 * 60 * 60 * 1000),
      });
    }

    // 5. Seed demo purchases for demo user if they don't have any
    const userPurchaseCount = await GoldPurchase.count({ where: { user_id: demoUser.id } });
    if (userPurchaseCount === 0) {
      await GoldPurchase.bulkCreate([
        {
          user_id: demoUser.id,
          gold_name: 'Gold Chain',
          gold_purity: '22K',
          weight: 10.00,
          purchase_date: '2024-03-15',
          purchase_rate: 10000.00,
        },
        {
          user_id: demoUser.id,
          gold_name: 'Gold Ring',
          gold_purity: '22K',
          weight: 5.00,
          purchase_date: '2024-05-20',
          purchase_rate: 10500.00,
        },
        {
          user_id: demoUser.id,
          gold_name: 'Gold Coin',
          gold_purity: '24K',
          weight: 10.00,
          purchase_date: '2024-06-10',
          purchase_rate: 11500.00,
        },
      ]);
      console.log('[Seeder] Seeded demo purchases for demo user.');
    }

    // 6. Seed / ensure rich sample users with payments and statuses
    const defaultPasswordHash = await bcrypt.hash('UserPass123', 10);
    const sampleUsers = [
      {
        username: 'Anand Kumar',
        email: 'anand.k@example.com',
        phone: '+91 98402 11223',
        role: 'user',
        is_active: true,
        plan: 'paid',
        preferred_city: 'Chennai',
        preferred_state: 'Tamil Nadu',
        last_login_at: new Date(Date.now() - 2 * 3600 * 1000),
        payment: {
          amount: 999,
          status: 'paid',
          method: 'UPI',
          txn: 'TXN_IND_847291',
          daysAgo: 15,
        },
      },
      {
        username: 'Priya Sharma',
        email: 'priya.s@example.com',
        phone: '+91 97110 55443',
        role: 'user',
        is_active: true,
        plan: 'free',
        preferred_city: 'Bengaluru',
        preferred_state: 'Karnataka',
        last_login_at: new Date(Date.now() - 24 * 3600 * 1000),
      },
      {
        username: 'Rajesh Varma',
        email: 'rajesh.v@example.com',
        phone: '+91 94441 88990',
        role: 'user',
        is_active: true,
        plan: 'paid',
        preferred_city: 'Hyderabad',
        preferred_state: 'Telangana',
        last_login_at: new Date(Date.now() - 5 * 24 * 3600 * 1000),
        payment: {
          amount: 999,
          status: 'paid',
          method: 'Card',
          txn: 'TXN_CRD_109284',
          daysAgo: 45,
        },
      },
      {
        username: 'Deepa Sundaram',
        email: 'deepa.sun@example.com',
        phone: '+91 98840 33221',
        role: 'user',
        is_active: false, // Inactive user
        plan: 'free',
        preferred_city: 'Madurai',
        preferred_state: 'Tamil Nadu',
        last_login_at: new Date(Date.now() - 60 * 24 * 3600 * 1000),
      },
      {
        username: 'Karthik Subramanian',
        email: 'karthik.s@example.com',
        phone: '+91 94450 77665',
        role: 'user',
        is_active: true,
        plan: 'paid',
        preferred_city: 'Salem',
        preferred_state: 'Tamil Nadu',
        last_login_at: new Date(Date.now() - 12 * 3600 * 1000),
        payment: {
          amount: 999,
          status: 'paid',
          method: 'Net Banking',
          txn: 'TXN_NB_993821',
          daysAgo: 5,
        },
      },
      {
        username: 'Meenakshi Iyer',
        email: 'meena.iyer@example.com',
        phone: '+91 99620 44332',
        role: 'user',
        is_active: true,
        plan: 'free',
        preferred_city: 'Tiruchirappalli',
        preferred_state: 'Tamil Nadu',
        last_login_at: new Date(Date.now() - 3 * 24 * 3600 * 1000),
        payment: {
          amount: 999,
          status: 'pending',
          method: 'UPI',
          txn: 'TXN_PEN_449201',
          daysAgo: 1,
        },
      },
      {
        username: 'Suresh Babu',
        email: 'suresh.b@example.com',
        phone: '+91 98410 99887',
        role: 'user',
        is_active: true,
        plan: 'free',
        preferred_city: 'Coimbatore',
        preferred_state: 'Tamil Nadu',
        last_login_at: new Date(Date.now() - 7 * 24 * 3600 * 1000),
        payment: {
          amount: 999,
          status: 'failed',
          method: 'Card',
          txn: 'TXN_FLD_883019',
          daysAgo: 2,
        },
      },
    ];

    for (const item of sampleUsers) {
      let u = await User.findOne({ where: { email: item.email } });
      if (!u) {
        u = await User.create({
          username: item.username,
          email: item.email,
          phone: item.phone,
          role: item.role,
          is_active: item.is_active,
          plan: item.plan,
          password_hash: defaultPasswordHash,
          preferred_city: item.preferred_city,
          preferred_state: item.preferred_state,
          last_login_at: item.last_login_at,
        });
      } else {
        u.phone = u.phone || item.phone;
        u.plan = item.plan;
        u.is_active = item.is_active;
        await u.save();
      }

      if (item.payment) {
        const payCount = await Payment.count({ where: { user_id: u.id } });
        if (payCount === 0) {
          await Payment.create({
            user_id: u.id,
            amount: item.payment.amount,
            currency: 'INR',
            status: item.payment.status,
            plan_name: 'Premium Vault Pro',
            transaction_id: item.payment.txn,
            payment_method: item.payment.method,
            payment_date: new Date(Date.now() - item.payment.daysAgo * 24 * 60 * 60 * 1000),
            expiry_date:
              item.payment.status === 'paid'
                ? new Date(Date.now() + (365 - item.payment.daysAgo) * 24 * 60 * 60 * 1000)
                : null,
          });
        }
      }
    }

    console.log('[Seeder] Demo and sample users initialized successfully.');
  } catch (error) {
    console.error('Error seeding demo data:', error.message);
  }
};

export default seedDemoData;
