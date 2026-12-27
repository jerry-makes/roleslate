// @ts-check
// Both entries can edit the same profile. Preserve keys from earlier clients
// and refresh the in-memory map before each local edit.
const recoveryMarker = 'failed:';

/** @param {string} key */
export function recoveryPrefix(key) {
  return recoveryMarker + key + ':';
}

/** @typedef {Map<string,string> & {
 * storageSafe:boolean,
 * occupiedIds():string[],
 * recoveries(key:string, pending?:string):[string,string][],
 * removeSession(key:string):void
 * }} Drafts */

/** @param {string} key */
function ownerId(key) {
  const owner = key.startsWith(recoveryMarker)
    ? key.slice(recoveryMarker.length,key.lastIndexOf(':'))
    : key;
  return owner.slice(owner.lastIndexOf(':') + 1);
}

/** @param {string} profileKey */
export function agentDrafts(profileKey) {
  const storageKey = 'career-agent-drafts-v1:' + profileKey;
  const drafts = /** @type {Drafts} */ (new Map());
  drafts.storageSafe = true;

  function sync() {
    if (!drafts.storageSafe) return;
    try {
      const rows = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      if (!Array.isArray(rows)) return;
      drafts.clear();
      for (const row of rows) {
        if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string') {
          Map.prototype.set.call(drafts,row[0],row[1]);
        }
      }
    } catch { /* Preserve the in-memory draft on read error. */ }
  }

  function persist() {
    try {
      localStorage.setItem(storageKey,JSON.stringify([...drafts]));
      drafts.storageSafe = true;
    } catch {
      drafts.storageSafe = false;
    }
  }

  sync();
  globalThis.addEventListener?.('storage',event => {
    if (event.key === storageKey) sync();
  });
  drafts.occupiedIds = () => {
    sync();
    const ids = new Set();
    for (const [key,value] of drafts) {
      if (!value) continue;
      const id = ownerId(key);
      if (id && id !== 'new') ids.add(id);
    }
    return [...ids];
  };
  drafts.set = (key,value) => {
    sync();
    Map.prototype.set.call(drafts,key,value);
    persist();
    return drafts;
  };
  drafts.delete = key => {
    sync();
    const deleted = Map.prototype.delete.call(drafts,key);
    persist();
    return deleted;
  };
  drafts.recoveries = (key,pending) => {
    const prefix = recoveryPrefix(key);
    return [...drafts].filter(([stored]) => stored.startsWith(prefix) && stored !== pending);
  };
  drafts.removeSession = key => {
    drafts.delete(key);
    const prefix = recoveryPrefix(key);
    for (const stored of drafts.keys()) {
      if (stored.startsWith(prefix)) drafts.delete(stored);
    }
  };
  return drafts;
}
