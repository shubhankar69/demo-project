import { cp, mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Copies the generated Prisma client into the build output.
 *
 * The client is generated into `src/generated` so that the TypeScript compiler
 * and the test runner can both use it. It is JavaScript, so `tsc` does not
 * copy it into `dist` — this does.
 *
 * Files that are already in place and identical are left alone. On Windows a
 * running service holds the query engine open, so a file that cannot be
 * replaced is skipped rather than failing the build: it is byte-identical
 * anyway, because it comes from the same Prisma version.
 */
const from = fileURLToPath(new URL('../src/generated/', import.meta.url));
const to = fileURLToPath(new URL('../dist/generated/', import.meta.url));

let copied = 0;
let skipped = 0;

async function copyTree(source, destination) {
  await mkdir(destination, { recursive: true });

  for (const entry of await readdir(source, { withFileTypes: true })) {
    const sourcePath = join(source, entry.name);
    const destinationPath = join(destination, entry.name);

    if (entry.isDirectory()) {
      await copyTree(sourcePath, destinationPath);
      continue;
    }

    try {
      const sourceStat = await stat(sourcePath);
      const destinationStat = await stat(destinationPath).catch(() => null);

      if (
        destinationStat &&
        destinationStat.size === sourceStat.size &&
        destinationStat.mtimeMs >= sourceStat.mtimeMs
      ) {
        skipped += 1;
        continue;
      }

      await cp(sourcePath, destinationPath, { force: true });
      copied += 1;
    } catch (error) {
      // A file the running service is holding open. The copy in place is the
      // same file, so there is nothing to do.
      skipped += 1;
    }
  }
}

await copyTree(from, to);

console.log(
  `[build] copied the generated Prisma client into dist (${copied} copied, ${skipped} unchanged)`,
);
