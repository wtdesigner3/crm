import dns from 'dns';
try { dns.setServers(['8.8.8.8', '8.8.4.4']); } catch (e) {}

import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import mongoose from 'mongoose';
import { assertScriptTargetsTestDb } from './lib/requireTestDbOnly.mjs';
import User from '../src/models/User.js';
import WebsiteSite from '../src/models/WebsiteSite.js';
import WebsiteVisitor from '../src/models/WebsiteVisitor.js';
import WebsiteSession from '../src/models/WebsiteSession.js';
import WebsiteEvent from '../src/models/WebsiteEvent.js';

async function setup() {
  const confirm = process.argv.includes('--confirm');
  await assertScriptTargetsTestDb('scripts/setup_real_browser_site.mjs');
  const admin = await User.findOne({ email: 'admin@crm.com' }) || await User.findOne({});
  if (!admin) throw new Error('Admin user required');

  const trackingKey = 'site_live_browser_real_8080';
  const optOutKey = 'site_live_optout_test_8080';

  const existingSites = await WebsiteSite.find({ trackingKey: { $in: [trackingKey, optOutKey] } })
    .select('_id trackingKey name')
    .lean();
  const existingSiteIds = existingSites.map((s) => s._id);

  const visitors = existingSiteIds.length
    ? await WebsiteVisitor.find({ siteId: { $in: existingSiteIds } }).select('_id').lean()
    : [];
  const sessions = existingSiteIds.length
    ? await WebsiteSession.find({ siteId: { $in: existingSiteIds } }).select('_id').lean()
    : [];
  const events = existingSiteIds.length
    ? await WebsiteEvent.find({ siteId: { $in: existingSiteIds } }).select('_id').lean()
    : [];

  console.log(`[setup_real_browser_site] Mode: ${confirm ? 'APPLY (--confirm)' : 'DRY RUN (default)'}`);
  console.log('Existing sites to remove:', existingSites.map((s) => String(s._id)));
  console.log('Existing visitors to remove:', visitors.map((v) => String(v._id)));
  console.log('Existing sessions to remove:', sessions.map((s) => String(s._id)));
  console.log('Existing events to remove:', events.map((e) => String(e._id)));

  if (!confirm) {
    console.log('[DRY RUN] No sites or telemetry deleted/created. Pass --confirm to apply.');
    process.exit(0);
  }

  if (existingSiteIds.length > 0) {
    await WebsiteVisitor.deleteMany({ siteId: { $in: existingSiteIds } });
    await WebsiteSession.deleteMany({ siteId: { $in: existingSiteIds } });
    await WebsiteEvent.deleteMany({ siteId: { $in: existingSiteIds } });
    await WebsiteSite.deleteMany({ _id: { $in: existingSiteIds } });
    console.log('Cleaned up previous site data.');
  }

  const site = await WebsiteSite.create({
    name: 'Real Browser Test Site',
    domain: 'localhost:8080',
    trackingKey,
    isActive: true,
    createdBy: admin._id,
  });

  const optSite = await WebsiteSite.create({
    name: 'Real Browser Opt-Out Test Site',
    domain: 'localhost:8080',
    trackingKey: optOutKey,
    isActive: true,
    createdBy: admin._id,
  });

  console.log('Registered Real Browser Sites:');
  console.log('  Site 1 ID:', site._id.toString(), 'Key:', site.trackingKey);
  console.log('  Site 2 (Opt-Out) ID:', optSite._id.toString(), 'Key:', optSite.trackingKey);
  process.exit(0);
}

setup().catch(err => {
  console.error(err);
  process.exit(1);
});
