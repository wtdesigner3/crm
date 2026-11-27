import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import { connectDB } from '../src/app/lib/config.js';
import Company from '../src/models/Company.js';
import Contact from '../src/models/Contact.js';
import Deal from '../src/models/Deal.js';
import Lead from '../src/models/Lead.js';
import Activity from '../src/models/Activity.js';

async function main() {
  await connectDB();
  const companies = await Company.find().lean();
  console.log('TOTAL COMPANIES IN DB:', companies.length);
  for (const c of companies) {
    console.log(`- ID: ${c._id}, Name: "${c.name}", Created: ${c.createdAt}`);
  }

  const leads = await Lead.find().lean();
  console.log('\nTOTAL LEADS IN DB:', leads.length);
  for (const l of leads) {
    console.log(`- Lead ID: ${l._id}, Name: "${l.name}", CompanyName: "${l.companyName}", Status: ${l.status}, ConvertedContact: ${l.convertedContactId}`);
  }

  const activities = await Activity.find().lean();
  console.log('\nTOTAL ACTIVITIES IN DB:', activities.length);
  for (const a of activities) {
    console.log(`- Activity ID: ${a._id}, Type: ${a.type}, Title: "${a.title}", RelatedTo: ${a.relatedToType} (${a.relatedToId})`);
  }

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
