declare module './protonSdk.bundle.mjs' {
  import type {
    CachedCryptoMaterial,
    ProtonDriveAccount,
    ProtonDriveClient as ProtonDriveClientType,
    ProtonDriveClientContructorParameters,
    ProtonDriveHTTPClient,
    ProtonDriveTelemetry
  } from '@protontech/drive-sdk';

  export const CryptoProxy: any;
  export const CryptoApi: any;
  export const computeKeyPassword: any;
  export const generateKeySalt: any;
  export const getSrp: any;
  export const MemoryCache: new <T>() => {
    getEntity(key: string): Promise<T | undefined>;
    setEntity(key: string, entity: T): Promise<void>;
    removeEntities(keys: string[]): Promise<void>;
    clear(): Promise<void>;
    [key: string]: any;
  };
  export const OpenPGPCryptoWithCryptoProxy: new (proxy: any) => any;
  export const ProtonDriveClient: new (
    params: ProtonDriveClientContructorParameters
  ) => ProtonDriveClientType;
  export const NodeType: {
    Folder: string;
    File: string;
    Album?: string;
    Photo?: string;
    [key: string]: any;
  };
  export const ProtonDriveError: new (...args: any[]) => Error & { code?: number };
  export const ValidationError: new (...args: any[]) => Error;

  export type {
    CachedCryptoMaterial,
    ProtonDriveAccount,
    ProtonDriveHTTPClient,
    ProtonDriveTelemetry
  };
}
