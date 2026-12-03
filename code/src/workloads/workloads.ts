// SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)
//
// SPDX-License-Identifier: Apache-2.0

import pgBoss from "pg-boss";
import { getLogger } from "../logger/logger.js";
import { JobHandler } from "./types.js";
import { getServiceConfig } from "../config/config.js";
import { getDatabaseCloudCredentialsToken } from "../utils.js";
import { createDatabasePasswordProvider } from "./database-password.js";
import PgBoss from "pg-boss";

let logger = null as unknown as ReturnType<typeof getLogger>;
let activeBoss: pgBoss | null = null;

const jobs: Partial<Record<JobHandler, unknown>> = {};

const initQueues = async (boss: PgBoss) => {
  await boss.clearStorage();

  await initRemoveImageBackgroundQueue(boss);
  await initNegateImageQueue(boss);
  await initFlipImageQueue(boss);
  await initGrayscaleImageQueue(boss);
  await initGenerateImagesQueue(boss);
  await initEditImageQueue(boss);
  await initDeleteImageQueue(boss);
  await initDeleteVideoQueue(boss);
  await initDeleteTemplateQueue(boss);
  await initExportPageToImageQueue(boss);
  await initExportRoomToPdfQueue(boss);
  await initExportFramesToPdfQueue(boss);
  await initGeneratePresentationModeImagesQueue(boss);
  await initEditFallbackImageQueue(boss);
  await initRoomRetentionQueue(boss);
};

// A single pg-boss lives for the whole process. With cloud credentials the
// password is a function that pg calls on every new connection, so the
// connections opened after the first token expires still authenticate and
// the jobs and workers never have to move to another instance.
const createBoss = (config: ReturnType<typeof getServiceConfig>) => {
  if (config.database.kind === "connection_string") {
    return new pgBoss({
      connectionString: config.database.connection.connectionString,
      migrate: true,
      monitorStateIntervalSeconds: 3,
    });
  }

  if (config.database.kind === "properties") {
    const { host, port, db, username, password, ssl, cloudCredentials } =
      config.database.connection;

    return new pgBoss({
      host,
      port,
      database: db,
      user: username,
      password: cloudCredentials
        ? createDatabasePasswordProvider(getDatabaseCloudCredentialsToken)
        : password,
      ...(ssl && {
        ssl: {
          rejectUnauthorized: true,
        },
      }),
      migrate: true,
      monitorStateIntervalSeconds: 3,
    });
  }

  return null;
};

export const setupWorkloads = async () => {
  logger = getLogger().child({ module: "workloads" });

  logger.info("Setting up");

  const boss = createBoss(getServiceConfig());

  if (!boss) {
    throw new Error("Database settings not defined on workloads module");
  }

  await boss.start();
  await initQueues(boss);

  activeBoss = boss;

  logger.info("Module ready");

  return boss;
};

const initRemoveImageBackgroundQueue = async (boss: PgBoss) => {
  const { RemoveImageBackgroundJob } =
    await import("./jobs/remove-image-background/job.js");

  const removeBackgroundJob = await RemoveImageBackgroundJob.create(boss);
  await removeBackgroundJob.start();

  jobs["removeImageBackground"] = removeBackgroundJob;
};

const initNegateImageQueue = async (boss: PgBoss) => {
  const { NegateImageJob } = await import("./jobs/negate-image/job.js");

  const negateImageJob = await NegateImageJob.create(boss);
  await negateImageJob.start();

  jobs["negateImage"] = negateImageJob;
};

const initFlipImageQueue = async (boss: PgBoss) => {
  const { FlipImageJob } = await import("./jobs/flip-image/job.js");

  const flipImageJob = await FlipImageJob.create(boss);
  await flipImageJob.start();

  jobs["flipImage"] = flipImageJob;
};

const initGrayscaleImageQueue = async (boss: PgBoss) => {
  const { GrayscaleImageJob } = await import("./jobs/grayscale-image/job.js");

  const grayscaleImageJob = await GrayscaleImageJob.create(boss);
  await grayscaleImageJob.start();

  jobs["grayscaleImage"] = grayscaleImageJob;
};

