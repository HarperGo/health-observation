'use strict';

const { mkdirSync, readFileSync, renameSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { sample } = require('../observation');

function openStore(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, 'journals.json');
  let journals = {};
  try {
    journals = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  function read(id) {
    return journals[id] ?? { entries: id === 'local' ? {} : sample(id), revision: 0, reviews: {} };
  }

  function update(id, journal) {
    const next = { ...journals, [id]: journal };
    const temporary = file + '.tmp';
    writeFileSync(temporary, JSON.stringify(next, null, 2), { mode: 0o600 });
    renameSync(temporary, file);
    journals = next;
    return journal;
  }

  return { read, update };
}

module.exports = { openStore };
