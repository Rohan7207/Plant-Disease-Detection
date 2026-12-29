const fs = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const direntPrototype = fs.Dirent.prototype;
const originalIsDirectory = direntPrototype.isDirectory;
const originalIsSymbolicLink = direntPrototype.isSymbolicLink;
const statsByEntry = new WeakMap();

function getReparsePointStats(entry) {
  if (!originalIsSymbolicLink.call(entry)) return null;
  if (statsByEntry.has(entry)) return statsByEntry.get(entry);

  const parentPath = entry.parentPath || entry.path;
  if (!parentPath) return null;

  let stats = null;
  try {
    stats = fs.lstatSync(path.join(parentPath, entry.name));
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  }
  statsByEntry.set(entry, stats);
  return stats;
}

direntPrototype.isDirectory = function isDirectory() {
  if (originalIsDirectory.call(this)) return true;
  const stats = getReparsePointStats(this);
  return Boolean(stats && stats.isDirectory() && !stats.isSymbolicLink());
};

direntPrototype.isSymbolicLink = function isSymbolicLink() {
  const stats = getReparsePointStats(this);
  return stats ? stats.isSymbolicLink() : originalIsSymbolicLink.call(this);
};

module.exports = getDefaultConfig(__dirname);
