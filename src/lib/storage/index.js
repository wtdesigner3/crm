import { GridFSStorageProvider } from './providers/gridfs.js';

let activeProvider = null;

/**
 * Returns the configured storage provider instance.
 * Defaults to GridFS on the primary MongoDB connection.
 * 
 * @returns {GridFSStorageProvider}
 */
export function getStorageProvider() {
  if (!activeProvider) {
    const providerType = (process.env.STORAGE_PROVIDER || 'gridfs').toLowerCase();
    switch (providerType) {
      case 'gridfs':
        activeProvider = new GridFSStorageProvider();
        break;
      default:
        console.warn(`[storage] Unknown STORAGE_PROVIDER '${providerType}', falling back to GridFS`);
        activeProvider = new GridFSStorageProvider();
        break;
    }
  }
  return activeProvider;
}

export { GridFSStorageProvider };
