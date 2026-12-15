import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

// docusaurus-plugin-rangefind only emits the search component and index in postBuild,
// so `docusaurus start` serves neither. This mirrors both into a static directory for dev:
// the component from node_modules, the index from the last `npm run build`.
export default function prepareRangefindDevStaticDir(siteDir: string): string {
    const require = createRequire(import.meta.url);
    const devDir = path.join(siteDir, '.rangefind-dev');
    const assetsDir = path.join(devDir, '_rangefind');
    fs.mkdirSync(assetsDir, {recursive: true});
    fs.copyFileSync(require.resolve('rangefind/element'), path.join(assetsDir, 'rangefind-search.js'));
    fs.copyFileSync(require.resolve('rangefind/element.css'), path.join(assetsDir, 'rangefind-search.css'));

    // rmSync({force: true}) silently skips a dangling symlink, so unlink it explicitly.
    const indexLink = path.join(devDir, 'rangefind');
    if (fs.lstatSync(indexLink, {throwIfNoEntry: false})?.isSymbolicLink()) fs.unlinkSync(indexLink);
    else fs.rmSync(indexLink, {recursive: true, force: true});

    // Only link an existing index: Rspack's static copy fails on a dangling symlink.
    if (fs.existsSync(path.join(siteDir, 'build', 'rangefind', 'manifest.json'))) {
        fs.symlinkSync(path.join('..', 'build', 'rangefind'), indexLink);
    } else {
        console.warn('[rangefind] No search index in build/rangefind; run `npm run build` once to search in dev.');
    }
    return devDir;
}
