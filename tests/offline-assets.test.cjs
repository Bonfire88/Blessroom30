const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');

test('iOS preparation includes every local HTML asset and no remote font dependency',()=>{
  execFileSync(process.execPath,['ios/prepare-web.mjs'],{cwd:root});
  const native=path.join(root,'ios/Ritm/web');
  const html=fs.readFileSync(path.join(native,'index.html'),'utf8');
  const links=[...html.matchAll(/(?:src|href)="\.\/([^"#]+)"/g)].map(match=>match[1]);
  for(const link of links)assert.ok(fs.existsSync(path.join(native,link)),`Missing native asset: ${link}`);
  const css=fs.readFileSync(path.join(native,'winter.css'),'utf8');
  for(const match of css.matchAll(/url\(['"]?\.\/([^)'"\s]+)['"]?\)/g))assert.ok(fs.existsSync(path.join(native,match[1])),`Missing CSS asset: ${match[1]}`);
  assert.doesNotMatch(css,/@import|https?:\/\//);
  assert.match(html,/<title>Blessroom/);
  assert.doesNotMatch(html,/winter-cabin|room-scene/);
});

test('offline web cache contains all current entry-point assets',()=>{
  const html=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
  const sw=fs.readFileSync(path.join(root,'dist/sw.js'),'utf8');
  for(const match of html.matchAll(/(?:src|href)="\.\/([^"#]+)"/g))assert.ok(sw.includes(`'./${match[1]}'`),`Not cached: ${match[1]}`);
  const css=fs.readFileSync(path.join(root,'dist/winter.css'),'utf8');for(const match of css.matchAll(/url\(['"]?\.\/([^)'"\s]+)['"]?\)/g))assert.ok(sw.includes(`'./${match[1]}'`),`CSS asset not cached: ${match[1]}`);
});
