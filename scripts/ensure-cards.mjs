import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const destDir = path.join(root, 'public', 'cards');
const redBackDest = path.join(destDir, 'backs', 'red.svg');

if (fs.existsSync(redBackDest)) {
  console.log('Cards already present in public/cards.');
  process.exit(0);
}

console.log('Fetching playing cards from GitHub...');
const tmpDir = path.join(root, '.tmp_cards_repo');
fs.rmSync(tmpDir, { recursive: true, force: true });

execSync(
  `git clone --depth 1 https://github.com/AustinGabriel/Public-Domain-and-CC0-Playing-Cards.git "${tmpDir}"`,
  { stdio: 'inherit' }
);

fs.mkdirSync(path.join(destDir, 'backs'), { recursive: true });
fs.copyFileSync(
  path.join(tmpDir, 'svg cards', 'card backs', 'card back red.svg'),
  redBackDest
);

for (const suit of ['clubs', 'diamonds', 'hearts', 'spades']) {
  const srcSuitDir = path.join(tmpDir, 'svg cards', 'card fronts', suit);
  const destSuitDir = path.join(destDir, 'fronts', suit);
  fs.mkdirSync(destSuitDir, { recursive: true });
  for (const file of fs.readdirSync(srcSuitDir)) {
    if (file.endsWith('.svg')) {
      fs.copyFileSync(path.join(srcSuitDir, file), path.join(destSuitDir, file));
    }
  }
}

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('Copied 52 card fronts + red back into public/cards.');