const initGenerateImagesQueue = async (boss: PgBoss) => {
  const { GenerateImagesJob } = await import("./jobs/generate-images/job.js");

  const generateImagesJob = await GenerateImagesJob.create(boss);
  await generateImagesJob.start();

  jobs["generateImages"] = generateImagesJob;
};

const initEditImageQueue = async (boss: PgBoss) => {
  const { EditImageJob } = await import("./jobs/edit-image/job.js");

  const editImageJob = await EditImageJob.create(boss);
  await editImageJob.start();

  jobs["editImage"] = editImageJob;
};

const initDeleteImageQueue = async (boss: PgBoss) => {
  const { DeleteImageJob } = await import("./jobs/delete-image/job.js");

  const deleteImageJob = await DeleteImageJob.create(boss);
  await deleteImageJob.start();

  jobs["deleteImage"] = deleteImageJob;
};

const initDeleteVideoQueue = async (boss: PgBoss) => {
  const { DeleteVideoJob } = await import("./jobs/delete-video/job.js");

  const deleteVideoJob = await DeleteVideoJob.create(boss);
  await deleteVideoJob.start();

  jobs["deleteVideo"] = deleteVideoJob;
};

const initDeleteTemplateQueue = async (boss: PgBoss) => {
  const { DeleteTemplateJob } = await import("./jobs/delete-template/job.js");

  const deleteTemplateJob = await DeleteTemplateJob.create(boss);
  await deleteTemplateJob.start();
  jobs["deleteTemplate"] = deleteTemplateJob;
};

const initExportPageToImageQueue = async (boss: PgBoss) => {
  const { ExportPageToImageJob } =
    await import("./jobs/export-page-image/job.js");

  const exportPageToImageJob = await ExportPageToImageJob.create(boss);
  await exportPageToImageJob.start();
  jobs["exportPageToImage"] = exportPageToImageJob;
};

const initExportRoomToPdfQueue = async (boss: PgBoss) => {
  const { ExportRoomToPdfJob } = await import("./jobs/export-room-pdf/job.js");

  const exportRoomToPdfJob = await ExportRoomToPdfJob.create(boss);
  await exportRoomToPdfJob.start();
  jobs["exportRoomToPdf"] = exportRoomToPdfJob;
};

const initExportFramesToPdfQueue = async (boss: PgBoss) => {
  const { ExportFramesToPdfJob } =
    await import("./jobs/export-frame-pdf/job.js");

  const exportFramesToPdfJob = await ExportFramesToPdfJob.create(boss);
  await exportFramesToPdfJob.start();
  jobs["exportFramesToPdf"] = exportFramesToPdfJob;
};

const initGeneratePresentationModeImagesQueue = async (boss: PgBoss) => {
  const { PresentationModeImagesJob } =
    await import("./jobs/presentation-mode-images/job.js");

  const presentationModeImagesJob =
    await PresentationModeImagesJob.create(boss);
  await presentationModeImagesJob.start();
  jobs["presentationModeImages"] = presentationModeImagesJob;
};

const initEditFallbackImageQueue = async (boss: PgBoss) => {
  const { EditFallbackImageJob } =
    await import("./jobs/edit-fallback-image/job.js");

  const editFallbackImageJob = await EditFallbackImageJob.create(boss);
  await editFallbackImageJob.start();
  jobs["editFallbackImage"] = editFallbackImageJob;
};

const initRoomRetentionQueue = async (boss: PgBoss) => {
  const { RoomRetentionJob } = await import("./jobs/room-retention/job.js");
  const { createRoomRetentionDeps } =
    await import("./jobs/room-retention/deps.js");

  const roomRetentionJob = await RoomRetentionJob.create(
    boss,
    createRoomRetentionDeps(),
  );
  await roomRetentionJob.start();
  jobs["roomRetention"] = roomRetentionJob;
};

export const getWorkloadsInstance = () => {
  if (!activeBoss) {
    throw new Error("Workloads module not initialized");
  }

  return activeBoss;
};

export function getJobHandler<P>(jobName: JobHandler): P {
  if (!jobs[jobName]) {
    throw new Error(`Job not found: ${jobName}`);
  }

  return jobs[jobName] as P;
}
