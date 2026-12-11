/**
 * Camera loop tuning. Frames are cropped to the framing box, scaled to 640 px
 * wide and sent as JPEG quality 0.7. PRESSURE_COOKER and SIMMER send no frames.
 */
export const CAMERA_CONFIG = {
  /** Longest edge of a frame sent to the Core API. */
  FRAME_MAX_WIDTH: 640,
  /** JPEG quality for POST /api/sessions/:id/frames. */
  JPEG_QUALITY: 0.7,
  /** Default frame interval. */
  INTERVAL_MS: 10_000,
  /** Faster interval once a MILK pot is RISING. */
  RISING_INTERVAL_MS: 2000,
  /** Consecutive VISION_TIMEOUT responses before the banner appears. */
  MAX_CONSECUTIVE_VISION_TIMEOUTS: 3,
  /** The pot has to sit inside this box (fractions of the video frame). */
  FRAMING_BOX: { x: 0.1, y: 0.12, width: 0.8, height: 0.74 },
};
