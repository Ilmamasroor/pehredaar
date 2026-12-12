
import { Router } from "express";

import Stove from "../models/Stove.js";
import Session from "../models/Session.js";

import { ApiError } from "../middleware/errorHandler.js";
import { wrap } from "../middleware/asyncHandler.js";

import {
  lastTelemetry,
  publishConfig,
} from "../services/runner.js";

const router = Router();

const ACTIVE = ["WATCHING", "ALERTED", "ACTING"];

// Get all stoves.
router.get(
  "/",
  wrap(async (req, res) => {
    const stoves = await Stove.find()
      .sort({ createdAt: -1 })
      .lean();

    res.json(stoves);
  })
);

// Get stove status.
router.get(
  "/:stoveId/status",
  wrap(async (req, res) => {
    const stoveId = req.params.stoveId;

    const stove = await Stove.findById(stoveId).lean();

    if (!stove) {
      throw new ApiError("NOT_FOUND", "Stove not found");
    }

    const telemetry = lastTelemetry.get(stoveId) ?? null;

    res.json({
      online: stove.online,
      knobAngle: telemetry?.knobAngle ?? null,
      lastTelemetry: telemetry,
    });
  })
);

// Get a stove by its ID.
router.get(
  "/:stoveId",
  wrap(async (req, res) => {
    const stove = await Stove.findById(
      req.params.stoveId
    ).lean();

    if (!stove) {
      throw new ApiError("NOT_FOUND", "Stove not found");
    }

    res.json(stove);
  })
);

// Update stove configuration.
router.post(
  "/:stoveId/config",
  wrap(async (req, res) => {
    const { offAngle, lowAngle, rimMm, maxTempC } =
      req.body ?? {};

    const updates = {};

    if (offAngle !== undefined) {
      if (
        typeof offAngle !== "number" ||
        !Number.isFinite(offAngle) ||
        offAngle < 0 ||
        offAngle > 180
      ) {
        throw new ApiError("VALIDATION_ERROR", "Invalid offAngle");
      }

      updates.offAngle = offAngle;
    }

    if (lowAngle !== undefined) {
      if (
        typeof lowAngle !== "number" ||
        !Number.isFinite(lowAngle) ||
        lowAngle < 0 ||
        lowAngle > 180
      ) {
        throw new ApiError("VALIDATION_ERROR", "Invalid lowAngle");
      }

      updates.lowAngle = lowAngle;
    }

    if (rimMm !== undefined) {
      if (
        typeof rimMm !== "number" ||
        !Number.isFinite(rimMm) ||
        rimMm <= 0
      ) {
        throw new ApiError("VALIDATION_ERROR", "Invalid rimMm");
      }

      updates.rimMm = rimMm;
    }

    if (maxTempC !== undefined) {
      if (
        typeof maxTempC !== "number" ||
        !Number.isFinite(maxTempC) ||
        maxTempC <= 0
      ) {
        throw new ApiError("VALIDATION_ERROR", "Invalid maxTempC");
      }

      updates.maxTempC = maxTempC;
    }

    if (Object.keys(updates).length === 0) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "At least one valid configuration field is required"
      );
    }

    const stove = await Stove.findByIdAndUpdate(
      req.params.stoveId,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!stove) {
      throw new ApiError("NOT_FOUND", "Stove not found");
    }

    // Republish the updated configuration to the device.
    publishConfig(stove);

    res.json(stove);
  })
);

// Safely validate a calibration nudge.
// Actual device command is intentionally not sent until
// calibration publishing and device-side handling are verified.
router.post(
  "/:stoveId/nudge",
  wrap(async (req, res) => {
    const { deltaDeg } = req.body ?? {};

    if (
      typeof deltaDeg !== "number" ||
      !Number.isFinite(deltaDeg) ||
      deltaDeg < -10 ||
      deltaDeg > 10 ||
      deltaDeg === 0
    ) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "deltaDeg must be a non-zero number between -10 and 10"
      );
    }

    const stove = await Stove.findById(req.params.stoveId);

    if (!stove) {
      throw new ApiError("NOT_FOUND", "Stove not found");
    }

    const active = await Session.findOne({
      stoveId: stove._id,
      state: { $in: ACTIVE },
    });

    if (active) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "Calibration nudge is not allowed while a session is active"
      );
    }

    throw new ApiError(
      "VALIDATION_ERROR",
      "Calibration mode and device-side nudge handling must be configured before this operation is enabled"
    );
  })
);

export default router;
