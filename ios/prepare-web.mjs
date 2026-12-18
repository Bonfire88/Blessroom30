import {copyFile, mkdir, rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = path.join(root, 'ios', 'Ritm', 'web');
const assets = ['index.html','winter.css','schedule.js','holidays.js','app.js','atmosphere.js','study.js','study-rules.js','study-backup.js','fonts/Cormorant.ttf','fonts/Cormorant-OFL.txt','vendor/fflate.js','vendor/fflate-LICENSE.txt','icon.svg','icon-192.png','icon-512.png','manifest.webmanifest'];
await mkdir(destination, {recursive:true});
await rm(path.join(destination, 'themes.js'), {force:true});
// Retire the old generated banner from earlier local preparation runs.
await rm(path.join(destination, 'assets', 'winter-cabin.png'), {force:true});
for (const asset of assets) {
  const source = path.join(root, 'dist', asset);
  await mkdir(path.dirname(path.join(destination, asset)), {recursive:true});
  await copyFile(source, path.join(destination, asset));
}
console.log(`Prepared ${assets.length} offline assets in ios/Ritm/web`);
