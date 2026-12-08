import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import type { PackFileSystem } from "@/storage/pack-downloader";

function bufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

export function createExpoPackFileSystem(): PackFileSystem {
  const rootDir = new Directory(Paths.document, "signbridge-packs");

  const joinUri = (...segments: string[]): string => {
    const clean = segments.map((s) => s.replace(/^\/+|\/+$/g, "")).filter(Boolean);
    const base = rootDir.uri.replace(/\/+$/, "");
    return clean.length > 0 ? `${base}/${clean.join("/")}` : base;
  };

  return {
    joinUri,
    getRootUri: () => rootDir.uri.replace(/\/+$/, ""),
    ensureDir: async (dirUri) => {
      const dir = new Directory(dirUri);
      dir.create({ intermediates: true, idempotent: true });
    },
    exists: async (uri) => {
      const info = Paths.info(uri);
      return info.exists;
    },
    downloadToFile: async (url, targetFileUri) => {
      const targetFile = new File(targetFileUri);
      targetFile.parentDirectory.create({ intermediates: true, idempotent: true });
      await File.downloadFileAsync(url, targetFile, { idempotent: true });
    },
    getFileSize: async (fileUri) => {
      const file = new File(fileUri);
      const info = file.info();
      if (!info.exists || info.size === undefined || info.size === null) {
        throw new Error(`Missing downloaded file: ${fileUri}`);
      }
      return info.size;
    },
    sha256File: async (fileUri) => {
      const file = new File(fileUri);
      const bytes = await file.bytes();
      const digest = await Crypto.digest(
        Crypto.CryptoDigestAlgorithm.SHA256,
        bytes,
      );
      return bufferToHex(digest);
    },
    readTextFile: async (fileUri) => {
      const file = new File(fileUri);
      return file.text();
    },
    moveDirAtomic: async (sourceDirUri, targetDirUri) => {
      const target = new Directory(targetDirUri);
      target.parentDirectory.create({ intermediates: true, idempotent: true });
      if (target.exists) {
        target.delete();
      }
      const source = new Directory(sourceDirUri);
      source.move(target);
    },
    deleteDirIfExists: async (dirUri) => {
      const dir = new Directory(dirUri);
      if (dir.exists) {
        dir.delete();
      }
    },
    listSubdirs: async (dirUri) => {
      const dir = new Directory(dirUri);
      if (!dir.exists) return [];
      return dir
        .list()
        .filter((entry): entry is Directory => entry instanceof Directory)
        .map((entry) => entry.uri.replace(/\/+$/, ""));
    },
  };
}

