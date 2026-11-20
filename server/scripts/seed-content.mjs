#!/usr/bin/env node
/**
 * Copies the built-in test-series bank into Firestore (`testSeries`).
 *
 *   export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
 *   npm --prefix server run seed
 *
 * Re-running is safe: each paper is written with its fixed id, so the database
 * converges on the bank instead of duplicating papers. Pass --dry-run to check
 * the bank without Firestore.
 */
import './bootstrap.mjs';
import { buildDefaultPapers } from '../src/content-bank.js';
import { normalizePaper, publishPaper } from '../src/content.js';

const dryRun = process.argv.includes('--dry-run');

async function main() {
  const papers = buildDefaultPapers().map((paper) => normalizePaper(paper, paper.id));
  const questions = papers.reduce((total, paper) => total + paper.questions.length, 0);

  console.log(
    `test series: ${papers.length} papers, ${questions} questions across ${new Set(papers.map((p) => p.grade)).size} classes`,
  );

  for (const paper of papers) {
    if (dryRun) {
      console.log(`  · Class ${paper.grade} ${paper.id} — ${paper.title} (${paper.questions.length})`);
      continue;
    }
    const saved = await publishPaper(paper, paper.id);
    console.log(`  ✅ Class ${saved.grade} ${saved.id} — ${saved.title}`);
  }

  if (dryRun) console.log('Dry run only: nothing was written.');
  else console.log('Done. The app fetches these papers from the server.');
}

main().catch((error) => {
  console.error(`❌ ${error.message}`);
  process.exitCode = 1;
});
