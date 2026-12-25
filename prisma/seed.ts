import { seedDatabase } from '../src/lib/seed-service';
import { prisma } from '../src/lib/prisma';

async function main() {
  const result = await seedDatabase();
  console.log('Seeded RecallOS:', result);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
