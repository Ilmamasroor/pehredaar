
import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import * as C from "../../../../shared/constants/constants.js";

import Session from "../models/Session.js";
import Stove from "../models/Stove.js";
import Event from "../models/Event.js";
import Correction from "../models/Correction.js";

import { ApiError } from "../middleware/errorHandler.js";
import { wrap } from "../middleware/asyncHandler.js";
import { classify } from "../services/vision.js";

import {
  handleEvent,
  publishConfig,
  lastFrames,
} from "../services/runner.js";

const MODES = Object.values(C.Mode);
const STOVE_MODES = ["MILK", "PRESSURE_COOKER", "SIMMER"];
const ACTIVE = ["WATCHING", "ALERTED", "ACTING"];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

const router = Router();

// Find session by MongoDB ObjectId.
async function load(id) {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError("NOT_FOUND", "Session not found");
  }

  const session = await Session.findById(id);

  if (!session) {
    throw new ApiError("NOT_FOUND", "Session not found");
  }

  return session;
}

// Create a new cooking session.
router.post(
  "/",
  wrap(async (req, res) => {
    const {
      stoveId,
      mode,
      targetWhistles,
      timerMin,
    } = req.body ?? {};

    if (!stoveId || !mode) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "stoveId and mode are required"
      );
    }

    if (!MODES.includes(mode)) {
      throw new ApiError(
        "VALIDATION_ERROR",
        `Unknown mode: ${mode}`
      );
    }

    // Validate timerMin whenever it is supplied.
    if (
      timerMin !== undefined &&
      timerMin !== null &&
      (!Number.isFinite(timerMin) || timerMin < 0)
    ) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "timerMin must be a non-negative number"
      );
    }

    // Pressure cooker requires a positive whistle target.
    if (
      mode === "PRESSURE_COOKER" &&
      (!Number.isFinite(targetWhistles) || targetWhistles <= 0)
    ) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "PRESSURE_COOKER requires targetWhistles greater than 0"
      );
    }

    // Simmer requires a positive timer.
    if (
      mode === "SIMMER" &&
      (!Number.isFinite(timerMin) || timerMin <= 0)
    ) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "SIMMER requires timerMin greater than 0"
      );
    }

    // Contract: stoveId is the MongoDB _id.
    const stove = await Stove.findById(stoveId);

    if (!stove) {
      throw new ApiError("NOT_FOUND", "Stove not found");
    }

    if (STOVE_MODES.includes(mode) && !stove.online) {
      throw new ApiError(
        "DEVICE_OFFLINE",
        "Stove is offline"
      );
    }

    // Stop all previous active sessions on this stove.
    const previousSessions = await Session.find({
      stoveId,
      state: { $in: ACTIVE },
    }).select("_id");

    for (const previousSession of previousSessions) {
      await handleEvent(previousSession._id, {
        type: "STOP",
      });
    }

    // Create the new session only after previous sessions are stopped.
    const session = await Session.create({
      stoveId,
      mode,
      targetWhistles,
      timerMin,
    });

    publishConfig(stove);

    res.status(201).json({
      sessionId: String(session._id),
      state: session.state,
    });
  })
);

// Get all sessions.
router.get(
  "/",
  wrap(async (req, res) => {
    const filter = req.query.stoveId
      ? { stoveId: String(req.query.stoveId) }
      : {};

    const sessions = await Session.find(filter)
      .sort({ startedAt: -1 })
      .limit(50);

    res.json(
      sessions.map((session) =>
        ({
          ...session.toObject({ flattenMaps: true }),
          sessionId: String(session._id),
        })
      )
    );
  })
);

// Get a session by ID.
router.get(
  "/:id",
  wrap(async (req, res) => {
    const session = await load(req.params.id);

    const events = await Event.find({
      sessionId: session._id,
    })
      .sort({ ts: -1 })
      .limit(50);

    res.json({
      ...session.toObject({ flattenMaps: true }),
      sessionId: String(session._id),
      events,
    });
  })
);

// Get correction history for a session.
router.get(
  "/:id/corrections",
  wrap(async (req, res) => {
    const session = await load(req.params.id);

    const corrections = await Correction.find({
      sessionId: session._id,
    })
      .sort({ ts: -1 })
      .limit(50)
      .lean();

    res.json(corrections);
  })
);

// Upload and classify a frame.
router.post(
  "/:id/frames",
  upload.single("frame"),
  wrap(async (req, res) => {
    if (!req.file) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "frame file is required"
      );
    }

    const session = await load(req.params.id);

    const history = session.recentStages
      .slice(-3)
      .map((item) => item.stage);

    const { stage, confidence } = await classify(
      session.mode,
      req.file.buffer,
      history
    );

    lastFrames.set(
      String(session._id),
      req.file.buffer
    );

    const { session: updatedSession } = await handleEvent(
      session._id,
      {
        type: C.EventType.STAGE,
        stage,
        confidence,
      }
    );

    res.json({
      stage,
      confidence,
      state: updatedSession.state,
    });
  })
);

// Submit session events.
router.post(
  "/:id/events",
  wrap(async (req, res) => {
    const session = await load(req.params.id);

    const { type, count } = req.body ?? {};

    if (
      type !== C.EventType.WHISTLE ||
      !Number.isInteger(count) ||
      count < 0
    ) {
      throw new ApiError(
        "VALIDATION_ERROR",
        'Body must be {"type":"WHISTLE","count":<integer>}'
      );
    }

    const { session: updatedSession } = await handleEvent(
      session._id,
      {
        type: C.EventType.WHISTLE,
        count,
      }
    );

    res.json({
      state: updatedSession.state,
    });
  })
);

// Submit feedback for an alert.
router.post(
  "/:id/feedback",
  wrap(async (req, res) => {
    const session = await load(req.params.id);

    const { alertId, verdict } = req.body ?? {};

    if (
      !alertId ||
      !verdict ||
      !mongoose.isValidObjectId(alertId)
    ) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "alertId and verdict are required"
      );
    }

    if (!Object.values(C.Verdict).includes(verdict)) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "Invalid verdict"
      );
    }

    const alert = await Event.findOne({
      _id: alertId,
      sessionId: session._id,
      type: C.EventType.ALERT,
    });

    if (!alert) {
      throw new ApiError(
        "NOT_FOUND",
        "Alert not found"
      );
    }

    const stage = alert.payload?.stage;

    if (
      verdict === C.Verdict.NOT_YET ||
      verdict === C.Verdict.WRONG
    ) {
      await Correction.create({
        sessionId: session._id,
        alertId: alert._id,
        predictedStage: stage,
        verdict,
        frameUrl: alert.frameUrl,
      });
    }

    const { session: updatedSession } = await handleEvent(
      session._id,
      {
        type: C.EventType.FEEDBACK,
        alertId: String(alert._id),
        verdict,
        stage,
      }
    );

    res.json({
      state: updatedSession.state,
    });
  })
);

// Stop a cooking session.
router.post(
  "/:id/stop",
  wrap(async (req, res) => {
    const session = await load(req.params.id);

    const { session: updatedSession } = await handleEvent(
      session._id,
      {
        type: "STOP",
      }
    );

    res.json({
      state: updatedSession.state,
    });
  })
);

export default router;
