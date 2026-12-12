'use strict';

// One-time data reset for the Leads Hub release. This is never imported by server.js.
// Default mode only prints counts. Deletion requires both --apply and the exact flag.
const mongoose = require('mongoose');

const OWNER = 'fifflaren';
const apply = process.argv.includes('--apply');
const confirmed = process.argv.includes('--confirm=DELETE_NON_FIFFLAREN');
const byOwner = field => ({ [field]: { $ne: OWNER } });
const includesNonOwner = field => ({ [field]: { $nin: [OWNER, '', null] } });
const cleanup = [
  // Accounts, activity and request history.
  ['users', byOwner('username')],
  ['teams', { $and: [{ name: { $ne: OWNER } }, { adminUsername: { $ne: OWNER } }] }],
  ['events', byOwner('user')],
  ['dailystats', byOwner('username')],
  ['tasks', byOwner('createdBy')],
  ['leadrequests', byOwner('user')],
  ['feeditems', byOwner('user')],
  ['messages', { $or: [byOwner('from'), byOwner('to')] }],
  ['swipes', { $or: [byOwner('from'), byOwner('to')] }],
  ['salaries', byOwner('username')],
  ['doddeps', byOwner('username')],
  ['truffleloans', { $or: [includesNonOwner('borrower'), includesNonOwner('lender')] }],
  ['purchases', byOwner('username')],
  ['screenshots', byOwner('username')],
  ['supporthubdonorprofiles', byOwner('username')],
  ['weekendreports', byOwner('createdBy')],
  ['karmas', { $or: [byOwner('from'), byOwner('to')] }],
  ['battleships', { $or: [includesNonOwner('playerA'), includesNonOwner('playerB')] }],
  ['lotterytickets', byOwner('username')],
  ['cs16stats', byOwner('nick')],
  ['lotterydays', includesNonOwner('winner')],
  // The former exchange directory is replaced by the local dating-site catalog.
  ['exchanges', {}]
];

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('Set MONGO_URI to the production database explicitly.');
  if (apply && !confirmed) throw new Error('Deletion requires --confirm=DELETE_NON_FIFFLAREN.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  const db = mongoose.connection.db;
  const owner = await db.collection('users').findOne({ username: OWNER });
  if (!owner) throw new Error('Fifflaren account is missing; reset stopped without deleting data.');

  const plan = [];
  for (const [name, filter] of cleanup) {
    const collection = db.collection(name);
    const exists = await db.listCollections({ name }, { nameOnly: true }).hasNext();
    const count = exists ? await collection.countDocuments(filter) : 0;
    plan.push({ name, filter, count });
  }
  console.log(apply ? 'APPLY: deleting non-owner accounts/history and old exchange entries.' : 'DRY RUN: no documents will be deleted.');
  for (const row of plan) console.log(`${row.name}: ${row.count}`);
  if (apply) {
    for (const row of plan) {
      if (row.count) await db.collection(row.name).deleteMany(row.filter);
    }
    await db.collection('tasks').updateMany({}, { $pull: { done: { $ne: OWNER } } });
    await db.collection('tops').updateMany({}, { $pull: { searchers: { $ne: OWNER }, checkers: { $ne: OWNER } } });
    await db.collection('feeditems').updateMany({}, { $pull: {
      likes: { $ne: OWNER }, dislikes: { $ne: OWNER }, comments: { user: { $ne: OWNER } }
    } });
    await db.collection('events').updateMany({}, { $pull: { 'data.reviewHistory': { by: { $ne: OWNER } } } });
    await db.collection('users').updateOne({ username: OWNER }, { $set: { callsReviewAccess: null, callsReviewAudit: [] } });
    const remaining = await db.collection('users').find({}, { projection: { username: 1, _id: 0 } }).toArray();
    if (remaining.length !== 1 || remaining[0].username !== OWNER)
      throw new Error('Post-check failed: expected only the Fifflaren account to remain.');
    console.log('Reset complete. Fifflaren account preserved; all other accounts require registration again.');
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(async () => { await mongoose.disconnect(); });
