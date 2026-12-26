
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { User, GstConfiguration, Material } from '../server/models/index.js';

dotenv.config();

const DEFAULT_MATERIALS = [
  { materialName: 'Sand (Reti)', category: 'Sand', unit: 'Ton', hsnCode: '2505', defaultPurchaseRate: 1200, defaultSellingRate: 1500, defaultGstRate: 5 },
  { materialName: 'Kapchi (Aggregate 20mm)', category: 'Aggregate', unit: 'Ton', hsnCode: '2517', defaultPurchaseRate: 900, defaultSellingRate: 1150, defaultGstRate: 5 },
  { materialName: 'Kapchi (Aggregate 10mm)', category: 'Aggregate', unit: 'Ton', hsnCode: '2517', defaultPurchaseRate: 920, defaultSellingRate: 1180, defaultGstRate: 5 },
  { materialName: 'Stone Chips', category: 'Aggregate', unit: 'Ton', hsnCode: '2517', defaultPurchaseRate: 850, defaultSellingRate: 1100, defaultGstRate: 5 },
  { materialName: 'Steel Rods (Saliya)', category: 'Steel', unit: 'Ton', hsnCode: '7214', defaultPurchaseRate: 54000, defaultSellingRate: 58500, defaultGstRate: 18 },
  { materialName: 'Cement (OPC 53 Grade)', category: 'Cement', unit: 'Bag', hsnCode: '2523', defaultPurchaseRate: 340, defaultSellingRate: 390, defaultGstRate: 28 },
  { materialName: 'Cement (PPC)', category: 'Cement', unit: 'Bag', hsnCode: '2523', defaultPurchaseRate: 325, defaultSellingRate: 375, defaultGstRate: 28 },
];

async function seed() {
  if (!process.env.MONGODB_URI) {
    console.error('Error: MONGODB_URI environment variable is required to run seed.');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB Atlas.');

  await GstConfiguration.findOneAndUpdate(
    { singletonKey: 'default' },
    {
      $setOnInsert: {
        singletonKey: 'default',
        businessName: 'SHIVSHAKTI ENTERPRISE',
        tagline: 'Construction Material Trading & Supply',
        state: 'Gujarat',
        city: 'Ahmedabad',
        defaultGstRate: 5,
        defaultGstMode: 'exclusive',
        financialYearStartMonth: 4,
      },
    },
    { upsert: true }
  );

  const email = (process.env.ADMIN_EMAIL || 'admin@shivshaktienterprise.com').toLowerCase();
  const username = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin@123!';
  const existingAdmin = await User.findOne({ $or: [{ email }, { username }] });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(password, 12);
    await User.create({
      name: process.env.ADMIN_NAME || 'ShivShakti Admin',
      username,
      email,
      passwordHash,
      role: 'admin',
      isActive: true,
    });
    console.log(`Created admin user: ${username} / ${email}`);
  } else {
    console.log(`Admin user already exists: ${existingAdmin.email}`);
  }

  for (const mat of DEFAULT_MATERIALS) {
    await Material.findOneAndUpdate(
      { materialName: mat.materialName },
      { $setOnInsert: mat },
      { upsert: true }
    );
  }
  console.log(`Verified ${DEFAULT_MATERIALS.length} default construction materials.`);

  await mongoose.disconnect();
  console.log('Seed completed cleanly.');
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
