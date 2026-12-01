const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

// The server lives in server/ with its own node_modules; the app never imports it, so Metro skips it.
// Anchored to this folder so packages' own server folders (react-dom/server) still resolve.
const config = getDefaultConfig(__dirname);
const serverDir = path.join(__dirname, 'server').replace(/[/\\\\]/g, '[/\\\\]');
config.resolver.blockList = [new RegExp(`^${serverDir}[/\\\\].*`)];

module.exports = config;
