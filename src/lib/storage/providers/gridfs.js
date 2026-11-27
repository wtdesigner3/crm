import mongoose from 'mongoose';
import { connectDB } from '../../../app/lib/config.js';
import { Readable } from 'stream';

/**
 * GridFS Storage Provider
 * 
 * Implements the storage provider interface using MongoDB native GridFS.
 * All binary files are stored in `attachments.files` and `attachments.chunks`.
 */
export class GridFSStorageProvider {
  constructor(bucketName = 'attachments') {
    this.bucketName = bucketName;
  }

  /**
   * Returns an initialized GridFSBucket instance on the active MongoDB connection.
   */
  async getBucket() {
    await connectDB();
    if (!mongoose.connection.db) {
      throw new Error('Database connection is not established');
    }
    return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
      bucketName: this.bucketName,
    });
  }

  /**
   * Stores a binary buffer in GridFS.
   * 
   * @param {Buffer} buffer - Validated file bytes
   * @param {object} options - Upload options { filename, mimeType, metadata }
   * @returns {Promise<{ key: string, size: number }>}
   */
  async put(buffer, options = {}) {
    const bucket = await this.getBucket();
    const filename = options.filename || 'attachment.bin';

    return new Promise((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(filename, {
        contentType: options.mimeType || 'application/octet-stream',
        metadata: options.metadata || {},
      });

      const readable = Readable.from(buffer);

      uploadStream.on('finish', () => {
        resolve({
          key: uploadStream.id.toString(),
          size: buffer.length,
        });
      });

      uploadStream.on('error', (err) => {
        reject(err);
      });

      readable.pipe(uploadStream);
    });
  }

  /**
   * Opens a readable stream for the specified GridFS storage key.
   * 
   * @param {string} key - GridFS ObjectId string
   * @returns {Promise<stream.Readable>}
   */
  async getStream(key) {
    const bucket = await this.getBucket();
    const objectId = new mongoose.mongo.ObjectId(key);
    return bucket.openDownloadStream(objectId);
  }

  /**
   * Permanently deletes a file and its chunks from GridFS.
   * 
   * @param {string} key - GridFS ObjectId string
   * @returns {Promise<boolean>}
   */
  async delete(key) {
    try {
      const bucket = await this.getBucket();
      const objectId = new mongoose.mongo.ObjectId(key);
      await bucket.delete(objectId);
      return true;
    } catch (err) {
      // If file already does not exist (FileNotFound), treat delete as idempotent success
      if (err.message && (err.message.includes('FileNotFound') || err.message.includes('not found'))) {
        return false;
      }
      throw err;
    }
  }

  /**
   * Checks whether a file exists in GridFS.
   * 
   * @param {string} key - GridFS ObjectId string
   * @returns {Promise<boolean>}
   */
  async exists(key) {
    try {
      const bucket = await this.getBucket();
      const objectId = new mongoose.mongo.ObjectId(key);
      const files = await bucket.find({ _id: objectId }).limit(1).toArray();
      return files.length > 0;
    } catch {
      return false;
    }
  }
}
