// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import { type Logger } from "pino";
import {
  type BlobDownloadResponseParsed,
  type ContainerListBlobsOptions,
  BlobServiceClient,
  ContainerClient,
} from "@azure/storage-blob";
import { DefaultAzureCredential } from "@azure/identity";
import { getLogger, setupLogger } from "../logger/logger.ts";
import { type ServiceConfig } from "../types.ts";

export class ImagesPersistenceHandler {
  private _config!: ServiceConfig;
  private _blobServiceClient!: BlobServiceClient;
  private _containerClient!: ContainerClient;
  private _containerName: string | undefined;
  private _initialized!: boolean;
  private _logger!: Logger;

  constructor(
    config: ServiceConfig,
    containerName?: string,
    doLoggerSetup: boolean = false,
  ) {
    if (doLoggerSetup) {
      setupLogger();
    }

    this._config = config;
    this._initialized = false;
    this._containerName = containerName;
    this._logger = getLogger().child({ module: "images.persistence" });
  }

  isInitialized() {
    return this._initialized;
  }

  async setup() {
    const {
      storage: {
        accountName,
        connectionString,
        images: { containerName },
      },
    } = this._config;

    if (typeof connectionString !== "undefined") {
      this._blobServiceClient =
        BlobServiceClient.fromConnectionString(connectionString);
    } else {
      const credential = new DefaultAzureCredential();
      const storageAccountUrl = `https://${accountName}.blob.core.windows.net`;

      this._blobServiceClient = new BlobServiceClient(
        storageAccountUrl,
        credential,
        {
          retryOptions: { maxTries: 1 },
        },
      );
    }

    const finalContainerName = this._containerName ?? containerName;

    this._containerClient =
      this._blobServiceClient.getContainerClient(finalContainerName);
    if (!(await this._containerClient.exists())) {
      this._containerClient = (
        await this._blobServiceClient.createContainer(finalContainerName)
      ).containerClient;
    }

    this._initialized = true;
  }

  private static readonly MAX_PAGE_SIZE = 100;

  async list(
    prefix: string,
    pageSize: number = 20,
    continuationToken: string | undefined = undefined,
  ) {
    try {
      if (!this._initialized) {
        await this.setup();
      }
      // Append trailing "/" to prevent prefix "room1" from matching "room10/..."
      const safePrefix =
        prefix && !prefix.endsWith("/") ? `${prefix}/` : prefix;
      const listOptions: ContainerListBlobsOptions = {
        includeMetadata: true,
        prefix: safePrefix,
      };

      const safePage = Math.min(
        Math.max(1, pageSize),
        ImagesPersistenceHandler.MAX_PAGE_SIZE,
      );

      const images: string[] = [];
      const iterator = await this._containerClient
        .listBlobsFlat(listOptions)
        .byPage({
          continuationToken,
          maxPageSize: safePage,
        });

      const response = await iterator.next();

      if (response.done) {
        return { images: [], continuationToken: undefined };
      }

      for (const item of response.value.segment.blobItems) {
        images.push(item.name.split("/")[1]);
      }

      return { images, continuationToken: response.value.continuationToken };
    } catch (ex) {
      this._logger.error({ error: ex }, "Error getting images list");
      return { images: [], continuationToken: undefined };
    }
  }

  async exists(imageName: string) {
    try {
      if (!this._initialized) {
        await this.setup();
      }

      const blockBlobClient =
        this._containerClient.getBlockBlobClient(imageName);
      return await blockBlobClient.exists();
    } catch (ex) {
      this._logger.error(
        { imageName, error: ex },
        "Error checking if image exists",
      );
      return false;
    }
  }

  async properties(
    imageName: string,
  ): Promise<{ etag: string; contentType: string } | null> {
    try {
      if (!this._initialized) {
        await this.setup();
      }

      const { etag, contentType } = await this._containerClient
        .getBlockBlobClient(imageName)
        .getProperties();

      return {
        etag: etag ?? "",
        contentType: contentType ?? "application/octet-stream",
      };
    } catch (ex) {
      this._logger.debug({ imageName, error: ex }, "Image properties not read");
      return null;
    }
  }

  async persist(
    imageName: string,
    { mimeType, size }: { mimeType: string; size: number },
    content: Uint8Array,
  ): Promise<boolean> {
    try {
      if (!this._initialized) {
        await this.setup();
      }

      this._logger.debug({ imageName }, "Persisting image");

      const blockBlobClient =
        this._containerClient.getBlockBlobClient(imageName);
      const uploadBlobResponse = await blockBlobClient.uploadData(content, {
        blockSize: size,
        blobHTTPHeaders: {
          blobContentType: mimeType,
        },
      });

      this._logger.debug(
        { imageName, requestId: uploadBlobResponse.requestId },
        "Persisted image",
      );

      return !uploadBlobResponse.errorCode;
    } catch (ex) {
      this._logger.error({ imageName, error: ex }, "Error persisting image");
      return false;
    }
  }

  async delete(imageName: string): Promise<boolean> {
    try {
      if (!this._initialized) {
        await this.setup();
      }

      this._logger.debug({ imageName }, "Deleting image");

      const blockBlobClient =
        this._containerClient.getBlockBlobClient(imageName);

      if (!(await blockBlobClient.exists())) {
        this._logger.debug({ imageName }, "Image not found");
        return false;
      }

      const deleteBlobResponse = await blockBlobClient.delete();

      this._logger.debug(
        { imageName, requestId: deleteBlobResponse.requestId },
        "Deleted image",
      );

      return !deleteBlobResponse.errorCode;
    } catch (ex) {
      this._logger.error({ imageName, error: ex }, "Error deleting the image");
      return false;
    }
  }

  async fetch(imageName: string): Promise<{
    response: BlobDownloadResponseParsed | null;
    mimeType: string | null;
  }> {
    try {
      if (!this._initialized) {
        await this.setup();
      }

      const blockBlobClient =
        this._containerClient.getBlockBlobClient(imageName);
      if (!(await blockBlobClient.exists())) {
        this._logger.debug({ imageName }, "Image not found");
        return { response: null, mimeType: null };
      }

      const contentType =
        (await blockBlobClient.getProperties()).contentType ??
        "application/octet-stream";
      const response = await blockBlobClient.download(0);

      return { response, mimeType: contentType };
    } catch (ex) {
      this._logger.error({ imageName, error: ex }, "Error fetching image data");
      return { response: null, mimeType: null };
    }
  }

  async fetchToFile(imageName: string, filePath: string): Promise<void> {
    try {
      if (!this._initialized) {
        await this.setup();
      }

      const blockBlobClient =
        this._containerClient.getBlockBlobClient(imageName);
      if (!(await blockBlobClient.exists())) {
        this._logger.debug({ imageName }, "Image not found");
        throw new Error("Image not found");
      }

      await blockBlobClient.downloadToFile(filePath);
    } catch (ex) {
      this._logger.error({ imageName, error: ex }, "Error fetching image data");
      throw new Error("Error fetching image data");
    }
  }
}
