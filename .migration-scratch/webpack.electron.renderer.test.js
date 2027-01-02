const base = require('/home/ishubin/workspace/schemio/webpack.electron.renderer.config.js');
module.exports = {
    ...base,
    mode: 'development',
    target: 'electron-renderer',
    entry: '/home/ishubin/workspace/schemio/src/electron/renderer/renderer.js',
    output: {path: '/tmp/electron-renderer-out', filename: 'renderer.js'}
};
