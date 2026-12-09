// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

export type ServiceConfig = {
  service: {
    hostname: string;
    port: number;
  };
  internalToken: string;
  retentionTriggerToken: string;
  notice: {
    required: boolean;
    acceptedVersions: string[];
  };
  pubsub: {
    endpoint: string;
    key?: string;
    hubName: string;
    persistFrequencySeg: number;
    cleanupRoomsIntervalSeg: number;
  };
  storage: {
    accountName: string;
    connectionString?: string;
    rooms: {
      containerName: string;
    };
    images: {
      containerName: string;
    };
    videos: {
      containerName: string;
    };
  };
  ai: {
    password: string;
  };
  azureCsClient: {
    endpoint: string;
    apiKey: string;
    timeoutSecs: number;
  };
  liteLLM: {
    endpoint: string;
    apiKey: string;
    timeoutSecs: number;
  };
  cors: {
    allowedOrigins: string[];
  };
  features: {
    workloads: boolean;
    threads: boolean;
  };
  database:
    | {
        kind: "connection_string";
        connection: {
          connectionString: string;
        };
      }
    | {
        kind: "properties";
        connection: {
          host: string;
          port: number;
          db: string;
          username: string;
          password: string;
          ssl: boolean;
          cloudCredentials: boolean;
        };
      };
};

export type RoomsEventHandlerOptions = {
  persistFrequencySeg: number;
};
