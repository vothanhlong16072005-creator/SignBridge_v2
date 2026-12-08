import * as SQLite from "expo-sqlite";

export type SqliteParam = string | number | null;

export interface SqliteConnection {
  execAsync: (sql: string) => Promise<void>;
  runAsync: (sql: string, params?: readonly SqliteParam[]) => Promise<void>;
  getFirstAsync: <T>(
    sql: string,
    params?: readonly SqliteParam[],
  ) => Promise<T | null>;
  getAllAsync: <T>(
    sql: string,
    params?: readonly SqliteParam[],
  ) => Promise<T[]>;
}

export interface SqliteExecutor extends SqliteConnection {
  withExclusiveTransactionAsync: <T>(
    task: (txn: SqliteConnection) => Promise<T>,
  ) => Promise<T>;
  closeAsync: () => Promise<void>;
}

function normalizeParams(
  params?: readonly SqliteParam[],
): SQLite.SQLiteBindParams {
  return params ? [...params] : [];
}

export async function createExpoSqliteExecutor(
  databaseName = "signbridge_offline.db",
): Promise<SqliteExecutor> {
  const db = await SQLite.openDatabaseAsync(databaseName);

  const wrapConnection = (conn: {
    execAsync: (source: string) => Promise<void>;
    runAsync: (
      source: string,
      params: SQLite.SQLiteBindParams,
    ) => Promise<unknown>;
    getFirstAsync: <T>(
      source: string,
      params: SQLite.SQLiteBindParams,
    ) => Promise<T | null>;
    getAllAsync: <T>(
      source: string,
      params: SQLite.SQLiteBindParams,
    ) => Promise<T[]>;
  }): SqliteConnection => ({
    execAsync: (sql) => conn.execAsync(sql),
    runAsync: async (sql, params) => {
      await conn.runAsync(sql, normalizeParams(params));
    },
    getFirstAsync: (sql, params) =>
      conn.getFirstAsync(sql, normalizeParams(params)),
    getAllAsync: (sql, params) =>
      conn.getAllAsync(sql, normalizeParams(params)),
  });

  const base = wrapConnection(db);

  return {
    ...base,
    withExclusiveTransactionAsync: async <T>(
      task: (txn: SqliteConnection) => Promise<T>,
    ): Promise<T> => {
      let result!: T;
      await db.withExclusiveTransactionAsync(async (txn) => {
        result = await task(wrapConnection(txn));
      });
      return result;
    },
    closeAsync: () => db.closeAsync(),
  };
}

