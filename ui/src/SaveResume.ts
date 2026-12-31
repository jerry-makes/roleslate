interface Revisions {
  expectedRevision: number;
  expectedDraftRevision: number;
}

export interface SaveRequest<Document> extends Revisions {
  operation: 'save';
  id: string;
  confirmed: true;
  document: Document;
}

interface SavedItem {
  id: string;
  savedAt?: string | null;
  revision: number;
  draft?: {revision: number} | null;
}

interface SavePorts<Item extends SavedItem, Document> {
  busy: () => boolean;
  lock: (active: boolean) => void;
  writing: (active: boolean) => void;
  settle: () => Promise<unknown>;
  current: () => Item | undefined;
  isActive: (id: string) => boolean;
  isDirty: () => boolean;
  getDocument: () => Promise<Document | null> | Document | undefined;
  editGeneration: () => number;
  send: (request: SaveRequest<Document>) => Promise<Item>;
  onSavedWithNewEdits?: (row: Item) => void;
  choose: (row: Item, recover: false) => Promise<void>;
  success: () => void;
  failure: (error: unknown) => void;
}

// The library lock also covers rename, copy and exit confirmation. Draft
// synchronization must finish before we pin the revision sent by this save.
export function createResumeSave<Item extends SavedItem, Document>(ports: SavePorts<Item, Document>) {
  return async function saveCurrent(): Promise<boolean> {
    if (ports.busy()) return false;
    ports.lock(true);
    try {
      if (await ports.settle() === false) return false;
      const item = ports.current();
      if (!item) return false;
      if (item.savedAt && !ports.isDirty()) return true;
      const value = await ports.getDocument();
      if (!value || !ports.isActive(item.id)) return false;
      const generation = ports.editGeneration();
      ports.writing(true);
      const row = await ports.send({
        operation: 'save', id: item.id,
        expectedRevision: item.revision, expectedDraftRevision: item.draft?.revision ?? 0,
        confirmed: true, document: structuredClone(value),
      });
      if (!ports.isActive(item.id)) return false;
      if (generation !== ports.editGeneration() && ports.onSavedWithNewEdits) {
        ports.onSavedWithNewEdits(row);
        return false;
      }
      await ports.choose(row, false);
      ports.success();
      return true;
    } catch (error) {
      ports.failure(error);
      return false;
    } finally {
      ports.writing(false);
      ports.lock(false);
    }
  };
}
