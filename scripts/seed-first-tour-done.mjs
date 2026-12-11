#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js';
import { pathToFileURL } from 'node:url';

const PAGE_SIZE = 1000;
const UPDATE_CHUNK_SIZE = 100;

/**
 * Marks all existing members whose `first_tour_status` is not yet `true` as `true`.
 * Idempotent: members already marked `true` are left untouched, and new users created
 * after this backfill runs will default to `first_tour_status = false`.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{ dryRun?: boolean }} [options]
 */
export async function seedFirstTourStatus(client, options = {}) {
  const dryRun = Boolean(options.dryRun);
  const rows = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const query = client
      .from('members')
      .select('id, discord_username, first_tour_status');
    const orderedQuery =
      typeof query.order === 'function'
        ? query.order('id', { ascending: true })
        : query;
    const pagedQuery =
      typeof orderedQuery.range === 'function'
        ? orderedQuery.range(from, from + PAGE_SIZE - 1)
        : orderedQuery;

    const { data, error: countErr } = await pagedQuery;
    if (countErr) {
      throw new Error(`Failed to inspect members table: ${countErr.message}`);
    }

    const batch = data || [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE || typeof orderedQuery.range !== 'function') {
      break;
    }
  }

  const pendingRows = rows.filter((row) => row.first_tour_status !== true);
  const alreadyDoneCount = rows.length - pendingRows.length;

  if (dryRun || pendingRows.length === 0) {
    return {
      dryRun,
      totalMembers: rows.length,
      alreadyDoneCount,
      pendingCount: pendingRows.length,
      updatedCount: 0,
    };
  }

  const pendingIds = pendingRows.map((row) => row.id);
  const updatedAt = new Date().toISOString();
  let updatedCount = 0;

  for (let i = 0; i < pendingIds.length; i += UPDATE_CHUNK_SIZE) {
    const chunk = pendingIds.slice(i, i + UPDATE_CHUNK_SIZE);
    const { data: updatedRows, error: updateErr } = await client
      .from('members')
      .update({
        first_tour_status: true,
        updated_at: updatedAt,
      })
      .in('id', chunk)
      .select('id');

    if (updateErr) {
      throw new Error(`Failed to backfill first_tour_status: ${updateErr.message}`);
    }
    updatedCount += (updatedRows || chunk).length;
  }

  return {
    dryRun: false,
    totalMembers: rows.length,
    alreadyDoneCount,
    pendingCount: pendingRows.length,
    updatedCount,
  };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('placeholder')) {
    console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
    process.exit(1);
  }

  const client = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const summary = await seedFirstTourStatus(client, { dryRun });

  if (dryRun) {
    console.log(
      `[dry-run] Inspected ${summary.totalMembers} member(s): ${summary.alreadyDoneCount} already true, ${summary.pendingCount} would be set to true.`
    );
    return;
  }

  console.log(
    `✅ Backfilled first_tour_status=true for ${summary.updatedCount} existing member(s) (${summary.alreadyDoneCount} already true, ${summary.totalMembers} total).`
  );
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main().catch((err) => {
    console.error('❌ Seed script failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
