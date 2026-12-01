// GitHub Pages serves 404.html for any path it doesn't have, so a link straight to
// /recordmendations/rec/abc loads the app, which then routes to it.
import { copyFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/404.html');
console.log('dist/404.html written');
